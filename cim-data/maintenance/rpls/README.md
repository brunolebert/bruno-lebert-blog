# Couche parc locatif social (RPLS)

Sources officielles : Insee, résultats IRIS au 1er janvier 2025 publiés le 30 septembre 2026 ; SDES, résultats communaux du 1er janvier 2025 publiés le 20 janvier 2026 ; IGN, Contours IRIS service WFS officiel, extrait daté au 30 décembre 2026. Aucune adresse de logement ni identité d'occupant utilisée ou diffusée. Les mailles statistiques publiées par l'Insee sont rapprochées par code IRIS exact ; les communes non découpées (type Z) emploient l'effectif communal SDES, jamais une estimation. Les effectifs inconnus restent inconnus. Le secret statistique de l'Insee et les différences de méthode peuvent expliquer de petits écarts par rapport au total communal. Ne pas interpréter le nombre comme un taux ou une mesure de la qualité d'un quartier. La géométrie IGN est généralisée, pas cadastrale.

Sources de reproduction :
- https://www.insee.fr/fr/statistiques/fichier/9057420/RPLS_01-01-2025_Iris.zip
- https://www.statistiques.developpement-durable.gouv.fr/media/8938/download?inline=
- https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetCapabilities (STATISTICALUNITS.IRIS:contours_iris)
- `cim-prix-residentiel.json` : codes du périmètre, pas les prix.

Codes et effectifs contrôlés : 430 territoires, 6 146 contours, 6 122 effectifs diffusés, 24 inconnus ; 6 031 IRIS et 115 communes non découpées. Les résultats d'Eyragues (129) et des grands territoires ont été rapprochés des valeurs SDES. Les archives source doivent être re-téléchargées et leur millésime contrôlé avant recalcul annuel ; ne pas remplacer une couche valide sans contrôle différentiel. La collecte automatique n'est pas encore activée.
