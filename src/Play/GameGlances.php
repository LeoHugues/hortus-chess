<?php

namespace App\Play;

use App\Entity\User;
use App\Enum\Speed;
use App\Lichess\LichessApi;
use App\Repository\SentNotificationRepository;

/**
 * What the server knows of a game under way without asking Lichess: the list just read (« Parties en cours », the home
 * page) or the watch's last round (src/Notification/TurnWatcher.php), the one that sent « À toi de jouer ».
 */
final readonly class GameGlances
{
    /** A whole position: eight rows, whose turn it is, and the rest. */
    private const FEN = '#^(?:[1-8pnbrqkPNBRQK]{1,8}/){7}[1-8pnbrqkPNBRQK]{1,8} [wb] #';

    public function __construct(
        private LichessApi $lichess,
        private SentNotificationRepository $notices,
    ) {
    }

    /** Null when nothing is known of the game, or not enough to draw it. */
    public function of(User $player, string $gameId): ?GameGlance
    {
        $game = $this->lichess->lastListed($player, $gameId) ?? [];
        $fen = (string) ($game['fen'] ?? '');
        $speed = Speed::tryFrom((string) ($game['speed'] ?? ''));
        // The other variants have boards and moves of their own.
        if (null === $speed || !\in_array($game['variant']['key'] ?? 'standard', ['standard', 'fromPosition'], true) || !preg_match(self::FEN, $fen)) {
            return null;
        }
        $color = 'black' === ($game['color'] ?? null) ? 'black' : 'white';
        $lastMove = self::squares($game['lastMove'] ?? null);
        $myTurn = (bool) ($game['isMyTurn'] ?? false);
        $before = $game['before'] ?? null;
        $isNews = $myTurn && null !== $lastMove && preg_match(self::FEN, (string) ($before['fen'] ?? '')) && !$this->notices->wasSeen($player, $gameId, $fen);

        return new GameGlance(
            color: $color,
            fen: $isNews ? $before['fen'] : $fen,
            lastMove: $isNews ? self::squares($before['lastMove'] ?? null) : $lastMove,
            news: $isNews ? ['fen' => $fen, 'squares' => $lastMove] : null,
            opponent: $game['opponent'] ?? [],
            rating: isset($game['rating']) ? (int) $game['rating'] : null,
            speed: $speed,
            rated: (bool) ($game['rated'] ?? false),
            myTurn: $myTurn,
            timeLeft: $myTurn && isset($game['secondsLeft']) ? max(0, (int) $game['secondsLeft'] - (time() - $game['readAt'])) : null,
        );
    }

    /** The two squares of a move, as « e2e4 »; null for anything else (no move yet). */
    private static function squares(?string $move): ?string
    {
        return null !== $move && preg_match('/^[a-h][1-8][a-h][1-8]/', $move, $m) ? $m[0] : null;
    }
}
