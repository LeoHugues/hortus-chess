<?php

namespace App\Enum;

/** How a puzzle was served: each mode has its own page, and only some of them are rated on Lichess. */
enum PuzzleMode: string
{
    case Training = 'training';  // the endless training, at the difficulty chosen
    case Theme = 'theme';        // a chosen theme (fork, pin, mate in 2…)
    case Daily = 'daily';        // the puzzle of the day on Lichess
    case Replay = 'replay';      // a puzzle failed before, tried again, or one opened by its id
    case Rush = 'rush';          // against the clock, three strikes (not sent to Lichess)

    /** Rated on Lichess, as there: a replay is not. */
    public function isRated(): bool
    {
        return \in_array($this, [self::Training, self::Theme, self::Daily], true);
    }
}
