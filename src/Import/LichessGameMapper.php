<?php

namespace App\Import;

use App\Chess\PgnReader;
use App\Entity\Game;
use App\Entity\User;
use App\Enum\GameResult;
use App\Enum\GameSource;
use App\Enum\Speed;

/** Turns a game of the Lichess export (JSON) into one of the player's games. */
final class LichessGameMapper
{
    /** @param array<string, mixed> $json */
    public function map(User $player, array $json, string $lichessUsername): ?Game
    {
        if ('standard' !== ($json['variant'] ?? 'standard') || \in_array($json['status'] ?? '', ['created', 'started', 'aborted', 'noStart'], true)) {
            return null;
        }
        $white = $json['players']['white'] ?? [];
        $black = $json['players']['black'] ?? [];
        $isWhite = 0 === strcasecmp((string) ($white['user']['name'] ?? ''), $lichessUsername);
        $isBlack = 0 === strcasecmp((string) ($black['user']['name'] ?? ''), $lichessUsername);
        if (!$isWhite && !$isBlack) {
            return null;
        }
        $color = $isWhite ? 'white' : 'black';
        $me = $isWhite ? $white : $black;
        $them = $isWhite ? $black : $white;

        $winner = $json['winner'] ?? null;
        $result = match ($winner) {
            null => GameResult::Draw,
            $color => GameResult::Win,
            default => GameResult::Loss,
        };
        $pgn = (string) ($json['pgn'] ?? '');
        $moves = '' !== ($json['moves'] ?? '') ? explode(' ', (string) $json['moves']) : PgnReader::read($pgn)['moves'];
        $clock = $json['clock'] ?? null;
        $speed = Speed::tryFrom((string) ($json['speed'] ?? '')) ?? Speed::fromClock($clock['initial'] ?? null, $clock['increment'] ?? 0);
        $timeControl = $clock ? $clock['initial'].'+'.$clock['increment'] : (isset($json['daysPerTurn']) ? '1/'.($json['daysPerTurn'] * 86400) : '-');

        $game = new Game(
            player: $player,
            source: GameSource::Lichess,
            externalId: (string) $json['id'],
            color: $color,
            opponent: self::opponentName($them),
            result: $result,
            termination: (string) ($json['status'] ?? 'unknown'),
            speed: $speed,
            timeControl: $timeControl,
            rated: (bool) ($json['rated'] ?? false),
            pgn: $pgn,
            finalFen: (string) ($json['lastFen'] ?? ''),
            plies: \count($moves),
            playedAt: (new \DateTimeImmutable())->setTimestamp(intdiv((int) ($json['lastMoveAt'] ?? $json['createdAt'] ?? time() * 1000), 1000)),
        );
        $game->setRatings(isset($me['rating']) ? (int) $me['rating'] : null, isset($them['rating']) ? (int) $them['rating'] : null);
        $game->setOpening($json['opening']['eco'] ?? null, $json['opening']['name'] ?? null);
        $game->setUrl('https://lichess.org/'.$json['id'].('black' === $color ? '/black' : ''));
        if (isset($them['aiLevel'])) {
            $game->setBot('lichess-ai-'.$them['aiLevel']);
        }

        return $game;
    }

    /** @param array<string, mixed> $side */
    private static function opponentName(array $side): string
    {
        if (isset($side['aiLevel'])) {
            return 'Stockfish niveau '.$side['aiLevel'];
        }

        return (string) ($side['user']['name'] ?? 'Anonyme');
    }
}
