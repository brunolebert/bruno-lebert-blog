"""Independent check of the regional page against the full public aggregate source."""
from pathlib import Path
from html.parser import HTMLParser
from urllib.parse import urlparse,parse_qs
import json,sys,xml.etree.ElementTree as ET
root=Path(sys.argv[1]) if len(sys.argv)>1 else Path('cim-data');market=json.loads((root/'MARCHES_DVF_2021_2026.json').read_text());codes={'13006','13011','13027','13035','13036','13038','13045','13052','13058','13064','13065','13067','13068','13076','13094','13100'}
class P(HTMLParser):
 def __init__(self):super().__init__(convert_charrefs=True);self.tables={};self.period=None;self.row=None;self.cell=None;self.links=[];self.rowlink=None;self.canonical=None;self.robots=None
 def handle_starttag(self,t,a):
  attrs=dict(a)
  if t=='table' and 'data-period' in attrs:self.period=attrs['data-period'];self.tables[self.period]=[]
  if t=='tr' and self.period:self.row=[];self.rowlink=None
  if t in ('th','td') and self.row is not None:self.cell=''
  if t=='a' and attrs.get('href'):
   self.links.append(attrs['href']);
   if self.row is not None:self.rowlink=attrs['href']
  if t=='link' and attrs.get('rel')=='canonical':self.canonical=attrs.get('href')
  if t=='meta' and attrs.get('name')=='robots':self.robots=attrs.get('content')
 def handle_data(self,d):
  if self.cell is not None:self.cell+=d
 def handle_endtag(self,t):
  if t in ('th','td') and self.row is not None and self.cell is not None:self.row.append(self.cell.strip());self.cell=None
  if t=='tr' and self.row is not None:
   if self.rowlink:self.tables[self.period].append((self.rowlink,self.row))
   self.row=None;self.rowlink=None
  if t=='table':self.period=None
p=P();p.feed((root/'marches/alpilles.html').read_text());assert set(p.tables)=={'2025','2026_S1','5 ans'};assert p.canonical=='https://conseil-immobilier-marseille.fr/cim-data/marches/alpilles.html';assert p.robots=='index,follow';
def compact(s):return ''.join(s.split())
checks=0
for period,rows in p.tables.items():
 assert len(rows)==16;seen=set()
 for href,row in rows:
  assert urlparse(href).path=='/cim-data/explorateur.html';code=parse_qs(urlparse(href).query)['territoire'][0];assert code in codes and code not in seen;seen.add(code);assert len(row)==5
  for kind,idx in [('Maison',1),('Appartement',3)]:
   actual=market[code][kind][period];expected=str(round(actual['mediane']))+'€/m²' if actual['n']>=30 and actual['mediane'] is not None else '—';assert compact(row[idx])==expected,(code,period,kind,row,actual);assert compact(row[idx+1])==str(actual['n']);checks+=2
 assert seen==codes
assert '/cim-data/marches/alpilles.html' in (root/'index.html').read_text();urls=[x.text for x in ET.parse(root/'sitemap-marches.xml').getroot().findall('.//{*}loc')];assert len(urls)==len(set(urls)) and urls.count(p.canonical)==1
for code in codes:assert not any(f'parcelle={code}' in a for a in p.links)
print(f'PASS Alpilles : 16 communes × 3 périodes × 2 types, {checks} cellules DVF exactes, 48 liens carte, aucune adresse ou transaction individuelle.')
