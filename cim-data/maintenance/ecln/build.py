"""Extract five complete quarterly departmental ECLN editions from the official CSV.
No personal, address-level, or program-level data. Published secrets remain masked.
Usage: build.py CSV DIDO_METADATA OUTPUT_JSON
"""
from pathlib import Path
import csv,io,re,json,hashlib,sys,datetime
RID='95e4190c-4d70-403f-9537-5b71fd005b1c'
FIELDS=['TRIMESTRE','DEP_CODE','DEP_LIBELLE','TYPE_LGT','MEV','RESA','ANNUL','STOCK','DELAI_ECOUL','PRIX_M2','PRIX_MOY_IND']
TYPES={'Tous logements':'all','Collectif':'collectif','Individuel':'individuel'}
CODES={f'{n:02d}' for n in range(1,96) if n!=20}|{'2A','2B'}
def num(s,price=False):
 if s=='secret':assert price;return 'secret'
 if s=='':return None
 assert re.fullmatch(r'\d+',s),('valeur non entière',s)
 n=int(s);assert 0<=n<=100_000_000
 return n if (not price or n>0) else None
def period_end(s):
 d=datetime.date.fromisoformat(s);assert d.month in (3,6,9,12) and (d+datetime.timedelta(days=1)).day==1
 return f'{d.year}-T{d.month//3}'
def build(raw,meta):
 assert meta['rid']==RID and meta['legal_notice']=='SDES' and re.fullmatch(r'20\d{2}-\d{2}',meta['millesime'])
 latest=period_end(meta['temporal_coverage']['end'])
 y,q=int(latest[:4]),int(latest[-1]);periods=[]
 for offset in range(5):
  k=y*4+q-1-offset;periods.append(f'{k//4}-T{k%4+1}')
 reader=csv.DictReader(io.StringIO(raw.decode('utf-8-sig')),delimiter=';');assert reader.fieldnames==FIELDS
 deps={};seen=set()
 for r in reader:
  assert r['TYPE_LGT'] in TYPES and re.fullmatch(r'20\d{2}-T[1-4]',r['TRIMESTRE'])
  code=r['DEP_CODE'];assert code in CODES
  if r['TRIMESTRE'] not in periods:continue
  name=r['DEP_LIBELLE'];typ=TYPES[r['TYPE_LGT']];key=(code,r['TRIMESTRE'],typ);assert key not in seen;seen.add(key)
  d=deps.setdefault(code,{'name':name,'periods':{}});assert d['name']==name
  count=[num(r[k]) for k in ('MEV','RESA','ANNUL','STOCK')];assert all(x is not None for x in count)
  price=[num(r[k],price=True) for k in ('PRIX_M2','PRIX_MOY_IND')]
  # Keep official values, but 0 in a price field without a reservation means no price, not zero euros.
  if count[1]==0:assert price[0] in (None,'secret') and price[1] in (None,'secret')
  d['periods'].setdefault(r['TRIMESTRE'],{})[typ]=count+price
 assert set(deps)==CODES and len(seen)==len(CODES)*len(periods)*len(TYPES),(len(seen),len(CODES))
 for d in deps.values():
  assert set(d['periods'])==set(periods) and all(set(x)==set(TYPES.values()) for x in d['periods'].values())
 return {'schema':'cim-ecln-departement-1','edition':meta['millesime'],'latest':latest,'periods':periods,'department_count':len(deps),'source':'https://www.data.gouv.fr/datasets/donnees-departementales-sur-la-commercialisation-des-logements-neufs','source_file':'https://data.statistiques.developpement-durable.gouv.fr/dido/api/v1/datafiles/'+RID+'/csv?millesime='+meta['millesime'],'source_sha256':hashlib.sha256(raw).hexdigest(),'source_published':meta['published'],'source_last_modified':meta['last_modified'],'license':'Licence Ouverte / Open Licence 2.0','source_title':'SDES, enquête ECLN — ventes aux particuliers, données trimestrielles brutes par département','fields':['mises_en_vente','reservations','annulations','encours','prix_moyen_ttc_m2','prix_individuel_moyen_ttc'],'departements':{k:deps[k] for k in sorted(deps)}}
if __name__=='__main__':
 raw=Path(sys.argv[1]).read_bytes();meta=json.loads(Path(sys.argv[2]).read_text());result=build(raw,meta);Path(sys.argv[3]).write_text(json.dumps(result,ensure_ascii=False,separators=(',',':')));print(result['latest'],result['department_count'],len(result['periods']),result['source_sha256'])
