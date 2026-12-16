# Déploiement

La production tourne sur le Coolify du VPS (https://coolify.thesweetspotgame.cloud), comme Companero et
The Sweet Spot : une image FrankenPHP construite depuis `docker/prod/Dockerfile`, derrière le proxy
Traefik de Coolify qui gère le HTTPS.

- Adresse : https://chess.thesweetspotgame.cloud
- Base : SQLite sur un volume (`/app/var/data/data_prod.db`), copiée chaque nuit dans `/app/var/backups`.
- Au démarrage du conteneur (`docker/prod/entrypoint.sh`) : cache et migrations. Les problèmes ne sont pas
  en base : ils viennent de Lichess, avec le compte de chaque joueur.

## Le circuit

1. Une branche, une pull request (à la main ou depuis une session Claude dans le cloud).
2. La CI (`.github/workflows/ci.yml`) : PHPUnit et lint, vitest et typecheck, construction de l'image.
3. Fusion dans `main` : la CI relance tout. **Rien n'est mis en ligne.** Le résumé de la CI liste les PR qui
   attendent depuis la dernière mise en production.
4. Mise en production, quand on le décide, pour tout ce qui attend d'un coup : *Actions* → *CI* →
   *Run workflow* sur `main`, ou

   ```bash
   gh workflow run ci.yml --ref main
   ```

   La CI rejoue les tests, demande à Coolify de déployer, attend qu'il ait fini, vérifie que le site répond et
   pose un tag `prod-AAAA-MM-JJ-n` sur le commit mis en ligne. Si `main` avance pendant les tests, elle
   s'arrête : relancer. Le même bouton sert à redéployer sans nouveau commit (une variable changée, par
   exemple).
5. Si `android/` a changé, publier l'APK dans la foulée (`docs/android.md`) ; le résumé le rappelle.

Pour voir ce qui attend, en local : `git fetch --tags origin`, puis `scripts/pending-release.sh origin/main`.

L'auto-deploy de Coolify reste **coupé** : c'est la CI qui déclenche, seulement quand les tests passent.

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

Les joueurs se connectent avec leur compte du serveur (https://id.thesweetspotgame.cloud) et sa clé
d'accès. Dès que ce compte est branché, c'est la seule porte : les anciens mots de passe d'Hortus Chess
n'ouvrent plus rien (`src/Security/PasswordSignInGuard.php`), et la page de connexion n'en montre plus.
Sans lui (en développement), le formulaire e-mail et mot de passe sert aux joueurs de démonstration.

1. **Pocket ID** → *Administration* → *OIDC Clients* → *Add OIDC Client* : nom `Hortus Chess`, *Callback
   URL* `https://chess.thesweetspotgame.cloud/connexion/sso/retour`, cocher **Public Client** et **PKCE**.
   Noter le *Client ID* (ce n'est pas un secret).
2. **Coolify**, variables de l'application : `SSO_ISSUER=https://id.thesweetspotgame.cloud` et
   `SSO_CLIENT_ID=<le Client ID>` (`SSO_NAME` vaut « The Sweet Spot » par défaut). Redéployer.

Sans ces variables, la page de connexion n'affiche simplement pas le bouton. Un compte Pocket ID qui n'a pas
de joueur ici est refusé : seul un lien d'invitation fait entrer quelqu'un (étape suivante). Un joueur d'avant
le compte partagé l'a relié depuis « Comptes liés » (jamais de rattachement automatique par
l'adresse e-mail, qui se change dans Pocket ID).

L'apparence de Pocket ID, pour que les joueurs s'y retrouvent (ses textes ne se changent pas) : *Administration* →
*Configuration de l'application* : nom `The Sweet Spot`, couleur d'accent `#E8692C`, et dans *Images* les
fichiers de `docs/pocket-id/` (`icone.png` en favicon, `logo.svg` pour les deux logos, `fond.webp` en
arrière-plan) ; `logo.svg` aussi comme logo du client OIDC `Hortus Chess`. L'invitation montre un dessin de la page
de la clé d'accès (`templates/invitation/_passkey_preview.html.twig`) : à revoir si Pocket ID change la sienne.

### 5 bis. Les invitations (Pocket ID)

On n'entre qu'avec le lien d'invitation d'un joueur (« Amis » → « Inviter des amis » : 3 liens en attente au
plus chacun, d'un seul usage, valables 7 jours, révocables). L'ami choisit son pseudo et son avatar sur la page
du lien ; Hortus Chess crée alors **son compte Pocket ID** par l'API, dans le groupe des joueurs, puis lui
ouvre un lien de connexion à usage unique pour qu'il y ajoute sa clé d'accès (passkey). Pocket ID ne sait
pas renvoyer ailleurs après la clé : sa page s'ouvre donc dans une fenêtre que la page du lien surveille, et
qu'elle referme dès que la clé existe, ce qui ramène l'ami sur Hortus Chess. Il installe ensuite
l'appli et se connecte avec sa clé d'accès. Il est d'emblée l'ami de tous.

Un compte sans clé d'accès ne sert à rien, et Pocket ID ne sait pas créer les deux d'un coup. Le joueur ne compte
donc qu'une fois sa clé créée (`src/Invitation/Invitations.php`) :

- jusque-là, il n'est l'ami de personne, ne peut pas se connecter, et l'appli ne lui est pas proposée ;
- le **même lien** le ramène à l'étape de la clé, dans n'importe quel navigateur, ou le laisse recommencer à zéro ;
- dans le navigateur intégré d'une messagerie, qui ne sait pas créer de clé, la page demande d'ouvrir le lien
  dans Chrome ou Safari ; sur un ordinateur, de continuer sur le téléphone, où la clé doit être ;
- lien annulé ou expiré sans clé : le joueur et son compte Pocket ID sont effacés (la veille des notifications s'en
  charge à chaque démarrage, soit toutes les heures). Rien n'est effacé tant que Pocket ID ne répond pas.

**Profil → Joueurs** (`/admin/joueurs`, réservé aux `ADMIN_USERNAMES`) montre tous les joueurs, ceux qui ne peuvent
plus se connecter en premier (« Sans clé », ou « Abandonné » si leur compte Pocket ID a été supprimé), et permet de
les supprimer, avec leur compte Pocket ID si on le demande.

1. **Pocket ID** → *Administration* → *User Groups* → *Add Group* : `Hortus Chess`. Y ajouter les joueurs qui
   se connectent déjà avec The Sweet Spot. Noter l'**identifiant du groupe** : la longue suite de caractères à la fin de l'adresse de sa page
   (pas son nom, `hortus_chess` par exemple, que l'API ignorerait sans rien dire).
2. Dans le client OIDC `Hortus Chess` : *Allowed User Groups* → `Hortus Chess`. Les autres comptes du serveur
   ne peuvent plus s'y connecter (Hortus Chess les refuse de toute façon s'ils n'ont pas de joueur).
3. **Pocket ID** → *Paramètres du compte* → *API Keys* → une clé `hortus-chess` avec les droits
   **users:read** et **users:write** (les seuls dont l'appli a besoin ; à partir de Pocket ID v3, ajouter
   **users:login-codes**). L'appli marche avec Pocket ID v2 comme v3 : elle trouve seule les routes d'administration.
4. **Coolify**, variables de l'application (pas des variables partagées seules : une variable partagée doit
   être reprise dans l'application sous la forme `X={{environment.X}}`) :
   - `POCKET_ID_API_KEY=<la clé>` : un secret, ni dans le dépôt, ni dans un fichier versionné ;
   - `POCKET_ID_GROUP_ID=<l'identifiant du groupe>` ;
   - `ADMIN_USERNAMES=<ton pseudo>` : les joueurs sans limite de liens, qui gèrent aussi les comptes (pseudos séparés par des virgules).

   Puis redéployer.

Sans `POCKET_ID_API_KEY`, la page d'un lien le dit et attend. Les inscriptions libres de Pocket ID
(*Allow user signups*) peuvent rester désactivées : l'appli crée les comptes elle-même.

### 6. Les notifications (Firebase)

Le projet Firebase se crée comme dit dans `docs/android.md`. Sa clé de compte de service (le fichier JSON
téléchargé) va dans les variables de l’application Coolify, encodée en base64 pour tenir sur une ligne :

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("$HOME\Downloads\hortus-chess-firebase-adminsdk.json")) | Set-Clipboard
```

`FIREBASE_SERVICE_ACCOUNT=<le texte copié>`, puis redéployer. C’est un secret : ni dans le dépôt, ni dans
un fichier versionné. Sans cette variable, la veille « À toi de jouer » (`app:notifications:watch`,
lancée par `docker/prod/entrypoint.sh` à côté du serveur web) attend sans rien faire, et le test du profil
le dit. Ses messages sont dans les journaux de l’application Coolify.

Une seconde tâche de fond tourne à côté, sans rien à régler : `app:games:import` ajoute chaque heure les nouvelles
parties de chaque joueur, et remonte peu à peu leur historique Lichess et Chess.com jusqu’à un an. Les premières
heures après la mise en ligne, le profil dit donc depuis quand il compte.

### 7. Les notifications de l’appli web (iPhone)

Sur iPhone, l’appli est le site ajouté à l’écran d’accueil (`docs/iphone.md`) ; ses notifications passent
par Web Push, avec une clé VAPID propre au serveur, sans compte chez personne. La créer une fois, sur
n’importe quelle machine du projet :

```bash
php bin/console app:notifications:vapid
```

`VAPID_PRIVATE_KEY=<la clé affichée>` dans les variables de l’application Coolify, puis redéployer. C’est un
secret : ni dans le dépôt, ni dans un fichier versionné. Ne plus la changer : une nouvelle clé coupe les
notifications de chaque iPhone jusqu’à ce que son propriétaire rouvre l’appli. Sans elle, la ligne
« Notifications » n’apparaît pas hors de l’appli Android. Le sujet des signatures est `DEFAULT_URI` : Apple
refuse une adresse qui n’est pas en `https://`.

## Restaurer une sauvegarde

Depuis le *Terminal* de Coolify : `ls /app/var/backups`, puis copier le fichier voulu sur
`/app/var/data/data_prod.db` et redémarrer l'application (*Restart*).
