<?php

namespace App\Lichess;

use App\Entity\User;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Contracts\Cache\CacheInterface;
use Symfony\Contracts\Cache\ItemInterface;
use Symfony\Contracts\HttpClient\Exception\ExceptionInterface;
use Symfony\Contracts\HttpClient\HttpClientInterface;
use Symfony\Contracts\HttpClient\ResponseInterface;

/**
 * What the server asks Lichess (https://lichess.org/api). The live parts (a game being played, the
 * seek, the TV) go from the browser straight to Lichess: a stream held open would tie up PHP.
 */
final readonly class LichessApi
{
    /** How long a page waits for Lichess, in seconds: past it, the page says that Lichess does not answer. */
    private const PATIENCE = 4;

    /** How long the games under way stand for what is, once read, when Lichess says no more, in seconds. */
    private const STILL_TRUE = 3600;

    /** How long they are remembered, to tell what has changed since, in seconds: a correspondence move takes days. */
    private const KEPT = 5 * 86400;

    public function __construct(
        #[Autowire(service: 'lichess.client')]
        private HttpClientInterface $lichess,
        private CacheInterface $cache,
    ) {
    }

    /**
     * The player's public profile: ratings by speed, counts.
     *
     * @param User|null $viewer whose account asks: Lichess then says whether they blocked them (« blocking »). A token
     *                         it no longer takes (expired, withdrawn) hides nothing: the profile is asked again without it.
     *
     * @return array<string, mixed>|null null when the account does not exist or Lichess cannot be reached
     */
    public function user(string $username, ?User $viewer = null): ?array
    {
        return $this->userAndScore($username, $viewer)[0];
    }

    /**
     * The profile of someone, as user(), and what they and [$me] scored against each other: asked together.
     *
     * @return array{array<string, mixed>|null, array<string, mixed>|null}
     */
    public function userAndScore(string $username, ?User $viewer = null, ?string $me = null): array
    {
        $path = '/api/user/'.rawurlencode($username);
        $token = $viewer?->getLichessToken();
        $profile = $this->get($path, $token);
        $score = null === $me ? null : $this->get('/api/crosstable/'.rawurlencode($me).'/'.rawurlencode($username));
        $user = $this->json($profile, $status);
        if (401 === $status && null !== $token) {
            $user = $this->json($this->get($path));
        }

        return [$user, null === $score ? null : $this->json($score)];
    }

    /**
     * The ratings of an account over time, cadence by cadence (read by RatingHistory). A page waits for it: not for long.
     *
     * @return list<array<string, mixed>>|null null when Lichess does not answer
     */
    public function ratingHistory(string $username): ?array
    {
        return $this->getJson('/api/user/'.rawurlencode($username).'/rating-history', timeout: 4);
    }

    /**
     * Whether these accounts are online, and playing (the game's id): /api/users/status, a hundred at most. A page
     * waits for it: not for long.
     *
     * @param list<string> $names
     *
     * @return list<array<string, mixed>>|null null when Lichess does not answer
     */
    public function statuses(array $names): ?array
    {
        return $this->getJson('/api/users/status?withGameIds=true&ids='.rawurlencode(implode(',', \array_slice($names, 0, 100))), timeout: 3);
    }

    /**
     * The public profiles of these accounts at once (/api/users, three hundred at most): their ratings by cadence. A
     * page waits for it: not for long.
     *
     * @param list<string> $names
     *
     * @return list<array<string, mixed>>|null null when Lichess does not answer
     */
    public function users(array $names): ?array
    {
        try {
            $response = $this->lichess->request('POST', '/api/users', ['body' => implode(',', \array_slice($names, 0, 300)), 'timeout' => 2, 'max_duration' => 2, 'headers' => ['Content-Type' => 'text/plain', 'Accept' => 'application/json']]);

            return 200 === $response->getStatusCode() ? $response->toArray() : null;
        } catch (ExceptionInterface) {
            return null;
        }
    }

    /** Blocks an account on Lichess, or no longer (the scope follow:write). */
    public function block(User $player, string $username, bool $block = true): void
    {
        $this->post('/api/rel/'.($block ? 'block' : 'unblock').'/'.rawurlencode($username), $player);
    }

    /**
     * What a page shows of the account's games on Lichess: those under way, and the challenges. Asked together, and
     * not waited for long; null for what Lichess did not say. Silent, it leaves the games as it last gave them, for
     * an hour, and when (« since »).
     *
     * @return array{playing: list<array<string, mixed>>|null, since: \DateTimeImmutable|null, challenges: array{in: list<array<string, mixed>>, out: list<array<string, mixed>>}|null}
     */
    public function underWay(User $player, int $max = 20): array
    {
        if (!$player->canPlayOnline()) {
            return ['playing' => null, 'since' => null, 'challenges' => null];
        }
        $playing = $this->get('/api/account/playing?nb='.max(1, min(50, $max)), $player->getLichessToken());
        $challenges = $this->get('/api/challenge', $player->getLichessToken());

        $games = self::nowPlaying($this->json($playing));
        $last = null === $games ? $this->kept($player, self::STILL_TRUE) : $this->keep($player, $games);

        return [
            'playing' => $last['games'] ?? null,
            'since' => null === $games && null !== $last ? (new \DateTimeImmutable())->setTimestamp($last['at']) : null,
            'challenges' => self::sides($this->json($challenges)),
        ];
    }

    /**
     * The games the account is playing right now (correspondence included), the most urgent first; null when Lichess
     * does not say (out of reach, account refused): not to be taken for « no game ».
     *
     * @return list<array<string, mixed>>|null
     */
    public function playingIfKnown(User $player, int $max = 20): ?array
    {
        if (!$player->canPlayOnline()) {
            return null;
        }

        $games = self::nowPlaying($this->getJson('/api/account/playing?nb='.max(1, min(50, $max)), $player->getLichessToken()));
        if (null !== $games) {
            $this->keep($player, $games);
        }

        return $games;
    }

    /**
     * One of the games under way, as Lichess last listed it, without asking again; null when it was not among them, or
     * was read too long ago. With what Lichess says of it: « readAt », when it did, and « before », where the game
     * stood one move earlier (its « fen » and « lastMove »), when that was read too.
     *
     * @return array<string, mixed>|null
     */
    public function lastListed(User $player, string $gameId): ?array
    {
        $last = $this->kept($player, self::STILL_TRUE);
        foreach ($last['games'] ?? [] as $game) {
            if ($gameId === ($game['gameId'] ?? null)) {
                return ['readAt' => $last['at']] + $game;
            }
        }

        return null;
    }

    /**
     * The games under way as Lichess has just listed them, kept for the next times: for when it is silent (underWay),
     * and for the page of one of them to show its board at once (lastListed).
     *
     * @param list<array<string, mixed>> $games
     *
     * @return array{at: int, games: list<array<string, mixed>>}
     */
    private function keep(User $player, array $games): array
    {
        $earlier = array_column($this->kept($player)['games'] ?? [], null, 'gameId');
        $games = array_map(static function (array $game) use ($earlier): array {
            $before = self::before($game, $earlier[$game['gameId'] ?? ''] ?? null);

            return null === $before ? $game : ['before' => $before] + $game;
        }, $games);

        // Asked for with INF, the list replaces the one kept.
        return $this->cache->get(self::playingKey($player), static function (ItemInterface $item) use ($games): array {
            $item->expiresAfter(self::KEPT);

            return ['at' => time(), 'games' => $games];
        }, \INF);
    }

    /** @return array{at: int, games: list<array<string, mixed>>}|null the list kept, unless it is older than [$age] (in seconds) */
    private function kept(User $player, int $age = self::KEPT): ?array
    {
        $last = $this->cache->get(self::playingKey($player), static function (ItemInterface $item, bool &$save): ?array {
            $save = false;

            return null;
        }, 0);

        return null !== $last && $last['at'] > time() - $age ? $last : null;
    }

    private static function playingKey(User $player): string
    {
        return 'lichess.playing.'.hash('xxh128', mb_strtolower((string) $player->getLichessUsername()));
    }

    /**
     * Where a game stood one move earlier: as the list read before had it, when it was then exactly one move behind.
     *
     * @param array<string, mixed>      $game
     * @param array<string, mixed>|null $earlier the same game in that list
     *
     * @return array{fen: string, lastMove: string|null}|null
     */
    private static function before(array $game, ?array $earlier): ?array
    {
        $fen = $game['fen'] ?? null;
        $was = $earlier['fen'] ?? null;
        if (null === $was || $was === $fen) {
            return $earlier['before'] ?? null;
        }
        $ply = self::ply($was);

        return null !== $ply && self::ply($fen) === $ply + 1 ? ['fen' => $was, 'lastMove' => $earlier['lastMove'] ?? null] : null;
    }

    /** How many half-moves led to a position, as its FEN counts them; null when it does not. */
    private static function ply(mixed $fen): ?int
    {
        return \is_string($fen) && preg_match('/^\S+ ([wb]) .* (\d+)$/', $fen, $m) ? 2 * (int) $m[2] + ('b' === $m[1] ? 1 : 0) : null;
    }

    /**
     * Challenges the account received or sent and that wait for an answer.
     *
     * @return array{in: list<array<string, mixed>>, out: list<array<string, mixed>>}
     */
    public function challenges(User $player): array
    {
        if (!$player->canPlayOnline()) {
            return ['in' => [], 'out' => []];
        }

        return self::sides($this->getJson('/api/challenge', $player->getLichessToken())) ?? ['in' => [], 'out' => []];
    }

    /** The same for a page, which does not wait for long; null when Lichess does not say. */
    public function challengesIfKnown(User $player): ?array
    {
        return $player->canPlayOnline() ? self::sides($this->getJson('/api/challenge', $player->getLichessToken(), self::PATIENCE)) : null;
    }

    /**
     * @param array<mixed>|null $answer
     *
     * @return list<array<string, mixed>>|null
     */
    private static function nowPlaying(?array $answer): ?array
    {
        return \is_array($answer['nowPlaying'] ?? null) ? array_values($answer['nowPlaying']) : null;
    }

    /**
     * @param array<mixed>|null $answer
     *
     * @return array{in: list<array<string, mixed>>, out: list<array<string, mixed>>}|null
     */
    private static function sides(?array $answer): ?array
    {
        return null === $answer ? null : ['in' => array_values($answer['in'] ?? []), 'out' => array_values($answer['out'] ?? [])];
    }

    /**
     * Challenges another Lichess player.
     *
     * @return array<string, mixed> the challenge (its "id" and "url")
     */
    public function challenge(User $player, string $username, int $minutes, int $increment, bool $rated, string $color, ?int $days = null): array
    {
        $body = ['rated' => $rated ? 'true' : 'false', 'color' => $color, 'variant' => 'standard'];
        if (null !== $days) {
            $body['days'] = $days;
        } else {
            $body['clock.limit'] = $minutes * 60;
            $body['clock.increment'] = $increment;
        }
        $answer = $this->post('/api/challenge/'.rawurlencode($username), $player, $body);

        return $answer['challenge'] ?? $answer;
    }

    /**
     * Challenges Lichess's own AI (Stockfish, levels 1 to 8), with a clock or days per move: the game
     * starts at once.
     *
     * @return array<string, mixed> the game (its "id")
     */
    public function challengeAi(User $player, int $level, int $minutes, int $increment, string $color, ?int $days = null): array
    {
        $body = ['level' => max(1, min(8, $level)), 'color' => $color, 'variant' => 'standard'];
        if (null !== $days) {
            $body['days'] = $days;
        } else {
            $body['clock.limit'] = $minutes * 60;
            $body['clock.increment'] = $increment;
        }

        return $this->post('/api/challenge/ai', $player, $body);
    }

    /**
     * A public seek for a correspondence game (https://lichess.org/api#tag/board/POST/api/board/seek):
     * unlike a real-time one, Lichess answers at once and keeps the seek in its lobby until someone joins.
     * The game then appears among the account's games.
     */
    /**
     * The moves of a game the account plays (UCI), read from the first line of its Board API stream: the
     * export of a game under way may hold its last moves back.
     *
     * @return list<string>|null null when Lichess cannot be reached or the game is not the account's
     */
    public function gameMoves(User $player, string $gameId): ?array
    {
        if (!$player->canPlayOnline()) {
            return null;
        }
        try {
            $response = $this->lichess->request('GET', '/api/board/game/stream/'.rawurlencode($gameId), ['auth_bearer' => $player->getLichessToken(), 'timeout' => 10]);
            if (200 !== $response->getStatusCode()) {
                return null;
            }
            $line = '';
            foreach ($this->lichess->stream($response, 10) as $chunk) {
                if ($chunk->isTimeout()) {
                    break;
                }
                $line .= $chunk->getContent();
                if (str_contains($line, "\n") || $chunk->isLast()) {
                    break;
                }
            }
            $response->cancel();
            $full = json_decode(trim(strtok($line, "\n") ?: ''), true);
            if (!\is_array($full) || 'gameFull' !== ($full['type'] ?? null)) {
                return null;
            }

            return array_values(array_filter(explode(' ', (string) ($full['state']['moves'] ?? ''))));
        } catch (ExceptionInterface) {
            return null;
        }
    }

    /** Plays a move in one of the account's games (Board API). */
    public function move(User $player, string $gameId, string $uci): void
    {
        $this->post('/api/board/game/'.rawurlencode($gameId).'/move/'.rawurlencode($uci), $player);
    }

    public function seekCorrespondence(User $player, int $days, bool $rated): void
    {
        $this->post('/api/board/seek', $player, ['days' => $days, 'rated' => $rated ? 'true' : 'false', 'variant' => 'standard', 'color' => 'random']);
    }

    public function acceptChallenge(User $player, string $challengeId): void
    {
        $this->post('/api/challenge/'.rawurlencode($challengeId).'/accept', $player);
    }

    public function declineChallenge(User $player, string $challengeId): void
    {
        $this->post('/api/challenge/'.rawurlencode($challengeId).'/decline', $player, ['reason' => 'generic']);
    }

    public function cancelChallenge(User $player, string $challengeId): void
    {
        $this->post('/api/challenge/'.rawurlencode($challengeId).'/cancel', $player);
    }

    /**
     * One game, finished or not, as the game export gives it.
     *
     * @return array<string, mixed>|null
     */
    public function game(string $gameId): ?array
    {
        return $this->getJson('/game/export/'.rawurlencode($gameId).'?pgnInJson=true&opening=true&clocks=false&evals=false&lastFen=true');
    }

    /**
     * The player's games, newest first, as JSON lines. [$since] and [$until] are about the day a game was created,
     * not the day it ended.
     *
     * @return iterable<array<string, mixed>>
     */
    public function games(string $username, ?\DateTimeImmutable $since = null, int $max = 300, ?\DateTimeImmutable $until = null, ?string $perfType = null): iterable
    {
        $query = ['max' => $max, 'pgnInJson' => 'true', 'opening' => 'true', 'clocks' => 'false', 'evals' => 'false', 'lastFen' => 'true', 'finished' => 'true'];
        if ($since) {
            $query['since'] = $since->getTimestamp() * 1000;
        }
        if ($until) {
            $query['until'] = $until->getTimestamp() * 1000;
        }
        if ($perfType) {
            $query['perfType'] = $perfType;
        }
        $response = $this->lichess->request('GET', '/api/games/user/'.rawurlencode($username), [
            'query' => $query,
            'headers' => ['Accept' => 'application/x-ndjson'],
            'timeout' => 60,
        ]);
        if (200 !== $response->getStatusCode()) {
            throw new LichessException(\sprintf('Lichess ne donne pas les parties de %s.', $username));
        }
        $buffer = '';
        foreach ($this->lichess->stream($response) as $chunk) {
            $buffer .= $chunk->getContent();
            while (false !== ($newline = strpos($buffer, "\n"))) {
                $line = trim(substr($buffer, 0, $newline));
                $buffer = substr($buffer, $newline + 1);
                if ('' !== $line) {
                    yield json_decode($line, true, flags: \JSON_THROW_ON_ERROR);
                }
            }
        }
        if ('' !== trim($buffer)) {
            yield json_decode(trim($buffer), true, flags: \JSON_THROW_ON_ERROR);
        }
    }

    /** @return list<string> the Lichess usernames the account follows */
    public function following(User $player): array
    {
        if (!$player->canPlayOnline()) {
            return [];
        }
        try {
            $response = $this->lichess->request('GET', '/api/rel/following', [
                'auth_bearer' => $player->getLichessToken(),
                'headers' => ['Accept' => 'application/x-ndjson'],
            ]);
            $names = [];
            foreach (explode("\n", $response->getContent()) as $line) {
                $user = json_decode($line, true);
                if (\is_array($user) && isset($user['username'])) {
                    $names[] = (string) $user['username'];
                }
            }

            return $names;
        } catch (ExceptionInterface) {
            return [];
        }
    }

    /** A request of a page, on its way: read with json(), always (one never read throws when it is destroyed). */
    private function get(string $path, ?string $token = null): ResponseInterface
    {
        return $this->lichess->request('GET', $path, array_filter(['auth_bearer' => $token, 'timeout' => self::PATIENCE, 'max_duration' => self::PATIENCE, 'headers' => ['Accept' => 'application/json']]));
    }

    /** @return array<mixed>|null null when Lichess refuses, or does not answer in time */
    private function json(ResponseInterface $response, ?int &$status = null): ?array
    {
        try {
            $status = $response->getStatusCode();

            return 200 === $status ? $response->toArray() : null;
        } catch (ExceptionInterface) {
            return null;
        }
    }

    /** @return array<mixed>|null */
    private function getJson(string $path, ?string $token = null, ?int $timeout = null): ?array
    {
        try {
            $response = $this->lichess->request('GET', $path, array_filter(['auth_bearer' => $token, 'timeout' => $timeout, 'max_duration' => $timeout, 'headers' => ['Accept' => 'application/json']]));
            if (200 !== $response->getStatusCode()) {
                return null;
            }

            return $response->toArray();
        } catch (ExceptionInterface) {
            return null;
        }
    }

    /**
     * @param array<string, scalar> $body
     *
     * @return array<string, mixed>
     */
    private function post(string $path, User $player, array $body = []): array
    {
        if (!$player->canPlayOnline()) {
            throw new LichessException('Relie d’abord ton compte Lichess.');
        }
        try {
            $response = $this->lichess->request('POST', $path, ['auth_bearer' => $player->getLichessToken(), 'body' => $body]);
            $answer = $response->toArray(false);
            if ($response->getStatusCode() >= 400) {
                throw new LichessException(\is_string($answer['error'] ?? null) ? $answer['error'] : 'Lichess a refusé la demande.');
            }

            return $answer;
        } catch (ExceptionInterface) {
            throw new LichessException('Lichess ne répond pas, réessaie dans un instant.');
        }
    }
}
