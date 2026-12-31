"""Open official commune-level ABC (regulatory geography) and ANIL rent model.
No personal data, no actual tenancy, no legal price ceiling, no program eligibility assumption.
Usage: build.py abc METADATA SOURCE OUTPUT | loyers METADATA SOURCE_DIRECTORY OUTPUT.
"""
import csv,io,re,json,hashlib,collections,sys,gzip
from pathlib import Path
from decimal import Decimal,ROUND_HALF_UP
ORG='534fff8da3a7292c64a77eee'
ABC_DATASET='656715871172d08f8f680063'
ABC_SLUG='liste-des-communes-selon-le-zonage-abc'
RENT_SLUG_PREFIX='carte-des-loyers-indicateurs-de-loyers-dannonce-par-commune-en-'
ABC_ZONES={'Abis':'A bis','A':'A','B1':'B1','B2':'B2','C':'C'}
TYPES={'app':'Indicateurs de loyer appartement','app12':'Indicateur de loyer appartement de 1 ou 2 pièces','app3':'Indicateur de loyer appartement de 3 pièces ou plus','mai':'Indicateurs de loyer maison'}
ATTRIBUTION='Estimations ANIL, à partir des données du Groupe SeLoger et de leboncoin'
def sha(b):return hashlib.sha256(b).hexdigest()
def js(x):return json.dumps(x,ensure_ascii=False,separators=(',',':')).encode('utf-8')
def code_ok(k):return re.fullmatch(r'(?:[0-9]{5}|2[AB][0-9]{3})',k)!=None
def dep(code):return code[:3] if code.startswith(('97','98')) else code[:2]
def valid_meta(m):return m['organization']['id']==ORG and m['license']=='lov2'
def resource_proof(r,b):
 assert r['format']=='csv' and r['filesize']==len(b) and r['url'].startswith('https://static.data.gouv.fr/resources/')
 h=r.get('checksum')
 if h:assert h['type']=='sha1' and h['value']==hashlib.sha1(b).hexdigest()
 return {'id':r['id'],'url':r['url'],'size':len(b),'last_modified':r['last_modified'],'source_sha256':sha(b),'official_checksum':h}
def pack(out,edition,schema,rows,extra):
 assert not out.exists() or not any(out.iterdir());out.mkdir(parents=True,exist_ok=True)
 groups=collections.defaultdict(dict)
 for code,row in rows.items():groups[dep(code)][code]=row
 parts={}
 for key,g in sorted(groups.items()):
  b=js({'schema':schema+'-group-1','edition':edition,'rows':{k:g[k] for k in sorted(g)}});packed=gzip.compress(b,compresslevel=9,mtime=0);(out/(key+'.json.gz')).write_bytes(packed);parts[key]={'rows':len(g),'sha256':sha(packed),'bytes':len(packed),'uncompressed_sha256':sha(b)}
 index={'schema':schema+'-index-1','edition':edition,'rows':len(rows),'parts':parts,**extra}
 (out/'index.json').write_bytes(js(index));return index
MONTHS={'janvier':1,'février':2,'mars':3,'avril':4,'mai':5,'juin':6,'juillet':7,'août':8,'septembre':9,'octobre':10,'novembre':11,'décembre':12}
def french_date(s):
 import datetime
 pat=re.fullmatch(r'(\d{1,2}) ([a-zéû]+) (20\d{2})',s);assert pat and pat[2] in MONTHS
 return datetime.date(int(pat[3]),MONTHS[pat[2]],int(pat[1])).isoformat()
def select_abc(meta):
 assert valid_meta(meta) and meta['id']==ABC_DATASET
 candidates=[]
 for r in meta['resources']:
  m=re.fullmatch(r'Liste ensemble des communes - Zonage ABC en vigueur (\d{1,2} [a-zéû]+ 20\d{2})\.csv',r['title'])
  if r['format']=='csv' and m:candidates.append((french_date(m[1]),m[1],r))
 assert candidates,'Aucune liste ABC intégrale reconnue'
 date=max(x[0] for x in candidates);latest=[x for x in candidates if x[0]==date];assert len(latest)==1,'Liste ABC en vigueur non unique à qualifier';return latest[0]
def build_abc(meta,b,out):
 date,effective,r=select_abc(meta);pro=resource_proof(r,b)
 rd=csv.DictReader(io.StringIO(b.decode('utf-8-sig')),delimiter=';');fields=rd.fieldnames
 assert fields[:3]==['CODGEO','DEP','LIBGEO'] and len(fields)==4 and fields[3].startswith('Zonage ABC en vigueur depuis le ')
 assert effective==fields[3].split('depuis le ',1)[1]
 assert effective in r['title'],'Date d’entrée en vigueur non concordante'
 rows={};counts=collections.Counter()
 for x in rd:
  code=x['CODGEO'];assert code_ok(code) and code not in rows and x['DEP']==dep(code) and x['LIBGEO'] and x[fields[3]] in ABC_ZONES
  z=ABC_ZONES[x[fields[3]]];rows[code]=[x['LIBGEO'],z];counts[z]+=1
 assert len(rows)>=34000 and not any(code in rows for code in ('13205','75101','69381'))
 return pack(out,effective,'cim-abc',rows,{'dataset_id':meta['id'],'source':'https://www.data.gouv.fr/datasets/'+ABC_SLUG,'source_title':'Ministère de la Transition écologique — liste des communes selon le zonage ABC','license':'Licence Ouverte / Open Licence 2.0','source_file':pro,'effective':effective,'effective_iso':date,'zone_counts':dict(counts),'fields':['commune','zone']})
def cent(x):return int((Decimal(x.replace(',','.'))*100).quantize(Decimal(1),rounding=ROUND_HALF_UP))
def rent_row(r):
 d=[Decimal(r[k].replace(',','.')) for k in ['loypredm2','lwr.IPm2','upr.IPm2','R2_adj']]
 pred,low,high,r2=d
 assert Decimal(0)<low<=pred<=high<Decimal(200) and Decimal(0)<=r2<=Decimal(1)
 scope={'commune':0,'maille':1,'EPCI':2}[r['TYPPRED']];n=int(r['nbobs_com']);nm=int(r['nbobs_mail']);assert n>=0 and nm>=n
 caution=(1 if n<30 else 0)|(2 if r2<Decimal('.5') else 0)|(4 if (high-low)>pred else 0)
 return [cent(r['loypredm2']),cent(r['lwr.IPm2']),cent(r['upr.IPm2']),scope,n,nm,int((r2*1000).quantize(Decimal(1),rounding=ROUND_HALF_UP)),caution]
def select_rent(meta):
 assert valid_meta(meta)
 m=re.search(r'en (20\d{2})$',meta['title'].strip());assert m
 year=m.group(1);files={}
 for typ,title in TYPES.items():
  rs=[r for r in meta['resources'] if r['format']=='csv' and r['title']==title];assert len(rs)==1,(typ,title);files[typ]=rs[0]
 return year,files
def build_rent(meta,inputs,out,qualified_year=None,guide=None):
 year,resources=select_rent(meta);pro={};rows={};keys=None;counts={}
 gs=[r for r in meta['resources'] if r['format']=='pdf' and "Guide d'utilisation des données" in r['title']];assert len(gs)==1 and isinstance(guide,bytes) and guide.startswith(b'%PDF')
 g=gs[0];assert g['filesize']==len(guide) and g['url'].startswith('https://static.data.gouv.fr/resources/')
 h=g.get('checksum')
 if h:assert h['type']=='sha1' and h['value']==hashlib.sha1(guide).hexdigest()
 guide_proof={'id':g['id'],'url':g['url'],'size':len(guide),'last_modified':g['last_modified'],'official_checksum':h,'source_sha256':sha(guide)}
 for i,typ in enumerate(TYPES):
  raw=inputs[typ];pro[typ]=resource_proof(resources[typ],raw);s=raw.decode('cp1252')
  rd=csv.DictReader(io.StringIO(s),delimiter=';');assert rd.fieldnames==['id_zone','INSEE_C','LIBGEO','EPCI','DEP','REG','loypredm2','lwr.IPm2','upr.IPm2','TYPPRED','nbobs_com','nbobs_mail','R2_adj']
  seen=set();scope_counts=collections.Counter();caution_counts=collections.Counter()
  for r in rd:
   code=r['INSEE_C'];assert code_ok(code) and code not in seen and r['DEP']==dep(code) and r['LIBGEO'];seen.add(code)
   v=rent_row(r);scope_counts[r['TYPPRED']]+=1
   for bit,label in [(1,'local_n_lt_30'),(2,'r2_lt_05'),(4,'interval_wider_than_estimate')]:
    if v[7]&bit:caution_counts[label]+=1
   if i==0:rows[code]=[r['LIBGEO'],v]
   else:assert code in rows and rows[code][0]==r['LIBGEO'];rows[code].append(v)
  if keys is None:keys=seen
  else:assert keys==seen
  counts[typ]={'scope':dict(scope_counts),'caution':dict(caution_counts)}
 assert len(rows)>=34000 and all(len(x)==5 for x in rows.values())
 assert not any(c in rows for c in ('13055','75056','69123')) and all(c in rows for c in ['13205','75101','69381'])
 return pack(out,year,'cim-loyers',rows,{'dataset_id':meta['id'],'source':'https://www.data.gouv.fr/datasets/'+RENT_SLUG_PREFIX+year,'source_title':'Carte des loyers du ministère chargé du logement — ANIL','attribution':ATTRIBUTION,'license':'Licence Ouverte / Open Licence 2.0','source_files':pro,'guide_source':guide_proof,'period':'3e trimestre '+year,'geography':'1er janvier '+year,'types':['appartement','appartement 1–2 pièces','appartement 3 pièces ou plus','maison'],'reference_surfaces':[52,37,72,92] if qualified_year=='2025' and year=='2025' else None,'requires_documentation_qualification':qualified_year!=year or year!='2025','unit':'centimes d’euro par m² par mois, charges comprises','fields':['nom','appartement','appartement 1–2 pièces','appartement 3+ pièces','maison'],'value_fields':['loyer_centimes','intervalle_bas_centimes','intervalle_haut_centimes','maille_0_commune_1_regroupement_2_epci','observations_commune','observations_maille','r2_milliemes','prudence_bits_1_n_2_r2_4_intervalle'],'counts':counts})
if __name__=='__main__':
 mode=sys.argv[1];m=json.loads(Path(sys.argv[2]).read_text());source=Path(sys.argv[3]);out=Path(sys.argv[4])
 if mode=='abc':j=build_abc(m,source.read_bytes(),out)
 elif mode=='loyers':j=build_rent(m,{typ:(source/('loyer-'+typ+'.csv')).read_bytes() for typ in TYPES},out,qualified_year='2025',guide=(source/'loyer-guide.pdf').read_bytes())
 else:raise SystemExit('mode inconnu')
 print(json.dumps({k:v for k,v in j.items() if k!='parts'},ensure_ascii=False))
