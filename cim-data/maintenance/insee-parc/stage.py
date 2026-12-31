"""Detect catalog editions; stage a bounded new aggregate dataset, never publish."""
import argparse,hashlib,json,os,re,tempfile,urllib.request,urllib.parse
from datetime import date
from pathlib import Path
from build import build
CAT='https://api.insee.fr/melodi/catalog/DS_RP_SERIE_HISTORIQUE'
COG='https://geo.api.gouv.fr/communes?fields=nom,code'
MAX=30_000_000
def canonical(x):return json.dumps(x,ensure_ascii=False,sort_keys=True,separators=(',',':')).encode()
def projection(c):
 if c.get('identifier')!='DS_RP_SERIE_HISTORIQUE' or c.get('creator')!='Insee' or c.get('publisher',{}).get('id')!='INSEE' or c.get('status',{}).get('id')!='publie':raise ValueError('Identité du catalogue non conforme')
 if not any(x.get('content')=='Public' and x.get('lang')=='fr' for x in c.get('accessRights',[])):raise ValueError('Accès non public')
 year=int(c['temporal']['endPeriod'][:4]);geo=c['spatialTemporal'][:10];date.fromisoformat(geo)
 if year<2023 or year>date.today().year or int(geo[:4])<year:raise ValueError('Millésime/géographie non conforme')
 key=f'DS_RP_SERIE_HISTORIQUE_{year}_CSV_FR'
 products=[p for p in c.get('product',[]) if p.get('id')==key and p.get('language')=='FR']
 if len(products)!=1:raise ValueError('Fichier CSV français non unique')
 p=products[0];url=f'https://api.insee.fr/melodi/file/DS_RP_SERIE_HISTORIQUE/{key}'
 if p.get('accessURL')!=url or p.get('format')!='CSV' or p.get('packageFormat')!='application/zip' or not isinstance(p.get('byteSize'),int) or not 1<=p['byteSize']<=MAX:raise ValueError('Fichier ou taille source non conformes')
 date.fromisoformat(p['modified'][:10]);date.fromisoformat(c['modified'][:10])
 pages={u['content'].split('?')[0] for r in c.get('relations',[]) for u in r.get('url',[]) if re.fullmatch(r'https://www\.insee\.fr/fr/statistiques/\d+(?:\?.*)?',u.get('content',''))}
 if len(pages)!=1:raise ValueError('Page officielle source ambiguë')
 return {'year':year,'geography':geo,'source_page':pages.pop(),'catalog_uuid':c['uuid'],'catalog_modified':c['modified'],'product':{k:p[k] for k in ['id','accessURL','byteSize','modified','format','packageFormat']}}
def installed(i):
 return {'year':i['year'],'geography':i['geography'],'source_page':i['source'],'catalog_uuid':i['catalog_uuid'],'catalog_modified':i['catalog_modified'],'product':i['catalog_product']}
def fingerprint(x):return hashlib.sha256(canonical(x)).hexdigest()[:24]
def fetch(url,max_bytes,allowed):
 req=urllib.request.Request(url,headers={'User-Agent':'CIM-Data-Quality/1.0'})
 with urllib.request.urlopen(req,timeout=60) as r:
  u=urllib.parse.urlparse(r.url)
  if u.scheme!='https' or u.hostname not in allowed:raise ValueError('Redirection source non autorisée')
  length=r.headers.get('Content-Length')
  if length is not None and int(length)>max_bytes:raise ValueError('Taille annoncée excessive')
  b=r.read(max_bytes+1)
  if len(b)>max_bytes:raise ValueError('Taille reçue excessive')
  return b
def catalog():return json.loads(fetch(CAT,1_000_000,{'api.insee.fr'}))
def run(root,output=None,check=False):
 i=json.loads((root/'insee-parc/index.json').read_text());meta=catalog();p=projection(meta);f=fingerprint(p);changed=p!=installed(i)
 print(json.dumps({'changed':changed,'fingerprint':f,'year':p['year'],'geography':p['geography']},ensure_ascii=False))
 if check:
  out=os.environ.get('GITHUB_OUTPUT')
  if out:
   with open(out,'a') as q:q.write(f'changed={str(changed).lower()}\nfingerprint={f}\n')
  return
 if not changed:raise ValueError('Aucune nouvelle édition')
 if f!=os.environ.get('CIM_INSEE_PARC_FINGERPRINT'):raise ValueError('Édition changée depuis contrôle')
 if output is None or output.resolve()==root.resolve() or root.resolve() in output.resolve().parents:raise ValueError('Sortie doit être isolée')
 output.mkdir(parents=True,exist_ok=True)
 with tempfile.TemporaryDirectory() as tmp:
  z=Path(tmp)/'source.zip';b=fetch(p['product']['accessURL'],MAX,{'api.insee.fr'})
  if len(b)!=p['product']['byteSize']:raise ValueError('Taille réelle différente du catalogue')
  z.write_bytes(b);cog=Path(tmp)/'cog.json';cog.write_bytes(fetch(COG,6_000_000,{'geo.api.gouv.fr'}))
  if projection(catalog())!=p:raise ValueError('Métadonnées modifiées pendant téléchargement')
  y=p['year'];previous=y-6
  # The source must have those two comparable years; a new structure stops safely.
  r=build(z,cog,output/'insee-parc',year=y,previous=previous,edition=p['product']['modified'][:10],catalog=meta,source_page=p['source_page'],source_file=p['product']['accessURL'],geography=p['geography'])
  if r['excluded_observations']:raise ValueError('Périmètre administratif non réconcilié')
  (output/'insee-parc/README.txt').write_text(f"Source : Insee – séries historiques, RP {y}, géographie {p['geography']}, source fichier {p['product']['modified'][:10]}. Licence Ouverte 2.0. {p['source_page']}\nStatistiques agrégées uniquement, comparaison {previous}–{y}, valeur manquante distincte de zéro, effectifs à cinq décimales arrondis seulement à l'affichage. Candidat à qualifier avant publication.\n",encoding='utf-8')

  if projection(catalog())!=p:raise ValueError('Métadonnées modifiées durant préparation')
  (output/'INSEE_PARC_REFRESH_MANIFEST.json').write_bytes(canonical({'candidate_only':True,'fingerprint':f,'product':p,'source_sha256':r['source_sha256'],'rows':r['rows'],'previous':previous,'check':'qualification indépendante encore requise'}))
if __name__=='__main__':
 a=argparse.ArgumentParser();a.add_argument('--check',action='store_true');a.add_argument('root',type=Path);a.add_argument('output',type=Path,nargs='?');x=a.parse_args();run(x.root,x.output,x.check)
