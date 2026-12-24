<?php

namespace App\Enum;

/** How a puzzle was served: each mode has its own page, and only some of them are rated on Lichess. */
enum PuzzleMode: string
{
    case Training = 'training';  // the endless training, at the difficulty chosen
    case Theme = 'theme';        // a chosen theme (fork, pin, mate in 2…)
    case Daily = 'daily';        // the puzzle of the day on Lichess, the same for everyone
    case Replay = 'replay';      // a puzzle failed before, tried again
    case Open = 'open';          // one opened by its id (a link, the history): to look at it again, nothing counts
    case Rush = 'rush';          // against the clock, three strikes (not sent to Lichess)

    /**
     * Rated on Lichess, as there: a replay is not. Nor is the puzzle of the day: the same for everyone, it is often
     * far above (or below) the player's level.
     */
    public function isRated(): bool
    {
        return \in_array($this, [self::Training, self::Theme], true);
    }

    /** Whether it counts among the puzzles solved in a row: only those never seen. */
    public function countsInARow(): bool
    {
        return \in_array($this, [self::Training, self::Theme, self::Daily], true);
    }
}
