<?php

namespace App\Lichess;

use Symfony\Contracts\Cache\CacheInterface;
use Symfony\Contracts\Cache\ItemInterface;

/**
 * The ratings of a Lichess account over time (/api/user/{name}/rating-history): one a day, for each cadence. Kept for
 * an hour, or until a new game comes in (forget()).
 */
final readonly class RatingHistory
{
    private const FRESH = 3600;
    private const RETRY_AFTER = 120;

    public function __construct(
        private LichessApi $lichess,
        private CacheInterface $cache,
    ) {
    }

    /** @return array<string, list<array{date: \DateTimeImmutable, rating: int}>> oldest first, by cadence (Speed); none when Lichess does not answer */
    public function of(string $username): array
    {
        $history = $this->cache->get(self::key($username), function (ItemInterface $item) use ($username): array {
            $answer = $this->lichess->ratingHistory($username);
            $item->expiresAfter(null === $answer ? self::RETRY_AFTER : self::FRESH);

            return $answer ?? [];
        });
        $ratings = [];
        foreach ($history as $series) {
            if ([] !== ($points = self::points($series))) {
                $ratings[(string) ($series['name'] ?? '')] = $points;
            }
        }

        return $ratings;
    }

    public function forget(string $username): void
    {
        $this->cache->delete(self::key($username));
    }

    /**
     * The points of one series: [year, month from 0, day, rating]. The rating is the one at the end of that day.
     *
     * @return list<array{date: \DateTimeImmutable, rating: int}>
     */
    public static function points(mixed $series): array
    {
        $points = [];
        $day = new \DateTimeImmutable('today 23:59');
        foreach (\is_array($series) && \is_array($series['points'] ?? null) ? $series['points'] : [] as $point) {
            if (\is_array($point) && 4 === \count($point)) {
                $points[] = ['date' => $day->setDate((int) $point[0], (int) $point[1] + 1, (int) $point[2]), 'rating' => (int) $point[3]];
            }
        }

        return $points;
    }

    private static function key(string $username): string
    {
        return 'lichess.ratings.'.preg_replace('/[^a-z0-9_-]/', '', strtolower($username));
    }
}
