import unittest,tempfile,csv,gzip,json
from pathlib import Path
from reconcile_group import alias_update,deduplicate,qualify,reference_index,load_pci,safe_proposal
from reconcile import FIELDS,digest
C='33001';OID=C+'_ABCD_00001';NID=C+'_EFGH_00001';THIRD=C+'_IJKL_00001';ROW=[OID,'1','Rue X','33000','Commune',-0.5,44.5,''];KEY='rue-x'
def raw(path,rows):
 keys=['id','numero','rep','nom_voie','code_postal','code_insee','nom_commune','lon','lat','cad_parcelles']
 with gzip.open(path,'wt',encoding='utf-8',newline='') as f:w=csv.writer(f,delimiter=';');w.writerow(keys);w.writerows(rows)
def rec(id=OID,lon=-.5,lat=44.5,number='1'):return [id,number,'','Rue X','33000',C,'Commune',lon,lat,'']
def flat(id=OID):r=ROW.copy();r[0]=id;return {id:(KEY,r)}
class TestGroup(unittest.TestCase):
 def test_alias_exact_chain(self):
  a,n=alias_update(C,flat(),flat(NID),{});self.assertEqual(a,{OID:NID});self.assertEqual(n,1)
  b,n=alias_update(C,flat(NID),flat(THIRD),a);self.assertEqual(b,{OID:THIRD,NID:THIRD});self.assertEqual(n,1)
 def test_alias_refuses_missing_target(self):
  x=flat(THIRD);x[THIRD][1][5]=-.6
  with self.assertRaises(AssertionError):alias_update(C,flat(NID),x,{OID:NID})
 def test_alias_refuses_returned_old(self):
  with self.assertRaises(AssertionError):alias_update(C,flat(NID),{**flat(NID),**flat(OID)},{OID:NID})
 def test_duplicate_only_exact_existing(self):
  with tempfile.TemporaryDirectory() as d:
   p=Path(d);r=p/'source.gz';f=p/'dedup.gz';raw(r,[rec(lon=-.4),rec(),rec()]);a,blocked,fields,needs=deduplicate(r,f,{C:({},flat())});self.assertEqual(a[C]['duplicate_identical'],1);self.assertEqual(a[C]['duplicate_position_preserved'],1);self.assertFalse(blocked)
   raw(r,[rec(lon=-.4),rec(lon=-.3)]);a,blocked,fields,needs=deduplicate(r,f,{C:({},flat())});self.assertEqual(blocked[C]['SOURCE_DUPLICATE_CONFLICT'],1);self.assertIn('lon',fields[C])
 def test_metadata_only_duplicate(self):
  with tempfile.TemporaryDirectory() as td:
   p=Path(td);r=p/'source.gz';f=p/'dedup.gz';keys=['id','numero','rep','nom_voie','code_postal','code_insee','nom_commune','lon','lat','cad_parcelles','certification_commune']
   with gzip.open(r,'wt',encoding='utf-8',newline='') as g:w=csv.writer(g,delimiter=';');w.writerow(keys);w.writerow(rec()+['0']);w.writerow(rec()+['1'])
   a,b,_,_=deduplicate(r,f,{C:({},flat())});self.assertEqual(a[C]['duplicate_metadata_only'],1);self.assertFalse(b)
 def test_material_conflict_blocks_only_member(self):
  with tempfile.TemporaryDirectory() as d:
   p=Path(d);b=p/'runtime/ban-bundles';b.mkdir(parents=True);r=p/'source.gz';f='group-33-00.json.gz';C2='33002';i2=C2+'_ABCD_00001';n2=C2+'_EFGH_00001';row2=ROW.copy();row2[0]=i2;members={C:{'code':C,'streets':{KEY:[ROW]},'byParcel':{}},C2:{'code':C2,'streets':{KEY:[row2]},'byParcel':{}}};data=gzip.compress(json.dumps({'schema':'cim-ban-group-1','fields':FIELDS,'bundles':members}).encode());(b/f).write_bytes(data);(b/'catalog.json').write_text(json.dumps({'schema':'cim-ban-bundles-1','territoires':{c:{'file':f,'file_sha256':digest(data),'adresses':1} for c in members}}));x=rec(n2);x[5]=C2;raw(r,[rec(),rec(number='2'),x]);q=qualify(p,r,p/'out','33');self.assertEqual(q['proof'][C]['status'],'BLOCKED_SOURCE_OR_PCI');self.assertEqual(q['proof'][C2]['new_aliases'],1);doc=json.loads(gzip.decompress((p/'out'/f).read_bytes()));self.assertEqual(doc['bundles'][C],members[C]);self.assertEqual(doc['bundles'][C2]['aliases'],{i2:n2})
 def test_safe_proposal_preserves_coordinates_and_removal(self):
  a=flat();b=flat();b[OID][1][5]=-.4;out,aliases,n,held=safe_proposal(C,a,b,{})
  self.assertEqual(out,a);self.assertEqual(held['coordinate_changes'],1);self.assertEqual(n,0)
  out,aliases,n,held=safe_proposal(C,a,{},{});self.assertEqual(out,a);self.assertEqual(held['unmatched_removals'],1)
 def test_safe_proposal_add_links_and_exact_alias(self):
  a=flat();b=flat();b[OID][1][7]=C+'000AB0001';out,aliases,n,held=safe_proposal(C,a,b,{});self.assertEqual(out,b);self.assertFalse(any(held.values()))
  out,aliases,n,held=safe_proposal(C,a,flat(NID),{});self.assertEqual(out,flat(NID));self.assertEqual(aliases,{OID:NID})
 def test_safe_proposal_holds_same_label_new_id_with_shift(self):
  a=flat();b=flat(NID);b[NID][1][5]=-.4;out,aliases,n,held=safe_proposal(C,a,b,{});self.assertEqual(out,a);self.assertEqual(held['new_ids_same_label'],1);self.assertEqual(held['unmatched_removals'],1)
 def test_pci_reference_refresh_streaming(self):
  from pci_reference_refresh import parse,metadata
  class R:
   headers={'ETag':'"abc"','Last-Modified':'Wed, 30 Sep 2026 01:54:39 GMT','Content-Length':'18129550'}
   def geturl(self):return 'https://cadastre.s3.rbx.io.cloud.ovh.net:443/etalab-cadastre/2026-09-01/geojson/departements/92/cadastre-92-parcelles.json.gz'
  self.assertEqual(metadata(R(),'92')['edition'],'2026-09-01')
  with tempfile.TemporaryDirectory() as td:
   p=Path(td)/'pci.gz';f={'type':'Feature','id':'92001000AB0001','properties':{'id':'92001000AB0001','commune':'92001'}};header='{"type":"FeatureCollection","features":[\n';p.write_bytes(gzip.compress((header+json.dumps(f)+']}').encode()));d,n=parse(p,{'92001'},'92');self.assertEqual(d,{'92001':['92001000AB0001']});self.assertEqual(n,1)
   p.write_bytes(gzip.compress((header+json.dumps(f)+',\n'+json.dumps(f)+']}').encode()));self.assertRaises(AssertionError,parse,p,{'92001'},'92')
 def test_reference_index_exact_and_tamper(self):
  with tempfile.TemporaryDirectory() as td:
   p=Path(td);rt=p/'runtime';d=rt/'pci-reference-index';d.mkdir(parents=True);c='92001';idu=c+'000AB0001';x={'schema':'cim-pci-reference-index-1','department':'92','edition':'2026-09-01','source_sha256':'proof','codes':{c:[idu]}};b=gzip.compress(json.dumps(x).encode());(d/'92.json.gz').write_bytes(b);m={'schema':'cim-pci-reference-catalogue-1','departments':{'92':{'file':'92.json.gz','sha256':digest(b),'bytes':len(b),'edition':'2026-09-01','source_sha256':'proof','codes':1,'ids':1}}};(d/'index.json').write_text(json.dumps(m));reference_index.cache_clear();self.assertEqual(load_pci(rt,c),{idu});(d/'92.json.gz').write_bytes(b+b'x');reference_index.cache_clear();self.assertRaises(AssertionError,load_pci,rt,c)
 def test_group_scope_noop_and_delta(self):
  with tempfile.TemporaryDirectory() as d:
   p=Path(d);b=p/'runtime/ban-bundles';b.mkdir(parents=True);r=p/'source.gz';f='group-33-00.json.gz';m={'code':C,'streets':{KEY:[ROW]},'byParcel':{}};data=gzip.compress(json.dumps({'schema':'cim-ban-group-1','fields':FIELDS,'bundles':{C:m}}).encode());(b/f).write_bytes(data);(b/'catalog.json').write_text(json.dumps({'schema':'cim-ban-bundles-1','territoires':{C:{'file':f,'file_sha256':digest(data),'adresses':1}}}));raw(r,[rec()]);a=qualify(p,r,p/'out','33');self.assertEqual(a['candidate_files'],{});raw(r,[rec(NID)]);a=qualify(p,r,p/'new','33');self.assertEqual(a['proof'][C]['new_aliases'],1);doc=json.loads(gzip.decompress((p/'new'/f).read_bytes()));self.assertEqual(doc['bundles'][C]['aliases'],{OID:NID});self.assertEqual(a['proof'][C]['status'],'CANDIDATE_REQUIRES_INDEX_AND_QA')
if __name__=='__main__':unittest.main()
