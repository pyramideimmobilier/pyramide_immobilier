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

Testé le 12/12/2026 (soir) :
- Bon de visite : date de visite et « Le (date) » = date du jour après passage d'un modèle à l'autre ;
  bien V-0000001 + client Karim Démo → Word correct (N° Mandat 0003/2026, « Alger le 12/12/2026 », visiteur, désignation).
- Registre : Tous + 5 dossiers avec compteurs, recherche client / N°, Télécharger (docx 200), Imprimer (aperçu rendu).
- Corrigé : le bon de visite affiche le N° du mandat visité dans le registre (recherche « 0003 » le trouve),
  « undefined » dans les listes clients/biens sans nom ou sans référence, fil d'Ariane « History » → « Registre ».

Reste :
- Rien n'est poussé : attendre l'accord pour pousser documents-generation.
