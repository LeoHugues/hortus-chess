# Déploiement

La production tourne sur le Coolify du VPS (https://coolify.thesweetspotgame.cloud), comme Companero et
The Sweet Spot : une image FrankenPHP construite depuis `docker/prod/Dockerfile`, derrière le proxy
Traefik de Coolify qui gère le HTTPS.

- Adresse : https://chess.thesweetspotgame.cloud
- Base : SQLite sur un volume (`/app/var/data/data_prod.db`), copiée chaque nuit dans `/app/var/backups`.
- Au démarrage du conteneur (`docker/prod/entrypoint.sh`) : cache, migrations, et les 250 problèmes
  fournis si la base n'en a aucun.

## Le circuit

1. Une branche, une pull request (à la main ou depuis une session Claude dans le cloud).
2. La CI (`.github/workflows/ci.yml`) : PHPUnit et lint, vitest et typecheck, construction de l'image.
3. Fusion dans `main` : la CI relance tout, puis demande à Coolify de déployer et attend qu'il ait fini.

L'auto-deploy de Coolify reste **coupé** : c'est la CI qui déclenche, seulement quand les tests passent.

Pour redéployer `main` sans nouveau commit : *Actions* → *CI* → *Run workflow* sur `main`.

## Mise en place (une seule fois)

### 1. Coolify : l'application

*+ New* → projet *Hortus Chess* (à créer), environnement *production* → *Public Repository* :

| Réglage | Valeur |
|---|---|
| Repository URL | `https://github.com/LeoHugues/hortus-chess` |
| Branch | `main` |
| Build Pack | `Dockerfile` |
| Base Directory | `/` |
| Dockerfile Location | `/docker/prod/Dockerfile` |
| Ports Exposes | `8080` |
| Domains | `https://chess.thesweetspotgame.cloud` |

**Environment Variables** (cocher *Is Literal* pour `DATABASE_URL`, à cause des `%`) :

| Clé | Valeur |
|---|---|
| `APP_SECRET` | 64 caractères hexadécimaux aléatoires (voir plus bas) |
| `DATABASE_URL` | `sqlite:///%kernel.project_dir%/var/data/data_prod.db` |
| `DEFAULT_URI` | `https://chess.thesweetspotgame.cloud` |
| `TRUSTED_PROXIES` | `private_ranges` |
| `APP_USER_AGENT` | `HortusChess/1.0 (+https://chess.thesweetspotgame.cloud)` |

Pour `APP_SECRET`, dans PowerShell :
`-join ((1..32) | ForEach-Object { '{0:x2}' -f (Get-Random -Maximum 256) })`

**Persistent Storage** → *+ Add* → *Volume*, trois fois :

| Nom | Destination Path |
|---|---|
| `hortus-chess-data` | `/app/var/data` |
| `hortus-chess-backups` | `/app/var/backups` |
| `hortus-chess-sessions` | `/app/var/sessions` |

**Scheduled Tasks** → *+ Add* : nom `sauvegarde-quotidienne`, commande
`php bin/console app:backup --no-interaction`, fréquence `30 3 * * *`.

**Advanced** : décocher *Auto Deploy*.

Puis *Deploy*. Le premier déploiement prend quelques minutes (un seul cœur sur le VPS).

### 2. Coolify : le jeton pour GitHub

*Keys & Tokens* → *API Tokens* : nom `github-hortus-chess`, permissions **deploy** et **read**
(read sert à suivre le déploiement). Copier le jeton : il n'est affiché qu'une fois.

L'identifiant de l'application (UUID) est dans l'adresse de sa page Coolify :
`…/project/…/environment/…/application/<UUID>`.

### 3. GitHub : secrets et variables

*Settings* → *Secrets and variables* → *Actions* :

- onglet **Secrets** : `COOLIFY_TOKEN` = le jeton ;
- onglet **Variables** :
  - `COOLIFY_URL` = `https://coolify.thesweetspotgame.cloud`
  - `COOLIFY_APP_UUID` = l'UUID de l'application
  - `APP_URL` = `https://chess.thesweetspotgame.cloud`

Ou en ligne de commande, depuis le dépôt :

```bash
gh secret set COOLIFY_TOKEN            # colle le jeton quand il est demandé
gh variable set COOLIFY_URL --body https://coolify.thesweetspotgame.cloud
gh variable set COOLIFY_APP_UUID --body <UUID>
gh variable set APP_URL --body https://chess.thesweetspotgame.cloud
```

Tant que ces valeurs manquent, la CI passe et signale simplement que le déploiement n'est pas configuré.

### 4. GitHub : protéger `main` (conseillé)

*Settings* → *Branches* → *Add classic branch protection rule* sur `main` : *Require a pull request before
merging* et *Require status checks to pass* (`PHP`, `TypeScript`, `Image de production`). Une PR ouverte
par une session Claude ne peut alors partir en production que tests au vert.

### 5. Le compte partagé (Pocket ID)

Les joueurs peuvent se connecter avec leur compte du serveur (https://id.thesweetspotgame.cloud) au lieu
d'un mot de passe propre à Hortus Chess.

1. **Pocket ID** → *Administration* → *OIDC Clients* → *Add OIDC Client* : nom `Hortus Chess`, *Callback
   URL* `https://chess.thesweetspotgame.cloud/connexion/sso/retour`, cocher **Public Client** et **PKCE**.
   Noter le *Client ID* (ce n'est pas un secret).
2. **Coolify**, variables de l'application : `SSO_ISSUER=https://id.thesweetspotgame.cloud` et
   `SSO_CLIENT_ID=<le Client ID>` (`SSO_NAME` vaut « The Sweet Spot » par défaut). Redéployer.

Sans ces variables, la page de connexion n'affiche simplement pas le bouton. Une première connexion crée le
joueur ; un joueur qui a déjà un mot de passe relie le compte depuis « Comptes liés » (jamais de rattachement
automatique par l'adresse e-mail, qui se change dans Pocket ID).

## La vraie base de problèmes

Les 250 problèmes fournis suffisent pour essayer. Pour ceux de Lichess (~1 million après filtrage, CC0),
depuis le *Terminal* de l'application dans Coolify :

```bash
cd /app/var/data
curl -fLO https://database.lichess.org/lichess_db_puzzle.csv.zst
php -d memory_limit=512M /app/bin/console app:puzzles:import lichess_db_puzzle.csv.zst --min-popularity=80 --min-plays=500
rm lichess_db_puzzle.csv.zst
```

Compter une bonne demi-heure sur ce VPS. L'import peut être relancé : il met à jour ce qui existe.

## Restaurer une sauvegarde

Depuis le *Terminal* de Coolify : `ls /app/var/backups`, puis copier le fichier voulu sur
`/app/var/data/data_prod.db` et redémarrer l'application (*Restart*).
