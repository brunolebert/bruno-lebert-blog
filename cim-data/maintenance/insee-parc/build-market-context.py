"""Inject compact Insee aggregate context only into existing CIM Data market pages.
Never write to original pages; preserve every byte outside explicit delimiters.
"""
from pathlib import Path
import argparse,html,re,json,gzip,hashlib
from decimal import Decimal,ROUND_HALF_UP
START='<!-- CIM-INSEE-PARC START -->';END='<!-- CIM-INSEE-PARC END -->'
BLOCK=re.compile(re.escape(START)+r'.*?'+re.escape(END),re.S)
def num(x):return 'Non renseigné' if x is None else format(int(x.quantize(Decimal(1),rounding=ROUND_HALF_UP)),',').replace(',','\u202f')
def percentage(x,y):return None if x is None or y is None or y<=0 else 100*x/y
def pct(x):
 return 'Non renseigné' if x is None else str(x.quantize(Decimal('.1'),rounding=ROUND_HALF_UP)).replace('.',',')+' %'
def delta(x,y):return None if x is None or y is None or y<=0 else 100*(x-y)/y
def change(x):
 if x is None:return 'non renseignée'
 return ('+' if x>0 else '')+pct(x)
def load(root):
 i=json.loads((root/'index.json').read_text());data={}
 for k,p in i['parts'].items():
  b=(root/(k+'.json.gz')).read_bytes();assert hashlib.sha256(b).hexdigest()==p['sha256']
  for c,v in json.loads(gzip.decompress(b))['rows'].items():
   assert c not in data
   data[c]=[v[0],v[1]]+[None if n is None else Decimal(n)/i['scale'] for n in v[2:]]
 assert len(data)==i['rows'];return i,data
def src(i):
 mod=i['source_file_modified'][:10].split('-');return f'<p class="small">Source : <a href="{html.escape(i["source"])}">Insee, séries historiques du recensement</a>, RP {i["year"]}, fichier du {mod[2]}/{mod[1]}/{mod[0]}, Licence Ouverte 2.0. Les effectifs sont arrondis à l’ affichage ; un logement vacant recensé n’est pas nécessairement proposé à la vente ou à la location.</p>'.replace('l’ affichage','l’affichage')
def simple(code,i,r):
 name,kind,pop,total,main,sec,vac,pop0,total0,main0,sec0,vac0,surf=r
 shares=[percentage(v,total) for v in [main,sec,vac]]
 # Unique, relevant sentence selected from the observed composition.
 if shares[1] is not None and shares[1]>=20:focus=f'{pct(shares[1])} de résidences secondaires et logements occasionnels'
 elif shares[2] is not None and shares[2]>=10:focus=f'{pct(shares[2])} de logements vacants recensés'
 else:focus=f'{pct(shares[0])} de résidences principales'
 scope='Cet arrondissement' if kind=='ARM' else 'La commune'
 headline=f'{scope} comptait {num(total)} logements en {i["year"]}, dont {focus}.'
 subtitle=f'Population recensée : {num(pop)} habitants. Évolution depuis {i["previous"]} : {change(delta(pop,pop0))} pour la population et {change(delta(total,total0))} pour le parc de logements.'
 return START+f'<section class="panel" id="parc-logements" data-insee-code="{code}" data-insee-edition="{i["year"]}"><h2>Le parc de logements en {i["year"]}</h2><p>{headline}</p><details><summary>Population, composition du parc et évolution depuis {i["previous"]}</summary><p>{subtitle}</p><ul><li>{num(main)} résidences principales ({pct(shares[0])})</li><li>{num(sec)} résidences secondaires et logements occasionnels ({pct(shares[1])})</li><li>{num(vac)} logements vacants ({pct(shares[2])})</li></ul><p class="small">La composition du parc aide à comprendre un territoire, mais ne mesure pas à elle seule la demande immobilière ni la valeur d’un bien. La comparaison de population doit tenir compte de l’évolution de la méthode de recensement.</p>{src(i)}</details></section>'+END
def alpilles(i,data,codes):
 rows=[]
 for c in codes:
  name,kind,pop,total,main,sec,vac,*_=data[c]
  rows.append(f'<tr data-insee-code="{c}"><th scope="row">{html.escape(name)}</th><td>{num(pop)}</td><td>{num(total)}</td><td>{pct(percentage(main,total))}</td><td>{pct(percentage(sec,total))}</td><td>{pct(percentage(vac,total))}</td></tr>')
 return START+f'<section class="panel" id="parc-logements" data-insee-edition="{i["year"]}"><h2>La composition du parc de logements dans les Alpilles</h2><details><summary>Comparer la population et le parc dans les 16 communes</summary><div class="table-scroll"><table class="table"><thead><tr><th>Commune</th><th>Habitants</th><th>Logements</th><th>Principales</th><th>Secondaires / occasionnels</th><th>Vacants</th></tr></thead><tbody>{"".join(rows)}</tbody></table></div>{src(i)}</details></section>'+END
def run(srcdir,dest,root):
 i,data=load(root);dest.mkdir(exist_ok=True,parents=True);proof={}
 for p in sorted(srcdir.glob('*.html')):
  original=p.read_text();s=BLOCK.sub('',original);assert s.count(START)==0 and s.count(END)==0
  if p.stem=='alpilles':
   table=re.search(r'<table[^>]*data-period="2025"[^>]*>.*?</table>',s,re.S);assert table
   codes=list(dict.fromkeys(re.findall(r'\?territoire=(\d{5})',table[0])));assert len(codes)==16
   block=alpilles(i,data,codes);anchor='<section class="panel"><h2>Vous avez une adresse dans la région ?</h2>'
  else:
   codes=re.findall(r'\?territoire=((?:[0-9]{5}|2[AB][0-9]{3}))',s);assert codes;code=codes[0];assert code in data,(p.name,code);block=simple(code,i,data[code])
   anchors=[x for x in ['<section class="panel"><h2>Une adresse précise ?</h2>','<section class="panel"><h2>Vous avez une adresse précise ?</h2>'] if x in s]
   assert len(anchors)==1,(p.name,anchors)
   anchor=anchors[0]
  assert s.count(anchor)==1
  new=s.replace(anchor,block+anchor);assert BLOCK.sub('',new)==s
  assert re.findall(r'<h1>.*?</h1>',s)==re.findall(r'<h1>.*?</h1>',new)
  assert re.findall(r'<link rel="canonical"[^>]*>',s)==re.findall(r'<link rel="canonical"[^>]*>',new)
  (dest/p.name).write_text(new)
  proof[p.name]={'code':codes[0] if p.stem!='alpilles' else '16 communes','source_sha256':hashlib.sha256(s.encode()).hexdigest(),'candidate_sha256':hashlib.sha256(new.encode()).hexdigest(),'inversion_exacte':True,'delta':len(block.encode())}
 assert len(proof)==62
 (dest.parent/'proof.json').write_text(json.dumps({'pages':len(proof),'pages_statiques':61,'table_alpilles':16,'source_data_sha':i['source_sha256'],'proof':proof},indent=2,ensure_ascii=False))
 print('PASS 62 pages : inversion exacte, H1/canonical, territoire, sources et aucun changement des autres éléments')
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('source',type=Path);p.add_argument('dest',type=Path);p.add_argument('data',type=Path);a=p.parse_args();run(a.source,a.dest,a.data)
