# Service qualité CIM Data

Porte avant mise en production : chaque candidat doit passer les contrôles de données puis les recettes réelles sur le dépôt isolé. Les contrôles de données portent sur tous les territoires déclarés ; les parcours navigateur sont des témoins représentatifs, pas une preuve exhaustive de chaque parcelle. Toute modification d'une couche élargit la matrice aux autres fonctions, villes, états vides et sources affectées. Aucun test non exécuté n'est déclaré réussi. Les erreurs nouvelles sont bloquantes, les anomalies anciennes restent ouvertes et documentées.

1. Préproduction : branche `cim-qa/**`, exécuter le workflow `CIM Data - Qualité avant publication` ; ne promouvoir que le même SHA testé et revu. Interdiction de déployer une branche de test.
2. Production : après publication approuvée, vérifier le workflow Pages, la version HTTP servie et refaire les parcours critiques sur le public, vérifier les erreurs console. En cas d'échec, corriger ou restaurer la dernière version valide.
3. Conserver les preuves, le nombre de cas réussis / échoués / non exécutés et les limites. Aucun lancement payant, aucune collecte de données individuelles. Ne pas utiliser les tests pour demander des indexations.

Lancer `node cim-data/maintenance/quality/check-data.cjs` à la racine du dépôt. `check-ui.cjs` utilise Playwright Chromium, `NODE_PATH` pointant vers l'installation temporaire Playwright. `CIM_BASE` choisit le serveur de test. L'édition et les chiffres témoins sont versionnés ; les modifier uniquement avec preuve de changement de source validé, pas pour masquer une panne. Les tests de source externes et Safari/iPhone réel sont complémentaires.
