"""Validate the useful Bordeaux/Nantes district pages and direct map links for every sector."""
from pathlib import Path
from html.parser import HTMLParser
from urllib.parse import urlsplit,parse_qs
import json,xml.etree.ElementTree as ET,re,unicodedata
ROOT=Path(__file__).resolve().parents[2]; SITE=ROOT.parent; DOMAIN='https://conseil-immobilier-marseille.fr'; data=json.loads((ROOT/'quartiers-marches.json').read_text())['features']
def slug(name):return re.sub(r'[^a-z0-9]+','-',unicodedata.normalize('NFKD',name.casefold().replace('œ','oe').replace('æ','ae')).encode('ascii','ignore').decode()).strip('-')
def qualified(r):return r['n']>=30 and r['mediane'] is not None
def fmt(n):return f'{round(n):,}'.replace(',',' ')
class P(HTMLParser):
 def __init__(self):super().__init__();self.title=[];self.h1=[];self.can=[];self.links=[];self.meta=[];self.values=[];self.capture=None
 def handle_starttag(self,t,attrs):
  a=dict(attrs)
  if t in ['title','h1']:self.capture=t
  if t=='div' and a.get('class')=='value':self.capture='value'
  if t=='link' and a.get('rel')=='canonical':self.can.append(a['href'])
  if t=='meta' and a.get('name')=='robots':self.meta.append(a['content'])
  if t=='a' and 'href' in a:self.links.append(a['href'])
 def handle_endtag(self,t):
  if t in ['title','h1'] or (t=='div' and self.capture=='value'):self.capture=None
 def handle_data(self,d):
  if self.capture=='title':self.title.append(d)
  if self.capture=='h1':self.h1.append(d)
  if self.capture=='value':self.values.append(d)
def parse(path):
 p=P();p.feed(path.read_text());return p
def maplink(links,code,name):
 for l in links:
  u=urlsplit(l);q=parse_qs(u.query)
  if u.path=='/cim-data/explorateur.html' and q.get('territoire')==[code] and q.get('quartier')==[name]:return True
 return False
expected=set();withheld=[];titles=set();all_names=set()
for city,code in [('Bordeaux','33063'),('Nantes','44109')]:
 par=parse(ROOT/'marches'/f'{slug(city)}.html')
 for f in data:
  p=f['properties']
  if p['commune']!=city:continue
  name=p['nom'];assert p['code']==code and (code,name) not in all_names;all_names.add((code,name));assert maplink(par.links,code,name),(city,name,'map')
  namefile=f'{slug(city)}-quartier-{slug(name)}.html';url='/cim-data/marches/'+namefile;page=ROOT/'marches'/namefile
  qualifies=any(qualified(p['marches'][k][per]) for k in ['Appartement','Maison'] for per in ['2026_S1','2025'])
  if not qualifies:
   assert url not in par.links and not page.exists(),namefile;withheld.append(namefile);continue
  assert page.exists() and url in par.links,namefile;expected.add(DOMAIN+url);d=parse(page)
  assert d.can==[DOMAIN+url] and d.meta==['index,follow'] and len(d.title)==len(d.h1)==1 and d.title[0] not in titles,namefile;titles.add(d.title[0]);assert maplink(d.links,code,name),namefile
  for i,k in enumerate(['Appartement','Maison']):
   r=p['marches'][k]['2026_S1'];assert d.values[i]==(fmt(r['mediane'])+' €/m²' if qualified(r) else 'Échantillon insuffisant'),(namefile,k,d.values,r)
   assert fmt(r['n'])+' ventes retenues' in page.read_text(),(namefile,k)
  assert 'id_mutation' not in page.read_text() and 'id_parcelle' not in page.read_text()
assert len(all_names)==41 and len(expected)==36 and len(withheld)==5,(len(all_names),len(expected),len(withheld))
for f in [ROOT/'sitemap-marches.xml',SITE/'sitemap.xml',SITE/'sitemap-gsc.xml']:
 urls=[n.text for n in ET.parse(f).iter() if n.tag.endswith('loc')];assert len(urls)==len(set(urls)) and expected<=set(urls) and not any(DOMAIN+'/cim-data/marches/'+x in urls for x in withheld),str(f)
print('PASS 41 quartiers : raccourcis carte exacts, 36 pages agrégées utiles, 5 sans échantillon suffisant conservés uniquement en carte/table')
# Concise first reading; preserve the historical metric (body outside closed details,
# including exclusion of their summary labels) and separately report all visible text.
# Closed details can nest; a regex incorrectly leaks the tail of nested tables.
class FirstReading(HTMLParser):
 def __init__(self):
  super().__init__(convert_charrefs=True)
  self.details=[];self.body=[];self.visible=[]
 def handle_starttag(self,tag,attrs):
  if tag=='details':
   self.details.append({'open':'open' in dict(attrs),'has_summary':False,'in_summary':False})
  elif tag=='summary' and self.details:
   current=self.details[-1]
   if not current['has_summary']:
    current['has_summary']=True;current['in_summary']=True
 def handle_endtag(self,tag):
  if tag=='summary' and self.details:self.details[-1]['in_summary']=False
  elif tag=='details':
   assert self.details,'balise details fermée sans ouverture'
   self.details.pop()
 def handle_data(self,data):
  if all(d['open'] for d in self.details):self.body.append(data)
  if all(d['open'] or d['in_summary'] for d in self.details):self.visible.append(data)
def first_reading(main):
 p=FirstReading();p.feed(main);p.close()
 assert not p.details,'balises details non équilibrées'
 return ' '.join(p.body),' '.join(p.visible)
def within_first_reading_limit(main):
 return len(first_reading(main)[0].split())<340
# Targeted non-regression: visible over-limit cannot be hidden by nested details;
# a closed summary remains counted in the separately reported actual visible text.
assert first_reading('<p>Je vois</p><details><summary>Ouverture</summary>Texte caché</details>')==('Je vois','Je vois Ouverture')
assert first_reading('<details><summary>Extérieur</summary><details><summary>Intérieur</summary>Table secrète</details>Fin secrète</details><p>Visible</p>')==('Visible','Extérieur Visible')
assert first_reading('<details open><summary>Ouvert</summary>Contenu <details><summary>Imbriqué</summary>Caché</details></details>')==('Ouvert Contenu ','Ouvert Contenu  Imbriqué')
assert not within_first_reading_limit('<p>'+'mot '*340+'</p><details><details>ignoré</details></details>')
assert within_first_reading_limit('<p>'+'mot '*339+'</p><details><summary>Résumé</summary><details>'+'table '*400+'</details></details>')
assert not within_first_reading_limit('<details open>'+'mot '*340+'</details>')
assert len(first_reading('<details><summary>'+'mot '*340+'</summary></details>')[1].split())==340
try:
 first_reading('<details>non fermé')
except AssertionError:pass
else:raise AssertionError('details non équilibrés non détectés')
print('PASS analyse structurelle : 8 contrôles de visibilité, limites et détails imbriqués')
visible=[];all_visible=[];visible_alerts=[]
paths=list((ROOT/'marches').glob('*-arrondissement.html'))+list((ROOT/'marches').glob('*-quartier-*.html'))
assert len(paths)==65
for path in paths:
 raw=path.read_text();main=raw.split('<main class="wrap">',1)[1].split('</main>',1)[0];short,display=first_reading(main);n=len(short.split());shown=len(display.split());visible.append(n);all_visible.append(shown)
 assert n<340 and raw.index('class="cards"')<raw.index('class="actions"') and re.search(r'\b(je|Je|Regardons)\b',short),path.name
 if shown>=340:visible_alerts.append((path.name,shown))
print('PASS 65 premières lectures : réponse chiffrée avant action, approfondissements repliés, '+str(min(visible))+' à '+str(max(visible))+' mots de corps hors détails (critère historique <340)')
print('MESURE DISTINCTE avec libellés de volets visibles : '+str(min(all_visible))+' à '+str(max(all_visible))+' mots visibles')
if visible_alerts:
 print('ALERTE éditoriale : '+str(len(visible_alerts))+' pages ont au moins 340 mots réellement visibles, libellés compris (pas une certification de concision intégrale)')
 for name,n in sorted(visible_alerts): print('ALERTE',name,n)
# All other charted quarters must be accessible directly from their city and arrondissement tables.
all_map=set();instances=0
for city,base,num in [('Marseille',None,None),('Paris',75100,20),('Lyon',69380,9)]:
 parent=parse(ROOT/'marches'/f'{slug(city)}.html')
 features=[]
 for filename in ['quartiers-marches.json','quartiers-paris-marches.json','quartiers-lyon-marches.json']:
  features.extend(x['properties'] for x in json.loads((ROOT/filename).read_text())['features'] if x['properties']['commune']==city)
 for p in features:
  code,name=p['code'],p['nom'];assert maplink(parent.links,code,name),(city,code,name,'city link');assert (city,code,name) not in all_map;all_map.add((city,code,name));instances+=1
  if base:
   n=int(code)-base;assert 1<=n<=num
   label='1er' if n==1 else f'{n}e'
   arr=parse(ROOT/'marches'/f'{slug(city)}-{label}-arrondissement.html')
   assert maplink(arr.links,code,name),(city,code,name,'arrondissement link');instances+=1
assert len(all_map)==227 and instances==343,(len(all_map),instances)
print('PASS 227 quartiers Marseille/Paris/Lyon, 343 raccourcis directs ville/arrondissement, sans nouvelle URL indexable')
