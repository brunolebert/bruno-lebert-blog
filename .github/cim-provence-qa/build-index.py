import os
import collections,gzip,hashlib,json,pathlib,re
r=pathlib.Path(os.environ['CIM_PCI_CACHE']);src=r/'cadastre-13-20260901.json.gz';meta=json.load(open(r/'source.json'));cat=json.load(open(r/'current-cadastre-catalogue.json'))['units'];nav=json.load(open(r/'release-92/candidate/cim-data/runtime/territoires-navigation.json'))['territoires'];codes={v['code'] for v in nav if v['code'].startswith('13') and v['code'] not in cat};assert len(codes)==65
ids=collections.defaultdict(list);seen=set();count=0;anomalies=collections.Counter()
with gzip.open(src,'rt',encoding='utf8') as f:
 assert f.readline().strip()=='{"type":"FeatureCollection","features":[';footer=False
 for line in f:
  line=line.strip()
  if line==']}':footer=True;break
  if not line:continue
  final=line.endswith(']}');line=line[:-2] if final else line
  q=json.loads(line.rstrip(','));p=q['properties'];c=p['commune'];i=p['id'];assert q['id']==i;count+=1
  if not re.fullmatch(c+r'\d{3}[A-Z0-9]{2}\d{4}',i):
   assert c not in codes;anomalies[c]+=1
  if c in codes:assert i not in seen;seen.add(i);ids[c].append(i)
  if final:footer=True;break
 assert footer and set(ids)==codes
out={'schema':'cim-pci-reference-index-1','department':'13','edition':'2026-09-01','source':meta['source'],'source_sha256':meta['sha256'],'license':'Licence Ouverte v2.0','codes':{c:sorted(v) for c,v in sorted(ids.items())}};b=gzip.compress(json.dumps(out,ensure_ascii=False,separators=(',',':')).encode(),mtime=0);(r/'13.json.gz').write_bytes(b);proof={'department':'13','file':'13.json.gz','sha256':hashlib.sha256(b).hexdigest(),'edition':'2026-09-01','source_sha256':meta['sha256'],'source_features':count,'invalid_idu_outside_target':dict(anomalies),'source_bytes':meta['bytes'],'codes':len(codes),'ids':len(seen),'bytes':len(b),'purpose':'membership verification only for 65 currently unprovisioned units; legacy units unchanged'};(r/'13-proof.json').write_text(json.dumps(proof,indent=2));print(json.dumps(proof),flush=True)
