"""Read-only legacy PCI comparison: exact ID, geometry numeric coordinates, area, DVF key.
No alteration of historic data, no reconstruction of invalid identifiers, no publication.
"""
import json,gzip,hashlib,collections,re,sys
from pathlib import Path
rt=Path(sys.argv[1])/'runtime';source=Path(sys.argv[2]);out=Path(sys.argv[3]);out.mkdir(parents=True,exist_ok=True)
sha=lambda b:hashlib.sha256(b).hexdigest();assert sha(source.read_bytes())=='7448dac315595533f352b067da9f8c3067a1c2e8d885a7928faa8025b2e613f7'
cat=json.load(open(rt/'cadastre-catalogue.v1.json'))['units'];codes={c for c,v in cat.items() if not v.get('edition')};assert len(codes)==64 and all(c.startswith('13') for c in codes) and sum(cat[c]['rows'] for c in codes)==446275
def canonical(x):
 if isinstance(x,list):return [canonical(y) for y in x]
 if type(x) in (float,int):return float(x)
 return x
def geo_sig(g):
 if isinstance(g,str):g=json.loads(g)
 return sha(json.dumps([g['type'],canonical(g['coordinates'])],separators=(',',':'),allow_nan=False).encode())
old={};old_keys={}
for c in sorted(codes):
 d=rt/'cadastre'/c;f=d/'index.json'
 if not f.exists():f=d/'_index.json'
 idx=json.load(open(f));assert idx['code']==c and idx['family']=='cadastre';rows={};keys=collections.defaultdict(list)
 for sh in idx['shards']:
  b=(d/sh['file']).read_bytes();j=json.loads(gzip.decompress(b) if sh['file'].endswith('.gz') else b);assert j['code']==c and len(j['rows'])==sh['count'];ix={k:i for i,k in enumerate(j['fields'])}
  for row in j['rows']:
   i=row[ix['idu']];assert i not in rows;key=row[ix['dvf_parcelle_key']]
   rows[i]=(geo_sig(row[ix['geometry_geojson']]),row[ix['contenance']],key);keys[key].append(i)
 assert len(rows)==idx['rows']==cat[c]['rows'];old[c]=rows;old_keys[c]=keys
new={c:{} for c in codes};held=[]
with gzip.open(source,'rt',encoding='utf8') as stream:
 assert stream.readline().strip()=='{"type":"FeatureCollection","features":[';footer=False
 for line in stream:
  line=line.strip()
  if line==']}':footer=True;break
  if not line:continue
  final=line.endswith(']}');line=line[:-2] if final else line
  q=json.loads(line.rstrip(','));r=q['properties'];c=r['commune'];i=r['id']
  if c in codes:
   assert q['id']==i
   if re.fullmatch(c+r'\d{3}[A-Z0-9]{2}\d{4}',i):
    pre=r['prefixe'];sec=r['section'];num=str(r['numero']).zfill(4);assert i==c+pre+sec.zfill(2)+num and i not in new[c]
    key='|'.join([c,'' if pre=='000' else pre,sec,str(int(num))]);new[c][i]=(geo_sig(q['geometry']),r.get('contenance'),key)
   else:held.append({'code':c,'idu':i,'reason':'source IDU non standard'})
  if final:footer=True;break
 assert footer and not stream.read().strip()
assert sum(map(len,new.values()))==447402 and len(held)==2
proof={};all_retired={};all_retired_keys={};tot=collections.Counter()
for c in sorted(codes):
 a,b=old[c],new[c];common=set(a)&set(b);retired=set(a)-set(b);added=set(b)-set(a);newkeys={v[2] for v in b.values()};retired_keys={a[i][2] for i in retired};all_retired[c]=retired;all_retired_keys[c]=retired_keys
 s={'old_rows':len(a),'new_valid_rows':len(b),'common_ids':len(common),'new_ids':len(added),'old_ids_absent_latest':len(retired),'same_geometry_numeric_serialization':sum(a[i][0]==b[i][0] for i in common),'geometry_numeric_serialization_differs':sum(a[i][0]!=b[i][0] for i in common),'area_differs':sum(a[i][1]!=b[i][1] for i in common),'dvf_key_differs':sum(a[i][2]!=b[i][2] for i in common),'old_absent_ids_key_still_exists':sum(a[i][2] in newkeys for i in retired)}
 proof[c]=s;tot.update(s)
index=json.load(open(rt/'territory-index.json'));assert index['fields']==['code','commune','voie','adresses'];links=collections.Counter();keys=collections.Counter()
for c,city,road,count in index['rows']:
 if c not in codes:continue
 f=rt/'ban'/c/(road+'.json');j=json.load(open(f));ix=j['fields'].index('cad_parcelles')
 for row in j['rows']:
  values=set(filter(None,str(row[ix]).split('|')))
  links[c]+=sum(x in all_retired[c] for x in values);keys[c]+=sum(x in all_retired_keys[c] for x in values)
for c,s in proof.items():s.update(historical_ban_idu_refs_to_absent=links[c],historical_ban_keys_to_absent=keys[c])
tot['historical_ban_idu_refs_to_absent']=sum(links.values());tot['historical_ban_keys_to_absent']=sum(keys.values())
proofdoc={'schema':'cim-pci-legacy-refresh-diagnostic-1','publication':False,'source_sha256':'7448dac315595533f352b067da9f8c3067a1c2e8d885a7928faa8025b2e613f7','old_units':64,'totals':dict(tot),'held_source_ids':held,'units':proof,'warning':'Numeric geometry representation difference does not establish a boundary change; no inferred alias or removal.'}
(out/'LEGACY_REFRESH_PROOF.json').write_text(json.dumps(proofdoc,indent=2,ensure_ascii=False));(out/'LEGACY_RETIRED_IDS.json').write_text(json.dumps({c:sorted(v) for c,v in all_retired.items()},separators=(',',':')))
print(json.dumps(proofdoc['totals'],ensure_ascii=False))
