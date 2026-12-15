#!/bin/sh
# Démarrage du conteneur de production : cache, migrations, puis FrankenPHP.
set -e
cd /app

mkdir -p var/cache var/log var/sessions var/data var/backups

php bin/console cache:clear --no-interaction
php bin/console doctrine:migrations:migrate --no-interaction --allow-no-migration

# « À toi de jouer » : la veille des parties Lichess (src/Notification/TurnWatcher.php), à côté du
# serveur web. Elle s'arrête d'elle-même au bout d'une heure et repart ; si elle échoue, elle repart aussi.
(
    while true; do
        php bin/console app:notifications:watch --no-interaction || true
        sleep 5
    done
) &

# Les parties des joueurs (src/Command/ImportGamesCommand.php) : les nouvelles chaque heure, et leur historique
# qui remonte peu à peu jusqu'à un an. Même règle : une heure, puis elle repart.
(
    while true; do
        php bin/console app:games:import --no-interaction || true
        sleep 30
    done
) &

exec "$@"
