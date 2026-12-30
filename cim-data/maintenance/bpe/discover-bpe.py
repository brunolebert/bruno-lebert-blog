"""Read official Insee BPE publication metadata, without downloading personal source rows."""
from html.parser import HTMLParser
from urllib.parse import urljoin,urlsplit
import urllib.request,re,json,unicodedata,sys
from pathlib import Path
SOURCE='https://www.insee.fr/fr/statistiques/8217525';MONTHS={'janvier':1,'fevrier':2,'mars':3,'avril':4,'mai':5,'juin':6,'juillet':7,'aout':8,'septembre':9,'octobre':10,'novembre':11,'decembre':12}
def normalize(s):return ''.join(c for c in unicodedata.normalize('NFKD',s.casefold()) if not unicodedata.combining(c))
class P(HTMLParser):
 def __init__(self):super().__init__(convert_charrefs=True);self.links=[];self.words=[];self.heading=[];self.h=False;self.skip=0
 def handle_starttag(self,t,a):
  a=dict(a)
  if t in ['script','style']:self.skip+=1
  if t=='h1':self.h=True
  if t=='a' and 'href' in a:self.links.append(urljoin(SOURCE,a['href']))
 def handle_endtag(self,t):
  if t=='h1':self.h=False
  if t in ['script','style']:self.skip=max(0,self.skip-1)
 def handle_data(self,d):
  if not self.skip:self.words.append(d)
  if self.h:self.heading.append(d)
def allowed(url):
 p=urlsplit(url);return p.scheme=='https' and p.hostname=='www.insee.fr' and p.username is None and p.password is None

def parse(html):
 p=P();p.feed(html);h=' '.join(p.heading);y=re.search(r'\ben (20\d{2})\b',h);assert y,('millésime non reconnu',h[:100]);year=int(y.group(1));t=normalize(' '.join(p.words));t=re.sub(r'\s+',' ',t);releases=re.findall(r'fichier detail\s*[-–—]\s*([a-z]+)\s+(20\d{2})',t);releases=set((int(y),MONTHS[m]) for m,y in releases if m in MONTHS);assert len(releases)==1,('diffusion ambiguë',releases);release=next(iter(releases));assert release[0]>=year and release[0]<=year+2,('date diffusion incohérente',release,year)
 code=str(year)[-2:];choose=lambda suffix:sorted(set(u for u in p.links if allowed(u) and urlsplit(u).path.endswith(suffix)))
 parquet=choose('BPE'+code+'.parquet');types=choose('BPE'+code+'_table_passage.csv');assert len(parquet)==len(types)==1,('sources ambiguës',parquet,types)
 return {'annual_millesime':year,'release':f'{release[0]}-{release[1]:02d}','edition':f'{year}-{release[1]:02d}-{release[0]}','source':SOURCE,'parquet':parquet[0],'types':types[0]}
def fetch():
 req=urllib.request.Request(SOURCE,headers={'User-Agent':'CIM Data (public source monitoring)'})
 with urllib.request.urlopen(req,timeout=25) as r:
  assert allowed(r.geturl()),'source redirection unexpected';raw=r.read(3_000_001);assert len(raw)<=3_000_000
 return parse(raw.decode('utf-8'))
if __name__=='__main__':
 m=parse(Path(sys.argv[1]).read_text()) if len(sys.argv)>1 else fetch();print(json.dumps(m,ensure_ascii=False))
