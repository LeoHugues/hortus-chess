# L’appli sur iPhone

Apple ne laisse installer aucune appli hors de l’App Store : une vraie coque iOS (Hotwire Native, comme
`android/`) demanderait le programme développeur Apple (99 €/an), TestFlight pour la distribuer et un Mac
ou une CI macOS pour la compiler. Sur iPhone, Hortus Chess est donc **l’appli web** : le site ajouté à
l’écran d’accueil depuis Safari. Il s’ouvre en plein écran, sans barre de Safari, avec son icône, et
reçoit les notifications (iOS 16.4 et plus).

| | Appli Android | Appli web sur iPhone |
|---|---|---|
| Installation | APK depuis GitHub | Safari › Partager › « Sur l’écran d’accueil » |
| Mises à jour | `Updater.kt` | Aucune : c’est le site |
| Notifications | Firebase Cloud Messaging | Web Push (VAPID), sans compte Apple |
| Connexion | Navigateur du téléphone, puis ticket (`AppHandoff`) | Dans l’appli, Pocket ID et sa passkey en direct |
| Vibrations | Composant `haptics` | Aucune : Safari n’y donne pas accès |

## Ce qui la fait

- **Le manifeste** (`public/manifest.webmanifest`) et, dans `templates/base.html.twig`, les balises d’iOS :
  `apple-touch-icon` en PNG (iOS ignore le SVG), titre, barre d’état translucide (la mise en page laisse
  déjà la place, `--safe-top`).
- **Les icônes** `public/icon-180.png`, `icon-192.png`, `icon-512.png` : `public/icon.svg` sans ses coins
  arrondis (iOS et Android arrondissent eux-mêmes), rendu par Chrome sans fenêtre à chaque taille. La petite
  icône des notifications, `public/badge-96.png` : `public/badge.svg` (le loup seul, blanc sur transparent), rendu
  de même.
- **L’installation expliquée** : sur un iPhone (`is_iphone()`, `src/Twig/WebAppExtension.php`), le portail,
  la page d’invitation et le profil disent comment ajouter le site à l’écran d’accueil
  (`templates/_ui/install_iphone.html.twig`) au lieu de proposer l’APK. Dans l’appli web installée, ces blocs
  disparaissent (`.hide-installed`, `@media (display-mode: standalone)`).
- **Le service worker** (`public/sw.js`) : il affiche les notifications et ouvre la partie quand on en
  touche une. Il ne met rien en cache : les pages viennent toujours du serveur.

## Les notifications (Web Push)

Le même « À toi de jouer » que sur Android (`src/Notification/TurnWatcher.php`), par un autre chemin :

1. Dans le profil, la ligne **Notifications** n’apparaît que là où le navigateur sait les recevoir (sur
   iPhone : seulement dans l’appli installée, pas dans Safari). Un appui demande l’autorisation : iOS ne la
   demande qu’après un geste. Puis le navigateur s’abonne auprès du service de son fabricant (Apple, Google,
   Mozilla, Microsoft) avec la clé publique VAPID du serveur, et l’abonnement part au serveur
   (`assets/controllers/web_push_controller.ts` → `/api/notifications/navigateur`, table `push_device` :
   l’adresse du service comme jeton, et les clés `p256dh`/`auth` du navigateur). Ensuite, chaque page le
   redonne s’il a changé.
2. Le serveur chiffre la notification pour ce navigateur (RFC 8291) et la signe avec sa clé VAPID
   (RFC 8292) : `src/Notification/WebPushCrypto.php`, avec l’OpenSSL de PHP seul. Il ne poste qu’aux
   services de notification connus (`WebPushSender::isPushService`). Les tests rejouent l’exemple de la
   RFC 8291 octet pour octet.
3. Un abonnement que le service ne connaît plus (404, 410 : autorisation retirée, appli retirée de l’écran
   d’accueil) est oublié. Se déconnecter oublie aussi l’abonnement.
4. Une notification vue ou dépassée est fermée par les pages elles-mêmes (`assets/chess/ui/phoneNotices.ts`) :
   à l’ouverture de sa partie, et toutes quand il n’y a plus rien de neuf dans la cloche. Le serveur ne peut
   pas la retirer à distance : Safari exige que chaque message reçu affiche quelque chose.

Il suffit d’une variable, `VAPID_PRIVATE_KEY` (voir `docs/deploiement.md`). Ni Firebase ni compte Apple. Les
ordinateurs en profitent aussi : Chrome, Firefox et Edge reçoivent les mêmes notifications.

## À savoir

- **Deux connexions** : sur iPhone, l’appli installée n’a pas les cookies de Safari. On s’y connecte une
  fois, avec « Se connecter avec ma clé d’accès » ; la session tient ensuite un an (`remember_me`). Pocket ID
  est sur un autre domaine : iOS l’ouvre dans une feuille par-dessus l’appli. Si, sur un iPhone, le retour
  après la passkey laissait l’appli déconnectée, il faudrait un passage de relais comme sur Android
  (`src/Sso/AppHandoff.php`), avec un code à recopier à la place du lien `hortuschess://`.
- **Notifications refusées** : on ne peut les réactiver que dans Réglages › Notifications › Hortus.
- **Changer la clé VAPID** coupe les notifications de tous les iPhone, jusqu’à ce que chacun rouvre
  l’appli : le navigateur se réabonne alors avec la nouvelle clé.
