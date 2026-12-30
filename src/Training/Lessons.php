<?php

namespace App\Training;

use App\Entity\Mistake;

/**
 * What a mistake teaches, in the words of the list of « Mes erreurs ». The review reads it in the browser and keeps it with
 * the mistake (lessonOf, assets/chess/domain/coach/Lessons.ts): the habit that was missing, or what there was to find.
 */
final class Lessons
{
    /** @var array<string, array{0: string, 1: string}> lesson => [one of them, several] */
    private const NAMES = [
        'mate' => ['Mat pas vu venir', 'Mats pas vus venir'],
        'wasted' => ['Victoire gâchée', 'Victoires gâchées'],
        'enPrise' => ['Pièce en prise', 'Pièces en prise'],
        'exchange' => ['Échange perdant', 'Échanges perdants'],
        'threat' => ['Menace pas vue', 'Menaces pas vues'],
        'guard' => ['Défenseur parti', 'Défenseurs partis'],
        'loneGuard' => ['Défenseur éliminé', 'Défenseurs éliminés'],
        'pinned' => ['Pièce clouée', 'Pièces clouées'],
        'fork' => ['Fourchette subie', 'Fourchettes subies'],
        'discovery' => ['Attaque cachée', 'Attaques cachées'],
        'skewer' => ['Enfilade subie', 'Enfilades subies'],
        'attack' => ['Pièce attaquée', 'Pièces attaquées'],
        'trapped' => ['Pièce enfermée', 'Pièces enfermées'],
        'king' => ['Roi à découvert', 'Rois à découvert'],
        'time' => ['Temps perdu', 'Temps perdus'],
        'endgame' => ['Finale à revoir', 'Finales à revoir'],
        'passer' => ['Pion laissé passer', 'Pions laissés passer'],
        'chance:loose' => ['Prise manquée', 'Prises manquées'],
        'chance:counted' => ['Prise manquée', 'Prises manquées'],
        'chance:cheaper' => ['Prise manquée', 'Prises manquées'],
        'chance:retake' => ['Reprise manquée', 'Reprises manquées'],
        'chance:defender' => ['Défenseur à éliminer', 'Défenseurs à éliminer'],
        'chance:fork' => ['Fourchette manquée', 'Fourchettes manquées'],
        'chance:discovery' => ['Découverte manquée', 'Découvertes manquées'],
        'chance:skewer' => ['Enfilade manquée', 'Enfilades manquées'],
        'chance:pin' => ['Clouage manqué', 'Clouages manqués'],
        'chance:trap' => ['Pièce à enfermer', 'Pièces à enfermer'],
        'chance:attack' => ['Attaque manquée', 'Attaques manquées'],
        'chance:chase' => ['Temps à gagner', 'Temps à gagner'],
        'chance:checks' => ['Échec manqué', 'Échecs manqués'],
        'chance:shelter' => ['Percée manquée', 'Percées manquées'],
        'chance:promotion' => ['Promotion manquée', 'Promotions manquées'],
        'chance:mate' => ['Mat manqué', 'Mats manqués'],
        'chance:checkFirst' => ['Un échec d’abord', 'Un échec d’abord'],
        'chance:nextMove' => ['En deux coups', 'En deux coups'],
    ];

    /** Read, and nothing a player could have told himself: it has no name in the list. */
    private const NONE = 'subtle';

    public static function exists(mixed $lesson): bool
    {
        return \is_string($lesson) && (self::NONE === $lesson || isset(self::NAMES[$lesson]));
    }

    public static function name(?string $lesson): ?string
    {
        return self::NAMES[$lesson ?? ''][0] ?? null;
    }

    /**
     * The mistakes that teach the same thing side by side, what comes back the most first; those alone of their kind are
     * together at the end.
     *
     * @param list<Mistake> $mistakes
     *
     * @return list<array{name: string|null, mistakes: list<Mistake>}> name: null for the last ones
     */
    public static function sort(array $mistakes): array
    {
        $kinds = [];
        foreach ($mistakes as $mistake) {
            $kinds[self::NAMES[$mistake->getLesson() ?? ''][1] ?? ''][] = $mistake;
        }
        $several = array_filter($kinds, static fn (array $kind, string $name): bool => '' !== $name && \count($kind) > 1, \ARRAY_FILTER_USE_BOTH);
        uasort($several, static fn (array $a, array $b): int => \count($b) <=> \count($a));
        $alone = array_values(array_filter($mistakes, static fn (Mistake $m): bool => !isset($several[self::NAMES[$m->getLesson() ?? ''][1] ?? ''])));

        return [
            ...array_map(static fn (string $name, array $kind): array => ['name' => $name, 'mistakes' => $kind], array_keys($several), $several),
            ...($alone ? [['name' => null, 'mistakes' => $alone]] : []),
        ];
    }
}
