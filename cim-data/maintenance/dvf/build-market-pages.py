from pathlib import Path
import json,html,re,unicodedata,collections
import sys
from urllib.parse import quote
if len(sys.argv)!=3:raise SystemExit('Usage: python build-market-pages.py CIM_DATA_DIR OUTPUT_CIM_DATA_DIR')
dvf=Path(sys.argv[1]).resolve();dst=Path(sys.argv[2]).resolve();(dst/'marches').mkdir(parents=True,exist_ok=True)
reg=json.load(open(dvf/'runtime/cadastre-catalogue.v1.json'))['units']
market=json.load(open(dvf/'MARCHES_DVF_2021_2026.json'))
nav={x['code']:x for x in json.load(open(dvf/'runtime/territoires-navigation.json'))['territoires']}
quarters=collections.defaultdict(list)
for filename in ['quartiers-marches.json','quartiers-paris-marches.json','quartiers-lyon-marches.json']:
 for f in json.load(open(dvf/filename))['features']:
  quarters[f['properties']['commune']].append(f['properties'])
top=[('75056','Paris','paris'),('13055','Marseille','marseille'),('69123','Lyon','lyon'),('31555','Toulouse','toulouse'),('06088','Nice','nice'),('44109','Nantes','nantes'),('34172','Montpellier','montpellier'),('67482','Strasbourg','strasbourg'),('33063','Bordeaux','bordeaux'),('59350','Lille','lille'),('35238','Rennes','rennes'),('51454','Reims','reims'),('83137','Toulon','toulon'),('42218','Saint-Étienne','saint-etienne'),('76351','Le Havre','le-havre'),('49007','Angers','angers'),('38185','Grenoble','grenoble'),('21231','Dijon','dijon'),('97411','Saint-Denis (La Réunion)','saint-denis-la-reunion'),('69266','Villeurbanne','villeurbanne')]
tour=[('06029','Cannes','cannes'),('06004','Antibes','antibes'),('83119','Saint-Tropez','saint-tropez'),('44131','Pornic','pornic'),('44055','La Baule-Escoublac','la-baule'),('33009','Arcachon','arcachon'),('64122','Biarritz','biarritz'),('14220','Deauville','deauville'),('74056','Chamonix-Mont-Blanc','chamonix'),('74173','Megève','megeve'),('73227','Courchevel','courchevel'),('73304','Val-d’Isère','val-d-isere')]
domain='https://conseil-immobilier-marseille.fr'
def loc(n):return 'au Havre' if n=='Le Havre' else 'à '+n
def esc(v):return html.escape(str(v),quote=True)
def fmt(n):return f'{round(n):,}'.replace(',',' ') if n is not None else '—'
def price(n):return fmt(n)+' €/m²' if n is not None else 'Échantillon insuffisant'
def q(v):return v and v['n']>=30 and v['mediane'] is not None
def deeplink(code):return f'/cim-data/explorateur.html?territoire={code}'
parent={'75056':lambda c:re.fullmatch(r'751(?:0[1-9]|1\d|20)',c),'13055':lambda c:re.fullmatch(r'132(?:0[1-9]|1[0-6])',c),'69123':lambda c:re.fullmatch(r'6938[1-9]',c)}
def cadcount(code):return sum(r['rows'] for c,r in reg.items() if (parent[code](c) if code in parent else c==code))
def quarter_slug(name):return re.sub(r'[^a-z0-9]+','-',unicodedata.normalize('NFKD',name.casefold().replace('œ','oe').replace('æ','ae')).encode('ascii','ignore').decode()).strip('-')
def quarter_qualified(p):return any(q(p['marches'][k][period]) for k in ('Appartement','Maison') for period in ('2026_S1','2025'))
def quarter_name(p):return quarter_slug(p['commune'])+'-quartier-'+quarter_slug(p['nom'])+'.html'
def quarter_url(p):return '/cim-data/marches/'+quarter_name(p)
def quarter_map(p):return deeplink(p['code'])+'&amp;quartier='+quote(p['nom'],safe='')

def header():return '<header class="bar"><div class="wrap"><a class="brand" href="/cim-data/"><img src="/cim-data/assets/logo-bruno-lebert.png" alt="" width="37" height="37">CIM Data</a><nav class="nav" aria-label="Navigation principale"><a href="/">Conseils immobiliers</a><a href="/cim-data/">Les marchés</a><a href="/cim-data/explorateur.html">La carte ↗</a></nav></div></header>'
def footer():return '<footer class="foot"><div class="wrap"><span>CIM Data · Bruno Lebert · Conseil immobilier Marseille</span><a href="/">Retour au BLOG</a><a href="/cim-data/explorateur.html">Explorer la carte</a></div></footer>'
def page(title,desc,url,body,crumb,home=False,modified='2026-12-30'):
 data={'@context':'https://schema.org','@type':'WebPage','name':title,'description':desc,'url':domain+url,'inLanguage':'fr-FR','dateModified':modified,'isPartOf':{'@type':'WebSite','name':'Conseil immobilier Marseille','url':domain+'/'},'about':{'@type':'Thing','name':'Transactions immobilières DVF'}}
 breadcrumb={'@context':'https://schema.org','@type':'BreadcrumbList','itemListElement':[{'@type':'ListItem','position':i+1,'name':n,'item':domain+p} for i,(n,p) in enumerate(crumb)]}
 ld=json.dumps([data,breadcrumb],ensure_ascii=False,separators=(',',':')).replace('<','\\u003c')
 return f'<!doctype html>\n<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>{esc(title)}</title><meta name="description" content="{esc(desc)}"><meta name="robots" content="index,follow"><link rel="canonical" href="{domain+url}"><link rel="stylesheet" href="/cim-data/marches/marches.css"><script type="application/ld+json">{ld}</script></head><body>{header()}<main class="wrap">{body}</main>{footer()}</body></html>'
def source():
 return '<details><summary>Sources et méthode de calcul</summary><p>Traitement CIM Data des <a href="https://www.data.gouv.fr/datasets/demandes-de-valeurs-foncieres-geolocalisees">DVF géolocalisées</a>, livraison d’octobre 2026. Mutations de vente, VEFA et adjudication avec une seule signature de local hors dépendances. Les prix au m² sont arrondis ; aucun prix n’est publié pour un groupe de moins de 30 ventes. La valeur d’un logement dépend aussi de ses caractéristiques propres.</p><p><a href="/cim-data/MARCHES_DVF_METHODE_20261230.json">Documentation des traitements et contrôles</a> · <a href="https://www.data.gouv.fr/datasets/statistiques-dvf">Statistiques officielles de référence</a>.</p></details>'
def tile(item):
 code,name,slug=item;r=market.get(code,{}).get('Appartement',{}).get('2026_S1')
 v=price(r['mediane']) if q(r) else ('DVF non diffusées' if code=='67482' else 'Données insuffisantes')
 return f'<a class="tile" href="/cim-data/marches/{slug}.html"><strong>{esc(name)}</strong><span>{esc(v)} · appartements</span></a>'
def metric_card(code,kind):
 r=market[code][kind]['2026_S1'];p=market[code][kind]['2025_S1'];five=market[code][kind]['5 ans']
 v=price(r['mediane'])
 if q(r):
  evol=f'<span>Sur un an : <strong>{(r["mediane"]/p["mediane"]-1)*100:+.1f} %</strong></span>'.replace('.',',') if q(p) else ''
  metrics=f'<span>Moyenne : <strong>{price(r["moyenne"])}</strong></span>{evol}'
 else:
  metrics=f'<span>Repère sur 5 ans : <strong>{price(five["mediane"])}</strong> · {fmt(five["n"])} ventes</span>' if q(five) else ''
 return f'<article class="card"><h2>{kind}s</h2><div class="value">{v}</div><div class="caption">{fmt(r["n"])} ventes retenues · médiane</div><div class="metric">{metrics}</div></article>'
def history(code):
 rows=''
 for period,label in [('2022','2022'),('2023','2023'),('2024','2024'),('2025','2025'),('2025_S1','Janv.–juin 2025'),('2026_S1','Janv.–juin 2026'),('5 ans','Juil. 2021 – juin 2026')]:
  vals=[]
  for k in ['Appartement','Maison']:
   r=market[code][k][period];vals.extend([price(r['mediane']) if q(r) else '—',fmt(r['n'])])
  rows+='<tr><th scope="row">'+label+'</th>'+''.join('<td>'+esc(x)+'</td>' for x in vals)+'</tr>'
 return '<section class="panel"><h2>Comment les prix ont-ils évolué ?</h2><p>Comparez les mêmes périodes et les mêmes types de biens.</p><details><summary>Afficher l’historique des ventes et prix médians</summary><div class="table-scroll"><table class="table"><thead><tr><th scope="col">Période</th><th scope="col">Appartements €/m²</th><th scope="col">Ventes</th><th scope="col">Maisons €/m²</th><th scope="col">Ventes</th></tr></thead><tbody>'+rows+'</tbody></table></div><p class="small">— : échantillon insuffisant, inférieur à 30 ventes.</p></details></section>'
def neighborhood(name,code,scope=None):
 f=quarters.get(name,[])
 if scope is not None:f=[p for p in f if p['code']==code]
 if not f:return ''
 rows=''
 for p in sorted(f,key=lambda r:r['nom'].casefold()):
  a=p['marches']['Appartement']['2026_S1'];b=p['marches']['Maison']['2026_S1']
  label=esc(p['nom'])
  if name in ('Bordeaux','Nantes') and scope is None:
   if quarter_qualified(p):label=f'<a href="{quarter_url(p)}">{label}</a>'
  label+=f'<br><a href="{quarter_map(p)}" aria-label="Voir {esc(p["nom"])} sur la carte">Carte</a>'
  rows+=f'<tr><th scope="row">{label}</th><td>{esc(price(a["mediane"]) if q(a) else "—")}</td><td>{fmt(a["n"])}</td><td>{esc(price(b["mediane"]) if q(b) else "—")}</td><td>{fmt(b["n"])}</td></tr>'
 src=('<p class="small">Contours : <a href="https://opendata.paris.fr/explore/dataset/quartier_paris/">Ville de Paris, ODbL 1.0</a>.</p>' if name=='Paris' else '<p class="small">Contours des conseils de quartier : <a href="https://www.data.gouv.fr/datasets/conseils-de-quartier-de-la-commune-de-lyon">Ville de Lyon, Licence Ouverte 2.0</a>.</p>' if name=='Lyon' else '')
 neighborhood_note='Comparez les ventes quartier par quartier.' if scope else 'Les différences de prix deviennent lisibles sur la carte, sans réduire la ville à une seule moyenne.'
 return f'<section class="panel"><h2>{esc(scope or ("Les quartiers de "+name))}</h2><p>{len(f)} secteurs cartographiés. {neighborhood_note}</p><a class="btn secondary" href="{deeplink(code)}">Comparer les quartiers sur la carte</a><details><summary>Afficher les chiffres par quartier</summary><div class="table-scroll"><table class="table"><thead><tr><th scope="col">Quartier</th><th scope="col">Appartements</th><th scope="col">Ventes</th><th scope="col">Maisons</th><th scope="col">Ventes</th></tr></thead><tbody>{rows}</tbody></table></div><p class="small">Janvier–juin 2026. — : échantillon insuffisant.</p>{src}</details></section>'
for code,name,slug in top+tour:
 url='/cim-data/marches/'+slug+'.html'
 if code=='67482':
  title='Marché immobilier à Strasbourg : carte et données disponibles | CIM Data';desc='Explorez les parcelles et les informations immobilières disponibles à Strasbourg. Les ventes DVF ne sont pas diffusées en Alsace-Moselle.'
  core='<div class="data-note"><strong>Une limite importante :</strong> les données nationales DVF ne sont pas diffusées en Alsace-Moselle. Aucun prix au m² n’est inventé ni extrapolé.</div>'
 else:
  r=market[code]['Appartement']['2026_S1'];v=price(r['mediane']) if q(r) else 'échantillon insuffisant'
  title=f'Prix immobilier {loc(name)} en 2026 : ventes réelles | CIM Data';desc=f'Prix au m² {loc(name)} : {v} pour les appartements, ventes réalisées et évolution du marché. Données DVF janvier–juin 2026, carte et historique.'
  core=f'<div class="cards">{metric_card(code,"Appartement")}{metric_card(code,"Maison")}</div><p class="small">Livraison DVF octobre 2026 · traitement CIM Data · prix réellement signés, pas prix d’annonce.</p>'+history(code)+neighborhood(name,code)
 cc=cadcount(code);cadtext=f'{fmt(cc)} parcelles cadastrales disponibles sur la carte.' if cc else 'Consultez la couverture des données disponibles sur la carte.'
 arr=''
 if code in parent:
  rows=[(c,n['commune']) for c,n in nav.items() if parent[code](c)]
  if code in ('75056','69123'):
   cityslug=slug
   def arr_tile(c,n):
    m=market[c]['Appartement']['2026_S1'];v=price(m['mediane']) if q(m) else 'Échantillon insuffisant'
    num=int(c)-(75100 if cityslug=='paris' else 69380);label='1er' if num==1 else str(num)+'e'
    return f'<div class="tile"><a href="/cim-data/marches/{cityslug}-{label}-arrondissement.html"><strong>{esc(n)}</strong></a><span>{esc(v)} · appartements</span><br><a href="{deeplink(c)}">Voir sur la carte</a></div>' 
   arr='<section class="panel"><h2>Prix par arrondissement</h2><p>Choisissez un arrondissement pour voir ses ventes, son historique et ses quartiers.</p><div class="grid">'+''.join(arr_tile(c,n) for c,n in sorted(rows))+'</div></section>'
  else:
   arr='<section class="panel"><h2>Explorer par arrondissement</h2><div class="grid">'+''.join(f'<a class="tile" href="{deeplink(c)}"><strong>{esc(n)}</strong><span>Carte et données</span></a>' for c,n in sorted(rows))+'</div></section>'
 body=f'<p class="crumb"><a href="/">Accueil</a> › <a href="/cim-data/">CIM Data</a> › {esc(name)}</p><section class="hero"><span class="eyebrow">{("MARCHÉ IMMOBILIER · DVF" if code=="67482" else "MARCHÉ IMMOBILIER · JANVIER–JUIN 2026")}</span><h1>{("Marché immobilier " if code=="67482" else "Prix immobilier ")+esc(loc(name))}</h1><p>{esc(cadtext)} Comprendre les ventes réalisées, puis affiner les recherches à l’échelle de l’adresse.</p><div class="actions"><a class="btn" href="{deeplink(code)}">Explorer la carte de {esc(name)} →</a><a class="btn secondary" href="/cim-data/">Tous les marchés</a></div></section>{core}{arr}<section class="panel"><h2>Une adresse précise ?</h2><p>Consultez les données disponibles autour d’un bien : parcelles, ventes, comparables, fibre, DPE et copropriétés selon les correspondances établies.</p><a class="btn" href="{deeplink(code)}">Ouvrir CIM Data</a>{source()}</section>'
 (dst/'marches'/f'{slug}.html').write_text(page(title,desc,url,body,[('Accueil','/'),('CIM Data','/cim-data/'),(name,url)]))
# Arrondissements de Paris et Lyon : agrégats réels distincts, pas de duplication des pages éditoriales Marseille.
arr_urls=[]
for parent_code,city,city_slug,base,nmax,postalbase in [('75056','Paris','paris',75100,20,75000),('69123','Lyon','lyon',69380,9,69000)]:
 city_url=f'/cim-data/marches/{city_slug}.html'
 for i in range(1,nmax+1):
  code=str(base+i);label='1er' if i==1 else f'{i}e';name=f'{city} {label} arrondissement';scope=f'le {label} arrondissement de {city}';postal=str(postalbase+i);slug=f'{city_slug}-{label}-arrondissement';url=f'/cim-data/marches/{slug}.html';arr_urls.append(url)
  assert code in nav and code in market and parent[parent_code](code),code
  a=market[code]['Appartement']['2026_S1'];m=market[parent_code]['Appartement']['2026_S1'];v=price(a['mediane']) if q(a) else 'Échantillon insuffisant';comparison='';intro='Pour vous donner un repère, je pars des ventes réellement signées, pas des prix affichés dans les annonces.'
  if q(a) and q(m):
   delta=(a['mediane']/m['mediane']-1)*100
   relation='au-dessus' if delta>0 else 'au-dessous' if delta<0 else 'au même niveau'
   if delta>=8:intro=f'Les appartements se vendent ici à des prix sensiblement plus élevés que le repère de {city}. Je préfère partir des ventes du {label}, puis revenir à votre adresse.'
   elif delta<=-8:intro=f'Appliquer le prix médian de {city} à un appartement du {label} donnerait un repère trop élevé. Regardons plutôt les ventes effectivement signées ici.'
   else:intro=f'Le marché du {label} est proche du repère de {city}, mais je préfère partir des ventes de l’arrondissement avant de me prononcer sur un bien.'
   comparison=f'<section class="panel"><h2>Comparer avec {esc(city)}</h2><p><strong>{abs(delta):.1f} %</strong> {relation} du repère de la ville ({price(m["mediane"])}), à la même période. À l’adresse, je regarde aussi la rue, l’étage, l’état du bien et le DPE avant de retenir un prix.</p><a class="btn secondary" href="{city_url}">Comparer avec les autres arrondissements</a></section>'.replace(f'{abs(delta):.1f} %',f'{abs(delta):.1f} %'.replace('.',','))
  range_text=f'<p class="small">La moitié centrale des ventes d’appartements retenues se situe entre {price(a["q1"])} et {price(a["q3"])}.</p>' if q(a) and a.get('q1') is not None and a.get('q3') is not None else ''
  areas=sorted([p['nom'] for p in quarters.get(city,[]) if p['code']==code],key=str.casefold)
  area_text=f'<p>Quartiers : {esc(", ".join(areas))}.</p>' if areas else ''
  cc=cadcount(code);cadtext=f'{fmt(cc)} parcelles disponibles sur la carte.' if cc else 'Consultez la carte pour les données disponibles.'
  title=f'Prix immobilier {city} {label} ({postal}) : ventes au m² 2026 | CIM Data';desc=f'Appartements {city} {label} : {v}, {fmt(a["n"])} ventes retenues, janvier–juin 2026. Comparez les quartiers, maisons, prix médians et ventes sur la carte.'
  body=f'<p class="crumb"><a href="/">Accueil</a> › <a href="/cim-data/">CIM Data</a> › <a href="{city_url}">{esc(city)}</a> › {label} arrondissement</p><section class="hero"><span class="eyebrow">MARCHÉ IMMOBILIER · JANVIER–JUIN 2026</span><h1>Prix immobilier dans {esc(scope)}</h1>{area_text}<p>{esc(intro)}</p></section><div class="cards">{metric_card(code,"Appartement")}{metric_card(code,"Maison")}</div><div class="actions"><a class="btn" href="{deeplink(code)}">Explorer la carte du {label} →</a><a class="btn secondary" href="{city_url}">Vue de {esc(city)}</a></div><p class="small">{esc(cadtext)}</p>{range_text}<p class="small">Livraison DVF octobre 2026 · traitement CIM Data · prix réellement signés, pas prix d’annonce.</p>{comparison}{neighborhood(city,code,"Les quartiers de cet arrondissement")}{history(code)}<section class="panel"><h2>Vous avez une adresse précise ?</h2><p>Je vous invite à regarder le bien lui-même et son voisinage : ventes comparables, cadastre, fibre, DPE, copropriété ou course du soleil selon les données disponibles.</p><a class="btn" href="{deeplink(code)}">Ouvrir CIM Data dans le {label}</a>{source()}</section>'
  (dst/'marches'/f'{slug}.html').write_text(page(title,desc,url,body,[('Accueil','/'),('CIM Data','/cim-data/'),(city,city_url),(name,url)]))
assert len(arr_urls)==29
# Bordeaux et Nantes : pages uniquement lorsque les agrégats donnent une réponse utile ; tous les quartiers restent sur la carte.
quarter_urls=[]
quarter_sources={'Bordeaux':'https://opendata.bordeaux-metropole.fr/explore/dataset/se_quartvie_s/','Nantes':'https://data.nantesmetropole.fr/explore/dataset/244400404_quartiers-communes-nantes-metropole/'}
for city,city_code,city_slug in [('Bordeaux','33063','bordeaux'),('Nantes','44109','nantes')]:
 city_url=f'/cim-data/marches/{city_slug}.html'
 for p in sorted(quarters[city],key=lambda p:p['nom'].casefold()):
  assert p['code']==city_code
  if not quarter_qualified(p):continue
  name=p['nom'];url=quarter_url(p);assert url not in quarter_urls;quarter_urls.append(url)
  cards='';table='';summary=[]
  for kind in ['Appartement','Maison']:
   current=p['marches'][kind]['2026_S1'];previous=p['marches'][kind]['2025'];v=price(current['mediane']) if q(current) else 'Échantillon insuffisant';hist=f'<span>En 2025 (année entière) : <strong>{price(previous["mediane"])}</strong> · {fmt(previous["n"])} ventes</span>' if q(previous) else '<span>En 2025 : échantillon insuffisant</span>'
   compare=''
   if q(current):
    summary.append(f'{kind.lower()}s : {v}')
    commune=market[city_code][kind]['2026_S1'];compare=f'<span>Moyenne : <strong>{price(current["moyenne"])}</strong></span><span>{esc(city)} : <strong>{price(commune["mediane"])}</strong> · même période</span>' if q(commune) else ''
   cards+=f'<article class="card"><h2>{kind}s</h2><div class="value">{v}</div><div class="caption">{fmt(current["n"])} ventes retenues · médiane, janvier–juin 2026</div><div class="metric">{compare}{hist}</div></article>'
   for period,lab in [('2025','Année 2025'),('2026_S1','Janv.–juin 2026')]:
    r=p['marches'][kind][period];table+=f'<tr><th scope="row">{kind}s · {lab}</th><td>{esc(price(r["mediane"]) if q(r) else "—")}</td><td>{esc(price(r["moyenne"]) if q(r) else "—")}</td><td>{fmt(r["n"])}</td></tr>'
  if not summary:
   for kind in ['Appartement','Maison']:
    r=p['marches'][kind]['2025'];
    if q(r):summary.append(f'{kind.lower()}s : {price(r["mediane"])} (2025)')
  app_ok=q(p['marches']['Appartement']['2026_S1']);house_ok=q(p['marches']['Maison']['2026_S1'])
  if app_ok and house_ok:
   intro='Vous recherchez une maison ou un appartement ? Je préfère distinguer ces deux marchés : ils n’ont ni les mêmes ventes ni les mêmes prix.'
  elif app_ok:
   intro='Pour situer la valeur d’un appartement, je pars des ventes réellement signées dans ce quartier. Pour les maisons, le nombre de ventes est trop faible pour donner un prix médian fiable.'
  elif house_ok:
   intro='Le meilleur repère disponible ici concerne les maisons. Pour les appartements, je préfère ne pas avancer de prix sur un échantillon insuffisant.'
  else:
   intro='Les ventes de ce semestre sont trop peu nombreuses pour fixer un repère solide. Je préfère vous montrer les chiffres disponibles de 2025, en précisant leur période.'
  display=name if city.casefold() in name.casefold() else f'{name} à {city}'
  title=f'Prix immobilier : {display} | CIM Data';desc=f'{display} : '+', '.join(summary)+'. Prix médians des ventes DVF, effectifs et carte précise du quartier.'
  body=f'<p class="crumb"><a href="/">Accueil</a> › <a href="/cim-data/">CIM Data</a> › <a href="{city_url}">{esc(city)}</a> › {esc(name)}</p><section class="hero"><span class="eyebrow">PRIX IMMOBILIER · DVF JANVIER–JUIN 2026</span><h1>Prix immobilier : {esc(display)}</h1><p>{esc(intro)}</p></section><div class="cards">{cards}</div><div class="actions"><a class="btn" href="{quarter_map(p)}">Explorer ce quartier sur la carte →</a><a class="btn secondary" href="{city_url}">Comparer avec les autres quartiers</a></div><p class="small">DVF octobre 2026 · traitement CIM Data. Les données de 2025 et du premier semestre 2026 ne couvrent pas la même durée ; elles ne constituent pas une mesure d’évolution annuelle.</p><section class="panel"><h2>Ventes retenues et méthode</h2><details><summary>Afficher les chiffres et les effectifs par période</summary><div class="table-scroll"><table class="table"><thead><tr><th>Période</th><th>Médiane €/m²</th><th>Moyenne €/m²</th><th>Ventes</th></tr></thead><tbody>{table}</tbody></table></div><p class="small">— : moins de 30 ventes ou prix indisponible. Aucun prix extrapolé.</p></details><p>Un prix médian ne connaît pas votre rue, l’état du bien, le DPE, l’étage ou la copropriété. C’est à l’adresse qu’il faut affiner la comparaison.</p><p class="small">Contours officiels : <a href="{quarter_sources[city]}">{esc(city)} Métropole</a>. Ventes géolocalisées affectées à un seul polygone ; points hors contour ou ambigus exclus.</p>{source()}</section><section class="panel"><h2>Une adresse à {esc(name)} ?</h2><p>Je vous propose de regarder les ventes et l’environnement immédiat du bien, sur la carte.</p><a class="btn" href="{quarter_map(p)}">Voir le quartier et rechercher une adresse</a></section>'
  (dst/'marches'/quarter_name(p)).write_text(page(title,desc,url,body,[('Accueil','/'),('CIM Data','/cim-data/'),(city,city_url),(name,url)]))
assert len(quarter_urls)==sum(quarter_qualified(p) for city in ('Bordeaux','Nantes') for p in quarters[city]),len(quarter_urls)
# Regional comparative data page, distinct from individual professional-estimation articles.
alpilles_codes=['13006','13011','13027','13035','13036','13038','13045','13052','13058','13064','13065','13067','13068','13076','13094','13100']
assert set(alpilles_codes)<=set(nav) and all(c in market for c in alpilles_codes)
alpilles_url='/cim-data/marches/alpilles.html'
def alpilles_table(period):
 def cell(code,kind):
  d=market[code][kind][period];return f'<td>{esc(price(d["mediane"]) if q(d) else "—")}</td><td>{fmt(d["n"])}</td>'
 rows=''.join(f'<tr><th scope="row"><a href="{deeplink(c)}">{esc(nav[c]["commune"])}</a></th>'+cell(c,'Maison')+cell(c,'Appartement')+'</tr>' for c in alpilles_codes)
 return f'<div class="table-scroll"><table class="table" data-period="{period}"><thead><tr><th scope="col">Commune</th><th scope="col">Maisons €/m²</th><th scope="col">Ventes</th><th scope="col">Appartements €/m²</th><th scope="col">Ventes</th></tr></thead><tbody>{rows}</tbody></table></div>'
key_places=['13036','13058','13100']
cards=''.join(f'<article class="card"><h2>{esc(nav[c]["commune"])}</h2><div class="value">{esc(price(market[c]["Maison"]["2025"]["mediane"]) if q(market[c]["Maison"]["2025"]) else "Échantillon insuffisant")}</div><div class="caption">Maisons · {fmt(market[c]["Maison"]["2025"]["n"])} ventes en 2025</div><a href="{deeplink(c)}">Voir la commune sur la carte</a></article>' for c in key_places)
lesbaux=market['13011'];small_note='';
if all(not q(lesbaux[k]['5 ans']) for k in ('Maison','Appartement')):
 small_note=f'<p><strong>Aux Baux-de-Provence, je préfère ne pas avancer de prix médian :</strong> même sur cinq ans, seules {fmt(lesbaux["Maison"]["5 ans"]["n"])} ventes de maisons et {fmt(lesbaux["Appartement"]["5 ans"]["n"])} ventes d’appartements répondent au périmètre retenu. <a href="{deeplink("13011")}">Voir les parcelles et les données des Baux</a>.</p>'
regional_title='Prix immobilier dans les Alpilles et autour d’Eyragues | CIM Data';regional_desc='Comparez les prix au m² des maisons et appartements dans 16 communes des Alpilles et alentours : ventes signées, périodes, effectifs et carte.'
regional_body='<p class="crumb"><a href="/">Accueil</a> › <a href="/cim-data/">CIM Data</a> › Alpilles et alentours</p><section class="hero"><span class="eyebrow">PRIX IMMOBILIER · PROVENCE</span><h1>Prix immobilier dans les Alpilles et autour d’Eyragues</h1><p>Une maison à Eyragues ne se compare pas à une maison à Saint-Rémy ou à Maussane sur le seul nombre de mètres carrés. Pour commencer, je vous propose des prix réellement signés, sur des périodes identiques.</p></section><div class="cards">'+cards+'</div><section class="panel"><h2>Comparer 16 communes : prix médians en 2025</h2><p>Des maisons et des appartements, deux marchés distincts. Les communes voisines complètent la lecture des Alpilles.</p>'+alpilles_table('2025')+'<p class="small">— : moins de 30 ventes retenues, prix non publié. Cliquez sur une commune pour explorer la carte.</p>'+small_note+'</section><section class="panel"><h2>Les ventes plus récentes et le recul sur cinq ans</h2><details><summary>Janvier–juin 2026 · dernières données disponibles</summary>'+alpilles_table('2026_S1')+'</details><details><summary>Juillet 2021 – juin 2026 · repères sur cinq ans</summary>'+alpilles_table('5 ans')+'</details><p class="small">Ces périodes n’ont pas la même durée et ne se comparent pas comme une variation annuelle. Un prix médian sur cinq ans n’est pas un prix actuel.</p>'+source()+'</section><section class="panel"><h2>Vous avez une adresse dans la région ?</h2><p>Affinez le repère avec les ventes comparables, le cadastre et les informations disponibles à l’adresse.</p><div class="actions"><a class="btn" href="/cim-data/explorateur.html?territoire=13036">Explorer la carte d’Eyragues</a><a class="btn secondary" href="/conseil-immobilier-provence-alpilles-eyragues.html">Mes conseils immobiliers en Provence</a></div></section>'
(dst/'marches/alpilles.html').write_text(page(regional_title,regional_desc,alpilles_url,regional_body,[('Accueil','/'),('CIM Data','/cim-data/'),('Alpilles et alentours',alpilles_url)],modified='2026-12-31'))

# Canonical CIM Data landing page replaces the outdated parallel explorer front door; the current explorer remains intact.
title='CIM Data : prix immobiliers, ventes réalisées et carte de France | Bruno Lebert'
desc='Explorez les ventes DVF, prix au m², évolutions, quartiers et données immobilières de France. 20 grandes villes, 12 destinations et carte à l’adresse.'
body='<section class="hero"><span class="eyebrow">LES MARCHÉS IMMOBILIERS, SIMPLEMENT</span><h1>Tout commence par une adresse.</h1><p>Repérez les prix réellement signés en France, comparez les quartiers et retrouvez les données utiles autour d’un bien.</p><div class="actions"><a class="btn" href="/cim-data/explorateur.html">Ouvrir la carte et rechercher une adresse →</a><a class="btn secondary" href="#villes">Voir les prix par ville</a></div><div class="data-note">430 territoires référencés · 268 quartiers cartographiés · données DVF octobre 2026. Couvertures et échantillons variables selon le territoire.</div></section><section id="villes" class="panel"><h2>Les grandes villes de France</h2><p>Prix médians des appartements, janvier–juin 2026. Ouvrez un marché pour comparer les maisons et l’historique.</p><div class="grid">'+''.join(tile(x) for x in top)+'</div></section><section class="panel"><h2>Destinations touristiques</h2><p>Marchés du littoral, de montagne et du patrimoine immobilier.</p><div class="grid">'+''.join(tile(x) for x in tour)+'</div></section><section class="panel"><h2>La Provence, à l’échelle de la commune</h2><div class="grid">'+''.join(f'<a class="tile" href="{deeplink(c)}"><strong>{n}</strong><span>Carte et données</span></a>' for c,n in [('13001','Aix-en-Provence'),('13036','Eyragues'),('13011','Les Baux-de-Provence'),('13100','Saint-Rémy-de-Provence')])+'</div><p><a class="btn secondary" href="/cim-data/marches/alpilles.html">Comparer les prix de 16 communes des Alpilles et alentours →</a></p></section><section class="panel"><h2>Des données, pas une estimation automatique.</h2><p>Les prix DVF sont issus d’actes déclarés. Ils ne remplacent ni les caractéristiques réelles d’un bien ni une analyse individuelle.</p><a class="btn" href="/cim-data/explorateur.html">Explorer CIM Data</a>'+source()+'</section>'
(dst/'index.html').write_text(page(title,desc,'/cim-data/',body,[('Accueil','/'),('CIM Data','/cim-data/')],True))
# Dedicated sitemap, outside the existing BLOG sitemap. No individual transactions or noindex explorer URLs.
urls=['/cim-data/']+['/cim-data/marches/'+s+'.html' for _,_,s in top+tour]+arr_urls+quarter_urls+[alpilles_url]
(dst/'sitemap-marches.xml').write_text('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+''.join('<url><loc>'+domain+u+'</loc><lastmod>'+('2026-12-31' if u==alpilles_url else '2026-12-30')+'</lastmod></url>' for u in urls)+'</urlset>')
print('generated',len(urls),'indexable aggregate pages',len(top),len(tour))
