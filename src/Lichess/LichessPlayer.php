<?php

namespace App\Lichess;

use App\Enum\Speed;
use Symfony\Component\Intl\Countries;

/** A player as Lichess's public profile tells them (/api/user): the sheet opened during a game, their page here. */
final readonly class LichessPlayer
{
    /**
     * @param array<string, array{rating: int, games: int, provisional: bool}> $ratings   by speed, those played only
     * @param array{0: float, 1: float, 2: int}|null                           $crosstable my points, theirs, the number of games
     */
    private function __construct(
        public string $name,
        public ?string $title,
        public ?string $country,
        public ?\DateTimeImmutable $since,
        public array $ratings,
        public int $games,
        public ?int $winShare,
        public bool $marked,
        public bool $closed,
        public bool $blocked,
        public ?array $crosstable,
        public ?\DateTimeImmutable $seen = null,
        public ?string $bio = null,
    ) {
    }

    /**
     * @param array<string, mixed>      $user       as /api/user gives it
     * @param array<string, mixed>|null $crosstable as /api/crosstable gives it
     */
    public static function of(array $user, ?array $crosstable, string $me): self
    {
        $name = (string) ($user['username'] ?? $user['id'] ?? '');
        $ratings = [];
        foreach (Speed::cases() as $speed) {
            $perf = $user['perfs'][$speed->value] ?? null;
            if (\is_array($perf) && ($perf['games'] ?? 0) > 0) {
                $ratings[$speed->value] = ['rating' => (int) ($perf['rating'] ?? 0), 'games' => (int) $perf['games'], 'provisional' => (bool) ($perf['prov'] ?? false)];
            }
        }
        $all = (int) ($user['count']['all'] ?? 0);
        $points = array_change_key_case($crosstable['users'] ?? []);
        $met = (int) ($crosstable['nbGames'] ?? 0);

        return new self(
            $name,
            isset($user['title']) ? (string) $user['title'] : null,
            self::country((string) ($user['profile']['flag'] ?? '')),
            isset($user['createdAt']) ? (new \DateTimeImmutable())->setTimestamp(intdiv((int) $user['createdAt'], 1000)) : null,
            $ratings,
            $all,
            $all > 0 ? (int) round(100 * (int) ($user['count']['win'] ?? 0) / $all) : null,
            (bool) ($user['tosViolation'] ?? false),
            (bool) ($user['disabled'] ?? false),
            (bool) ($user['blocking'] ?? false),
            $met > 0 ? [(float) ($points[mb_strtolower($me)] ?? 0), (float) ($points[mb_strtolower($name)] ?? 0), $met] : null,
            isset($user['seenAt']) ? (new \DateTimeImmutable())->setTimestamp(intdiv((int) $user['seenAt'], 1000)) : null,
            trim((string) ($user['profile']['bio'] ?? '')) ?: null,
        );
    }

    /** Lichess also has flags that are no country's (« _lichess »), and those of parts of one (« GB-ENG »). */
    private static function country(string $flag): ?string
    {
        $code = strtok($flag, '-') ?: '';

        return Countries::exists($code) ? $code : null;
    }
}
