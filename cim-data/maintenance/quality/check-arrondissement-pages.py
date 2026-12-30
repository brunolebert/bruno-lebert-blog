"""Validate indexable aggregate district pages against the one CIM Data reference."""
from pathlib import Path
from html.parser import HTMLParser
import json,xml.etree.ElementTree as ET,re
ROOT=Path(__file__).resolve().parents[2]; SITE=ROOT.parent; DOMAIN='https://conseil-immobilier-marseille.fr'; market=json.loads((ROOT/'MARCHES_DVF_2021_2026.json').read_text())
nav={x['code']:x for x in json.loads((ROOT/'runtime/territoires-navigation.json').read_text())['territoires']}
class Page(HTMLParser):
 def __init__(self):super().__init__();self.canonical=[];self.title=[];self.h1=[];self.meta=[];self.links=[];self.values=[];self.t=None;self.ld=[];self.inld=False;self.ldcur=''
 def handle_starttag(self,t,attrs):
  a=dict(attrs)
  if t in ['title','h1']:self.t=t
  if t=='link' and a.get('rel')=='canonical':self.canonical.append(a['href'])
  if t=='meta' and a.get('name')=='robots':self.meta.append(a['content'])
  if t=='a' and 'href' in a:self.links.append(a['href'])
  if t=='script' and a.get('type')=='application/ld+json':self.inld=True;self.ldcur=''
  if t=='div' and a.get('class')=='value':self.t='value'
 def handle_endtag(self,t):
  if t in ['title','h1'] or (t=='div' and self.t=='value'):self.t=None
  if t=='script' and self.inld:self.ld.extend(json.loads(self.ldcur));self.inld=False
 def handle_data(self,d):
  if self.inld:self.ldcur+=d
  if self.t=='title':self.title.append(d)
  if self.t=='h1':self.h1.append(d)
  if self.t=='value':self.values.append(d)
def parse(path):
 p=Page();p.feed(path.read_text());return p
def fmt(n):return f'{round(n):,}'.replace(',',' ')
def locs(path):return [n.text for n in ET.parse(path).iter() if n.tag.endswith('loc')]
expected=set();titles=set();headings=set()
for city,base,max_n,parent in [('paris',75100,20,'75056'),('lyon',69380,9,'69123')]:
 cityfile=ROOT/'marches'/f'{city}.html';citypage=parse(cityfile)
 for i in range(1,max_n+1):
  label='1er' if i==1 else f'{i}e';slug=f'{city}-{label}-arrondissement.html';code=str(base+i);path=ROOT/'marches'/slug;url=f'/cim-data/marches/{slug}';expected.add(DOMAIN+url)
  p=parse(path);a=market[code]['Appartement']['2026_S1'];h=market[code]['Maison']['2026_S1'];assert code in nav and a['n']>=30 and a['mediane'] is not None,code
  assert p.canonical==[DOMAIN+url] and p.meta==['index,follow'] and len(p.h1)==1 and len(p.title)==1,slug
  assert p.title[0] not in titles and p.h1[0] not in headings,slug;titles.add(p.title[0]);headings.add(p.h1[0]);assert p.values[0]==fmt(a['mediane'])+' €/m²',(slug,p.values,a)
  assert p.values[1]==(fmt(h['mediane'])+' €/m²' if h['n']>=30 and h['mediane'] is not None else 'Échantillon insuffisant'),(slug,p.values,h)
  assert f'/cim-data/explorateur.html?territoire={code}' in p.links and f'/cim-data/explorateur.html?territoire={code}' in citypage.links and url in citypage.links,slug
  assert f'/cim-data/marches/{city}.html' in p.links and '/cim-data/MARCHES_DVF_METHODE_20261230.json' in p.links,slug
  assert len(p.ld)==2 and p.ld[0]['url']==DOMAIN+url and p.ld[1]['itemListElement'][-1]['item']==DOMAIN+url,slug
  raw=path.read_text();assert fmt(a['n'])+' ventes retenues' in raw and 'janvier–juin 2026' in raw.lower() and 'prix réellement signés' in raw,slug
  assert 'id_mutation' not in raw and 'id_parcelle' not in raw,slug
assert len(expected)==29
for f in [ROOT/'sitemap-marches.xml',SITE/'sitemap.xml',SITE/'sitemap-gsc.xml']:
 urls=locs(f);assert len(urls)==len(set(urls)) and expected<=set(urls),str(f)
print('PASS 29 arrondissements : agrégats, canoniques, titres, liens directs, sources, JSON-LD et 3 sitemaps')
