# L’appli Android

Une coque [Hotwire Native](https://native.hotwired.dev/android/) (Kotlin, `android/`), sur le modèle de
Companero : elle affiche les pages de https://chess.thesweetspotgame.cloud avec une navigation native.
Côté Symfony, Symfony UX Native sert les règles de navigation (`/native/android_v2.json`,
`src/Native/NativeConfiguration.php` ; `android_v1.json` reste pour les appareils pas encore mis à jour).

## Les onglets

L’appli dessine elle-même la barre du bas (`MainActivity.kt`, `HotwireBottomNavigationController` de Hotwire
Native) : Accueil, Entraînement, Jouer, Apprendre, Profil, en icônes seules (chacune dit son nom à TalkBack et
sur un appui long), l’onglet courant sur une pastille, « Jouer » toujours en terre cuite.

- **Un navigateur par onglet**, chacun avec sa pile d’écrans et sa page : passer d’un onglet à l’autre l’affiche
  tout de suite, tel qu’on l’a laissé. Toucher l’onglet courant ramène à son premier écran.
- **Un seul onglet se charge à l’ouverture**, celui qu’on regarde ; les autres suivent un par un, derrière la page,
  et jamais pendant qu’on joue (`MainActivity.loadNextTab`). Tous ensemble, ils faisaient attendre la page voulue.
- **Fermée par Android en arrière-plan**, l’appli revient sur l’onglet et la page qu’on avait laissés
  (`onSaveInstanceState`) ; les autres onglets repartent de leur premier écran.
- **La barre s’efface** sur les écrans où l’on joue (partie, problème, leçon, analyse… : `tab_bar: hidden`,
  liste `SCREENS` de `NativeConfiguration.php`), sous le clavier, dans une feuille (`context: modal`) et tant
  que personne n’est connecté.
- **Les pastilles** : les pages disent à l’appli combien de parties attendent le joueur (sur « Jouer ») et s’il
  a des notifications non lues (un point sur « Accueil ») : composant `tabs` (`TabsComponent.kt`,
  `assets/controllers/native_tabs_controller.ts`). Elles disent aussi qui est connecté : quand le joueur
  change, chaque onglet repart de sa première page.
- **Un seul onglet demande au serveur** : pour Android, les cinq pages sont « à l’écran ». L’appli dit à chacune si son
  onglet est affiché (`window.hortusAside`, événement `hortus:tab`, `MainActivity.tellTab`) ; les autres attendent.
- **Les pages sans leur barre** : l’appli annonce le composant `tabs` dans son user agent ; le serveur ne lui
  envoie alors ni la barre web ni ses fondus (`src/Native/NativeTabs.php`, `templates/base.html.twig`), et
  chaque page garde son bouton en bas d’écran. Une appli plus ancienne garde la barre web.
- **Avec la navigation par gestes**, la rangée d’icônes descend à mi-chemin entre le filet de la barre et la
  poignée d’Android (`MainActivity.padPages`).

## Le retour

Le bouton retour d’Android (ou le geste) fait, dans l’ordre :

1. fermer ce qui est ouvert sur la page : une feuille (`<dialog>` : options de partie, coups prévus, chat,
   résultat, fiche d’un joueur, filtres…) ou une carte de célébration, comme Échap dans un navigateur
   (`assets/chess/ui/closeOnBack.ts`). La page dit à l’appli quand il y en a une (`navigation`, événement
   `layers`) ; une feuille peut retenir le retour (les coups prévus demandent avant de perdre un changement) ;
   Si la page ne répond pas en 0,6 s (figée, ou fermée par Android), on passe à la suite ;
2. revenir à l’écran d’avant dans l’onglet ;
3. depuis le premier écran d’un autre onglet, revenir à Accueil ;
4. depuis celui d’Accueil, quitter l’appli : Android s’en charge, avec son animation.

Les boutons « Retour » des pages font la même chose (`navigation_controller.ts`, `NavigationComponent.kt`).
La page de connexion est un écran ordinaire : le retour ramène à l’accueil.

- **Vibrations** : le composant `haptics` (`HapticsComponent.kt`) reçoit les signaux des pages
  (`assets/chess/infrastructure/WebFeedback.ts` : coup, prise, échec, réussite, erreur, menus…) et les joue
  avec les vibrations du téléphone. Le réglage « Vibrations » du joueur s’applique dans la page.
- **Partage** : le composant `share` (`ShareComponent.kt`) ouvre la feuille de partage d’Android pour un
  lien d’invitation (`assets/controllers/share_controller.ts` ; dans un navigateur, `navigator.share` ou la
  copie du lien).
- **Lichess** : sa page d’autorisation (`lichess.org/oauth`) s’ouvre dans l’appli (`AuthActivity.kt`) et
  non dans un onglet de navigateur, qui n’aurait pas les cookies de la session : au retour vers Hortus
  Chess, l’appli reprend la main et termine la liaison.
- **Compte partagé (Pocket ID)** : il demande une *passkey*, qu’une WebView ne sait pas utiliser. Dans
  l’appli, ses boutons mènent à `/connexion/sso/appli/preparer`, qui prépare la connexion dans la session de
  l’appli et ouvre `/connexion/sso/appli?state=…` dans le navigateur par défaut du téléphone (onglet
  intégré, `SignIn.kt`). Les adresses de Pocket ID ne servent pas à ça : elles ne portent pas le `state`
  (`/authorize` renvoie aussitôt vers `/interaction`). Le navigateur fait une connexion à lui pour celle de
  l’appli, puis rend la main à l’appli avec un ticket
  (`hortuschess://connexion?ticket=…`). Le ticket ne sert qu’une fois, quelques minutes, et seulement dans
  la session de l’appli qui a demandé la connexion (`src/Sso/AppHandoff.php`) : intercepté ou glissé dans
  un lien, il n’ouvre rien.
- **Mises à jour** : l’appli lit `hortus-chess-apk.json` dans la dernière *release* GitHub du dépôt ; si la
  version est plus récente, elle la télécharge, vérifie sa somme SHA-256 et l’installe par-dessus
  (`Updater.kt`). La première fois, Android demande d’autoriser l’installation ; ensuite (Android 12+), les
  mises à jour s’installent seules quand on quitte l’appli.
- **Tirer pour rafraîchir, barres de défilement** : la page dessine elle-même le premier, comme sur iPhone
  (`assets/chess/ui/PullToRefresh.ts`) ; celui d’Android est coupé par les règles de navigation du serveur
  (`pull_to_refresh_enabled`). Les barres de défilement sont coupées dans `WebFragment.kt`.
- **Téléchargement** : https://github.com/LeoHugues/hortus-chess/releases/latest/download/hortus-chess.apk,
  aussi proposé dans le profil (ligne « Appli Android », masquée dans l’appli).

## Les notifications

« À toi de jouer » : quand l’adversaire a joué dans une partie Lichess par correspondance (pas dans une partie
à pendule, où l’on est devant l’échiquier), le téléphone sonne même appli fermée. Le serveur pousse la notification par **Firebase Cloud Messaging** : c’est la seule façon pour
qu’Android réveille l’appli aussitôt. Une tâche de fond qui interroge le serveur (WorkManager, comme dans
Companero) est repoussée de plusieurs heures par Android dès qu’on ouvre peu l’appli, et coupée par
les économiseurs de batterie des fabricants.

- **Serveur** : `app:notifications:watch` (lancée par `docker/prod/entrypoint.sh`) demande à Lichess
  toutes les 30 s les parties de chaque joueur qui a relié Lichess et un téléphone, et envoie une
  notification par position (`src/Notification/TurnWatcher.php`, `PushSender.php`, table
  `sent_notification`).
- **Appli** : à la première page après la connexion, elle demande l’autorisation de notifier (Android 13+),
  puis donne son jeton Firebase à la page, qui l’envoie au serveur (`NotificationsComponent.kt`,
  `assets/controllers/notifications_controller.ts`, table `push_device`). Les messages ne portent que des
  données : l’appli les affiche elle-même (`Push.kt`), sauf si la partie est déjà à l’écran, et un appui
  ouvre la partie. Se déconnecter oublie le téléphone.
- **L’appui** (`MainActivity.onNewIntent`) : l’onglet qui montre déjà la partie, où rien n’est rechargé (la page se
  met à jour toute seule), sinon « Jouer ». La page attend qu’un écran soit là pour y mener (`onScreenShown`) : partie
  trop tôt, l’appli plantait ; deux changements d’écran à la fois laissaient un écran noir.
- **Vue ou dépassée, elle disparaît** : la page d’une partie dit au serveur qu’elle est à l’écran, et quelle
  position elle montre (`/jouer/en-ligne/partie/{id}/vue`) ; le guet marque lues celles des parties où ce
  n’est plus au joueur de jouer. Elles quittent la cloche (`Notifier::gameSeen`, `turnPassed`) et le
  téléphone : par la page (événement `dismiss` de `NotificationsComponent.kt`), ou par un message `cancel`
  portant l’étiquette (`PushSender::withdraw`, `Push.dismiss`). Un APK plus ancien ignore les deux.
- **Un ami cherche une partie** (`src/Play/GameCalls.php`) : tous ses amis sont prévenus d’un coup. Un nouvel appel
  dans les dix minutes reste dans la cloche, sans faire sonner. Pris, retiré ou fini, il disparaît des téléphones
  par le même message `cancel` (`Notifier::takeBack`).
- **Profil › Notifications** : dit si elles sont autorisées ; un appui les demande (ou ouvre les réglages
  du téléphone), ou envoie une notification de test par tout le circuit.

### Le projet Firebase (une seule fois)

1. https://console.firebase.google.com → *Ajouter un projet* « Hortus Chess » (Google Analytics inutile).
2. *Ajouter une application* → **Android**, package `app.hortuschess` → télécharger
   `google-services.json` dans `android/app/` (hors du dépôt, voir `.gitignore` ; il se retélécharge
   depuis la console). Sans lui, `scripts/build-apk.sh` refuse de compiler une version publiée.
3. *Paramètres du projet* → *Comptes de service* → *Générer une nouvelle clé privée* : ce fichier JSON va
   dans Coolify (`FIREBASE_SERVICE_ACCOUNT`, voir `docs/deploiement.md`), **jamais dans le dépôt**.

## La clé de signature

Toutes les versions doivent être signées avec **la même clé**, sinon Android refuse la mise à jour et il
faut désinstaller l’appli (en perdant ses données locales). La clé est hors du dépôt :

- `~/.android/hortus-chess-release.jks` (PKCS12, alias `hortus-chess`) ;
- `~/.android/hortus-chess-release.properties` : `HORTUS_KEYSTORE`, `HORTUS_KEYSTORE_PASSWORD`,
  `HORTUS_KEY_ALIAS`.

**Les sauvegarder ailleurs** (gestionnaire de mots de passe) : sans eux, plus de mise à jour possible.

## Compiler et publier

Il faut un JDK 17+ et le SDK Android (plateforme 36, build-tools 35) : ceux de Companero conviennent
(`D:\Projects\companero\.tools`, voir son `scripts/dev.ps1`).

```bash
export JAVA_HOME=D:/Projects/companero/.tools/jdk ANDROID_HOME=D:/Projects/companero/.tools/android-sdk
export GRADLE_USER_HOME=D:/Projects/companero/.tools/gradle-home
scripts/build-apk.sh                         # dist/hortus-chess.apk et dist/hortus-chess-apk.json
gh release create android-1.0.<version> dist/hortus-chess.apk dist/hortus-chess-apk.json \
  --title "Appli Android 1.0.<version>" --notes "…"
```

La version est le nombre de commits (`git rev-list --count HEAD`) : une compilation plus récente s’installe
toujours par-dessus. Les deux fichiers doivent être dans la même *release*, et c’est la plus récente qui
compte (`releases/latest`).

Pour essayer avec un serveur sur le Wi-Fi : `scripts/build-apk.sh http://<IP du PC>:8000` (à ne pas
publier). Une telle compilation est une autre appli, « Hortus essai » (`app.hortuschess.essai`) : elle
s’installe à côté de la vraie, parle en HTTP simple au PC, et n’a ni mise à jour ni notifications. Dans
l’émulateur, le PC est à `http://10.0.2.2:<port>`.

## Voir sa version, chercher une mise à jour

Dans l’appli, le profil montre « Appli Android » : la version installée, que le serveur lit dans le user agent
(`HortusChess/1.0.n;`, `src/Native/AppVersion.php` ; avant 1.0.71, il la déduit des composants du pont). Un
appui cherche tout de suite une version plus récente et l’installe (`UpdateComponent.kt`).

Sinon, l’appli cherche à chaque démarrage, puis au plus une fois par quart d’heure en revenant au premier
plan, et installe d’elle-même : la première fois, Android demande d’autoriser l’installation puis de
confirmer (impossible d’y couper hors d’un store) ; une mise à jour refusée là n’est pas reproposée avant un
jour. Sur Android 12+, une fois qu’elle s’est mise à jour elle-même, les versions suivantes s’installent sans
question quand on la quitte, et elle l’annonce au démarrage suivant (« Hortus Chess est passé en version
1.0.n »). Les échecs de recherche et d’installation vont dans le journal de diagnostic.

## Revenir dans l’appli

En arrière-plan, Android peut fermer le processus de la page (la WebView), l’endormir ou couper ses connexions.
Au retour, la page ne doit ni rester figée, ni charger sans fin :

- **processus fermé** : Hotwire Native (1.4 au moins ; la 1.3 gardait la WebView morte, d’où un chargement
  éternel) en crée un autre et recharge la page ;
- **processus qui ne répond plus** : `WebFragment.kt` le constate en quelques secondes (Android 10+) et le
  ferme, ce qui ramène au cas précédent ;
- **page qui ne vient pas** : après 20 secondes à l’écran, la page d’erreur et son bouton « Réessayer » ;
- **écran sans sa page** : un onglet n’a qu’une page web, qui passe d’un écran à l’autre ; restée sur celui
  d’en dessous, elle est reprise au bout d’une seconde (`WebFragment.takePage`). Le rapport le note ;
- **page vivante** : elle se met à jour toute seule (`assets/chess/ui/freshness.ts`), comme quand une
  notification arrive pendant que l’appli est ouverte (`MainActivity.tellNews`).

## Comprendre un plantage

L’appli tient un journal (`CrashReport.kt`, dans ses fichiers privés) :

- la pile d’un plantage Kotlin ;
- la page fermée par Android en arrière-plan puis remplacée, celle qui ne répondait plus, celle qui n’est
  jamais venue ;
- la façon dont l’appli s’est arrêtée la fois précédente, lue dans le registre d’Android 11+
  (`getHistoricalProcessExitReasons`) : plantage, plantage natif, appli figée (ANR), fermée faute de mémoire…

Après un plantage ou une appli figée, une fenêtre propose au démarrage suivant de partager ou copier le
rapport : version de l’appli, du téléphone et de la WebView, puis le journal. Il se partage aussi à tout
moment depuis le profil (« Rapport de diagnostic »).

Pour voir les journaux en direct, le téléphone branché en USB (débogage USB activé) :

```bash
adb logcat --pid=$(adb shell pidof app.hortuschess)
```

Pour reproduire un retour après une fermeture par Android :

- l’option développeur « Ne pas conserver les activités » ;
- ou, l’appli en arrière-plan, `adb shell am kill app.hortuschess`, puis la rouvrir depuis les applis récentes.
