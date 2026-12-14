<?php

namespace App\Progress;

/**
 * The badges one can earn. Each has its piece (drawn in an arch, as the vignettes of the home page)
 * and its colour from the palette.
 */
enum Badge: string
{
    case Streak7 = 'streak_7';
    case Streak30 = 'streak_30';
    case Streak100 = 'streak_100';
    case Puzzles10 = 'puzzles_10';
    case Puzzles100 = 'puzzles_100';
    case Puzzles1000 = 'puzzles_1000';
    case Path5 = 'path_5';
    case Path10 = 'path_10';
    case Path15 = 'path_15';
    case Path20 = 'path_20';
    case Path25 = 'path_25';
    case Path30 = 'path_30';
    case Rush15 = 'rush_15';
    case Rush25 = 'rush_25';
    case Rush35 = 'rush_35';
    case PuzzleStreak10 = 'puzzle_streak_10';
    case PuzzleStreak25 = 'puzzle_streak_25';
    case PuzzleStreak50 = 'puzzle_streak_50';
    case FirstWin = 'first_win';
    case BotSlayer = 'bot_slayer';
    case FirstReview = 'first_review';
    case Accuracy90 = 'accuracy_90';
    case FirstLesson = 'first_lesson';
    case AllLessons = 'all_lessons';
    case Repertoire = 'repertoire';
    case FirstFriend = 'first_friend';
    case Mistakes10 = 'mistakes_10';
    case Daily7 = 'daily_7';

    public function title(): string
    {
        return match ($this) {
            self::Streak7 => 'Une semaine',
            self::Streak30 => 'Un mois',
            self::Streak100 => 'Cent jours',
            self::Puzzles10 => 'Premiers pas',
            self::Puzzles100 => 'Cent problèmes',
            self::Puzzles1000 => 'Mille problèmes',
            self::Path5 => 'Palier du Pion',
            self::Path10 => 'Palier du Cavalier',
            self::Path15 => 'Palier du Fou',
            self::Path20 => 'Palier de la Tour',
            self::Path25 => 'Palier de la Dame',
            self::Path30 => 'Palier du Roi',
            self::Rush15 => 'Sprinteur',
            self::Rush25 => 'Fusée',
            self::Rush35 => 'Éclair',
            self::PuzzleStreak10 => 'Sur sa lancée',
            self::PuzzleStreak25 => 'Inarrêtable',
            self::PuzzleStreak50 => 'Implacable',
            self::FirstWin => 'Première victoire',
            self::BotSlayer => 'Tombeur de machines',
            self::FirstReview => 'Œil critique',
            self::Accuracy90 => 'Précision chirurgicale',
            self::FirstLesson => 'Bon élève',
            self::AllLessons => 'Premier de la classe',
            self::Repertoire => 'Répertoire',
            self::FirstFriend => 'Premier ami',
            self::Mistakes10 => 'On apprend de ses erreurs',
            self::Daily7 => 'Fidèle au rendez-vous',
        };
    }

    public function description(): string
    {
        return match ($this) {
            self::Streak7 => '7 jours de suite',
            self::Streak30 => '30 jours de suite',
            self::Streak100 => '100 jours de suite',
            self::Puzzles10 => '10 problèmes résolus',
            self::Puzzles100 => '100 problèmes résolus',
            self::Puzzles1000 => '1 000 problèmes résolus',
            self::Path5, self::Path10, self::Path15, self::Path20, self::Path25, self::Path30 => \sprintf('%s au classement problèmes Lichess', number_format((int) $this->puzzleRating(), 0, ',', "\u{202F}")),
            self::Rush15 => '15 dans une course',
            self::Rush25 => '25 dans une course',
            self::Rush35 => '35 dans une course',
            self::PuzzleStreak10 => '10 problèmes réussis d’affilée',
            self::PuzzleStreak25 => '25 problèmes réussis d’affilée',
            self::PuzzleStreak50 => '50 problèmes réussis d’affilée',
            self::FirstWin => 'Battre un bot',
            self::BotSlayer => 'Battre le bot le plus fort',
            self::FirstReview => 'Analyser une partie',
            self::Accuracy90 => '90 % de précision dans une partie',
            self::FirstLesson => 'Finir une leçon',
            self::AllLessons => 'Finir toutes les leçons',
            self::Repertoire => 'Apprendre 5 ouvertures',
            self::FirstFriend => 'Se faire un ami',
            self::Mistakes10 => 'Corriger 10 de ses erreurs',
            self::Daily7 => '7 problèmes du jour réussis',
        };
    }

    /** The piece in the badge's arch (K, Q, R, B, N, P). */
    public function piece(): string
    {
        return match ($this) {
            self::Streak7, self::Streak30, self::Streak100 => 'P',
            self::Puzzles10, self::Puzzles100, self::Puzzles1000, self::Mistakes10 => 'N',
            self::Path5 => 'P', self::Path10 => 'N', self::Path15 => 'B', self::Path20 => 'R', self::Path25 => 'Q', self::Path30 => 'K',
            self::Rush15, self::Rush25, self::Rush35 => 'B',
            self::PuzzleStreak10, self::PuzzleStreak25, self::PuzzleStreak50 => 'R',
            self::FirstWin, self::BotSlayer => 'K',
            self::FirstReview, self::Accuracy90 => 'Q',
            self::FirstLesson, self::AllLessons, self::Repertoire, self::Daily7 => 'B',
            self::FirstFriend => 'R',
        };
    }

    /** One of the palette's tones: "sun", "clay", "sage", "coral", "sand", "lilac". */
    public function tone(): string
    {
        return match ($this) {
            self::Streak7, self::Streak30, self::Streak100 => 'clay',
            self::Path5, self::Path10, self::Path15, self::Path20, self::Path25, self::Path30 => 'sun',
            self::Puzzles10, self::Puzzles100, self::Puzzles1000, self::Mistakes10, self::Daily7 => 'sage',
            self::Rush15, self::Rush25, self::Rush35 => 'coral',
            self::PuzzleStreak10, self::PuzzleStreak25, self::PuzzleStreak50 => 'clay',
            self::FirstWin, self::BotSlayer, self::FirstFriend => 'sand',
            default => 'lilac',
        };
    }

    /**
     * The milestones, from the pawn to the king: a puzzle rating reached on Lichess. (They were the levels
     * of a puzzle path of our own; the codes stay, so that the badges already earned are kept.)
     */
    public function puzzleRating(): ?int
    {
        return match ($this) {
            self::Path5 => 1200, self::Path10 => 1400, self::Path15 => 1600, self::Path20 => 1800, self::Path25 => 2000, self::Path30 => 2200,
            default => null,
        };
    }
}
