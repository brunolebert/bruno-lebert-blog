import json,gzip,hashlib,pathlib
ROOT=pathlib.Path(__file__).parent;src=ROOT/'packed';out=ROOT/'grouped';out.mkdir(exist_ok=True)
j=json.loads((src/'index.json').read_text());groups={};deps={}
for dep,m in j['parts'].items():
 f=src/(dep+'.json.gz');b=f.read_bytes();assert hashlib.sha256(b).hexdigest()==m['sha256'];part=json.loads(gzip.decompress(b));assert len(part)==m['areas']
 key=dep[0];groups.setdefault(key,{})[dep]=part;deps[dep]=key
j['departements']=deps;j['parts']={}
for key,group in groups.items():
 p=out/(key+'.json.gz');p.write_bytes(gzip.compress(json.dumps(group,separators=(',',':'),ensure_ascii=False).encode(),mtime=0));assert json.loads(gzip.decompress(p.read_bytes()))==group;j['parts'][key]={'sha256':hashlib.sha256(p.read_bytes()).hexdigest(),'bytes':p.stat().st_size,'departements':sorted(group),'areas':sum(map(len,group.values()))}
(out/'index.json').write_text(json.dumps(j,ensure_ascii=False,separators=(',',':')))
print(len(groups),len(deps),sum(x['bytes'] for x in j['parts'].values()))
