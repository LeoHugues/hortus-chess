<?php

namespace App\Review;

/**
 * How strong a player is, for Michel (LEVELS of assets/chess/domain/coach/Pedagogy.ts): the moments he picks in a
 * review, how far he goes and the words he uses. Told from the rating until the player says better (App\Settings\Habits).
 */
enum CoachLevel: string
{
    case Beginner = 'debutant';
    case Club = 'intermediaire';
    case Strong = 'confirme';
}
