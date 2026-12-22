# Administration plateforme L1-03A

## Autorisations

`platform_admins` contient les autorisations globales, identifiées par l’utilisateur et révocables par `revoked_at`. `tenant_memberships.role = owner` continue de représenter le propriétaire d’une seule entreprise à la fois par appartenance. L’inscription publique crée uniquement un compte commerçant et son appartenance propriétaire. Les contrats `/v1/auth/me` et dashboard commerçant restent identiques.

Le guard plateforme résout le cookie existant à chaque requête. Il exige une session active, un email vérifié, une autorisation globale en cours et un compte dédié sans appartenance commerçante. Un compte qui acquiert une appartenance ou perd son autorisation globale cesse d’accéder à la plateforme dès la requête suivante. Les rôles et identifiants envoyés par le client ne participent jamais à la décision. Les seules permissions effectives dans ce ticket sont la consultation de l’identité plateforme et la lecture de métadonnées des entreprises.

Les routes sont désactivées par défaut. `PLATFORM_ADMIN_LOCAL=true` autorise les connexions venant de `127.0.0.1` avec une origine Web configurée sur la boucle locale. Le mode est refusé si `NODE_ENV=production`. L’assurance `local_password_verified_email` représente une session par mot de passe avec email vérifié. Elle ne représente pas une MFA. Avant tout accès public, ajouter l’enrôlement TOTP ou passkey, la preuve récente du second facteur liée à la session et la révocation des preuves et facteurs. La règle locale ne doit pas servir à activer un déploiement.

## Contrat REST

| Route                      | Paramètres                                                                                                                                 | Réponse autorisée                                                                                                                              |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /v1/platform/me`      | Aucun                                                                                                                                      | `{ user: { id, email }, permission: 'platform_admin', assurance: 'local_password_verified_email' }`                                            |
| `GET /v1/platform/tenants` | `limit` entier de 1 à 50, défaut 20. `offset` entier de 0 à 10000, défaut 0. `status` facultatif, exact, de forme `[a-z][a-z0-9_-]{0,31}`. | `{ items, limit, offset, nextOffset }`. Chaque élément contient `id`, `legalName`, `slug`, `status`, `timezone`, `defaultLocale`, `createdAt`. |

Les résultats sont triés par date de création décroissante, puis UUID croissant. `nextOffset: null` indique la fin ou la borne de pagination. Le filtre `status` permet de réduire le périmètre au-delà de cette borne. Les doublons de paramètres et les champs inconnus renvoient `400`. En mode local, une session inexistante, expirée ou révoquée renvoie `401`. Un compte sans droit, une origine non autorisée ou un mode désactivé renvoie `403`. Toutes les réponses utilisent `Cache-Control: no-store`. Les routes sont en lecture seule. Les mutations d’authentification continuent à valider l’origine et le type JSON.

Le limiteur en mémoire borne les lectures à 120 tentatives par IP et 60 par acteur par fenêtre de 15 minutes. Les événements d’audit enregistrent action, date, résultat et identifiant de l’acteur lorsqu’il est connu. Pour les commandes locales, ils enregistrent l’UID du système et l’identifiant de la cible lorsqu’il est connu. Les refus sont tracés, avec une borne sur les écritures après saturation du quota IP. Les réponses et l’audit ne contiennent aucun secret, filtre brut, historique client ni donnée de fidélité.

## Provisionnement et récupération sur le Mac

1. Depuis la racine, activer `PLATFORM_ADMIN_LOCAL=true` et `AUTH_LOCAL_EMAIL=true` dans `.env`, puis appliquer `pnpm db:migrate`. Redémarrer uniquement l’API du projet pour prendre en compte les variables. Les ports et le projet Compose restent configurables comme auparavant.
2. Exécuter la commande dans un terminal Bash ou Zsh avec une adresse dédiée. Le mot de passe doit être saisi sans écho dans une variable shell temporaire, lue par stdin. Éviter un terminal qui trace les commandes.

   ```bash
   printf 'Mot de passe du compte dédié : ' >&2
   IFS= read -rs platform_password
   printf '\n' >&2
   printf '%s\n' "$platform_password" | pnpm platform:admin provision admin-dedie@example.invalid
   unset platform_password
   ```

   Adapter l’adresse à la recette. Une adresse commerçante existante est refusée. Répéter `provision` sur le même compte dédié actif conserve le mot de passe, l’autorisation et le jeton existants, avec une trace `unchanged`.

3. Ouvrir le lien privé de vérification dans `apps/api/.auth-mail/` et confirmer l’adresse. Se connecter avec le compte dédié via `/connexion`. Depuis l’origine Web locale, la console du navigateur permet de tester les lectures en utilisant le cookie HttpOnly sans le lire.

   ```js
   await fetch('http://127.0.0.1:4404/v1/platform/me', {
     credentials: 'include',
   }).then((response) => response.json());
   await fetch('http://127.0.0.1:4404/v1/platform/tenants?limit=10', {
     credentials: 'include',
   }).then((response) => response.json());
   ```

   Adapter le port à `API_PORT` si nécessaire. Vérifier un refus avec une session commerçante et avec une session fermée.

4. Pour une récupération autorisée, utiliser la même saisie avec `pnpm platform:admin recover <adresse-dédiée>`. Confirmer l’identité du compte et l’autorisation de l’opérateur avant d’agir. La commande remet le mot de passe et révoque toutes les sessions. Si le compte attend encore la vérification, elle invalide les anciens liens et en écrit un nouveau dans la boîte privée. Elle refuse de rétablir une autorisation révoquée.
5. Lancer `pnpm test:db` puis `pnpm verify`. La recette d’intégration construit un schéma temporaire, applique les anciennes migrations, y inscrit un propriétaire, puis rejoue la mise à niveau plateforme avant les assertions.

La procédure de récupération dépend de l’accès local et des droits PostgreSQL de l’opérateur. Elle n’a aucun endpoint public. Les migrations sont additives. La version précédente de l’API peut continuer à utiliser les tables historiques. Aucun état d’abonnement ni espace d’administration Web ne fait partie de ce lot.
