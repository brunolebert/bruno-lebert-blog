import importlib.util,unittest,tempfile,json,os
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
if __name__=='__main__':unittest.main()
