<?php

namespace App\Twig;

use App\Entity\User;
use App\Progress\Level;
use App\Progress\StreakKeeper;
use App\Puzzle\PuzzleThemes;
use App\Settings\Settings;
use App\Training\Lessons;
use Twig\Extension\AbstractExtension;
use Twig\TwigFilter;
use Twig\TwigFunction;

/** The small helpers of the templates: levels, pieces, numbers and moves written the French way. */
final class ChessExtension extends AbstractExtension
{
    private const PIECES = ['K' => 'king', 'Q' => 'queen', 'R' => 'rook', 'B' => 'bishop', 'N' => 'knight', 'P' => 'pawn'];
    private const FRENCH_LETTERS = ['K' => 'R', 'Q' => 'D', 'R' => 'T', 'B' => 'F', 'N' => 'C'];

    public function __construct(
        private readonly StreakKeeper $streaks,
    ) {
    }

    public function getFunctions(): array
    {
        return [
            new TwigFunction('level', fn (User $user): Level => Level::fromXp($user->getXp())),
            new TwigFunction('streak', fn (User $user): int => $this->streaks->current($user)),
            new TwigFunction('streak_lit', fn (User $user): bool => $this->streaks->isLitToday($user)),
            new TwigFunction('piece_class', self::pieceClass(...)),
            new TwigFunction('board_pieces', self::boardPieces(...)),
            new TwigFunction('board_place', self::boardPlace(...)),
            new TwigFunction('theme_name', PuzzleThemes::name(...)),
            new TwigFunction('lesson_name', Lessons::name(...)),
            new TwigFunction('puzzle_motifs', PuzzleThemes::motifs(...)),
            new TwigFunction('player_settings', static fn (User $user): array => Settings::of($user)),
        ];
    }

    public function getFilters(): array
    {
        return [
            new TwigFilter('fr_number', self::frenchNumber(...)),
            new TwigFilter('french_san', self::frenchSan(...)),
            new TwigFilter('time_control', self::timeControl(...)),
            new TwigFilter('ago', self::ago(...)),
            new TwigFilter('time_left', self::timeLeft(...)),
            new TwigFilter('delay', self::delay(...)),
            new TwigFilter('termination', self::termination(...)),
        ];
    }

    /** "N" → "white knight"; "n" → "black knight"; a second argument forces the colour. */
    public static function pieceClass(string $letter, ?string $color = null): string
    {
        $color ??= ctype_upper($letter) ? 'white' : 'black';

        return $color.' '.(self::PIECES[strtoupper($letter)] ?? 'pawn');
    }

    /**
     * The pieces of a position (a FEN), each with its place on a board seen from [$orientation].
     *
     * @return list<array{class: string, x: int, y: int}>
     */
    public static function boardPieces(string $fen, string $orientation = 'white'): array
    {
        $pieces = [];
        foreach (explode('/', explode(' ', $fen)[0]) as $row => $line) {
            $column = 0;
            foreach (str_split($line) as $letter) {
                if (ctype_digit($letter)) {
                    $column += (int) $letter;
                    continue;
                }
                $pieces[] = ['class' => self::pieceClass($letter)] + self::boardPlace(\chr(\ord('a') + $column++).(8 - $row), $orientation);
            }
        }

        return $pieces;
    }

    /**
     * Where a square (« e4 ») is on a board seen from [$orientation]: its column and its row, from the top left.
     *
     * @return array{x: int, y: int}
     */
    public static function boardPlace(string $square, string $orientation = 'white'): array
    {
        $x = \ord($square[0]) - \ord('a');
        $y = 8 - (int) $square[1];

        return 'black' === $orientation ? ['x' => 7 - $x, 'y' => 7 - $y] : ['x' => $x, 'y' => $y];
    }

    /** 1642 → "1 642", with the narrow no-break space of French typography. */
    public static function frenchNumber(int|float|null $number, int $decimals = 0): string
    {
        return null === $number ? '—' : number_format((float) $number, $decimals, ',', "\u{202F}");
    }

    /** "Nxe5+" → "Cxe5+". */
    public static function frenchSan(string $san): string
    {
        return strtr($san, self::FRENCH_LETTERS);
    }

    /** "600+5" → "10 + 5", "180+0" → "3 min", "1/259200" → "3 jours", "-" → "Sans pendule". */
    public static function timeControl(string $timeControl): string
    {
        if (preg_match('#^1/(\d+)$#', $timeControl, $m)) {
            $days = intdiv((int) $m[1], 86400);

            return $days.' jour'.($days > 1 ? 's' : '').' par coup';
        }
        if (preg_match('#^(\d+)(?:\+(\d+))?$#', $timeControl, $m)) {
            $seconds = (int) $m[1];
            $increment = (int) ($m[2] ?? 0);
            $minutes = $seconds >= 60 ? (string) intdiv($seconds, 60) : '½';
            if ($seconds < 60 && 30 !== $seconds) {
                $minutes = $seconds.' s';
            }

            return 0 === $increment ? $minutes.(is_numeric($minutes) ? ' min' : '') : $minutes.' + '.$increment;
        }

        return 'Sans pendule';
    }

    /** "à l'instant", "il y a 5 min", "il y a 3 h", "hier", "il y a 4 jours", "12 mars". */
    public static function ago(\DateTimeInterface $date, ?\DateTimeInterface $now = null): string
    {
        $now ??= new \DateTimeImmutable();
        $seconds = $now->getTimestamp() - $date->getTimestamp();

        return match (true) {
            $seconds < 60 => 'à l’instant',
            $seconds < 3600 => 'il y a '.intdiv($seconds, 60).' min',
            $seconds < 86400 => 'il y a '.intdiv($seconds, 3600).' h',
            $seconds < 172800 => 'hier',
            $seconds < 604800 => 'il y a '.intdiv($seconds, 86400).' jours',
            default => (new \IntlDateFormatter('fr_FR', \IntlDateFormatter::NONE, \IntlDateFormatter::NONE, null, null, $date->format('Y') === $now->format('Y') ? 'd MMMM' : 'd MMMM y'))->format($date),
        };
    }

    /** The time left to move (Lichess's "secondsLeft"): "2 j 5 h", "5 h", "12 min", "40 s". */
    public static function timeLeft(int|float $seconds): string
    {
        $seconds = max(0, (int) $seconds);

        return match (true) {
            $seconds >= 86400 => intdiv($seconds, 86400).' j'.(($hours = intdiv($seconds % 86400, 3600)) > 0 ? ' '.$hours.' h' : ''),
            $seconds >= 3600 => intdiv($seconds, 3600).' h',
            $seconds >= 60 => intdiv($seconds, 60).' min',
            default => $seconds.' s',
        };
    }

    /** The same beside a board, two units at most: "2 j 4 h", "5 h 12", "43 min" (formatDelay in assets/chess/domain/Clock.ts). */
    public static function delay(int $seconds): string
    {
        $minutes = intdiv(max(0, $seconds), 60);
        [$days, $hours, $rest] = [intdiv($minutes, 1440), intdiv($minutes, 60) % 24, $minutes % 60];

        return match (true) {
            $days > 0 => $days.' j'.($hours > 0 ? ' '.$hours.' h' : ''),
            $hours > 0 => $hours.' h'.($rest > 0 ? \sprintf(' %02d', $rest) : ''),
            default => max(1, $rest).' min',
        };
    }

    public static function termination(string $termination): string
    {
        return match ($termination) {
            'mate' => 'mat',
            'resign' => 'abandon',
            'outoftime', 'timeout' => 'au temps',
            'stalemate' => 'pat',
            'repetition' => 'répétition',
            'insufficient', 'timevsinsufficient' => 'matériel insuffisant',
            'fiftymoves' => '50 coups',
            'draw', 'agreed' => 'accord',
            'abandon' => 'abandon de partie',
            default => $termination,
        };
    }
}
