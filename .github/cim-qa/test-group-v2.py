import unittest,tempfile,csv,gzip,json
from pathlib import Path
import sys
sys.path.insert(0,str(Path('cim-data/maintenance/ban-semantic').resolve()))
from reconcile_group_v2 import alias_update,deduplicate,qualify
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
 def test_group_scope_noop_and_delta(self):
  with tempfile.TemporaryDirectory() as d:
   p=Path(d);b=p/'runtime/ban-bundles';b.mkdir(parents=True);r=p/'source.gz';f='group-33-00.json.gz';m={'code':C,'streets':{KEY:[ROW]},'byParcel':{}};data=gzip.compress(json.dumps({'schema':'cim-ban-group-1','fields':FIELDS,'bundles':{C:m}}).encode());(b/f).write_bytes(data);(b/'catalog.json').write_text(json.dumps({'schema':'cim-ban-bundles-1','territoires':{C:{'file':f,'file_sha256':digest(data),'adresses':1}}}));raw(r,[rec()]);a=qualify(p,r,p/'out','33');self.assertEqual(a['candidate_files'],{});raw(r,[rec(NID)]);a=qualify(p,r,p/'new','33');self.assertEqual(a['proof'][C]['new_aliases'],1);doc=json.loads(gzip.decompress((p/'new'/f).read_bytes()));self.assertEqual(doc['bundles'][C]['aliases'],{OID:NID});self.assertEqual(a['proof'][C]['status'],'CANDIDATE_REQUIRES_INDEX_AND_QA')
if __name__=='__main__':unittest.main()
