<?php

namespace App\Enum;

/** Where a game was played: against the app's own bots, or imported from an online platform. */
enum GameSource: string
{
    case Bot = 'bot';
    case Lichess = 'lichess';
    case ChessCom = 'chesscom';

    public function label(): string
    {
        return match ($this) {
            self::Bot => 'Contre un bot',
            self::Lichess => 'Lichess',
            self::ChessCom => 'Chess.com',
        };
    }
}
