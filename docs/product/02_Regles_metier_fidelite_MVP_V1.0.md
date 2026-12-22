# 02 — Règles métier du programme de fidélité (MVP)

**Version :** 1.0 — 23 novembre 2026  
**Statut :** proposition produit à valider (Gate A) ; les principes d'architecture, le Maroc et les règlements manuels ont déjà été acceptés.  
**Références :** `01_Cadrage_fonctionnel_MVP_SaaS_fidelite_V1.1.md`, `02_Specifications_techniques_architecture.pdf` (sections 3–8), `07_Ecrans_wireframes_checklists.xlsx` (S09–S21 et tests T02, T03, T06–T08, T11, T14).

## A. Décisions déjà confirmées

- Produit : SaaS multi-tenant de fidélité digitale, démarrage au Maroc, architecture internationalisable.
- Abonnement du commerçant : paiement **hors plateforme**, confirmation **manuelle et auditée** par un superadmin. Pas de Stripe, checkout ou webhook de paiement au MVP.
- Moteur de vérité : PostgreSQL + ledger immutable. Carte web, Apple Wallet et Google Wallet reflètent le solde, sans être le registre métier.
- Aucune transaction de fidélité hors connexion dans la PWA ; un scan seul n'attribue rien.
- Sécurité : contrôle tenant/site/rôle sur le serveur, transactions atomiques, idempotence, journal d'audit, synchronisation Wallet asynchrone.

## B. Proposition de règles métier MVP — à approuver

| ID | Règle proposée | Exemple / restriction | Statut |
|---|---|---|---|
| RM-01 | V1 = programmes **à tampons uniquement**. | Les points et le cashback ne sont pas réalisés mais le modèle reste évolutif. | PROPOSÉ |
| RM-02 | Chaque programme définit **un seuil N entier positif**, une récompense simple et une version de règles. | `N = 10`, récompense = « boisson offerte ». | PROPOSÉ |
| RM-03 | **1 achat éligible confirmé par un employé = 1 tampon.** Le scan seul ne produit aucune mutation. | Aucun calcul à partir d'un montant d'achat ou d'une intégration POS au MVP. | PROPOSÉ |
| RM-04 | Les tampons sont cumulables et les reliquats sont conservés après récompense. | 12 tampons, seuil 10, consommation réussie → **2 tampons**. | PROPOSÉ |
| RM-05 | Éligibilité récompense = `solde_disponible >= N`; aucune déduction avant confirmation de consommation. | À 9 tampons, pas de consommation possible. | PROPOSÉ |
| RM-06 | La consommation atomique débite **N tampons** et ajoute une opération de récompense sous verrou du compte. | Deux consommations concurrentes du **même droit** : une réussite, un conflit. | PROPOSÉ |
| RM-07 | Les opérations de crédit, consommation et correction sont immutables ; toute correction est une écriture compensatoire avec motif et acteur. | Jamais de `UPDATE` ou `DELETE` sur une écriture existante de ledger. | CONFORME PDF ; détails proposés |
| RM-08 | L'owner/manager peut corriger un crédit erroné **tant qu'il n'est pas déjà absorbé par une récompense utilisée** ; le cas litigieux passe par traitement manuel spécifique. | Pas de solde négatif autorisé à la suite d'une correction automatique. | PROPOSÉ |
| RM-09 | Un changement du seuil ou de la récompense d'un programme publié **ne modifie pas rétroactivement les droits existants** ; V1 : fermer l'ancienne version et créer une nouvelle version/édition de programme pour les futures adhésions. | Les comptes existants gardent la règle d'inscription ou une politique de migration approuvée. | PROPOSÉ |
| RM-10 | Un client ne possède qu'un compte fidélité actif **par programme** ; il peut être membre de plusieurs programmes et entreprises. | Doublon d'adhésion ne génère ni second compte ni second droit. | PROPOSÉ |
| RM-11 | QR d'adhésion et identifiant de carte = jetons opaques non devinables, sans données personnelles dans le code. | Le serveur vérifie le statut actuel à chaque scan. | CONFORME PDF |
| RM-12 | En V1, **email vérifié par lien à durée limitée** recommandé comme mode de récupération de la carte ; pas de mot de passe consommateur imposé. | Choix à valider pour l'adoption au Maroc ; numéro/SMS OTP facultatif ultérieurement. | ARBITRAGE PRODUIT REQUIS |
| RM-13 | Consentement marketing facultatif et non précoché ; il ne conditionne pas l'adhésion. | Historiser la notice, la finalité, le choix et tout retrait. | CONFORME PDF |
| RM-14 | Attribution réservée à un employé connecté, affecté au bon établissement et disposant du droit d'opérer le programme. | Un employé du site A ne peut créditer depuis le site B sans affectation. | CONFORME PDF |
| RM-15 | Pas de plafond universel « 1 tampon par jour » en V1 (peut bloquer les achats légitimes). Détecter/limiter les rafales et auditer les actions suspectes ; paramètres métier par commerçant en P1. | Toute deuxième validation est explicite ; même requête répétée = même résultat. | PROPOSÉ |
| RM-16 | En cas de panne Wallet, **l'opération du ledger reste validée** et un outbox/worker synchronise plus tard. | La carte peut afficher un solde temporairement ancien ; l'API est autoritaire. | CONFORME PDF |
| RM-17 | Une carte, un programme, un tenant ou un abonnement bloqué ne permet pas de nouvelles opérations ; les restrictions concrètes d'un abonnement expiré seront définies par politique et affichées clairement. | Pas de suppression automatique des données commerciales. | PROPOSÉ / POLITIQUE À VALIDER |

### Définition des récompenses pour ne pas créer de « double usage »

**Design recommandé pour V1 :** ne pas créer une liste artificielle de récompenses disponibles à chaque affichage. Lorsqu'un employé ouvre l'action « Récompenser », le serveur crée ou retrouve une **intention de consommation** opaque, de courte durée, liée au compte, au programme, à la version de règle et au coût en tampons. La confirmation doit soumettre l'`intent_id` et l'`Idempotency-Key`.

Dans une **même transaction PostgreSQL**, l'API : (1) résout le tenant/compte et verrouille le compte, (2) vérifie la session, le site, le statut, l'intention et le solde calculé côté serveur, (3) refuse toute intention déjà consommée, (4) écrit une entrée négative `ledger_entries` de `-N`, (5) crée une `redemption` unique liée à l'intention, (6) ajoute audit + outbox, puis (7) valide. Un appel répété avec **même clé et même payload** retourne la réponse enregistrée ; avec une clé différente mais le **même `intent_id` déjà consommé**, l'API répond `409`. Si le solde permet plusieurs récompenses, deux **intentions différentes** peuvent légitimement être consommées, chacune une seule fois, sous contrôle de solde et transaction.

> Remarque : ce modèle d'intention de consommation est une **proposition d'implémentation**, pas une structure imposée par le PDF. Codex doit attendre son approbation avant de générer le schéma de récompenses.

### États minimaux

- `program`: `draft`, `published`, `suspended`, `archived` ; un programme expiré n'accepte plus de nouvelles adhésions ni opérations selon politique publiée.
- `loyalty_account`: `active`, `suspended`, `revoked` ; révocation bloquante immédiatement côté API.
- `redemption_intent`: `pending`, `consumed`, `expired`, `cancelled` (ou état dérivé de l'horodatage et de l'opération).
- `manual_subscription`: `pending_payment`, `active`, `grace`, `expired`, `suspended`; éventuellement `trial` uniquement si accord explicitement octroyé par superadmin.
- `wallet_sync`: `not_issued`, `pending`, `synced`, `failed_retryable`, `revoked` ; un pass créé n'est pas automatiquement « ajouté » par le client.

## C. Exemples métier attendus

| Situation | État avant | Action | État après | Résultat |
|---|---:|---|---:|---|
| Premier achat | 0 | Créditer 1 tampon | 1 | 1 entrée crédit |
| Seuil non atteint | 9 | Consommer une récompense de 10 | 9 | Refus, aucune écriture de débit |
| Atteindre le seuil | 9 | Créditer 1 tampon | 10 | Récompense éligible, **pas de débit automatique** |
| Consommer avec reste | 12 | Consommer 1 récompense de 10 | 2 | 1 débit de -10 + 1 redemption |
| Retry réseau | 12 | Même opération, même clé | 12 + effet unique | Réponse identique, pas de seconde écriture |
| Consommation simultanée de la même intention | 10 | Deux employés confirment le même `intent_id` | 0 | 1 succès, 1 conflit 409 |
| Wallet en panne | 5 | Créditer 1 tampon | 6 | Ledger commit, outbox à retenter, Wallet peut être temporairement à 5 |
| Double adhésion | Compte existant | S'inscrire à nouveau au même programme | Compte existant | Pas de doublon ; procédure de récupération sécurisée |
| Carte révoquée | 5 | Scanner et confirmer | 5 | Opération refusée |

## D. Critères d'acceptation complémentaires (Given / When / Then)

**ACC-M01 — Idempotence crédit.** Étant donné un compte et un employé autorisés ; quand un appel `POST transaction` est réessayé avec la même clé et le même corps ; alors une seule écriture de ledger existe et le serveur renvoie le résultat initial. Même clé avec un autre corps → erreur explicite, aucune mutation.

**ACC-M02 — Débit concurrent.** Étant donné un compte de 10 tampons, un seuil de 10 et une intention valide ; quand deux employés confirment simultanément la même intention ; alors l'un réussit, l'autre obtient un conflit, le solde final est 0, une seule redemption et un seul débit sont créés.

**ACC-M03 — Deux récompenses légitimes.** Étant donné 20 tampons et deux intentions distinctes et autorisées ; quand elles sont confirmées séquentiellement ; alors 2 redemptions et 2 débits de -10 sont possibles, solde final 0. Une troisième est refusée.

**ACC-M04 — Correction.** Étant donné un crédit non consommé et une erreur prouvée ; quand le manager le corrige avec un motif ; alors l'original reste intact, une écriture inverse liée est ajoutée, le solde reste non négatif et l'audit contient le motif.

**ACC-M05 — Programme versionné.** Étant donné un programme publié à seuil 10 avec clients actifs ; quand l'owner souhaite passer le seuil à 8 ; alors il voit l'impact et le changement n'altère pas silencieusement les règles des comptes existants.

**ACC-M06 — Scopes.** Étant donné deux tenants et deux sites ; quand l'API reçoit des identifiants étrangers, l'employé n'obtient aucune donnée ni mutation hors de son scope.

**ACC-M07 — Adhésion sans marketing.** Quand un consommateur refuse l'opt-in marketing, alors il peut obtenir la carte et l'historique conserve son refus sans le transformer en opt-in positif.

**ACC-M08 — Paiement manuel.** Étant donné une demande `pending_payment` ; une déclaration du commerçant ne crée aucun abonnement actif. Une validation superadmin vérifiée l'active une seule fois, avec période et audit ; un renouvellement possède son propre identifiant métier idempotent.

## E. Arbitrages à obtenir avant la migration métier (Gate A)

1. **D04** : tampons seuls et une récompense simple par programme — recommandé **oui**.
2. **D05** : seuil N, solde cumulé, déduction à la consommation, reliquat conservé et intention unique — recommandé **oui**.
3. **D06** : 1 tampon par achat confirmé, aucun plafond universel journalier, anti-rafale / audit — recommandé **oui** ; possibilité de limites par commerçant en P1.
4. **D07** : mode de récupération du pass client : **email avec lien sécurisé** recommandé pour démarrer sans dépendance SMS ; à arbitrer face au besoin de téléphone au Maroc.
5. **D11** : correction de crédit déjà consommé, suspension, expiration et changement de règle en production — politique d'exception à approuver et afficher.
6. **D03 / D02 opérations** : durée de plan, grâce, prix, TVA et mode de preuve de paiement — indispensables **avant lancement public**, pas avant scaffold L0.
7. **D08 / D09** : marque, certificats Apple et issuer Google — à obtenir avant les tests Wallet physiques.
8. **D12** : textes, conservation, traitement des demandes client, obligations locales marocaines — validation juridique avant lancement.

## F. Ce qui est prêt pour Codex maintenant

La **fondation L0** (repo, packages, CI, docs, tests minimum, environnement local) ne dépend **pas** des arbitrages D04–D12. En revanche, **ne pas demander à Codex de créer les migrations métier ou les opérations de récompenses avant l'approbation de D04–D07/D11**.
