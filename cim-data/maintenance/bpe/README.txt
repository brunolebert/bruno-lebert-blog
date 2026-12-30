BPE Insee — millésime 2025, diffusion actualisée décembre 2026.
Source : https://www.insee.fr/fr/statistiques/8217525
La source tient compte mensuellement des oppositions à la diffusion Sirene. À chaque nouvelle édition, reconstruire le jeu filtré en intégralité, ne pas cumuler les anciennes coordonnées et noms. Ne jamais republier les données à diffusion partielle ou les géolocalisations jugées mauvaises/approximatives.
Entrées : BPE25.parquet, BPE25_table_passage.csv renommée types.csv, territoires-navigation.json (référentiel commun).
Dépendances : Python, pandas, pyarrow.
Usage : python build.py INPUT_DIRECTORY OUTPUT_CIM_DATA_DIRECTORY
Contrôles préalables : empreinte officielle, schéma, géocodage, statut de diffusion, périmètres et comptes, absence de noms individuels des professionnels, validation comparée avec dernière édition. Les 132128 points actuels sont fonction des filtres et non un inventaire exhaustif. Les catégories non couvertes sont complétées lorsque disponibles par OpenStreetMap ; attribution et limites distinctes.
L'automatisation de mise à jour et la validation de chaque nouvelle édition restent à raccorder au contrôle industriel existant.
