# Instructions du dashboard NEXARIS

## Architecture retenue

- Le dashboard est une application HTML, CSS et JavaScript dans `site/`, publiée sur GitHub Pages indépendamment du site public.
- Ce projet doit rester dans le dépôt distinct `nexarismedicalcenter/nexamedcenter-admin`; ne pas intégrer le dashboard au dépôt `nexamedcenter` ni au dashboard Smart Cut.
- Le backend métier est dans les Cloud Functions du dépôt `nexamedcenter`, projet Firebase `nexaris-1339d`. Next.js et Vercel ne sont plus la cible d’hébergement.

## Accès et sécurité

- Ne pas lire ni écrire Firestore directement depuis le navigateur. Toute opération passe par une Cloud Function qui vérifie côté serveur Auth, App Check, UID admin, rôle, périmètre et contenu.
- Ne jamais accorder un rôle administrateur à partir d’une adresse e-mail ou d’une valeur fournie par le client.
- Le navigateur ne doit contenir aucun secret, clé privée, compte de service ni jeton HMAC. Ne pas afficher les données médicales dans les listes ou journaux administratifs hors besoin métier explicitement autorisé.
- L’intégration Smart Cut autorisée se limite au pont de paiement MonCash; le dashboard n’accède pas aux données Smart Cut Health.

## Vérifications et publication

- Ne pas lancer tests, builds, émulateurs, commandes de déploiement, changements DNS ou écritures Firebase de production sans demande explicite de l’utilisateur.
- Avant une publication demandée, vérifier l’état Git, préserver les changements existants, ajouter uniquement les fichiers prévus, puis vérifier le workflow Pages, le SHA publié et l’URL publique.
