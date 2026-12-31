import unittest,tempfile,json,os
from pathlib import Path
from stage import DATASET,PRODUCER,RID,DIDO,metadata,changed,stage,fingerprint
from build import CODES,FIELDS
DS={'id':DATASET,'organization':{'id':PRODUCER},'license':'fr-lo','resources':[{'format':'csv','url':DIDO+'/csv'}]}
META={'rid':RID,'legal_notice':'SDES','millesime':'2026-11','last_modified':'2026-11-24T09:31:49.971Z','published':'2026-11-23T23:00:00.000Z','temporal_coverage':{'end':'2026-09-30'}}
M=metadata(DS,META)
OLD={'edition':'2026-11','latest':'2026-T3','source_last_modified':META['last_modified'],'source_published':META['published']}
class Tests(unittest.TestCase):
 def test_unchanged(self):
  self.assertFalse(changed(M,OLD));self.assertEqual(fingerprint(M),fingerprint(metadata(DS,META)))
 def test_new(self):
  self.assertTrue(changed({**M,'edition':'2026-12'},OLD))
 def test_rollback(self):
  with self.assertRaises(AssertionError):changed({**M,'edition':'2026-10'},OLD)
 def test_licence(self):
  with self.assertRaises(AssertionError):metadata({**DS,'license':'other'},META)
 def test_wrongsource(self):
  with self.assertRaises(AssertionError):metadata({**DS,'resources':[{'format':'csv','url':'https://example.com/data.csv'}]},META)
 def test_duplicate(self):
  with self.assertRaises(AssertionError):metadata({**DS,'resources':DS['resources']*2},META)
 def test_no_download_unchanged(self):
  with tempfile.TemporaryDirectory() as t:
   p=Path(t);root=p/'root';(root/'ecln').mkdir(parents=True);(root/'ecln/departements.json').write_text(json.dumps(OLD));out=p/'candidate';stage(root,out,lambda:(M,META),lambda *_:self.fail('downloaded'));self.assertFalse(out.exists())
 def test_new_stage_fixture(self):
  n={**META,'millesime':'2027-02','last_modified':'2027-02-25T00:00:00Z','published':'2027-02-24T00:00:00Z','temporal_coverage':{'end':'2026-12-31'}};m=metadata(DS,n)
  data=[';'.join(FIELDS)]
  for dep in sorted(CODES):
   for p in ['2026-T4','2026-T3','2026-T2','2026-T1','2025-T4']:
    for k in ['Tous logements','Collectif','Individuel']:data.append(';'.join([p,dep,'Dept '+dep,k,'1','1','0','2','2','secret','']))
  raw=('\n'.join(data)+'\n').encode()
  with tempfile.TemporaryDirectory() as t:
   p=Path(t);root=p/'root';(root/'ecln').mkdir(parents=True);(root/'ecln/departements.json').write_text(json.dumps(OLD));out=p/'candidate';stage(root,out,lambda:(m,n),lambda *_:raw)
   j=json.loads((out/'ecln/departements.json').read_text());self.assertEqual(j['department_count'],96);self.assertEqual(j['latest'],'2026-T4');self.assertEqual(j['departements']['13']['periods']['2026-T4']['all'][4],'secret');self.assertEqual(json.loads((root/'ecln/departements.json').read_text()),OLD)
if __name__=='__main__':unittest.main()
