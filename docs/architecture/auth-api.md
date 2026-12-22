# Authentification API L1-02A

Les routes se trouvent sous `/v1/auth`. En développement, l'API écoute sur `http://127.0.0.1:4404` et l'origine Web autorisée est `http://127.0.0.1:3404`. Le navigateur utilise `credentials: 'include'`. Employer la même adresse `127.0.0.1` pour les deux services.

| Méthode et chemin    | Corps JSON                                             | Réponse                                                                                                                                                                          |
| -------------------- | ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /register`     | `email`, `password`, `legalName`, `timezone`, `locale` | `202 {"status":"accepted"}` pour une inscription créée ou un email déjà enregistré.                                                                                              |
| `POST /login`        | `email`, `password`                                    | `204` et cookie de session. Identifiants incorrects, compte absent ou inactif donnent le même `401`.                                                                             |
| `GET /me`            | Aucun                                                  | `200` avec `user: { id, email, emailVerified }`, `expiresAt` au format ISO 8601 et `memberships: [{ tenantId, role, legalName }]`. Session absente, expirée ou révoquée → `401`. |
| `POST /logout`       | `{}`                                                   | `204`, révocation de la session présentée et effacement du cookie.                                                                                                               |
| `POST /verify-email` | `token`                                                | `204` si consommé. Jeton inconnu, expiré ou déjà consommé → `400`.                                                                                                               |

Chaque POST requiert un `Origin` égal à `WEB_ORIGIN` et le type `application/json`. Une origine fournie sur GET doit également correspondre. Les requêtes acceptent uniquement les champs du tableau, sans paramètres de requête. Erreurs JSON au format `{ statusCode, message }`. Une entrée invalide renvoie `400`, une origine refusée `403`, un corps de plus de 16 Kio `413` et un dépassement de quota `429`. Les réponses d'authentification désactivent le cache.

L'email ASCII est nettoyé, mis en minuscules et unique en base. Le mot de passe d'inscription compte au moins 12 unités UTF-16, avec un maximum de 128 unités et 256 octets. Le nom légal est nettoyé et limité à 160 unités. `timezone` est un fuseau reconnu par Intl, par exemple `Africa/Casablanca`, et `locale` une balise reconnue et canonicalisée, par exemple `fr-MA`. L'entreprise reçoit un slug opaque généré côté serveur. L'appartenance owner et les identifiants de relation sont fixés par le serveur dans une seule transaction.

Un utilisateur peut se connecter, lire le statut de sa propre session et se déconnecter avant vérification. Jusqu'à vérification, `memberships` reste vide et aucun accès métier n'est accordé. Après vérification, la liste contient uniquement les appartenances et entreprises actives de l'utilisateur de la session. Les autorisations globales et leur journal sont décrits dans le [contrat plateforme](platform-access.md). La résolution de l’entreprise active relève du contrôle d’accès commerçant.

## Mesures de sécurité

- Le hachage utilise scrypt asynchrone de Node.js avec `N=65536, r=8, p=2`, sel aléatoire de 16 octets et comparaison à temps constant. Ce choix évite une dépendance native supplémentaire. Une dérivation factice s'applique aux comptes absents ou sans empreinte.
- Sessions opaques aléatoires de 32 octets, expirant après 8 heures. PostgreSQL conserve leur SHA-256. Une connexion réussie remplace la session présentée. Le cookie est `HttpOnly`, `SameSite=Strict`, limité à l'hôte et à `Path=/`. En HTTPS, `AUTH_COOKIE_SECURE=true` sélectionne `Secure` et le préfixe `__Host-`. En production, `Secure` est obligatoire. Le mode HTTP local laisse la variable absente ou à `false`.
- La vérification email utilise un jeton aléatoire de 32 octets, valable 24 heures, stocké par empreinte SHA-256. Sa consommation et la vérification du compte sont atomiques. Le port `VerificationTransport` reçoit le jeton après la transaction. Le transport local par défaut ignore l'envoi. Les tests injectent un transport mémoire. Une [boîte privée facultative](auth-web.md#boîte-de-vérification-locale) permet la recette locale. La livraison réelle et le renvoi restent à intégrer.
- La borne locale, en mémoire par processus, est de 10 inscriptions, 20 connexions et 20 vérifications par IP et par fenêtre de 15 minutes, ainsi que 8 tentatives de connexion par email dans la même fenêtre. Le serveur utilise l'adresse du socket et ne se fie pas à `X-Forwarded-For`. Quatre dérivations scrypt peuvent être actives à la fois. Les compteurs repartent à zéro au redémarrage.
- Les erreurs publiques sont filtrées. L'API ne journalise ni mot de passe, ni jeton, ni empreinte. La migration conserve les comptes historiques avec une empreinte nullable. Ils ne peuvent pas se connecter par mot de passe tant qu'un parcours d'activation ne leur fournit pas d'identifiant utilisable.

## Recette locale

```bash
pnpm db:migrate
pnpm db:status
pnpm test
pnpm test:db
pnpm verify
```

Les tests PostgreSQL appliquent les migrations dans des schémas dédiés, y créent des fixtures et suppriment uniquement ces schémas à la fin.
