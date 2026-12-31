# Mesures Arcep mobile habitation 2026
Source officielle : https://data.arcep.fr/mobile/mesures_qualite_arcep/2026/Metropole/
Licence Ouverte (jeu de données Mon réseau mobile, https://www.data.gouv.fr/datasets/mon-reseau-mobile/). Campagne Arcep en métropole, mai-août 2026. Deux CSV habitation, données et voix, empreintes dans index.json. Exclusion absolue des données crowdsourcing, notamment Ookla dont la documentation interdit la réutilisation commerciale sans autorisation.

Agrégats par commune INSEE et département : situation intérieur/extérieur séparée, données sur cellules de coordonnées arrondies à 0,001° communes aux quatre opérateurs, au moins 3 cellules communes et 10 valeurs valides par opérateur/indicateur. Valeurs manquantes comptées séparément. Médianes des débits avec 0 inclus, seuils 30 Mbit/s descendant, 3 montant et 50 ms latence. Pour autres mesures, nombre de succès sur mesures renseignées. Aucune coordonnée individuelle, date/heure de test, identifiant matériel, numéro ni donnée brute publiée. Ne constitue ni une mesure à une adresse ni une garantie de réception, pas de classement global.

95 départements, 109 communes, 10 groupes gzip (~29 Ko), 204 agrégats territoriaux. L'arrondissement municipal renvoie à la commune mère, l'absence d'échantillon communal peut proposer un repère départemental explicitement distinct.
