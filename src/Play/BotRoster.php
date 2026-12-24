<?php

namespace App\Play;

/** The bots one can play, from the weakest to the strongest. */
final class BotRoster
{
    /** Lichess's own Stockfish, chosen among the bots but played online (PlayController::start). */
    public const LICHESS = 'lichess';

    /** What a Sunday player knows: a few moves of the great classics. */
    private const CLASSICAL = [
        'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O',
        'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7',
        'e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d4 d5',
        'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3',
        'd4 d5 Bf4 Nf6 e3 e6 Nf3 Bd6 Bg3 O-O',
    ];

    /** What Inès has prepared besides. */
    private const PREPARED = [
        'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3',
        'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5 Nb3 Be6 f3',
        'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 d6',
        'e4 c5 Nf3 e6 d4 cxd4 Nxd4 a6',
        'e4 e6 d4 d5 Nc3 Nf6 Bg5 Be7 e5 Nfd7 Bxe7 Qxe7',
        'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7',
        'e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 c6',
        'd4 Nf6 c4 e6 Nc3 Bb4 e3 O-O Bd3 d5 Nf3 c5 O-O',
        'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O',
        'd4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5',
        'c4 e5 Nc3 Nf6 g3 d5 cxd5 Nxd5 Bg2 Nb6',
        'Nf3 d5 g3 Nf6 Bg2 e6 O-O Be7',
    ];

    /** @return list<Bot> */
    public static function all(): array
    {
        return [
            new Bot('leon', 'Léon', 400, 'Il vient d’apprendre la marche du cavalier et en est très fier.', 'P', 'sand', skill: 0, depth: 1, movetime: 200, randomness: 0.3, taste: 'knights'),
            new Bot('capucine', 'Capucine', 700, 'Elle attaque tout ce qui bouge, sans toujours regarder derrière elle.', 'N', 'coral', skill: 0, depth: 2, movetime: 300, randomness: 0.18, taste: 'attack'),
            new Bot('gaspard', 'Gaspard', 1000, 'Joueur du dimanche, solide sur les ouvertures, fragile en finale.', 'B', 'sage', skill: 3, depth: 4, movetime: 400, randomness: 0.05, endgameRandomness: 0.3, repertoire: self::CLASSICAL),
            new Bot('margaux', 'Margaux', 1300, 'Tacticienne : une pièce laissée sans défense ne le reste pas longtemps.', 'N', 'sun', skill: 6, depth: 7, movetime: 500, randomness: 0.05, taste: 'tactics'),
            new Bot('basile', 'Basile', 1600, 'Joueur de club, patient, qui aime les finales de tours.', 'R', 'clay', skill: 10, depth: null, movetime: 700, uciElo: 1600, taste: 'trades'),
            new Bot('ines', 'Inès', 1900, 'Elle prépare ses ouvertures et punit les imprécisions.', 'Q', 'lilac', skill: 14, depth: null, movetime: 900, uciElo: 1900, repertoire: [...self::CLASSICAL, ...self::PREPARED]),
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
