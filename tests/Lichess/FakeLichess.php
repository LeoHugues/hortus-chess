<?php

namespace App\Tests\Lichess;

use Symfony\Component\HttpClient\Response\JsonMockResponse;
use Symfony\Component\HttpClient\Response\MockResponse;

/**
 * Lichess as the tests see it (framework.http_client.mock_response_factory, when@test): the answers of
 * the puzzle API and of the account, taken from real ones. Anything else answers 404, so that no test
 * ever reaches the network. The results sent are kept, to be checked.
 */
final class FakeLichess
{
    /** A real puzzle of /api/puzzle/next (jmoKJ): a rook endgame, black to play. */
    public const PUZZLE = [
        'game' => [
            'id' => 'GyMT51sn',
            'perf' => ['key' => 'blitz', 'name' => 'Blitz'],
            'rated' => true,
            'players' => [['name' => 'AgileHunter', 'id' => 'agilehunter', 'color' => 'white', 'rating' => 2337], ['name' => 'Cangaroo64', 'id' => 'cangaroo64', 'color' => 'black', 'rating' => 2398]],
            'pgn' => 'e4 g6 d4 Bg7 Nc3 d6 Bf4 a6 a4 Nc6 Nf3 Bg4 Be3 Bxf3 gxf3 e5 d5 Nd4 Bg2 Ne7 Ne2 c5 dxc6 bxc6 Nxd4 exd4 Bxd4 Qa5+ c3 Bxd4 Qxd4 Qe5 Qxe5 dxe5 Bf1 a5 Bc4 O-O h4 Rfb8 O-O-O Rd8 h5 g5 h6 Kf8 Rh5 f6 Rhh1 Ng6 Be6 Nh4 Bg4 c5 Kc2 Ke7 Kb3 Rab8+ Kc4 Rxb2 Rxd8 Kxd8 Rd1+ Ke7 Rd7+ Kf8 Rxh7 Rxf2 Be6 Rxf3 Rc7 Ng6 Rg7 Nf4 Bf5 Rf1 Kxc5 Rh1 Rh7 g4 Bxg4 Ng6 Bf5 Ne7 Kd6 Nxf5+ exf5 e4 Ke6 e3 Kxf6 Ke8 Ke6 Kd8 Kd6',
            'clock' => '3+0',
        ],
        'puzzle' => [
            'id' => 'jmoKJ',
            'rating' => 1816,
            'plays' => 2058,
            'solution' => ['h1d1', 'd6c6', 'e3e2', 'f5f6', 'e2e1q'],
            'themes' => ['endgame', 'advancedPawn', 'crushing', 'rookEndgame', 'long', 'promotion'],
            'initialPly' => 94,
        ],
    ];

    /** @var list<array{angle: string, body: array<mixed>}> the results sent to POST /api/puzzle/batch/{angle} */
    public static array $solved = [];

    /** @var list<array{path: string, body: array<string, string>}> the other POSTs (seeks, challenges), their form decoded */
    public static array $posted = [];

    /** Lichess refuses the player's token (revoked, expired): every request made with one answers 401. */
    public static bool $refuses = false;

    /** Lichess does not answer: every request fails, as after the time a page gives it. */
    public static bool $silent = false;

    /** @var list<string> the paths asked of Lichess */
    public static array $asked = [];

    /** @var list<array<string, mixed>> the games of /api/games/user, whoever asks (see game()) */
    public static array $games = [];

    /** @var array<string, list<array<string, mixed>>> the monthly archives of Chess.com, "2026/11" => games (see chesscomGame()) */
    public static array $chesscomGames = [];

    /** @var list<array{int, int, int, int}> the blitz points of the rating history: year, month from 0, day, rating */
    public static array $blitzHistory = [];

    /** Chess.com is out of reach. */
    public static bool $chesscomDown = false;

    /** @var list<array<string, string>> what was asked of /api/games/user */
    public static array $gamesAsked = [];

    /**
     * A finished game, as /api/games/user gives it.
     *
     * @return array<string, mixed>
     */
    public static function game(string $id, string $player, \DateTimeImmutable $created, string $speed = 'blitz', ?string $winner = 'white', ?\DateTimeImmutable $ended = null, int $rating = 1500): array
    {
        return [
            'id' => $id, 'rated' => true, 'variant' => 'standard', 'speed' => $speed, 'perf' => $speed, 'status' => null === $winner ? 'draw' : 'mate',
            'createdAt' => $created->getTimestamp() * 1000, 'lastMoveAt' => ($ended ?? $created->modify('+10 minutes'))->getTimestamp() * 1000,
            'players' => ['white' => ['user' => ['name' => $player, 'id' => strtolower($player)], 'rating' => $rating], 'black' => ['user' => ['name' => 'Autre', 'id' => 'autre'], 'rating' => 1500]],
            'moves' => 'e4 e5', 'pgn' => '1. e4 e5 *', 'lastFen' => '', 'clock' => ['initial' => 300, 'increment' => 0],
        ] + (null === $winner ? [] : ['winner' => $winner]);
    }

    /**
     * A finished game of a Chess.com archive.
     *
     * @return array<string, mixed>
     */
    public static function chesscomGame(string $id, string $player, \DateTimeImmutable $ended, string $result = 'win', int $rating = 1200, string $class = 'rapid'): array
    {
        return [
            'uuid' => $id, 'url' => 'https://www.chess.com/game/live/'.$id, 'rules' => 'chess', 'rated' => true, 'time_class' => $class, 'time_control' => '600',
            'end_time' => $ended->getTimestamp(), 'pgn' => '1. e4 e5 1-0', 'fen' => '',
            'white' => ['username' => $player, 'rating' => $rating, 'result' => $result], 'black' => ['username' => 'Autre', 'rating' => 1200, 'result' => 'win' === $result ? 'resigned' : ('resigned' === $result ? 'win' : $result)],
        ];
    }

    /** A correspondence game where it is the player's turn, as /api/account/playing lists it. */
    public const PLAYING = [
        'gameId' => 'corresp1', 'fullId' => 'corresp1abcd', 'color' => 'white', 'fen' => 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
        'hasMoved' => true, 'isMyTurn' => true, 'lastMove' => 'e7e5', 'opponent' => ['id' => 'margot', 'username' => 'Margot', 'rating' => 1620],
        'perf' => 'correspondence', 'rated' => true, 'secondsLeft' => 190000, 'source' => 'lobby', 'speed' => 'correspondence', 'variant' => ['key' => 'standard', 'name' => 'Standard'],
    ];

    /** A correspondence challenge the player received, from Margot, as /api/challenge lists it. */
    public const CHALLENGE_IN = [
        'id' => 'chalin01', 'status' => 'created', 'rated' => false, 'speed' => 'correspondence',
        'timeControl' => ['type' => 'correspondence', 'daysPerTurn' => 3], 'color' => 'random',
        'challenger' => ['id' => 'margot', 'name' => 'Margot', 'rating' => 1620], 'destUser' => ['id' => 'demo_lichess', 'name' => 'demo_lichess', 'rating' => 1500],
    ];

    /** A player met online, as /api/user gives them. */
    public const MARGOT_L = [
        'id' => 'margot_l', 'username' => 'Margot_L', 'title' => 'WFM', 'createdAt' => 1577836800000, 'profile' => ['flag' => 'FR'],
        'perfs' => [
            'blitz' => ['games' => 1890, 'rating' => 1555], 'rapid' => ['games' => 640, 'rating' => 1620],
            'classical' => ['games' => 4, 'rating' => 1490, 'prov' => true], 'bullet' => ['games' => 0, 'rating' => 1500], 'puzzle' => ['games' => 900, 'rating' => 1900],
        ],
        'count' => ['all' => 2775, 'win' => 1402, 'loss' => 1201, 'draw' => 172],
    ];

    /** @param array<string, mixed> $options */
    public function __invoke(string $method, string $url, array $options = []): MockResponse
    {
        $path = (string) parse_url($url, \PHP_URL_PATH);
        // Chess.com's public statistics of one player, as /pub/player/{name}/stats gives them (cut short).
        if (str_contains($url, 'api.chess.com') && '/pub/player/demo_chesscom/stats' === $path) {
            return new JsonMockResponse([
                'chess_daily' => ['last' => ['rating' => 1455, 'date' => 1765600000, 'rd' => 90]],
                'tactics' => ['highest' => ['rating' => 1873, 'date' => 1765000000], 'lowest' => ['rating' => 642, 'date' => 1700000000]],
                'puzzle_rush' => ['best' => ['total_attempts' => 26, 'score' => 23]],
            ]);
        }
        if (str_contains($url, 'api.chess.com') && preg_match('#^/pub/player/([\w-]+)/games/(archives|\d{4}/\d{2})$#', $path, $m)) {
            if (self::$chesscomDown) {
                return new MockResponse('', ['http_code' => 503]);
            }

            return new JsonMockResponse('archives' === $m[2]
                ? ['archives' => array_map(static fn (string $month): string => "https://api.chess.com/pub/player/$m[1]/games/$month", array_keys(self::$chesscomGames))]
                : ['games' => self::$chesscomGames[$m[2]] ?? []]);
        }
        if (!str_contains($url, 'lichess.org')) {
            return new MockResponse('', ['http_code' => 404]);
        }

        self::$asked[] = $path;
        if (self::$silent) {
            return new MockResponse('', ['error' => 'Timeout']);
        }
        if (self::$refuses && isset($options['normalized_headers']['authorization'])) {
            return new JsonMockResponse(['error' => 'No such token'], ['http_code' => 401]);
        }

        return match (true) {
            'POST' === $method && preg_match('#^/api/puzzle/batch/(\w+)$#', $path, $m) => $this->solve($m[1], (string) ($options['body'] ?? '')),
            // Players' ratings (App\Player\Ratings): a read, though Lichess wants it POSTed; not among what was sent.
            'POST' === $method && '/api/users' === $path => new JsonMockResponse([]),
            'POST' === $method => $this->post($path, (string) ($options['body'] ?? '')),
            '/api/board/game/stream/corresp1' === $path => new MockResponse(json_encode(['type' => 'gameFull', 'id' => 'corresp1', 'state' => ['type' => 'gameState', 'moves' => 'e2e4 e7e5', 'status' => 'started']])."\n"),
            (bool) preg_match('#^/api/games/user/[\w-]+$#', $path) => $this->games($url),
            '/api/account/playing' === $path => new JsonMockResponse(['nowPlaying' => [self::PLAYING], 'nbMyTurn' => 1]),
            '/api/challenge' === $path => new JsonMockResponse(['in' => [self::CHALLENGE_IN], 'out' => [[
                'id' => 'chal0001', 'status' => 'created', 'rated' => true, 'speed' => 'correspondence',
                'timeControl' => ['type' => 'correspondence', 'daysPerTurn' => 3], 'destUser' => ['id' => 'nadia', 'name' => 'Nadia', 'rating' => 1450],
            ]]]),
            '/api/puzzle/next' === $path, '/api/puzzle/daily' === $path, '/api/puzzle/jmoKJ' === $path => new JsonMockResponse(self::PUZZLE),
            (bool) preg_match('#^/api/puzzle/batch/\w+$#', $path) => new JsonMockResponse(['puzzles' => [self::PUZZLE]]),
            (bool) preg_match('#^/api/puzzle/replay/\d+/\w+$#', $path) => new JsonMockResponse(['replay' => ['days' => 30, 'theme' => 'mix', 'nb' => 1, 'remaining' => ['jmoKJ']], 'angle' => ['key' => 'mix', 'name' => 'Healthy mix', 'desc' => '']]),
            (bool) preg_match('#^/api/puzzle/dashboard/\d+$#', $path) => new JsonMockResponse([
                'days' => 30,
                'global' => ['nb' => 12, 'firstWins' => 9, 'replayWins' => 1, 'puzzleRatingAvg' => 1500, 'performance' => 1560],
                'themes' => [
                    'fork' => ['theme' => 'fork', 'results' => ['nb' => 5, 'firstWins' => 4, 'replayWins' => 0, 'puzzleRatingAvg' => 1500, 'performance' => 1620]],
                    'pin' => ['theme' => 'pin', 'results' => ['nb' => 4, 'firstWins' => 1, 'replayWins' => 1, 'puzzleRatingAvg' => 1480, 'performance' => 1310]],
                ],
            ]),
            '/api/puzzle/activity' === $path => new MockResponse(json_encode(['date' => 1765600000000, 'win' => true, 'puzzle' => ['id' => 'jmoKJ', 'fen' => '3k4/7R/3K3P/p4P2/P7/2P1p3/8/7r b - - 1 1', 'lastMove' => 'e6d6', 'plays' => 2058, 'rating' => 1816, 'solution' => ['h1d1'], 'themes' => ['endgame', 'rookEndgame']]])."\n"),
            '/api/account' === $path => new JsonMockResponse(['id' => 'demo_lichess', 'username' => 'demo_lichess', 'perfs' => ['puzzle' => ['games' => 40, 'rating' => 1500, 'rd' => 80, 'prog' => 12, 'prov' => false]]]),
            '/api/user/Margot_L' === $path => new JsonMockResponse(self::MARGOT_L),
            '/api/user/Tricheur99' === $path => new JsonMockResponse(['id' => 'tricheur99', 'username' => 'Tricheur99', 'tosViolation' => true, 'blocking' => true, 'profile' => ['flag' => '_lichess']]),
            (bool) preg_match('#^/api/crosstable/[\w-]+/[\w-]+$#', $path) => new JsonMockResponse(['users' => ['demo_lichess' => 3.5, 'margot_l' => 2.5], 'nbGames' => 6]),
            (bool) preg_match('#^/api/user/[\w-]+/rating-history$#', $path) => new JsonMockResponse([
                ['name' => 'blitz', 'points' => self::$blitzHistory],
                ['name' => 'rapid', 'points' => []],
                ['name' => 'puzzle', 'points' => [[2026, 10, 1, 1450], [2026, 11, 1, 1500]]],
            ]),
            default => new MockResponse('{}', ['http_code' => 404]),
        };
    }

    /** The games asked for, filtered and sorted as Lichess does: by the day they were created. */
    private function games(string $url): MockResponse
    {
        parse_str((string) parse_url($url, \PHP_URL_QUERY), $query);
        self::$gamesAsked[] = $query;
        $games = array_filter(self::$games, static fn (array $game): bool => $game['createdAt'] >= (int) ($query['since'] ?? 0)
            && $game['createdAt'] <= (int) ($query['until'] ?? \PHP_INT_MAX)
            && (!isset($query['perfType']) || $game['perf'] === $query['perfType']));
        usort($games, static fn (array $a, array $b): int => $b['createdAt'] <=> $a['createdAt']);

        return new MockResponse(implode('', array_map(static fn (array $game): string => json_encode($game)."\n", \array_slice($games, 0, (int) ($query['max'] ?? 1000)))));
    }

    private function post(string $path, string $body): JsonMockResponse
    {
        parse_str($body, $form);
        self::$posted[] = ['path' => $path, 'body' => $form];

        return match (true) {
            '/api/board/seek' === $path => new JsonMockResponse(['id' => 'seek0001']),
            '/api/challenge/ai' === $path => new JsonMockResponse(['id' => 'aigame01'], ['http_code' => 201]),
            (bool) preg_match('#^/api/challenge/[\w-]+$#', $path) => new JsonMockResponse(['challenge' => ['id' => 'chal0001']]),
            default => new JsonMockResponse([]),
        };
    }

    private function solve(string $angle, string $body): JsonMockResponse
    {
        $data = json_decode($body, true) ?: [];
        self::$solved[] = ['angle' => $angle, 'body' => $data];
        $rounds = array_map(fn (array $s) => ['id' => $s['id'], 'win' => $s['win'], 'ratingDiff' => $s['rated'] ? ($s['win'] ? 12 : -10) : 0], $data['solutions'] ?? []);

        return new JsonMockResponse(['glicko' => ['rating' => 1512.4, 'deviation' => 78.0, 'provisional' => false], 'rounds' => $rounds, 'puzzles' => []]);
    }
}
