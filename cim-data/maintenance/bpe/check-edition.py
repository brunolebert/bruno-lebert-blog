"""GitHub runner metadata check: never downloads the official Parquet."""
import importlib.util,json,os,hashlib
from pathlib import Path
HERE=Path(__file__).resolve().parent
def load(name):
 spec=importlib.util.spec_from_file_location(name,HERE/(name+'.py')); module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module);return module
discovery=load('discover-bpe');stage=load('stage-bpe')
def compare(official,installed):
 now,old=stage.date(official),stage.date(installed)
 if now<old:raise ValueError('Official edition appears older: manual qualification')
 return now>old
if __name__=='__main__':
 root=Path(os.environ.get('CIM_DATA_ROOT','cim-data'))
 installed=json.loads((root/'bpe/catalogue.json').read_text())['edition']
 official=discovery.fetch()['edition'];changed=compare(official,installed)
 print(f'BPE édition officielle {official} ; installée {installed} ; changement={changed}')
 index=root/'bpe/index-spatial.json';scope=hashlib.sha256((root/'runtime/territoires-navigation.json').read_bytes()+(root/'bpe/catalogue.json').read_bytes()+(index.read_bytes() if index.exists() else b'')).hexdigest()[:16]
 if os.environ.get('GITHUB_OUTPUT'):
  with open(os.environ['GITHUB_OUTPUT'],'a') as f:f.write(f'edition={official}\nchanged={str(changed).lower()}\nscope={scope}\n')

