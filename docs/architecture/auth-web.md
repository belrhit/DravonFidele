# Interfaces d’authentification L1-02B

Depuis l’accueil local à l’adresse `http://127.0.0.1:3404`, les liens mènent à `/inscription` et `/connexion`. Après inscription, `/verification-email` attend un lien de vérification. `/dashboard` interroge `GET /v1/auth/me` côté serveur à chaque lecture avec une session, sans cache. Il redirige les sessions absentes, expirées ou révoquées vers la connexion. Les comptes non vérifiés sont dirigés vers la vérification email. Si l’API est indisponible, l’écran d’erreur ne divulgue aucune donnée de compte.

Les champs d’inscription suivent le contrat API existant. Les valeurs régionales proposées sont `Africa/Casablanca` et `fr-MA`. Le nom de la personne et le choix du rôle n’appartiennent pas à ce contrat. Le dashboard affiche les entreprises actives renvoyées par l’API.

## Configuration locale

Le Web utilise `API_PORT` à l’exécution, avec la valeur par défaut `4404`. Les requêtes mutantes sont faites par le navigateur avec des cookies. `WEB_ORIGIN` doit correspondre à l’adresse réellement ouverte dans le navigateur, par défaut `http://127.0.0.1:3404`. L’API contrôle cette origine et les cookies restent HttpOnly. Pour le développement HTTP, laisser `AUTH_COOKIE_SECURE` absent ou à `false`. Le Web ne conserve aucun jeton dans le stockage du navigateur.

### Boîte de vérification locale

Le transport par défaut ignore les envois. Pour la recette, ajouter `AUTH_LOCAL_EMAIL=true` au fichier `.env` et relancer **uniquement l’API du projet**. L’API écrit un fichier JSON par nouvelle inscription dans `apps/api/.auth-mail/`. Le dossier est privé et ignoré par Git. Les fichiers sont lisibles et modifiables uniquement par l’utilisateur courant. La boîte est réservée aux origines sur `127.0.0.1` et refusée en production. Aucun email réel n’est envoyé.

Le JSON contient un lien local. Ouvrir le lien du compte de recette depuis le fichier privé. Garder ces fichiers hors des captures d’écran et des logs, puis supprimer les fichiers de recette devenus inutiles. Le jeton circule dans le fragment du lien. La page enlève ce fragment de l’adresse, garde le jeton en mémoire jusqu’à confirmation et l’envoie dans le corps JSON à l’API. Un lien consommé ou expiré est refusé.

## Recette sur le Mac

1. Démarrer PostgreSQL du projet s’il est arrêté, puis lancer `pnpm db:migrate` et `pnpm dev` si les services du projet sont arrêtés. Si seule l’option de boîte locale a changé, relancer l’API du projet pour la charger.
2. Ouvrir `/inscription`. Essayer un mot de passe court, puis inscrire une entreprise avec une adresse de recette inédite. Le Web affiche l’étape de vérification.
3. Essayer de se connecter avec un mauvais mot de passe, puis avec le bon. Le compte non vérifié reste sur l’étape de vérification. Ouvrir directement `/dashboard` pour confirmer le contrôle serveur.
4. Ouvrir le lien de la boîte locale et confirmer. Le dashboard affiche l’entreprise et l’adresse vérifiée. Rouvrir le lien pour confirmer le refus de réutilisation.
5. Se déconnecter et rouvrir directement `/dashboard`. Le navigateur revient à la connexion. Répéter à une largeur mobile et au clavier.
6. Exécuter `pnpm --filter @fidelite/web test`, `pnpm test:db` et `pnpm verify`. Les tests HTTP utilisent une instance Next.js isolée et des ports éphémères. Les tests de parcours combinent le HTML de Next.js et des appels directs à l’API réelle avec des cookies de test. Les fixtures utilisent des schémas PostgreSQL séparés des données de développement.
