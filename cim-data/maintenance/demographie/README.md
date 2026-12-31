# CIM Data — statistiques démographiques territoriales
Sources Insee, Licence Ouverte 2.0, millésime 2023 / géographie au 01/01/2026.
- RP, tableaux POP1 (âge détaillé) et POP6 (PCS 15 ans et plus), publication du 13/10/2026 : https://www.insee.fr/fr/statistiques/9006235
- Revenus, Filosofi 2, publication du 06/08/2026 : https://www.insee.fr/fr/statistiques/8984752
Téléchargements officiels :
https://www.insee.fr/fr/statistiques/fichier/9006235/TD_POPULATION_AGESEX_PRINC_2023_xlsx.zip
https://www.insee.fr/fr/statistiques/fichier/9006235/TD_POPULATION_PCSAGESEX_COMP_2023_xlsx.zip
https://www.insee.fr/fr/statistiques/fichier/8984752/FILOSOFI_CC_csv.zip

Dans un dossier de travail distinct, placer ces ZIP sous pop1.zip, pop6.zip et filosofi.zip, puis extraire les fichiers. Copier build.py dans ce dossier, l'exécuter avec Python 3 et openpyxl. Le résultat intermédiaire candidate/index.json et les JSON départementaux contiennent les valeurs territoriales, avec les SHA des trois sources. Exécuter compact.py dans le même dossier pour produire release/cim-data/demographie. La durée et les volumes sont faibles ; les fichiers bruts ne doivent jamais être publiés. Le millésime suivant nécessite une vérification explicite des structures et du périmètre, pas une mise à jour aveugle.

Contrôle indépendant : recopier les fichiers générés dans une copie du dépôt et exécuter node cim-data/maintenance/quality/check-demographie.cjs, suivi de la suite globale. Les dates, seuils et limites doivent être visibles ; n'associer aucune statistique à une personne ou à un ménage individuel, ne pas établir de classement ou score social des habitants. Les PCS agrégées 15+ ne sont pas présentées lorsque la commune a moins de 2 000 habitants et les groupes <200 restent masqués. Les 100+ sont comptés à 100 pour l'âge moyen approximatif.
