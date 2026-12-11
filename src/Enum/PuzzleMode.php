<?php

namespace App\Enum;

/** How a puzzle was served: each mode has its own page, and only some of them move the rating. */
enum PuzzleMode: string
{
    case Path = 'path';          // the levels of the path (Problèmes)
    case Rated = 'rated';        // the endless rated training
    case Theme = 'theme';        // a chosen theme (fork, pin, mate in 2…)
    case Daily = 'daily';        // the puzzle of the day
    case Rush = 'rush';          // against the clock, three strikes
    case Lesson = 'lesson';      // the exercises closing a lesson
    case Replay = 'replay';      // a puzzle failed before, tried again

    public function isRated(): bool
    {
        return \in_array($this, [self::Path, self::Rated, self::Theme], true);
    }
}
