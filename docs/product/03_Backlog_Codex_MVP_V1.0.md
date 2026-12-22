# 03 — Backlog de développement Codex — SaaS fidélité MVP

**Version :** 1.0 — 23 novembre 2026 (addendum local-first)  
**Statut :** backlog préliminaire priorisé ; L0 prêt à lancer, migrations métier conditionnées au Gate A.  
**Cadre :** marché initial Maroc, SaaS internationalisable, abonnement commerçant à paiement manuel ; aucune intégration Stripe dans la V1.

## Méthode par ticket

Durant la phase locale, chaque ticket est réalisé et vérifié sur le poste local ; une branche ou un commit Git local est facultatif, mais **aucun remote GitHub, push, PR ou CI distante** n’est utilisé. À la publication GitHub, le processus pourra évoluer vers branches/PR. Chaque ticket inclut tests, note de migration si applicable, documentation et vérification des scopes. Codex doit fournir : liste de fichiers modifiés, commandes exécutées, résultats des tests, limites, points à valider et instructions de vérification manuelle. **Ne jamais modifier des secrets de production ou démarrer un déploiement public sans accord explicite.**

Statuts possibles : `todo`, `ready`, `in_progress`, `in_review`, `accepted`, `blocked`.

## Lot L0 — Fondation technique — peut commencer immédiatement

| Ticket | Travail | Résultat vérifiable | Dépendance |
|---|---|---|---|
| L0-01 | Créer monorepo `pnpm` workspaces avec `apps/web` (Next.js/TS), `apps/api` (NestJS/TS), `packages/shared` (types/schémas communs, sans logique métier prématurée). | Installation fraîche et démarrage dev documentés ; scripts cohérents ; lockfile commité. | Aucune |
| L0-02 | Définir conventions, `AGENTS.md`, README et structure `docs/product`, `docs/architecture`, `docs/adr`. | Conventions lisibles, tâches reproductibles, architecture documentée. | L0-01 |
| L0-03 | Configurer ESLint/format, TypeScript strict, test runner API/web et scripts `lint`, `typecheck`, `test`, `build`. | Tous les scripts passent sur base vierge. | L0-01 |
| L0-04 | Ajouter service PostgreSQL **local uniquement** via Compose ; `.env.example` sans secrets ; stratégies de config validation. | Service DB local démarre, aucune clé réelle versionnée, instructions setup. | L0-01 |
| L0-05 | Ajouter endpoint API `GET /v1/health`, page Next.js de diagnostic non sensible et configuration CORS contrôlée. | Smoke test API + web + validation configuration, sans auth fictive. | L0-01/03 |
| L0-06 (différé) | Configuration GitHub Actions **après décision de publier le projet sur GitHub**. Aucune CI distante en phase locale. | CI vérifiable après push initial. | L0-03 + accord de publication |

**Gate L0 :** sur clone vierge, `pnpm install`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` réussissent ; le compose de DB fonctionne ; health répond ; aucune logique métier, migration ou secret de prod inventé.

## Lot L1 — Identité, tenants, établissements, permissions

| Ticket | Travail | Critère de sortie | Tests |
|---|---|---|---|
| L1-01 | Schéma de base `users`, `tenants`, `tenant_memberships`, `locations` et migrations. | tenant scope et index composés documentés, migrations rollback-safe. | T08 |
| L1-02 | Login, inscription, vérification email, reset, sessions sécurisées et MFA owner/admin. | Jetons expirables, rate-limit, anti-enumeration. | US-01 |
| L1-03 | Création tenant/site, rôle owner et guards RBAC/location. | Aucun `tenant_id` arbitraire accepté du client. | T08 |
| L1-04 | Invitation, affectation et révocation employé. | Révocation effective même sur session existante. | US-03 |

## Lot L2 — Programme de tampons (après D04/D05/D11)

| Ticket | Travail | Critère de sortie | Tests |
|---|---|---|---|
| L2-01 | Entités programme/règles versionnées et récompense descriptive. | Seuil N positif, contraintes serveur, règles historiques immuables. | T02 |
| L2-02 | CRUD brouillon / publication / suspension, quotas au serveur. | Publication bloquée si plan/quota invalide. | T02 |
| L2-03 | Vue liste S09, constructeur simplifié S10 et aperçu web S11. | Étapes et erreurs visibles, mobile responsive. | T02 |
| L2-04 | Lien opaque d'inscription / QR imprimable S12. | Aucun identifiant personnel dans le QR, lien suspendable. | T02/T03 |

## Lot L3 — Adhésion et carte web (après D07)

| Ticket | Travail | Critère de sortie | Tests |
|---|---|---|---|
| L3-01 | `customers`, `loyalty_accounts`, `consent_records`, règles de dédup. | Un compte actif par client/programme ; refus marketing respecté. | T03 |
| L3-02 | Inscription publique S13 avec rate-limit, validation et double soumission. | Pas de PII dans URL publique ; pas d'inscription en double. | T03 |
| L3-03 | Carte web de consultation et récupération sécurisée S14. | Accès non devinable, révocation côté serveur. | T14 |

## Lot L4 — Ledger, scan, récompense, corrections (après D04–D07/D11)

| Ticket | Travail | Critère de sortie | Tests |
|---|---|---|---|
| L4-01 | Ledger immutable, audit, idempotence, outbox transactionnelle. | Solde recalculable, unique par tenant/acteur/opération. | T06/T08 |
| L4-02 | Résolution QR lecture seule avec droits tenant et site. | Scan ne mute rien, carte invalide rejetée. | T08/T14 |
| L4-03 | API crédit 1 tampon avec verrou et retry sûr. | Une seule écriture pour une même clé/payload. | T06 |
| L4-04 | Intention de récompense et consommation transactionnelle. | Double consommation du même droit impossible ; conflits cohérents. | T07 |
| L4-05 | Corrections compensatoires manager avec justification. | Ledger immuable ; pas de solde négatif automatique. | US-12 |
| L4-06 | PWA scanner S15–S17 + historique S18. | Réseau indisponible explicite ; action toujours confirmée. | T06/T07/T14 |

## Lot L5 — Exploitation commerçant

| Ticket | Travail | Critère de sortie | Tests |
|---|---|---|---|
| L5-01 | CRM minimum S19/S20, consentement, audit, confidentialité. | PII minimisée, pagination et scope tenant/site. | T08/T12 |
| L5-02 | Dashboard S08 avec métriques définies et filtres. | Pas de « chiffre d'affaires » sans POS. | US-13 |
| L5-03 | Workflow de droits client (export et anonymisation selon politique). | Opérations traçables et validation juridique. | T12 |

## Lot L6 — Apple / Google Wallet

| Ticket | Travail | Critère de sortie | Tests |
|---|---|---|---|
| L6-01 | Service émission/MAJ abstrait, outbox, état sync et mocks. | Panne provider ne modifie pas le ledger. | T11 |
| L6-02 | Apple PassKit : identité de pass, signature `.pkpass`, web service, APNs. | Test iPhone physique, mise à jour pass. | T04/T11/T14 |
| L6-03 | Google Wallet : issuer, classe/objet, lien signé, PATCH. | Test Android physique, publishing access avant émission publique. | T05/T11/T14 |

## Lot L7 — Gestion commerciale manuelle (sans Stripe)

| Ticket | Travail | Critère de sortie | Tests |
|---|---|---|---|
| L7-01 | `plans`, quotas/entitlements et demandes de souscription. | Statut `pending_payment` sans accès payant automatique. | T01 adapté |
| L7-02 | Superadmin S25 : registre de règlement et validation manuelle idempotente. | Seul superadmin active et renouvelle ; preuves et audit. | T09 adapté |
| L7-03 | S07 et S24 : choix plan, consignes de paiement, statut, dates. | Aucun checkout ni numéro de carte bancaire. | T01/T09 adaptés |
| L7-04 | Expiration, grâce, suspension et application des quotas au serveur. | Statuts déterministes et récupération d'accès documentée. | T09 adapté |

## Lot L8 — Sécurité, conformité et lancement

| Ticket | Travail | Critère de sortie | Tests |
|---|---|---|---|
| L8-01 | Tests E2E et charge/concurrence sur vrais flows. | T02/T03/T06/T07/T08/T11/T14 réussis en staging. | Gate B |
| L8-02 | CI/CD staging/prod, logs, alertes, sauvegardes/restauration. | T10 réussi, secret manager, rollback/reprise. | T10 |
| L8-03 | Pages publiques, notices et procédures de paiement local validées. | Prêt à vendre au Maroc après validation externe des obligations applicables. | Gate C |
| L8-04 | Tests Apple/Google réels et recette commerciale. | T01/T04/T05/T09 adaptés, statut de publication fournisseurs vérifié. | Gate C |

## Ordre recommandé

1. **Maintenant :** L0-01 → L0-05 en local (aucune logique métier). L0-06 est différé jusqu’à la publication GitHub.
2. **En parallèle de L0 :** arbitrer les règles D04–D07/D11 + grille commerciale D02/D03, sécuriser marque et comptes Wallet.
3. **Après Gate A :** L1, L2, L3, L4 ; une démonstration fonctionnelle dès que L4 est fini.
4. **Ensuite :** L5 + L6 + L7, avec intégrations Wallet commencées assez tôt pour ne pas découvrir un blocage de certification en fin de parcours.
5. **Enfin :** L8, pilote, correction, lancement public.

## Points de vigilance

- **Aucune date de livraison garantie** avant estimation par tickets et disponibilité des comptes externes.
- Les règles de points, cashback, NFC, géolocalisation, campagnes massives, parrainage et Stripe sont **hors MVP**.
- Les tests hérités du classeur T01 et T09 parlent de Stripe : ils doivent être **réécrits** pour l'activation manuelle, sans supprimer leurs intentions de contrôle de droits/idempotence.
- Le statut de la checklist XLSX est « À exécuter » : rien n'est encore validé par des tests réels.
