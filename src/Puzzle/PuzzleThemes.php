<?php

namespace App\Puzzle;

/**
 * The puzzle themes of Lichess, named in French and grouped as on its training page
 * (https://lichess.org/training/themes). The keys are Lichess's own: the "angle" of its puzzle API.
 */
final class PuzzleThemes
{
    /** The themes named under a puzzle once it is over. */
    private const SHOWN = 3;

    /** @var array<string, array<string, array{0: string, 1: string}>> group => tag => [name, description] */
    public const GROUPS = [
        'Motifs' => [
            'fork' => ['Fourchette', 'Une pièce en attaque deux à la fois.'],
            'pin' => ['Clouage', 'Une pièce ne peut bouger sans exposer plus précieux derrière elle.'],
            'skewer' => ['Enfilade', 'Une pièce de valeur attaquée doit s’écarter et découvre celle derrière.'],
            'discoveredAttack' => ['Attaque à la découverte', 'Une pièce bouge et démasque l’attaque d’une autre.'],
            'doubleCheck' => ['Échec double', 'Deux pièces donnent échec en même temps.'],
            'hangingPiece' => ['Pièce en prise', 'Une pièce laissée sans défense.'],
            'trappedPiece' => ['Pièce piégée', 'Une pièce qui n’a plus de case où fuir.'],
            'deflection' => ['Déviation', 'Écarter une pièce de son rôle de défense.'],
            'attraction' => ['Attraction', 'Attirer une pièce sur une case fatale.'],
            'interference' => ['Interception', 'Couper une ligne de défense en y plaçant une pièce.'],
            'clearance' => ['Dégagement', 'Libérer une case ou une ligne pour une autre pièce.'],
            'xRayAttack' => ['Rayons X', 'Une pièce attaque ou défend à travers une autre.'],
            'zugzwang' => ['Zugzwang', 'L’adversaire n’a que de mauvais coups.'],
            'intermezzo' => ['Coup intermédiaire', 'Un coup inattendu glissé avant la suite attendue.'],
            'quietMove' => ['Coup tranquille', 'Un coup sans échec ni prise qui prépare l’inévitable.'],
            'sacrifice' => ['Sacrifice', 'Donner du matériel pour un gain plus grand.'],
            'capturingDefender' => ['Éliminer le défenseur', 'Prendre la pièce qui en protège une autre.'],
            'defensiveMove' => ['Coup défensif', 'Le seul coup qui évite de perdre.'],
            'exposedKing' => ['Roi exposé', 'Un roi sans abri, à attaquer.'],
            'kingsideAttack' => ['Attaque à l’aile roi', 'L’assaut du roi roqué.'],
            'queensideAttack' => ['Attaque à l’aile dame', 'L’assaut du roi roqué côté dame.'],
            'promotion' => ['Promotion', 'Un pion qui devient dame (ou autre).'],
            'underPromotion' => ['Sous-promotion', 'Promouvoir en cavalier, fou ou tour.'],
            'advancedPawn' => ['Pion avancé', 'Un pion tout près de la promotion.'],
            'enPassant' => ['Prise en passant', 'La règle méconnue, au bon moment.'],
            'castling' => ['Roque', 'Roquer pour mettre le roi à l’abri… ou attaquer.'],
            'attackingF2F7' => ['Attaque sur f2 ou f7', 'Le point faible du roi qui n’a pas roqué.'],
        ],
        'Mats' => [
            'mate' => ['Mat', 'Gagner la partie avec style.'],
            'mateIn1' => ['Mat en 1', 'Un coup pour finir.'],
            'mateIn2' => ['Mat en 2', 'Deux coups pour finir.'],
            'mateIn3' => ['Mat en 3', 'Trois coups pour finir.'],
            'mateIn4' => ['Mat en 4', 'Quatre coups pour finir.'],
            'mateIn5' => ['Mat en 5 ou plus', 'Une longue séquence jusqu’au mat.'],
            'backRankMate' => ['Mat du couloir', 'Le roi enfermé derrière ses pions.'],
            'smotheredMate' => ['Mat à l’étouffée', 'Le cavalier mate un roi entouré des siens.'],
            'anastasiaMate' => ['Mat d’Anastasia', 'Cavalier et tour contre le roi sur la bande.'],
            'arabianMate' => ['Mat arabe', 'Cavalier et tour dans le coin.'],
            'bodenMate' => ['Mat de Boden', 'Deux fous croisés.'],
            'doubleBishopMate' => ['Mat des deux fous', 'Deux fous côte à côte.'],
            'dovetailMate' => ['Mat en queue d’aronde', 'La dame colle le roi, ses propres pièces le bloquent.'],
            'hookMate' => ['Mat de l’hameçon', 'Tour, cavalier et pion.'],
            'killBoxMate' => ['Mat de la boîte', 'Tour et dame enferment le roi.'],
            'vukovicMate' => ['Mat de Vuković', 'Tour et cavalier, le roi au bord.'],
        ],
        'Phases' => [
            'opening' => ['Ouverture', 'Les premiers coups de la partie.'],
            'middlegame' => ['Milieu de partie', 'Quand toutes les pièces sont en jeu.'],
            'endgame' => ['Finale', 'Peu de pièces, chaque tempo compte.'],
            'pawnEndgame' => ['Finale de pions', 'Rois et pions seulement.'],
            'rookEndgame' => ['Finale de tours', 'Les finales les plus fréquentes.'],
            'bishopEndgame' => ['Finale de fous', 'Fous et pions.'],
            'knightEndgame' => ['Finale de cavaliers', 'Cavaliers et pions.'],
            'queenEndgame' => ['Finale de dames', 'Dames et pions.'],
            'queenRookEndgame' => ['Finale dame et tour', 'Dame et tour de chaque côté.'],
        ],
        'Objectifs' => [
            'crushing' => ['Écrasant', 'Gagner beaucoup de matériel ou la partie.'],
            'advantage' => ['Avantage', 'Prendre un avantage net.'],
            'equality' => ['Égalité', 'Sauver une position perdue.'],
            'oneMove' => ['Un coup', 'Un seul coup à trouver.'],
            'short' => ['Court', 'Deux coups à trouver.'],
            'long' => ['Long', 'Trois coups à trouver.'],
            'veryLong' => ['Très long', 'Quatre coups ou plus.'],
            'master' => ['Parties de maîtres', 'Tirés de parties de joueurs titrés.'],
            'masterVsMaster' => ['Maître contre maître', 'Deux joueurs titrés face à face.'],
            'superGM' => ['Super grands maîtres', 'Tirés des parties des meilleurs joueurs du monde.'],
        ],
    ];

    /** What the themes page offers: the motifs and mates worth a training first; the rest, folded. The objectives and lengths (« Écrasant », « Très long ») say nothing to a player: they keep their name, not a line. */
    private const CHAPTERS = [
        'Tactiques essentielles' => ['fork', 'pin', 'skewer', 'discoveredAttack', 'hangingPiece', 'trappedPiece', 'deflection', 'capturingDefender', 'sacrifice', 'defensiveMove'],
        'Mats essentiels' => ['mateIn1', 'mateIn2', 'mateIn3', 'backRankMate', 'smotheredMate'],
        'Finales' => ['pawnEndgame', 'rookEndgame', 'queenEndgame', 'bishopEndgame', 'knightEndgame', 'promotion'],
        'Pour aller plus loin' => ['attraction', 'doubleCheck', 'intermezzo', 'interference', 'clearance', 'xRayAttack', 'zugzwang', 'quietMove', 'exposedKing', 'kingsideAttack', 'queensideAttack', 'attackingF2F7', 'advancedPawn', 'underPromotion', 'enPassant', 'castling', 'opening', 'middlegame', 'queenRookEndgame'],
        'Les mats qui ont un nom' => ['mateIn4', 'mateIn5', 'anastasiaMate', 'arabianMate', 'bodenMate', 'doubleBishopMate', 'dovetailMate', 'hookMate', 'killBoxMate', 'vukovicMate'],
    ];
    /** The chapters after these are folded. */
    private const OPEN_CHAPTERS = 3;

    /** @return list<array{title: string, open: bool, themes: array<string, array{0: string, 1: string}>}> */
    public static function chapters(): array
    {
        $all = array_merge(...array_values(self::GROUPS));
        $chapters = [];
        foreach (self::CHAPTERS as $title => $tags) {
            $chapters[] = ['title' => $title, 'open' => \count($chapters) < self::OPEN_CHAPTERS, 'themes' => array_intersect_key(array_replace(array_flip($tags), $all), array_flip($tags))];
        }

        return $chapters;
    }

    public static function name(string $tag): string
    {
        foreach (self::GROUPS as $themes) {
            if (isset($themes[$tag])) {
                return $themes[$tag][0];
            }
        }

        return $tag;
    }

    public static function exists(string $tag): bool
    {
        foreach (self::GROUPS as $themes) {
            if (isset($themes[$tag])) {
                return true;
            }
        }

        return false;
    }

    /**
     * The themes worth naming under a puzzle (not the phase or the length).
     *
     * @param list<string> $tags
     *
     * @return list<string> French names
     */
    public static function motifs(array $tags): array
    {
        $names = [];
        foreach ($tags as $tag) {
            if (isset(self::GROUPS['Motifs'][$tag]) || isset(self::GROUPS['Mats'][$tag])) {
                $names[] = self::name($tag);
            }
        }

        return $names;
    }

    /**
     * The themes shown under a puzzle once it is over, each a way to more of the same: the motifs and the mates
     * first, then the phase. Not the objective nor the length; « Mat » alone when « Mat en 2 » says more.
     *
     * @param list<string> $tags
     *
     * @return list<array{tag: string, name: string, description: string, kind: 'motif'|'phase'}>
     */
    public static function labels(array $tags): array
    {
        $mateIn = (bool) array_filter($tags, static fn (string $tag): bool => str_starts_with($tag, 'mateIn'));
        $labels = [];
        foreach (['Mats' => 'motif', 'Motifs' => 'motif', 'Phases' => 'phase'] as $group => $kind) {
            foreach ($tags as $tag) {
                if (!isset(self::GROUPS[$group][$tag]) || ('mate' === $tag && $mateIn)) {
                    continue;
                }
                [$name, $description] = self::GROUPS[$group][$tag];
                $labels[] = ['tag' => $tag, 'name' => $name, 'description' => $description, 'kind' => $kind];
            }
        }
        // « Finale » says nothing more once « Finale de tours » is there.
        if (\count(array_filter($labels, static fn (array $l): bool => 'phase' === $l['kind'])) > 1) {
            $labels = array_values(array_filter($labels, static fn (array $l): bool => 'endgame' !== $l['tag']));
        }

        // Three at most, the motifs first: they hold on two lines under the board.
        return \array_slice($labels, 0, self::SHOWN);
    }
}
