<?php

namespace App\Play;

/** The bots one can play, from the weakest to the strongest. */
final class BotRoster
{
    /** Lichess's own Stockfish, chosen among the bots but played online (PlayController::start). */
    public const LICHESS = 'lichess';

    /** @return list<Bot> */
    public static function all(): array
    {
        return [
            new Bot('leon', 'Léon', 400, 'Il vient d’apprendre la marche du cavalier et en est très fier.', 'P', 'sand', skill: 0, depth: 1, movetime: 200, randomness: 0.45),
            new Bot('capucine', 'Capucine', 700, 'Elle attaque tout ce qui bouge, sans toujours regarder derrière elle.', 'N', 'coral', skill: 0, depth: 2, movetime: 300, randomness: 0.22),
            new Bot('gaspard', 'Gaspard', 1000, 'Joueur du dimanche, solide sur les ouvertures, fragile en finale.', 'B', 'sage', skill: 3, depth: 4, movetime: 400, randomness: 0.08),
            new Bot('margaux', 'Margaux', 1300, 'Tacticienne : une pièce laissée sans défense ne le reste pas longtemps.', 'N', 'sun', skill: 6, depth: 7, movetime: 500, randomness: 0.03),
            new Bot('basile', 'Basile', 1600, 'Joueur de club, patient, qui aime les finales de tours.', 'R', 'clay', skill: 10, depth: null, movetime: 700, uciElo: 1600),
            new Bot('ines', 'Inès', 1900, 'Elle prépare ses ouvertures et punit les imprécisions.', 'Q', 'lilac', skill: 14, depth: null, movetime: 900, uciElo: 1900),
            new Bot('victor', 'Victor', 2200, 'Maître FIDE. Il ne se trompe pas souvent.', 'B', 'sand', skill: 18, depth: null, movetime: 1200, uciElo: 2200),
            new Bot('hortus', 'Hortus', 3000, 'Le moteur de l’app, sans retenue. Bonne chance.', 'K', 'clay', skill: 20, depth: 18, movetime: 2000),
        ];
    }

    public static function find(string $id): ?Bot
    {
        foreach (self::all() as $bot) {
            if ($bot->id === $id) {
                return $bot;
            }
        }

        return null;
    }

    public static function strongest(): Bot
    {
        $all = self::all();

        return $all[array_key_last($all)];
    }

    /** The bot closest to a rating: the one suggested on the home page. */
    public static function closestTo(int $rating): Bot
    {
        $best = self::all()[0];
        foreach (self::all() as $bot) {
            if (abs($bot->elo - $rating) < abs($best->elo - $rating)) {
                $best = $bot;
            }
        }

        return $best;
    }
}
