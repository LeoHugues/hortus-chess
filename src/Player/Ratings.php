<?php

namespace App\Player;

use App\Entity\User;
use App\Enum\Speed;
use App\Lichess\LichessApi;
use Symfony\Contracts\Cache\CacheInterface;
use Symfony\Contracts\Cache\ItemInterface;

/**
 * The Lichess ratings of players, cadence by cadence: on the « Jouer » page, what a friend is worth at the cadence
 * chosen. Lichess is asked for all of them at once, and its answer kept half an hour (a minute when it does not
 * answer: the page does not wait for it again at once).
 */
final readonly class Ratings
{
    private const FRESH = 1800;
    private const SPEEDS = [Speed::Bullet, Speed::Blitz, Speed::Rapid, Speed::Classical, Speed::Correspondence];

    public function __construct(
        private LichessApi $lichess,
        private CacheInterface $cache,
    ) {
    }

    /**
     * @param list<User> $players
     *
     * @return array<int, array<string, string>> by player id: speed => rating, « ? » after one still provisional;
     *                                           no rating at a cadence never played
     */
    public function of(array $players): array
    {
        $names = array_values(array_unique(array_filter(array_map(static fn (User $p): string => strtolower((string) $p->getLichessUsername()), $players))));
        if ([] === $names) {
            return [];
        }
        sort($names);
        $byName = $this->cache->get('lichess-ratings-'.md5(implode(',', $names)), function (ItemInterface $item) use ($names): array {
            $answer = $this->lichess->users($names);
            $item->expiresAfter(null === $answer ? 60 : self::FRESH);

            return null === $answer ? [] : self::read($answer);
        });

        $ratings = [];
        foreach ($players as $player) {
            $ratings[(int) $player->getId()] = $byName[strtolower((string) $player->getLichessUsername())] ?? [];
        }

        return $ratings;
    }

    /**
     * @param list<array<string, mixed>> $users as /api/users gives them
     *
     * @return array<string, array<string, string>>
     */
    public static function read(array $users): array
    {
        $byName = [];
        foreach ($users as $user) {
            $perfs = \is_array($user['perfs'] ?? null) ? $user['perfs'] : [];
            $ratings = [];
            foreach (self::SPEEDS as $speed) {
                $perf = $perfs[$speed->value] ?? null;
                if (\is_array($perf) && isset($perf['rating']) && ($perf['games'] ?? 0) > 0) {
                    $ratings[$speed->value] = $perf['rating'].(($perf['prov'] ?? false) ? '?' : '');
                }
            }
            $byName[strtolower((string) ($user['id'] ?? ''))] = $ratings;
        }

        return $byName;
    }
}
