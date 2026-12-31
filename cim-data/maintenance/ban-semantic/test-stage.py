import unittest,gzip,csv,io,tempfile,json
from pathlib import Path
from stage import meta,fingerprint,MAX
from reconcile import slug,extract,reverse,load_bundle,reconcile,digest
class Test(unittest.TestCase):
 def test_metadata(self):
  h={'ETag':'"test"','Last-Modified':'Thu, 31 Dec 2026 01:48:33 GMT','Content-Length':'10'};a=meta(h);self.assertEqual(a['bytes'],10)
  self.assertEqual(fingerprint(a),fingerprint(dict(a)));self.assertNotEqual(fingerprint(a),fingerprint({**a,'etag':'new'}))
  with self.assertRaises(ValueError):meta({**h,'Content-Length':str(MAX+1)})
  with self.assertRaises(ValueError):meta({'ETag':'x'})
 def test_slug(self):
  self.assertEqual(slug("Rue de l’Église"),'rue-de-leglise');self.assertEqual(slug('Avenue du Petit Juas'),'avenue-du-petit-juas')
 def setup_data(self,p,rows):
  f=p/'source.gz';keys=['id','numero','rep','nom_voie','code_postal','code_insee','nom_commune','lon','lat','cad_parcelles']
  with gzip.open(f,'wt',encoding='utf-8',newline='') as h:
   w=csv.writer(h,delimiter=';');w.writerow(keys);w.writerows(rows)
  return f
 def test_filter(self):
  with tempfile.TemporaryDirectory() as td:
   p=Path(td);f=self.setup_data(p,[['A','1','bis','Rue Église','06600','06004','Antibes','7.1','43.5','06004000AB0001|06004000AB0002|06004000ABxxxx']])
   r,a=extract(f,('06004',),lambda _: {'06004000AB0001'});self.assertEqual(r['06004']['A'][1][1],'1 bis');self.assertEqual(r['06004']['A'][1][7],'06004000AB0001');self.assertEqual(a['06004']['rejected_links'],2)
   self.assertEqual(reverse({'rue-eglise':[r['06004']['A'][1]]}),{'06004000AB0001':[['rue-eglise',0]]})
 def test_invalid_source(self):
  with tempfile.TemporaryDirectory() as td:
   p=Path(td);f=self.setup_data(p,[['A','1','','Rue X','06600','06004','Antibes','NaN','43.5','']])
   with self.assertRaises(AssertionError):extract(f,('06004',),lambda _: set())
 def test_stage_noop_and_delta(self):
  with tempfile.TemporaryDirectory() as td:
   p=Path(td);runtime=p/'runtime/ban-bundles';runtime.mkdir(parents=True);out=p/'out';out.mkdir()
   f=self.setup_data(p,[['A','1','','Rue X','06600','06004','Antibes','7.1','43.5','']])
   rows=['A','1','Rue X','06600','Antibes',7.1,43.5,''];d={'schema':'cim-ban-bundle-1','code':'06004','fields':['id_source_ban','numero','nom_voie','code_postal','nom_commune','lon','lat','cad_parcelles'],'streets':{'rue-x':[rows]},'byParcel':{}}
   b=gzip.compress(json.dumps(d).encode(),mtime=0);(runtime/'06004.json.gz').write_bytes(b);(runtime/'catalog.json').write_text(json.dumps({'schema':'cim-ban-bundles-1','territoires':{'06004':{'sha256':digest(b),'adresses':1}}}))
   a=reconcile(f,p,out,('06004',));self.assertEqual(a['06004']['status'],'SEMANTICALLY_IDENTICAL');self.assertEqual(list(out.iterdir()),[])
   f=self.setup_data(p,[['A','1','','Rue X','06600','06004','Antibes','7.1','43.5',''],['B','2','','Rue Y','06600','06004','Antibes','7.2','43.6','']])
   a=reconcile(f,p,out,('06004',));self.assertEqual(a['06004']['status'],'CANDIDATE_REQUIRES_INDEX_AND_QA');self.assertEqual(a['06004']['added'],1);self.assertEqual(a['06004']['new_streets'],1);self.assertTrue((out/'06004-candidate.json.gz').exists())
if __name__=='__main__':unittest.main()
