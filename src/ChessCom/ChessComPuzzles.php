<?php

namespace App\ChessCom;

use App\Entity\User;
use Symfony\Contracts\Cache\CacheInterface;
use Symfony\Contracts\Cache\ItemInterface;

/**
 * The player's puzzles on Chess.com, from its public statistics: the best puzzle rating reached and the
 * Puzzle Rush record. Read only (Chess.com takes no results from other apps) and shown beside Lichess's,
 * never mixed with it: the two sites have neither the same puzzles nor the same scale.
 */
final readonly class ChessComPuzzles
{
    /** Chess.com refreshes these statistics a few times a day. */
    private const TTL = 6 * 3600;

    public function __construct(
        private ChessComApi $api,
        private CacheInterface $cache,
    ) {
    }

    /** @return array{rating: int|null, rush: int|null}|null nothing without an account, or when Chess.com has nothing to say */
    public function of(User $player): ?array
    {
        $username = $player->getChesscomUsername();
        if (null === $username) {
            return null;
        }

        return $this->cache->get('chesscom.puzzles.'.md5(strtolower($username)), function (ItemInterface $item) use ($username): ?array {
            $stats = $this->api->stats($username);
            // Chess.com unreachable: asked again soon.
            $item->expiresAfter(null === $stats ? 600 : self::TTL);

            return null === $stats ? null : self::read($stats);
        });
    }

    /**
     * @param array<string, mixed> $stats
     *
     * @return array{rating: int|null, rush: int|null}|null
     */
    public static function read(array $stats): ?array
    {
        $rating = $stats['tactics']['highest']['rating'] ?? null;
        $rush = $stats['puzzle_rush']['best']['score'] ?? null;
        $out = ['rating' => \is_int($rating) ? $rating : null, 'rush' => \is_int($rush) ? $rush : null];

        return null === $out['rating'] && null === $out['rush'] ? null : $out;
    }
}
