# Documents — état au 12/12/2026 (WIP)

Fait :
- Seuls les 5 modèles de l'agence restent (anciens modèles et leurs scripts supprimés).
- Date du jour mise par le système (JJ/MM/AAAA, lecture seule) ; aussi forcée côté serveur.
- Formulaire en deux colonnes : bien à gauche, client à droite (Choisir / Saisir), remplissage auto depuis la fiche.
- N° de mandat affiché en lecture seule (aperçu du prochain numéro, réservé de façon atomique à la génération) ;
  dans le bon de visite, le N° vient du dernier mandat du bien choisi (lecture seule).
- Registre /dashboard/documents/history : dossiers « Tous » + les 5 modèles avec compteur, recherche client / N°,
  colonnes N°, client, bien, date, agent, boutons Imprimer et Télécharger.
- Testé : mandat de vente 0003/2026 (aperçu = numéro réservé).

Reste :
- Re-tester le bon de visite après le correctif « formulaire réinitialisé à l'ouverture de chaque modèle »
  (les champs date/Fait à restaient vides quand on passait d'un modèle à l'autre).
- Vérifier la date du jour dans le Word généré, tester le registre (onglets, recherche, imprimer) + captures.
- Rien n'est poussé : attendre l'accord pour pousser documents-generation.
