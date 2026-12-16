<?php

namespace App\Player;

use App\Entity\User;
use App\Lichess\LichessApi;
use Doctrine\DBAL\Connection;
use Psr\Cache\CacheItemPoolInterface;
use Symfony\Contracts\Cache\CacheInterface;
use Symfony\Contracts\Cache\ItemInterface;

/**
 * Who is here now: a friend is online when they opened a page of the app in the last five minutes, or when Lichess
 * says so (and then whether they are playing, and which game). The visit is noted at most once a minute
 * (SeenListener); Lichess is asked for all the friends at once, and its answer kept half a minute.
 */
final readonly class Presence
{
    /** Seen within this span: online. */
    public const ONLINE = 300;
    /** A visit is noted again after this span only. */
    private const NOTE_EVERY = 60;
    private const LICHESS_FRESH = 30;

    public function __construct(
        private Connection $db,
        private LichessApi $lichess,
        private CacheInterface $cache,
    ) {
    }

    public function see(User $player, \DateTimeImmutable $now = new \DateTimeImmutable()): void
    {
        $seen = $player->getSeenAt();
        if (null !== $seen && $now->getTimestamp() - $seen->getTimestamp() < self::NOTE_EVERY) {
            return;
        }
        $player->setSeenAt($now);
        // Straight to the table: nothing else the page may have changed on the player is written with it.
        $this->db->executeStatement('UPDATE player SET seen_at = ? WHERE id = ?', [$now->format('Y-m-d H:i:s'), $player->getId()]);
    }

    public static function inApp(User $player, \DateTimeImmutable $now = new \DateTimeImmutable()): bool
    {
        $seen = $player->getSeenAt();

        return null !== $seen && $now->getTimestamp() - $seen->getTimestamp() < self::ONLINE;
    }

    /**
     * Where each of these players is, by their id: online, playing on Lichess (the game's id), last seen.
     * $ask: Lichess is asked when its answer is not kept already (a page that must not wait says false).
     *
     * @param list<User> $players
     *
     * @return array<int, PresenceStatus>
     */
    public function of(array $players, bool $ask = true, \DateTimeImmutable $now = new \DateTimeImmutable()): array
    {
        $names = array_values(array_unique(array_filter(array_map(static fn (User $p): ?string => $p->getLichessUsername(), $players))));
        $lichess = [] === $names ? [] : $this->lichessStatus($names, $ask);
        $statuses = [];
        foreach ($players as $player) {
            $there = $lichess[strtolower((string) $player->getLichessUsername())] ?? [];
            $statuses[(int) $player->getId()] = new PresenceStatus(
                self::inApp($player, $now) || ($there['online'] ?? false),
                ($there['playing'] ?? false) ? ($there['playingId'] ?? '') : null,
                $player->getSeenAt(),
            );
        }

        return $statuses;
    }

    /**
     * @param list<User> $players
     *
     * @return list<User> those online, in the order given
     */
    public function online(array $players, bool $ask = true): array
    {
        $statuses = $this->of($players, $ask);

        return array_values(array_filter($players, static fn (User $p): bool => $statuses[(int) $p->getId()]->online));
    }

    /**
     * @param list<string> $names
     *
     * @return array<string, array<string, mixed>> by lowercase name
     */
    private function lichessStatus(array $names, bool $ask): array
    {
        sort($names);
        $key = 'lichess-status-'.md5(strtolower(implode(',', $names)));
        if (!$ask) {
            // Only what is kept: a page that must not wait for Lichess.
            $item = $this->cache instanceof CacheItemPoolInterface ? $this->cache->getItem($key) : null;

            return null !== $item && $item->isHit() && \is_array($item->get()) ? $item->get() : [];
        }

        return $this->cache->get($key, function (ItemInterface $item) use ($names): array {
            $answer = $this->lichess->statuses($names);
            $item->expiresAfter(self::LICHESS_FRESH);
            $byName = [];
            foreach ($answer ?? [] as $user) {
                $byName[strtolower((string) ($user['id'] ?? ''))] = $user;
            }

            return $byName;
        });
    }
}
