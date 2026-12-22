---
name: saas-fidelite-admin-qa
description: Valider les interfaces Tech Admin du projet SaaS Fidélité, leurs permissions, les parcours commerciaux L1-03B et leur comportement dans le navigateur.
---

# Recette Tech Admin SaaS Fidélité

Lire `AGENTS.md` et les contrats locaux `docs/architecture/platform-access.md` et `docs/architecture/platform-commercial.md` depuis la racine du dépôt. Pour chaque écran concerné, relier les données affichées et les actions aux routes, champs, codes HTTP et règles de pagination documentés. Vérifier le contrat côté API et le résultat visible côté Web.

## Accès et données

- Vérifier que le Tech Admin habilité accède à `/admin` et que le commerçant conserve `/dashboard`. Tester l'accès direct à `/admin` et aux routes concernées avec une session anonyme, commerçante, révoquée ou expirée. Vérifier la déconnexion.
- Fonder les autorisations sur la session et les décisions du backend. Les rôles, identifiants et états reçus du navigateur ne donnent aucun droit. Vérifier le refus d'un identifiant d'abonnement associé à un autre tenant et le traitement des refus dans l'interface.
- Afficher les données financières renvoyées par l'API. Réserver les données fictives aux fixtures isolées. Afficher explicitement une liste vide, une information indisponible ou une erreur selon le résultat réel.
- Afficher les montants MAD à partir des entiers en unités minimales. Vérifier les centimes, le zéro, les séparateurs locaux et la devise. Pour une saisie, convertir les chiffres décimaux en entier avec une validation exacte, sans arrondi binaire.
- Afficher séparément le statut administratif, l'état de la période et celui du règlement. Vérifier les bornes annuelles, la fin exclusive et l'anniversaire du 29 février selon la convention Casablanca. Afficher le prix contractuel, le total réglé et le solde issus de l'API. Vérifier un règlement partiel, un règlement complet et une correction.

## Actions sensibles

Vérifier que la confirmation nomme l'entreprise et l'objet visés, décrit l'effet réel et exige le motif quand le contrat le prévoit. Avant la validation d'un règlement, rendre visibles le montant, la devise et l'abonnement concerné. Empêcher les doubles soumissions, conserver la clé d'idempotence lors du rejeu de la même intention et afficher un succès après confirmation du serveur. Sur un conflit, proposer de relire l'état actuel. Un échec réseau ne prouve pas que la mutation a échoué.

## Tests et recette navigateur

- Couvrir par des tests automatisés les permissions, le contrat des formulaires, le formatage des montants, les états métier et le rejeu d'une mutation. Utiliser des fixtures isolées pour les scénarios mutatifs.
- Vérifier en navigateur la navigation, les données réellement rendues, les réponses réseau et les erreurs de console. Parcourir une liste vide, un chargement, un refus, une erreur et un succès. Contrôler que les transitions ne laissent pas apparaître les données d'une session précédente.
- Tester les largeurs mobile et bureau, la navigation clavier, le focus avant et après confirmation, les libellés et erreurs associés aux champs, l'annonce des retours et la lisibilité des tableaux. Les états doivent rester compréhensibles sans la couleur seule.
- Exécuter `pnpm verify` et relever les parcours effectivement vérifiés. Si le navigateur ou PostgreSQL local est inaccessible depuis la session, distinguer les contrôles réussis des scénarios à rejouer sur le Mac.
