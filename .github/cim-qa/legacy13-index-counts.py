"""Correct only reported counts against the actual installed per-street JSON.
This branch is read-only: outputs a precise diff and never touches the repository.
"""
import collections,hashlib,json,re,sys
from pathlib import Path
rt=Path(sys.argv[1])/'runtime';p=rt/'territory-index.json';n=rt/'territoires-navigation.json'
raw=p.read_bytes();navraw=n.read_bytes();j=json.loads(raw);nav=json.loads(navraw);assert j['fields']==['code','commune','voie','adresses'] and j['source']=='BAN_STREETS'
old_total=0;new_total=0;old_by=collections.Counter();new_by=collections.Counter();diff=[];seen=set()
for row in j['rows']:
 c,city,slug,count=row;assert re.fullmatch(r'13\d{3}',c) and re.fullmatch(r'[a-z0-9]+(?:-[a-z0-9]+)*',slug) and (c,slug) not in seen;seen.add((c,slug));f=rt/'ban'/c/(slug+'.json');b=f.read_bytes();s=json.loads(b);actual=len(s['rows']);assert isinstance(count,int) and count>=0;old_total+=count;new_total+=actual;old_by[c]+=count;new_by[c]+=actual
 if actual!=count:diff.append({'code':c,'slug':slug,'old_count':count,'actual_count':actual,'file_sha256':hashlib.sha256(b).hexdigest()})
ndiff=[]
for v in nav['territoires']:
 c=v['code']
 if c not in new_by:continue
 if v['adresses']!=new_by[c]:ndiff.append({'code':c,'old_count':v['adresses'],'actual_count':new_by[c]})
assert len(seen)==31794 and len(new_by)==134 and len(diff)==46 and old_total==460802 and new_total==460724 and len(ndiff)==5,'Scope changed: new qualification required'
proof={'index_sha256':hashlib.sha256(raw).hexdigest(),'navigation_sha256':hashlib.sha256(navraw).hexdigest(),'codes':len(new_by),'street_files':len(seen),'old_total':old_total,'actual_total':new_total,'street_count_diff':diff,'navigation_diff':ndiff,'publication':False}
print(json.dumps(proof,ensure_ascii=False,indent=2));out=Path(sys.argv[2]);out.mkdir(parents=True,exist_ok=True);(out/'LEGACY13_COUNT_DIFF.json').write_text(json.dumps(proof,ensure_ascii=False,indent=2))
