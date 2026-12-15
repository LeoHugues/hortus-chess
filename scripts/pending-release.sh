#!/usr/bin/env bash
# Ce qui attend sur main depuis la dernière mise en production (tag prod-*), en Markdown.
# Utilisé par la CI (.github/workflows/ci.yml) ; en local : git fetch --tags origin, puis
#   scripts/pending-release.sh origin/main
set -euo pipefail

head=${1:-HEAD}
repo=https://github.com/${GITHUB_REPOSITORY:-LeoHugues/hortus-chess}

if last=$(git describe --tags --abbrev=0 --match 'prod-*' "$head" 2>/dev/null); then
    echo "### En attente de mise en production, depuis \`$last\`"
    commits=$(git rev-list --first-parent "$last..$head")
else
    echo "### En attente de mise en production"
    echo
    echo "Aucune mise en production étiquetée pour l'instant : voici les dernières fusions, peut-être déjà en ligne."
    commits=$(git rev-list --first-parent --max-count=10 "$head")
fi
echo

if [ -z "$commits" ]; then
    echo "Rien : la production est à jour."
    exit 0
fi

for commit in $commits; do
    subject=$(git log -1 --format=%s "$commit")
    # Une PR fusionnée : son titre est le corps du commit de fusion.
    if [[ $subject =~ ^Merge\ pull\ request\ \#([0-9]+) ]]; then
        number=${BASH_REMATCH[1]}
        title=$(git log -1 --format=%b "$commit" | sed -n 1p)
        echo "- ${title:-$subject} ([#$number]($repo/pull/$number))"
    else
        echo "- $subject (\`${commit:0:7}\`)"
    fi
done

if [ -n "${last:-}" ] && ! git diff --quiet "$last" "$head" -- android; then
    echo
    echo "L'appli Android a changé : publier aussi l'APK (\`docs/android.md\`)."
fi
