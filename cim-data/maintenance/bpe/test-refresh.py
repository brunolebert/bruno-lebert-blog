import importlib.util,unittest,tempfile,json,os,gzip,hashlib,collections
from pathlib import Path
from unittest.mock import patch
HERE=Path(__file__).resolve().parent
def load(name):
 spec=importlib.util.spec_from_file_location(name,HERE/(name+'.py')); module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module);return module
d=load('discover-bpe'); c=load('check-edition'); s=load('stage-bpe')
def fixture(month='décembre',year=2026,annual=2025,host='www.insee.fr'):
 code=str(annual)[-2:]
 return f'<h1>Base permanente des équipements en {annual}</h1><p>Fichier détail - {month} {year}</p><a href="https://{host}/BPE{code}.parquet">Parquet</a><a href="https://{host}/BPE{code}_table_passage.csv">Table</a>'
class Tests(unittest.TestCase):
 def test_equal(self): self.assertFalse(c.compare('2025-12-2026','2025-12-2026'))
 def test_month(self): self.assertTrue(c.compare('2025-01-2027','2025-12-2026'))
 def test_annual(self): self.assertTrue(c.compare('2026-06-2027','2025-12-2026'))
 def test_older(self):
  with self.assertRaises(ValueError):c.compare('2025-11-2026','2025-12-2026')
 def test_parse(self):self.assertEqual(d.parse(fixture())['edition'],'2025-12-2026')
 def test_bad_host(self):
  with self.assertRaises(AssertionError):d.parse(fixture(host='unknown.invalid'))
 def test_ambiguous(self):
  with self.assertRaises(AssertionError):d.parse(fixture()+'<p>Fichier détail - novembre 2026</p>')
 def test_invalid_date(self):
  with self.assertRaises(AssertionError):d.parse(fixture(year=2024))
 def test_no_download(self):
  with tempfile.TemporaryDirectory() as t:
   root=Path(t);(root/'bpe').mkdir();(root/'bpe/catalogue.json').write_text(json.dumps({'edition':'2025-12-2026'}))
   with patch.object(s.discovery,'fetch',return_value={'edition':'2025-12-2026'}),patch.object(s,'download',side_effect=AssertionError('unexpected download')):
    s.stage(root,root/'candidate')
   self.assertFalse((root/'candidate').exists())
 def test_edition_race(self):
  with tempfile.TemporaryDirectory() as t:
   root=Path(t);(root/'bpe').mkdir();(root/'bpe/catalogue.json').write_text(json.dumps({'edition':'2025-12-2026'}))
   with patch.object(s.discovery,'fetch',return_value={'edition':'2025-02-2027'}),patch.dict(os.environ,{'CIM_BPE_EXPECTED_EDITION':'2025-01-2027'}):
    with self.assertRaises(SystemExit):s.stage(root,root/'candidate')
   self.assertFalse((root/'candidate').exists())

class NationalTests(unittest.TestCase):
 def make_full(self,dir,edition='2025-12-2026',source_sha='a'*64):
  dir.mkdir(parents=True);types={'B207':{'label':'Boulangerie','category':'commerces'}};boxes={'13036':[4.8,43.8,4.9,43.9],'13055':[5.3,43.2,5.5,43.4]};data={'13036':[['B207',4.85,43.85,'']],'13055':[['B207',5.4,43.3,'']]}
  meta={c:{'bbox':b,'count':1,'categories':{'commerces':1},'file':'13-00.json.gz'} for c,b in boxes.items()}
  cat={'schema':'cim-bpe-catalogue-1','edition':edition,'source':'https://www.insee.fr/fr/statistiques/8217525','licence':'Licence Ouverte (Insee)','reference':'Témoin','source_sha256':source_sha,'scope_codes':sorted(boxes),'territoires':meta,'types':types,'counts':{'source_rows':2,'published_markers':2},'by_category':{'commerces':2},'limitations':'Témoin'}
  (dir/'catalogue.json').write_text(json.dumps(cat));(dir/'13-00.json.gz').write_bytes(gzip.compress(json.dumps({'schema':'cim-bpe-group-1','edition':edition,'territoires':data}).encode(),mtime=0))
  legacy=dict(cat);legacy['scope_codes']=['13036'];legacy['territoires']={'13036':meta['13036']};legacy['counts']={'source_rows':2,'published_markers':1};legacy['by_category']={'commerces':1};return cat,legacy,{'territoires':[{'code':c,'emprise':b} for c,b in boxes.items()]}
 def test_pack_and_corrupted_scope(self):
  pack=load('pack-national')
  with tempfile.TemporaryDirectory() as t:
   root=Path(t);cat,legacy,scope=self.make_full(root/'full');old=root/'legacy.json';old.write_text(json.dumps(legacy));idx=pack.pack(root/'full',scope,old,root/'packed');self.assertEqual(pack.flatten(root/'packed',idx),cat);self.assertEqual((root/'packed/catalogue.json').read_bytes(),old.read_bytes());self.assertEqual(idx['territory_count'],2);self.assertEqual(idx['legacy_count'],1)
   file=root/'packed'/idx['scope_files'][0]['file'];file.write_bytes(file.read_bytes()+b'x')
   with self.assertRaises(AssertionError):pack.load_scope(root/'packed',idx)
 def test_national_future_stage_does_not_drop_scope(self):
  pack=load('pack-national')
  with tempfile.TemporaryDirectory() as t:
   root=Path(t);cat,legacy,scope=self.make_full(root/'full');old=root/'legacy.json';old.write_text(json.dumps(legacy));pack.pack(root/'full',scope,old,root/'bpe');(root/'runtime').mkdir();(root/'runtime/territoires-navigation.json').write_text(json.dumps({'territoires':[scope['territoires'][0]]}))
   def mock_download(url,path,limit):path.write_bytes(b'dummy');return {'bytes':5,'sha256':'b'*64}
   def mock_build(cmd,**kwargs):
    tmp=Path(cmd[-2]);nav=json.loads((tmp/'territoires-navigation.json').read_text());self.assertEqual(nav,scope);self.make_full(Path(cmd[-1])/'bpe','2025-01-2027','b'*64)
   official={'edition':'2025-01-2027','parquet':'official-parquet','types':'official-types'}
   with patch.object(s.discovery,'fetch',return_value=official),patch.object(s,'download',side_effect=mock_download),patch.object(s.subprocess,'run',side_effect=mock_build):s.stage(root,root/'candidate')
   cand=root/'candidate/bpe';idx=json.loads((cand/'index-spatial.json').read_text());self.assertEqual(idx['scope_count'],2);self.assertEqual(idx['edition'],official['edition']);self.assertEqual(idx['counts']['published_markers'],2);self.assertEqual(json.loads((cand/'catalogue.json').read_text())['counts']['published_markers'],1);self.assertEqual(pack.flatten(cand,idx)['scope_codes'],['13036','13055'])

if __name__=='__main__':unittest.main()

