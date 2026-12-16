<?php

namespace App\Enum;

/** Where a call to one's friends stands (App\Entity\GameCall). */
enum CallState: string
{
    /** It waits for someone. */
    case Open = 'open';
    /** A friend took it: the game is being made on Lichess. */
    case Starting = 'starting';
    case Playing = 'playing';
    /** Withdrawn, or nobody took it. */
    case Over = 'over';
}
