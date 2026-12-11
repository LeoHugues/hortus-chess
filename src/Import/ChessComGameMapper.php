<?php

namespace App\Import;

use App\Chess\PgnReader;
use App\Entity\Game;
use App\Entity\User;
use App\Enum\GameResult;
use App\Enum\GameSource;
use App\Enum\Speed;

/** Turns a game of a Chess.com monthly archive into one of the player's games. */
final class ChessComGameMapper
{
    /** The draws of Chess.com ("agreed", "repetition"…) and how each loss came. */
    private const TERMINATIONS = [
        'checkmated' => 'mate',
        'resigned' => 'resign',
        'timeout' => 'outoftime',
        'abandoned' => 'abandon',
        'agreed' => 'draw',
        'repetition' => 'repetition',
        'stalemate' => 'stalemate',
        'insufficient' => 'insufficient',
        '50move' => 'fiftymoves',
        'timevsinsufficient' => 'timevsinsufficient',
    ];

    /** @param array<string, mixed> $json */
    public function map(User $player, array $json, string $chesscomUsername): ?Game
    {
        if ('chess' !== ($json['rules'] ?? 'chess') || !isset($json['pgn'])) {
            return null;
        }
        $white = $json['white'] ?? [];
        $black = $json['black'] ?? [];
        $isWhite = 0 === strcasecmp((string) ($white['username'] ?? ''), $chesscomUsername);
        if (!$isWhite && 0 !== strcasecmp((string) ($black['username'] ?? ''), $chesscomUsername)) {
            return null;
        }
        $color = $isWhite ? 'white' : 'black';
        $me = $isWhite ? $white : $black;
        $them = $isWhite ? $black : $white;

        $myResult = (string) ($me['result'] ?? '');
        $result = match (true) {
            'win' === $myResult => GameResult::Win,
            'win' === ($them['result'] ?? '') => GameResult::Loss,
            default => GameResult::Draw,
        };
        $termination = self::TERMINATIONS[GameResult::Win === $result ? (string) ($them['result'] ?? '') : $myResult] ?? 'unknown';

        $pgn = (string) $json['pgn'];
        $read = PgnReader::read($pgn);
        $tc = (string) ($json['time_control'] ?? '-');
        $id = (string) ($json['uuid'] ?? basename((string) ($json['url'] ?? '')));

        $game = new Game(
            player: $player,
            source: GameSource::ChessCom,
            externalId: $id,
            color: $color,
            opponent: (string) ($them['username'] ?? 'Anonyme'),
            result: $result,
            termination: $termination,
            speed: Speed::fromChessCom((string) ($json['time_class'] ?? '')),
            timeControl: $tc,
            rated: (bool) ($json['rated'] ?? false),
            pgn: $pgn,
            finalFen: (string) ($json['fen'] ?? ''),
            plies: \count($read['moves']),
            playedAt: (new \DateTimeImmutable())->setTimestamp((int) ($json['end_time'] ?? time())),
        );
        $game->setRatings(isset($me['rating']) ? (int) $me['rating'] : null, isset($them['rating']) ? (int) $them['rating'] : null);
        $game->setOpening($read['tags']['ECO'] ?? null, self::openingName($read['tags']['ECOUrl'] ?? ($json['eco'] ?? null)));
        $game->setUrl(isset($json['url']) ? (string) $json['url'] : null);
        $accuracies = $json['accuracies'] ?? null;
        if (\is_array($accuracies) && isset($accuracies['white'], $accuracies['black'])) {
            $game->setAccuracies((float) $accuracies[$color], (float) $accuracies['white' === $color ? 'black' : 'white']);
        }

        return $game;
    }

    /** "https://www.chess.com/openings/Italian-Game-Two-Knights-Defense-4.d3" → "Italian Game Two Knights Defense". */
    public static function openingName(?string $url): ?string
    {
        if (!$url) {
            return null;
        }
        $slug = basename((string) parse_url($url, \PHP_URL_PATH));
        $slug = preg_replace('/-\d.*$/', '', $slug) ?? $slug; // the moves after the name ("-4.d3")
        $name = trim(str_replace('-', ' ', $slug));

        return '' === $name ? null : $name;
    }
}
