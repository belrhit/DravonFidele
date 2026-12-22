# Configuration et versions de fidélité

L2-01 ajoute deux moteurs, `STAMPS` et `POINTS`, et réserve la gestion à un Owner actif dont l’adresse est vérifiée, sur une entreprise active. La session commerçante détermine les adhésions autorisées. Le tenant dans l’URL sert à choisir parmi ces adhésions. La permission Tech Admin seule n’ouvre aucun droit sur ces routes.

## Contrats HTTP

Préfixe `/v1/tenants/:tenantId/loyalty`. Les écritures suivent les conventions L1, avec cookie de session, origine Web autorisée et corps JSON. Les réponses privées utilisent `Cache-Control: no-store`. Les erreurs suivent le format `{ statusCode, message }`. Un refus de configuration indique le premier champ ou la première règle en erreur.

| Méthode | Route relative                                      | Réponse                                                        |
| ------- | --------------------------------------------------- | -------------------------------------------------------------- |
| GET     | `/locations`                                        | Établissements actifs de l’entreprise, avec identifiant et nom |
| GET     | `/programs`                                         | Programmes et état global `UNPUBLISHED` ou `PUBLISHED`         |
| POST    | `/programs`                                         | 201, programme et premier brouillon                            |
| GET     | `/programs/:programId`                              | Programme, brouillon éventuel et historique des publications   |
| GET     | `/programs/:programId/versions`                     | Résumés des versions publiées                                  |
| GET     | `/programs/:programId/versions/:versionId`          | Version publiée complète                                       |
| GET     | `/programs/:programId/versions/:versionId/rewards`  | Récompenses du brouillon ou de la version publiée              |
| POST    | `/programs/:programId/versions/:versionId/edit`     | 200, brouillon mis à jour                                      |
| POST    | `/programs/:programId/versions/:versionId/validate` | 200, `{ valid: true, revision }`                               |
| POST    | `/programs/:programId/versions/:versionId/publish`  | 200, version publiée                                           |
| POST    | `/programs/:programId/versions/:versionId/derive`   | 201, brouillon dérivé                                          |

La création prend `{ engine, configuration, locationIds }`. L’édition remplace la configuration et les établissements avec `{ revision, configuration, locationIds }`. Vérification et publication prennent `{ revision }` et travaillent sur le brouillon enregistré. La dérivation prend `{}` et copie la version publiée de l’URL. Un programme conserve le moteur choisi à sa création et admet un brouillon à la fois. Les versions portent les états `DRAFT` et `PUBLISHED`, une identité stable, un numéro, une révision d’édition et, à la publication, l’auteur et l’horodatage.

Une session absente retourne 401. Une adhésion ou un rôle insuffisant retourne 403. Une ressource absente du périmètre autorisé retourne 404. Un brouillon obsolète, déjà publié ou déjà présent au moment d’une dérivation retourne 409. Les erreurs de configuration ou de contrat retournent 400. Après un 409, relire le détail du programme avant de réessayer.

## Configuration

Les montants sont en unités mineures de la devise de la version, par défaut le MAD. Les nombres sont des entiers exacts. `LOYALTY_CONFIGURATION_MAX_INTEGER` permet d’appliquer un plafond opérationnel aux valeurs numériques à l’écriture et à la validation. En l’absence de réglage, la borne technique est `Number.MAX_SAFE_INTEGER`. Le plafond produit reste à calibrer. Les pourcentages de remise sont en points de base et plafonnés à 10 000.

- `name` est requis. `description` et `currency` sont facultatifs. Le serveur renvoie `schemaVersion: 1`.
- Pour les tampons, `earning.units` vaut 1 par défaut. Pour les points, `earning.mode` est `FIXED` avec `units`, `PROPORTIONAL` avec `units` et `amountMinor`, ou `TIERS` avec une liste de `{ minimumMinor, units }`. Le brouillon initial à points peut omettre le mode. `rounding` accepte `FLOOR` par défaut, `CEIL` ou `HALF_UP`.
- `eligibility` accepte `minimumMinor`, `maximumMinor`, `conditions` et `exclusions`. Les deux textes sont descriptifs. `limits` accepte `perTransaction` et la paire `perPeriod`, `periodDays`.
- `expiration` accepte `{ mode: 'NONE' }` par défaut, `{ mode: 'DURATION', days }` ou `{ mode: 'DATE', date }` avec une date calendaire ISO. Les programmes à points peuvent définir des `levels` descriptifs avec `{ name, minimumUnits }`.
- `rewards` accepte des articles offerts (`ITEM`), remises fixes (`FIXED_DISCOUNT`, `discountMinor`), remises proportionnelles (`PERCENT_DISCOUNT`, `discountBasisPoints`) et avantages personnalisés (`CUSTOM`). Une entrée contient `name`, `type`, `cost` strictement positif, et peut contenir `description`, `eligibility`, `availabilityLimit`, `locationIds`, `terms` et `enabled`.
- Une liste d’établissements de programme vide autorise zéro établissement. Une récompense sans sélection propre hérite de la liste du programme. Toute sélection propre doit appartenir à cette liste.

## Intégrité et exploitation

La migration additive `20261130000000_loyalty_programs` ajoute les tables programmes, versions et liens d’établissements ainsi que quatre actions au journal d’audit existant. Les clés étrangères composites lient tenant, programme, version, auteur et établissements. Les contraintes protègent l’unicité du numéro et l’unicité du brouillon. Les déclencheurs protègent le moteur, l’identité d’une version et les données et liens d’une version publiée, y compris contre un UPDATE ou DELETE direct. La configuration JSONB contient les récompenses et paramètres métier. PostgreSQL contrôle la forme objet et protège le document publié. Le service valide les champs, les valeurs, les contradictions détectables et l’inclusion des établissements de récompense. Les écritures SQL d’exploitation doivent passer par ce service pour bénéficier de la validation du contenu JSON.

Les mutations verrouillent le programme et vérifient la révision. La publication vérifie les règles et les sites actifs puis fige la version et journalise l’action dans la même transaction. L’état global est dérivé de l’existence d’une publication. Une version publiée reste adressable par tenant, programme et identifiant pour une future adhésion ou un ciblage de campagne explicite.

Avant migration locale, conserver une sauvegarde conforme à la procédure L1. Pour un repli applicatif, conserver le schéma et les données de fidélité. Après les premières écritures L2, conserver un client Prisma qui connaît les nouvelles valeurs du journal d’audit. Si le binaire L1 d’origine doit être utilisé, restaurer une sauvegarde antérieure sur une instance locale séparée et vérifier les données restaurées avant de changer de connexion. Les suites d’intégration emploient des schémas de test isolés.

## Recette locale

1. Dans le dépôt, installer les dépendances avec `pnpm install --frozen-lockfile`. Préparer `.env` selon le guide local sans remplacer un fichier existant. Démarrer le PostgreSQL du projet avec `pnpm db:up`, lancer `pnpm db:migrate`, vérifier avec `pnpm db:status`, puis démarrer les applications avec `pnpm dev`.
2. Ouvrir `http://127.0.0.1:3404/dashboard/programmes` avec un Owner vérifié. Pour tester les sélections, utiliser un tenant de recette avec au moins un établissement actif dans la table L1 `locations`. L’inscription L1 ne crée aucun établissement. La suite PostgreSQL crée ses propres établissements dans son schéma isolé. Pour préparer un tenant dédié à la recette navigateur, relever son identifiant dans `GET /v1/auth/me` puis, dans une session `psql` connectée à la base locale du projet, insérer un site de recette après avoir remplacé `UUID_DU_TENANT_DE_RECETTE`.
   ```sql
   INSERT INTO locations (tenant_id, name, status, timezone)
   SELECT id, 'Établissement de recette L2-01', 'active', timezone
   FROM tenants
   WHERE id = 'UUID_DU_TENANT_DE_RECETTE'::uuid AND status = 'active';
   ```
3. Créer un programme à tampons, configurer un coût de récompense strictement positif, choisir un établissement, enregistrer, vérifier puis confirmer la publication. Ouvrir la version publiée, dériver un brouillon, changer le coût, publier la version suivante et vérifier que la première affiche toujours son coût d’origine.
4. Créer un programme à points, tester un ratio avec un montant nul puis un ratio valide. Vérifier l’état du brouillon avant publication. Exécuter `pnpm verify` pour les tests de migration, permissions, concurrence et régression.
