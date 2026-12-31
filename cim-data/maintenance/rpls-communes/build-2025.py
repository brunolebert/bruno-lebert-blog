"""Published aggregate RPLS communal figures: no individual rows/addresses.
Primary SDES commune/arrondissement; only 3 separately published Insee parent-city totals.
Never add totals or infer a zero for missing communes.
"""
from pathlib import Path
import zipfile,io,openpyxl,csv,json,hashlib,collections,re,math,sys
if len(sys.argv)!=4:raise SystemExit('Usage: build-2025.py SDES_ZIP INSEE_ZIP OUT')
src,iris,out=map(Path,sys.argv[1:]);assert not out.exists();out.mkdir(parents=True)
def sha(p):return hashlib.file_digest(p.open('rb'),'sha256').hexdigest()
assert sha(src)=='5228df69be12461a687ef7a318d768845ea94c05ebb68580f311e2f2102cde87';assert sha(iris)=='0d054216ba27d61752ef5888a1fd1b4c6d56d627b616efe00fd9ffb191f2fdd2'
z=zipfile.ZipFile(src);w=openpyxl.load_workbook(io.BytesIO(z.read(z.namelist()[0])),read_only=True,data_only=True);s=w['COMMUNE'];header=list(next(s.iter_rows(min_row=6,max_row=6,max_col=11,values_only=True)));assert header[2]=='DEPCOM_ARM' and header[9:11]==['nb_ls','densite'];rows={};total=0;zero=0
for r in s.iter_rows(min_row=7,max_col=11,values_only=True):
 _,name,code,*_,n,density=r;assert isinstance(code,str) and re.fullmatch(r'(?:[0-9]{5}|2[AB][0-9]{3})',code) and code not in rows;assert isinstance(n,int) and n>=0 and isinstance(density,(int,float)) and math.isfinite(density) and 0<=density<=100;name=re.sub(r'\s+\((?:[0-9]{2,3}|2[AB])\)$','',name);rows[code]=[name,n,density,'sdes'];total+=n;zero+=n==0
assert len(rows)==16863 and total==5396259 and zero==23
parents={'13055':'Marseille','75056':'Paris','69123':'Lyon'};z=zipfile.ZipFile(iris)
for r in csv.DictReader(io.TextIOWrapper(z.open('data_RPLS2025_COM.csv'),encoding='utf-8-sig'),delimiter=';'):
 c=r['CodGeo'];
 if c in parents:assert c not in rows and r['Note']=='0' and r['nbLsPls'].isdigit();rows[c]=[parents[c],int(r['nbLsPls']),None,'insee']
assert set(parents)<=set(rows);assert len(rows)==16866
by_dep=collections.defaultdict(dict)
for c,r in sorted(rows.items()):by_dep[c[:3] if c.startswith(('97','98')) else c[:2]][c]=r
parts={}
for dep,rr in sorted(by_dep.items()):
 raw=json.dumps({'schema':'cim-rpls-commune-group-1','edition':'2025-01-01','rows':rr},ensure_ascii=False,separators=(',',':')).encode();(out/(dep+'.json')).write_bytes(raw);parts[dep]={'rows':len(rr),'sha256':hashlib.sha256(raw).hexdigest(),'bytes':len(raw)}
meta={'schema':'cim-rpls-commune-index-1','edition':'2025-01-01','sources':{'sdes':{'title':'SDES, Répertoire du parc locatif social','url':'https://www.statistiques.developpement-durable.gouv.fr/54-millions-de-logements-locatifs-sociaux-en-france-au-1er-janvier-2025','sha256':sha(src),'scope':'Commune ou arrondissement selon code publié. 16863 codes.'},'insee':{'title':'Insee, Répertoire du parc locatif social, communes avec IRIS','url':'https://www.insee.fr/fr/statistiques/9057420','sha256':sha(iris),'scope':'3 totaux communaux publiés, Paris, Marseille et Lyon. Différences de traitement possibles, aucun calcul par somme des arrondissements.'}},'fields':['nom','nombre publié','densité publiée pour 100 résidences (SDES uniquement)','source'],'codes':len(rows),'sdes_codes':16863,'sdes_total':total,'sdes_zero':zero,'parts':parts,'limitations':'Repères statistiques, 1er janvier 2025. Les valeurs des deux sources peuvent différer ; ne pas additionner ville et arrondissements. Les codes absents ne sont pas assimilés à zéro. Pas un inventaire de logements disponibles ni une qualification à l’adresse.'}
meta['sources']['sdes'].update({'download':'https://www.statistiques.developpement-durable.gouv.fr/media/8938/download?inline','bytes':21150091,'last_modified':'Tue, 20 Jan 2026 11:23:44 GMT','edition':'2025-01-01'});meta['sources']['insee'].update({'download':'https://www.insee.fr/fr/statistiques/fichier/9057420/RPLS_01-01-2025_Iris.zip','bytes':1524792,'publication':'2026-09-30','edition':'2025-01-01'})
(out/'index.json').write_text(json.dumps(meta,ensure_ascii=False,separators=(',',':')));print(json.dumps({'codes':len(rows),'departments':len(parts),'bytes':sum(x['bytes'] for x in parts.values())+(out/'index.json').stat().st_size,'examples':{c:rows[c] for c in ('13036','44043','13205','13055','75056','97411','05103')}},ensure_ascii=False))
