# SaaS fidélité — fondation locale

Le lot L0 fournit les processus Web et API ainsi qu'une instance PostgreSQL de développement. Le [backlog](docs/product/03_Backlog_Codex_MVP_V1.0.md), les [conventions](AGENTS.md) et l'[architecture](docs/architecture/local.md) décrivent le périmètre.

## Prérequis

Node.js 22 à partir de 22.22.0, Corepack ou pnpm 10.32.1, et Docker avec le plugin Compose v2. La première installation peut nécessiter le registre npm et le téléchargement de l'image officielle PostgreSQL. Les applications et la base s'exécutent sur le poste.

## Démarrage

Depuis la racine, activer pnpm avec `corepack enable pnpm` si nécessaire. Le poste doit disposer de `lsof`.

```bash
pnpm install --frozen-lockfile
test -f .env || cp .env.example .env
# Définir le mot de passe PostgreSQL local dans .env
# Si .env existe déjà, y mettre à jour les ports et l’origine CORS éventuelle
pnpm ports:check
pnpm db:up
pnpm db:migrate
pnpm dev
```

Les lanceurs vérifient avec `lsof` les ports des services qu'ils démarrent. Si un port est occupé, choisir une autre valeur dans `.env` et relancer la vérification sans arrêter le service qui l'occupe. Si le PostgreSQL de ce projet tourne déjà, passer directement à `pnpm dev`.

Ouvrir [le diagnostic Web](http://127.0.0.1:3404). La page affiche un lien vers l'API correspondant à `API_PORT`. Avec les valeurs par défaut, vérifier l'API et la base dans un autre terminal.

```bash
curl --fail http://127.0.0.1:4404/v1/health
docker compose -p saas_fidelite ps postgres
docker compose -p saas_fidelite exec -T postgres sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" psql -h 127.0.0.1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT 1"'
```

L'API renvoie HTTP 200 et `{"status":"ok"}`. Après une modification TypeScript côté API, relancer `pnpm dev` ou `pnpm --filter @fidelite/api dev`. Après une modification des ports, relancer les processus concernés. Arrêter les applications avec Ctrl+C et la base du projet avec `docker compose -p saas_fidelite down`.

Compose utilise le projet `saas_fidelite`, le réseau `saas_fidelite_default` et le volume `saas_fidelite_postgres-data`. Le volume persiste entre deux démarrages. Un volume d'un ancien nom de projet demeure distinct et les nouveaux paramètres d'initialisation PostgreSQL s'appliquent à la création du volume.

| Variable            | Défaut ou exemple             | Usage                                                                       |
| ------------------- | ----------------------------- | --------------------------------------------------------------------------- |
| `WEB_PORT`          | `3404`                        | Port hôte du Web                                                            |
| `API_PORT`          | `4404`                        | Port hôte de l'API et construction de son URL dans le Web                   |
| `POSTGRES_PORT`     | `5444`                        | Port hôte du PostgreSQL local. Le conteneur écoute sur 5432.                |
| `WEB_ORIGIN`        | `http://127.0.0.1:<WEB_PORT>` | Surcharge facultative de l'origine CORS exacte, sans chemin ni barre finale |
| `POSTGRES_DB`       | `fidelite_dev`                | Nom de la base locale                                                       |
| `POSTGRES_USER`     | `fidelite_local`              | Rôle PostgreSQL local                                                       |
| `POSTGRES_PASSWORD` | Valeur à définir localement   | Mot de passe du rôle                                                        |

Les lanceurs chargent le fichier `.env` à la racine. Les variables déjà exportées dans le terminal ont priorité. L'origine CORS suit automatiquement `WEB_PORT` lorsque `WEB_ORIGIN` est vide ou absent. Utiliser l'adresse `127.0.0.1` dans le navigateur avec cette configuration.

## Recette locale

L'API utilise les variables PostgreSQL existantes pour ouvrir une connexion à `127.0.0.1`. Elle vérifie la connexion au démarrage. La route HTTP `/v1/health` reste un indicateur de vie du processus.

```bash
pnpm db:migrate
pnpm db:status
pnpm test:db
```

`db:migrate` applique les migrations SQL versionnées et peut être relancé. Le test réel nécessite une base locale démarrée et un rôle autorisé à créer des schémas. Il installe les migrations dans un schéma dédié et retire uniquement ce schéma après le test. Voir la [note sur le schéma et les migrations](docs/architecture/donnees-initiales.md).

```bash
pnpm lint
pnpm format:check
pnpm typecheck
pnpm test
pnpm build
```

`pnpm verify` exécute cette séquence. Les tests démarrent de vrais serveurs HTTP locaux sur des ports éphémères. La séquence se termine par le test d'intégration PostgreSQL.

Next.js et React rendent la page Web. NestJS fournit la structure modulaire et utilise Express comme adaptateur HTTP, RxJS et reflect-metadata comme dépendances de runtime. TypeScript, ESLint avec typescript-eslint et Prettier couvrent compilation, analyse et formatage. Le runner intégré à Node exécute les tests.

## Authentification backend

Les contrats REST, les politiques de session et la configuration de `AUTH_COOKIE_SECURE` sont décrits dans la [documentation API Auth](docs/architecture/auth-api.md). Appliquer la migration avec `pnpm db:migrate` et exécuter `pnpm test:db` pour tester les parcours HTTP et PostgreSQL sur des schémas isolés.

## Interfaces d’authentification

Le Web fournit `/inscription`, `/connexion`, `/verification-email` et `/dashboard`. La [recette Web et la boîte de vérification locale](docs/architecture/auth-web.md) décrivent la configuration et le parcours à tester sur le Mac.

## Administration plateforme locale

La [procédure Tech Admin et les contrats plateforme](docs/architecture/platform-access.md) couvrent le provisionnement, la vérification et la récupération. Le mode local est désactivé par défaut.

## Publication ultérieure

Après décision explicite de publier, vérifier les exclusions de `.gitignore` et rechercher les secrets dans les fichiers et l'historique. Valider le verrou pnpm avec `pnpm install --frozen-lockfile` depuis une copie vierge. Créer le dépôt GitHub, ajouter le remote, pousser la branche et réaliser L0-06 en configurant GitHub Actions pour rejouer les vérifications.
