import importlib.util,unittest,tempfile,json,gzip,csv,hashlib
from pathlib import Path
HERE=Path(__file__).resolve().parent;spec=importlib.util.spec_from_file_location('tempo_stage',HERE/'stage-social.py');t=importlib.util.module_from_spec(spec);spec.loader.exec_module(t)
def dataset(year=2026,license='odc-odbl'):
 return {'id':'a'*24,'title':f'Bâtiments du parc du logement social {year}','slug':f'batiments-du-parc-du-logement-social-{year}','organization':{'id':t.PRODUCER},'license':license,'resources':[{'id':'r','title':'CSV pour l\'API tabulaire — Bâtis du parc social','format':'csv.gz','url':'https://static.data.gouv.fr/resources/test/source.csv.gz','checksum':{'type':'sha1','value':'a'*40},'last_modified':'2026-11-24','filesize':2000}]}
class Tests(unittest.TestCase):
 def test_current(self):
  m=t.describe(dataset());self.assertFalse(t.changed(m,m));self.assertEqual(len(t.fingerprint(m)),24)
 def test_new(self):
  m=t.describe(dataset());n=t.describe(dataset(2027));self.assertTrue(t.changed(n,m));self.assertNotEqual(t.fingerprint(m),t.fingerprint(n))
  with self.assertRaises(AssertionError):t.changed(m,n)
 def test_resource_change(self):
  m=t.describe(dataset());n={**m,'resource_sha1':'b'*40};self.assertTrue(t.changed(n,m));self.assertNotEqual(t.fingerprint(m),t.fingerprint(n))
 def test_wrong_licence(self):
  with self.assertRaises(AssertionError):t.describe(dataset(2026,'other'))
 def test_wrong_producer(self):
  d=dataset();d['organization']['id']='wrong';self.assertRaises(AssertionError,t.describe,d)
 def test_ambiguous(self):
  d=dataset();d['resources'].append(dict(d['resources'][0]));self.assertRaises(AssertionError,t.describe,d)
 def test_host(self):
  d=dataset();d['resources'][0]['url']='https://evil.example/source.csv.gz';self.assertRaises(AssertionError,t.describe,d)
 def test_choose(self):
  y,d=t.choose({'data':[dataset(2025),dataset(2026)]});self.assertEqual(y,2026)
  self.assertRaises(AssertionError,t.choose,{'data':[dataset(2026),dataset(2026)]})
 def fixture(self,p,duplicates=False,unknown=False):
  with gzip.open(p,'wt',encoding='utf-8',newline='') as f:
   w=csv.writer(f,delimiter=';');w.writerow(['code_insee','dep','certitude_sociale','id_bat','lon','lat','numero','voie','bailleur_denomination']);
   for i,v in enumerate(['1 Sûr','2 Probable','3 Incertain','4 Annexe']):w.writerow(['13036','13','Classe inconnue' if unknown and i==3 else v,'BATIMENT'+f'{(0 if duplicates and i==1 else i):016d}',4.83,43.84,'123','PRIVATE','PRIVATE'])
 def test_pack(self):
  with tempfile.TemporaryDirectory() as d:
   root=Path(d);src=root/'sample.csv.gz';self.fixture(src);idx=t.pack(src,root/'out',t.describe(dataset()),'a'*64);self.assertEqual(idx['points'],2);self.assertEqual(idx['counts_source']['3 Incertain'],1);file=next(iter(idx['groups']));g=json.loads(gzip.decompress((root/'out'/file).read_bytes()));self.assertEqual(len(g['rows']),2);self.assertEqual(len(g['rows'][0]),5);self.assertNotIn('PRIVATE',json.dumps(g));self.assertTrue((root/'out/README.txt').exists())
 def test_unknown_class(self):
  with tempfile.TemporaryDirectory() as d:
   r=Path(d);p=r/'x.gz';self.fixture(p,unknown=True);self.assertRaises(AssertionError,t.pack,p,r/'out',t.describe(dataset()),'a'*64)
 def test_duplicates(self):
  with tempfile.TemporaryDirectory() as d:
   r=Path(d);p=r/'x.gz';self.fixture(p,duplicates=True);self.assertRaises(AssertionError,t.pack,p,r/'out',t.describe(dataset()),'a'*64)
 def test_stage_unchanged(self):
  with tempfile.TemporaryDirectory() as d:
   r=Path(d);(r/'social-buildings').mkdir();m=t.describe(dataset());(r/'social-buildings/index.json').write_text(json.dumps(m));t.stage(r,r/'candidate',m,lambda *_:self.fail('No download when unchanged'));self.assertFalse((r/'candidate').exists())
 def test_stage_new(self):
  with tempfile.TemporaryDirectory() as d:
   r=Path(d);(r/'social-buildings').mkdir();old={**t.describe(dataset()),'points':2};(r/'social-buildings/index.json').write_text(json.dumps(old));new=t.describe(dataset(2027));tmp=[]
   def mock(m,p):self.fixture(p);tmp.append(p);return hashlib.sha256(p.read_bytes()).hexdigest()
   t.stage(r,r/'candidate',new,mock);self.assertTrue((r/'candidate/TEMPO_REFRESH_MANIFEST.json').exists());self.assertTrue((r/'candidate/social-buildings/index.json').exists());self.assertTrue(all(not p.exists() for p in tmp));manifest=json.loads((r/'candidate/TEMPO_REFRESH_MANIFEST.json').read_text());self.assertTrue(manifest['requires_review']);self.assertEqual(manifest['points_new'],2)
if __name__=='__main__':unittest.main()
