<?php

namespace App\Lichess;

use App\Entity\User;
use App\Puzzle\Difficulty;
use App\Puzzle\LichessPuzzle;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Contracts\Cache\CacheInterface;
use Symfony\Contracts\Cache\ItemInterface;
use Symfony\Contracts\HttpClient\Exception\ExceptionInterface;
use Symfony\Contracts\HttpClient\HttpClientInterface;
use Symfony\Contracts\HttpClient\ResponseInterface;

/**
 * The puzzles, all Lichess's (https://lichess.org/api#tag/puzzles): Lichess chooses them for the player
 * (never one already seen, at the difficulty asked, of a theme), keeps their rating and their history,
 * and gets every result back. Nothing of it is stored here, but a copy of the rating (User).
 *
 * Several requests of one page leave together (the HTTP client is lazy): they are read afterwards, through
 * together(), which gives up the others when one is refused.
 */
final readonly class LichessPuzzles
{
    /** The angle of the puzzles of no particular theme ("healthy mix" on Lichess). */
    public const MIX = 'mix';

    /** How long a page waits for Lichess, in seconds. */
    private const PATIENCE = 5;
    private const DAILY = 'lichess.puzzle.daily';

    public function __construct(
        #[Autowire(service: 'lichess.client')]
        private HttpClientInterface $lichess,
        private CacheInterface $cache,
    ) {
    }

    /**
     * The next puzzle for the player: one never seen, of the theme (an angle of Lichess, see PuzzleThemes),
     * at the difficulty relative to their puzzle rating.
     *
     * @throws LichessException
     */
    public function next(User $player, ?string $angle, Difficulty $difficulty): ?LichessPuzzle
    {
        $query = array_filter(['angle' => $angle, 'difficulty' => $difficulty->value]);

        return LichessPuzzle::fromApi($this->read($this->get('/api/puzzle/next?'.http_build_query($query), $player)) ?? []);
    }

    /** How many puzzles of each difficulty a race asks for: a few easy ones to start, then it climbs. */
    private const CLIMB = ['easiest' => 6, 'easier' => 8, 'normal' => 12, 'harder' => 14, 'hardest' => 20];

    /**
     * Puzzles for the rush: some of each difficulty, from the easiest to the hardest, by rating.
     *
     * @param array<string, int> $climb how many of each difficulty (App\Puzzle\Difficulty)
     *
     * @return list<LichessPuzzle>
     *
     * @throws LichessException
     */
    public function forRush(User $player, array $climb = self::CLIMB): array
    {
        $responses = [];
        foreach ($climb as $difficulty => $nb) {
            $responses[] = $this->get(\sprintf('/api/puzzle/batch/%s?%s', self::MIX, http_build_query(['nb' => $nb, 'difficulty' => $difficulty])), $player);
        }
        $puzzles = [];
        foreach ($this->together($responses, fn (): array => array_map($this->read(...), $responses)) as $batch) {
            foreach ($batch['puzzles'] ?? [] as $data) {
                if ($puzzle = LichessPuzzle::fromApi($data)) {
                    $puzzles[$puzzle->id] = $puzzle;
                }
            }
        }
        usort($puzzles, fn (LichessPuzzle $a, LichessPuzzle $b) => $a->rating <=> $b->rating);

        return $puzzles;
    }

    /**
     * One puzzle by its id (public).
     *
     * @throws LichessException
     */
    public function find(string $id): ?LichessPuzzle
    {
        return LichessPuzzle::fromApi($this->read($this->get('/api/puzzle/'.rawurlencode($id))) ?? []);
    }

    /** The puzzle of the day, the same for everyone on Lichess (asked again every half hour). Null if Lichess cannot be reached. */
    public function daily(): ?LichessPuzzle
    {
        try {
            $data = $this->cache->get(self::DAILY, function (ItemInterface $item): array {
                $item->expiresAfter(1800);

                return $this->read($this->get('/api/puzzle/daily')) ?? [];
            });
        } catch (LichessException) {
            return null;
        }

        return LichessPuzzle::fromApi($data);
    }

    /** The same if it was asked for lately, without asking Lichess: for a page that does without it. */
    public function dailyIfKnown(): ?LichessPuzzle
    {
        $data = $this->cache->get(self::DAILY, static function (ItemInterface $item, bool &$save): array {
            $save = false;

            return [];
        });

        return LichessPuzzle::fromApi($data);
    }

    /**
     * Sends a result to Lichess: the puzzle counts as played, and moves the puzzle rating when rated
     * (Lichess decides: a puzzle already played does not move it again).
     *
     * @return array{rating: int|null, provisional: bool, ratingDiff: int|null}
     *
     * @throws LichessException
     */
    public function solve(User $player, string $angle, string $id, bool $win, bool $rated): array
    {
        $answer = $this->read($this->request('POST', '/api/puzzle/batch/'.rawurlencode($angle), $player, [
            'json' => ['solutions' => [['id' => $id, 'win' => $win, 'rated' => $rated]]],
        ])) ?? [];
        $round = array_values(array_filter($answer['rounds'] ?? [], fn ($r) => \is_array($r) && ($r['id'] ?? null) === $id))[0] ?? [];

        return [
            'rating' => isset($answer['glicko']['rating']) ? (int) round((float) $answer['glicko']['rating']) : null,
            'provisional' => (bool) ($answer['glicko']['provisional'] ?? false),
            'ratingDiff' => isset($round['ratingDiff']) ? (int) $round['ratingDiff'] : null,
        ];
    }

    /**
     * The player's puzzle rating, as Lichess has it now.
     *
     * @return array{rating: int, games: int, provisional: bool}|null
     *
     * @throws LichessException
     */
    public function standing(User $player): ?array
    {
        return self::rating($this->read($this->get('/api/account', $player)));
    }

    /**
     * The puzzles failed in the last days, still to replay (Lichess's replay of its dashboard).
     *
     * @return list<string> their ids
     *
     * @throws LichessException
     */
    public function toReplay(User $player, int $days = 30): array
    {
        return array_values(array_map('strval', $this->read($this->get(\sprintf('/api/puzzle/replay/%d/%s', $days, self::MIX), $player))['replay']['remaining'] ?? []));
    }

    /**
     * The results by theme over the last days (Lichess's dashboard).
     *
     * @return array<string, array{nb: int, firstWins: int, performance: int}> theme => results
     *
     * @throws LichessException
     */
    public function themes(User $player, int $days = 30): array
    {
        return self::themeResults($this->read($this->get('/api/puzzle/dashboard/'.$days, $player)));
    }

    /**
     * Everything of the dashboard: the rating and its curve, the last month and week, the themes, the
     * last puzzles played.
     *
     * @return array{
     *     rating: array{rating: int, games: int, provisional: bool}|null,
     *     history: list<array{date: \DateTimeImmutable, rating: int}>,
     *     month: array{nb: int, firstWins: int, performance: int}|null,
     *     week: array{nb: int, firstWins: int, performance: int}|null,
     *     themes: array<string, array{nb: int, firstWins: int, performance: int}>,
     *     recent: list<array{id: string, rating: int, themes: list<string>, win: bool, date: \DateTimeImmutable}>,
     * }
     *
     * @throws LichessException
     */
    public function dashboard(User $player): array
    {
        $account = $this->get('/api/account', $player);
        $history = $this->get('/api/user/'.rawurlencode((string) $player->getLichessUsername()).'/rating-history', $player);
        $month = $this->get('/api/puzzle/dashboard/30', $player);
        $week = $this->get('/api/puzzle/dashboard/7', $player);
        $activity = $this->get('/api/puzzle/activity?max=20', $player, 'application/x-ndjson');
        [$account, $history, $month, $week, $activity] = $this->together([$account, $history, $month, $week, $activity], fn (): array => [
            $this->read($account), $this->read($history), $this->read($month), $this->read($week), $this->lines($activity),
        ]);

        $points = [];
        foreach ($history ?? [] as $series) {
            if (\is_array($series) && 'puzzle' === ($series['name'] ?? null)) {
                $points = \array_slice(RatingHistory::points($series), -120);
            }
        }
        $recent = [];
        foreach ($activity as $line) {
            if (!isset($line['puzzle']['id'])) {
                continue;
            }
            $recent[] = [
                'id' => (string) $line['puzzle']['id'],
                'rating' => (int) ($line['puzzle']['rating'] ?? 0),
                'themes' => array_values(array_map('strval', (array) ($line['puzzle']['themes'] ?? []))),
                'win' => (bool) ($line['win'] ?? false),
                'date' => (new \DateTimeImmutable())->setTimestamp(intdiv((int) ($line['date'] ?? 0), 1000)),
            ];
        }

        return [
            'rating' => self::rating($account),
            'history' => $points,
            'month' => self::results($month['global'] ?? null),
            'week' => self::results($week['global'] ?? null),
            'themes' => self::themeResults($month),
            'recent' => $recent,
        ];
    }

    /** @return array{rating: int, games: int, provisional: bool}|null the puzzle perf of /api/account */
    private static function rating(?array $account): ?array
    {
        $perf = $account['perfs']['puzzle'] ?? null;

        return \is_array($perf) && isset($perf['rating'])
            ? ['rating' => (int) $perf['rating'], 'games' => (int) ($perf['games'] ?? 0), 'provisional' => (bool) ($perf['prov'] ?? false)]
            : null;
    }

    /** @return array{nb: int, firstWins: int, performance: int}|null */
    private static function results(mixed $results): ?array
    {
        return \is_array($results) && isset($results['nb'])
            ? ['nb' => (int) $results['nb'], 'firstWins' => (int) ($results['firstWins'] ?? 0), 'performance' => (int) ($results['performance'] ?? 0)]
            : null;
    }

    /** @return array<string, array{nb: int, firstWins: int, performance: int}> */
    private static function themeResults(?array $dashboard): array
    {
        $themes = [];
        foreach ($dashboard['themes'] ?? [] as $key => $theme) {
            if (\is_array($theme) && ($results = self::results($theme['results'] ?? null))) {
                $themes[(string) ($theme['theme'] ?? $key)] = $results;
            }
        }

        return $themes;
    }

    /**
     * Reads answers asked for together. When one fails, the others are given up: an answer never read throws its
     * own error when it is destroyed, where nothing can catch it (a page in error instead of Lichess's reason).
     *
     * @template T
     *
     * @param list<ResponseInterface> $responses
     * @param callable(): T           $read
     *
     * @return T
     *
     * @throws LichessException
     */
    private function together(array $responses, callable $read): mixed
    {
        try {
            return $read();
        } catch (LichessException $e) {
            foreach ($responses as $response) {
                $response->cancel();
            }
            throw $e;
        }
    }

    private function get(string $path, ?User $player = null, string $accept = 'application/json'): ResponseInterface
    {
        return $this->request('GET', $path, $player, ['headers' => ['Accept' => $accept], 'timeout' => self::PATIENCE, 'max_duration' => self::PATIENCE]);
    }

    /** @param array<string, mixed> $options */
    private function request(string $method, string $path, ?User $player, array $options = []): ResponseInterface
    {
        if (null !== $player) {
            if (!$player->canSolvePuzzles()) {
                throw new LichessException('Relie ton compte Lichess pour faire des problèmes.');
            }
            $options['auth_bearer'] = $player->getLichessToken();
        }
        try {
            return $this->lichess->request($method, $path, $options);
        } catch (ExceptionInterface) {
            throw new LichessException('Lichess ne répond pas, réessaie dans un instant.');
        }
    }

    /**
     * The JSON of an answer; null when Lichess has nothing (404: no puzzle left, nothing to replay).
     *
     * @return array<mixed>|null
     *
     * @throws LichessException
     */
    private function read(ResponseInterface $response): ?array
    {
        try {
            $status = $response->getStatusCode();
            if (404 === $status) {
                return null;
            }
            $this->fail($status);

            return $response->toArray();
        } catch (ExceptionInterface) {
            throw new LichessException('Lichess ne répond pas, réessaie dans un instant.');
        }
    }

    /**
     * The lines of an ndjson answer.
     *
     * @return list<array<mixed>>
     *
     * @throws LichessException
     */
    private function lines(ResponseInterface $response): array
    {
        try {
            $status = $response->getStatusCode();
            if (404 === $status) {
                return [];
            }
            $this->fail($status);
            $lines = [];
            foreach (explode("\n", $response->getContent()) as $line) {
                $data = json_decode($line, true);
                if (\is_array($data)) {
                    $lines[] = $data;
                }
            }

            return $lines;
        } catch (ExceptionInterface) {
            throw new LichessException('Lichess ne répond pas, réessaie dans un instant.');
        }
    }

    /** @throws LichessException for an answer that is not a success */
    private function fail(int $status): void
    {
        match (true) {
            401 === $status, 403 === $status => throw new LichessException('Lichess refuse l’accès à ton compte : relie-le à nouveau depuis « Comptes liés ».'),
            429 === $status => throw new LichessException('Lichess demande de ralentir un peu : réessaie dans une minute.'),
            $status >= 300 => throw new LichessException('Lichess ne répond pas, réessaie dans un instant.'),
            default => null,
        };
    }
}
