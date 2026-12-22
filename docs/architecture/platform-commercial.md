# Gestion commerciale L1-03B

Le module plateforme réutilise la session et l'autorisation Tech Admin de L1-03A. L'accès exige un compte dédié actif, un email vérifié et une autorisation globale non révoquée. Les mutations exigent aussi l'origine Web exacte, le type JSON et une URL sans paramètres de requête. Le mode reste réservé à la boucle locale avec `PLATFORM_ADMIN_LOCAL=true`, refusé en production. Les contrats `GET /v1/platform/me` et `GET /v1/platform/tenants` restent compatibles.

## Entreprises et périodes

- L'inscription conserve `active`. Les transitions administratives acceptées sont `inactive → active` (`activate`), `active → suspended` (`suspend`) et `suspended → active` (`reactivate`). La suspension exige un motif. La consultation conserve les éventuels autres états historiques. Une entreprise suspendue disparaît de la liste des appartenances actives. Le compte, sa session et son état de vérification restent valides.
- L'expiration et l'absence d'abonnement laissent accessibles la connexion, la vérification d'adresse, la déconnexion et l'espace commerçant selon les autorisations actuelles. Les états commerciaux ne pilotent aucun droit dans ce lot.
- Les périodes utilisent des colonnes PostgreSQL `date` et des chaînes REST `YYYY-MM-DD`. La comparaison utilise la date civile à Casablanca. Les dates de début et de règlement reçues sont comprises entre 1900 et 2199. L'anniversaire est calculé sur le calendrier, avec un 29 février ramené au 28 février l'année suivante. Le début est inclus et la fin exclue. Les horodatages d'audit, de création et de correction sont des instants UTC.
- Le catalogue démarre vide. Le prix annuel est un entier positif en unités minimales, jusqu'à 2 147 483 647. Les routes de création et de modification de plans acceptent MAD. Le stockage porte la devise sur le plan, le contrat et le règlement. L'archivage empêche de nouvelles souscriptions à ce plan. Les montants des abonnements existants restent ceux souscrits.
- Un renouvellement crée une période avec un plan actif et la référence à la période précédente du même tenant. Son début peut coïncider avec la fin précédente ou être postérieur. Une période non annulée peut avoir un seul successeur non annulé. Les périodes non annulées d'une même entreprise ne peuvent pas se chevaucher, y compris les périodes en attente de paiement.
- Une souscription est créée sans règlement. L'état commercial est calculé dans cet ordre. Annulation explicite `cancelled`, date de fin atteinte `expired`, solde restant `pending_payment`, période entièrement réglée et future `scheduled`, période entièrement réglée et courante `active`. L'état du règlement est distinct avec `unpaid`, `partial` ou `paid`. La lecture ne modifie aucune donnée métier. Elle écrit uniquement l'audit d'accès.

## Règlements et garanties

- L'administrateur confirme un règlement réellement reçu. Le montant entier doit être strictement positif, dans la devise du contrat et inférieur ou égal au solde. Le règlement peut être partiel. Sa date civile ne peut pas être future. Un règlement reçu peut être saisi après la fin d'une période, qui reste expirée. Une période annulée refuse les nouveaux règlements.
- Les moyens sont `bank_transfer`, `cash` et `other`. Ce dernier exige `methodDetail`. Une référence fournie est unique parmi les règlements valides d'une entreprise pour le même moyen de paiement. Une saisie sans référence est dédupliquée par sa clé d'idempotence. Le client doit conserver cette clé lors de toute nouvelle tentative du même règlement.
- Une annulation de règlement exige un motif et conserve la trace initiale. Le paiement annulé sort de la somme des règlements valides. L'annulation d'une période conserve ses paiements et ne déclenche aucun remboursement. Une correction de règlement reste possible sur une période annulée.
- Les mutations d'abonnement et de règlement reçoivent une clé UUID `key`, unique dans le tenant. La même clé et les mêmes champs normalisés retournent le même reçu. La même clé avec une action, une cible ou un contenu différent retourne `409`. L'écriture métier, la clé et l'audit de succès sont validés dans la même transaction. Le verrou de ligne entreprise sérialise les écritures concurrentes de période et de règlement.
- PostgreSQL vérifie l'absence de chevauchement via une exclusion GiST sans extension. Les clés étrangères composites associent le renouvellement à son entreprise, et le règlement à son entreprise, son abonnement et sa devise. Les index partiels empêchent deux successeurs valides ou deux règlements valides avec la même référence dans leur périmètre.
- L'audit générique conserve action, acteur, date, résultat et, pour les opérations autorisées identifiées, cible et tenant. Les motifs, références, notes, corps de requête, cookies et mots de passe n'y figurent pas. Les motifs restent dans l'historique métier dédié. Les refus sont tracés avec le limiteur existant.

## Contrat REST

Tous les chemins ci-dessous sont relatifs à `/v1/platform`. Les listes acceptent `limit` (1 à 50, défaut 20) et `offset` (0 à 10 000, défaut 0), et renvoient `{ items, limit, offset, nextOffset }`, classés par création décroissante puis UUID croissant. Les réponses sont sans cache. Les GET de détail et les POST refusent les paramètres de requête. Chaque POST renvoie `201 { id }`, y compris un rejeu idempotent. Les champs sont obligatoires sauf indication contraire.

| Méthode et chemin                                                                | Entrée ou réponse                                                                                                             |
| -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| GET `/tenants/:tenantId`                                                         | Métadonnées identiques à un élément de la liste historique.                                                                   |
| POST `/tenants/:tenantId/status`                                                 | `operation`, `reason` obligatoire pour `suspend`, facultatif sinon. Le reçu identifie la transition.                          |
| GET `/tenants/:tenantId/status-history`                                          | Événements de transition avec acteur, date, états et motif.                                                                   |
| GET `/tenants/:tenantId/audit`                                                   | Événements d'audit de ce tenant, avec acteur, date, action, cible et résultat.                                                |
| GET `/plans`                                                                     | Catalogue avec prix annuel, devise, horodatages et `archivedAt`.                                                              |
| POST `/plans`                                                                    | `code`, `name`, `description`, `annualPriceMinor`, `currency`.                                                                |
| POST `/plans/:planId/update`                                                     | `name`, `description`, `annualPriceMinor`, `currency`. Code immuable.                                                         |
| POST `/plans/:planId/archive`                                                    | Corps JSON vide.                                                                                                              |
| GET `/tenants/:tenantId/subscriptions`                                           | Périodes contractuelles avec états commercial et de paiement, total et solde.                                                 |
| POST `/tenants/:tenantId/subscriptions`                                          | `key`, `planId`, `startsOn`.                                                                                                  |
| GET `/tenants/:tenantId/subscriptions/:subscriptionId`                           | Une période contractuelle et ses états calculés.                                                                              |
| POST `/tenants/:tenantId/subscriptions/:subscriptionId/renew`                    | `key`, `planId`, `startsOn`.                                                                                                  |
| POST `/tenants/:tenantId/subscriptions/:subscriptionId/cancel`                   | `key`, `reason`.                                                                                                              |
| GET `/tenants/:tenantId/subscriptions/:subscriptionId/payments`                  | Historique des règlements, corrections incluses, avec dates et acteurs.                                                       |
| POST `/tenants/:tenantId/subscriptions/:subscriptionId/payments`                 | `key`, `amountMinor`, `currency`, `method`, `paidOn`. `methodDetail` pour `other`, `externalReference` et `note` facultatifs. |
| POST `/tenants/:tenantId/subscriptions/:subscriptionId/payments/:paymentId/void` | `key`, `reason`.                                                                                                              |

`400` signale une entrée invalide, `401` une session absente ou invalide, `403` un accès ou une origine refusée, `404` une ressource hors du périmètre demandé ou absente, `409` un conflit métier et `429` une limite atteinte. Aucun endpoint ne restitue de données de fidélité ou de consommateurs.

## Migration et recette

La migration ajoute les tables commerciales et étend l'audit existant. Elle ne crée aucun plan ni abonnement et ne modifie aucune ligne des comptes ou entreprises historiques. En cas de retour à la version précédente, conserver les tables et le journal. Une opération sur les données déjà saisies relève d'une restauration à partir d'une sauvegarde vérifiée ou d'une migration corrective. La suite d'intégration vérifie l'installation vierge et la mise à niveau dans des schémas dédiés.

Depuis la racine sur le Mac, avec PostgreSQL local démarré, exécuter `pnpm verify`. Pour rejouer uniquement la recette PostgreSQL, exécuter `pnpm test:db`. Lorsque la recette isolée est validée, `pnpm db:migrate` applique la migration à la base de développement et `pnpm db:status` en vérifie l'état.
