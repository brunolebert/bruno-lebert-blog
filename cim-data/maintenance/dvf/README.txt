CIM Data — reproductibilité du référentiel de prix, millésime octobre 2026.
Ce répertoire contient le traitement, pas une tâche planifiée active.
Sources officielles : https://www.data.gouv.fr/datasets/demandes-de-valeurs-foncieres-geolocalisees et https://www.data.gouv.fr/datasets/statistiques-dvf.
Le manifeste MARCHES_DVF_METHODE_20261230.json documente les six empreintes sources et les contrôles.
Dans un espace de calcul temporaire, placer les 6 fichiers full-*.csv.gz et stats_dvf.csv ; base/runtime/territoires-navigation.json, base/quartiers-marches.json, quarter-sources/paris.geojson (ODbL) et quarter-sources/lyon.geojson (Licence Ouverte). Dépendances Python pandas, numpy, pyarrow.
Exécuter qualify-year.py sur chaque millésime, puis aggregate.py et build-quarter.py. Les fichiers de prix individuels intermédiaires year/*.npz ne doivent jamais être publiés. Les sorties agrégées seules résident dans result/cim-data. Ne pas publier sans contrôles de source, de schéma, d'effectifs (seuil 30), de géométrie, de cohérence annuelle/semestrielle, de non-régression et validation des témoins publics.
Pour un nouveau millésime, adapter la période de publication et les libellés, vérifier les mises à jour rétroactives des DVF, conserver la précédente version valide. L'orchestration automatique reste à mettre en place sur une infrastructure gratuite après qualification.
