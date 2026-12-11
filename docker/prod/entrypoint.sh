#!/bin/sh
# Démarrage du conteneur de production : cache, migrations, problèmes de départ, puis FrankenPHP.
set -e
cd /app

mkdir -p var/cache var/log var/sessions var/data var/backups

php bin/console cache:clear --no-interaction
php bin/console doctrine:migrations:migrate --no-interaction --allow-no-migration

# Une base neuve reçoit les 250 problèmes fournis ; la vraie base de Lichess s'importe à la main (docs/deploiement.md).
php bin/console app:puzzles:import data/puzzles/seed.csv --if-empty --no-interaction

exec "$@"
