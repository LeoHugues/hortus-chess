<?php

namespace App\Play;

use App\Enum\Speed;

/**
 * A time control offered when starting a game: minutes and increment in seconds, or, for a correspondence
 * game on Lichess, a number of days per move (no clock then).
 */
final readonly class TimeControl
{
    /** The days per move Lichess allows for a correspondence game (https://lichess.org/api#tag/challenges). */
    public const CORRESPONDENCE_DAYS = [1, 2, 3, 5, 7, 10, 14];

    public function __construct(
        public int $minutes,
        public int $increment,
        public ?int $days = null,
    ) {
    }

    /** @return list<self> the controls offered against the bots */
    public static function presets(): array
    {
        return [
            new self(1, 0), new self(2, 1), new self(3, 0), new self(3, 2), new self(5, 0), new self(5, 3),
            new self(10, 0), new self(10, 5), new self(15, 10), new self(30, 0), new self(30, 20),
        ];
    }

    /**
     * The clocks of a game on Lichess. Which ones it lets an app play depends on the opponent, the bullet never
     * (lichess.org is proposed instead): App\Play\OnlineSetup.
     *
     * @return list<self>
     */
    public static function online(): array
    {
        return [
            new self(1, 0), new self(2, 1),
            new self(3, 0), new self(3, 2), new self(5, 0), new self(5, 3),
            new self(10, 0), new self(10, 5), new self(15, 10), new self(20, 0), new self(25, 10),
            new self(30, 0), new self(30, 20), new self(45, 45), new self(60, 30), new self(90, 30),
        ];
    }

    /** @return list<self> the correspondence games, one per number of days Lichess allows */
    public static function correspondence(): array
    {
        return array_map(fn (int $days) => new self(0, 0, $days), self::CORRESPONDENCE_DAYS);
    }

    /** A clock ("10+5"), as the bots play them: never a correspondence game. */
    public static function fromString(string $value): ?self
    {
        if (!preg_match('/^(\d{1,3})\+(\d{1,2})$/', $value, $m)) {
            return null;
        }
        $minutes = (int) $m[1];
        $increment = (int) $m[2];

        return $minutes >= 1 && $minutes <= 180 ? new self($minutes, $increment) : null;
    }

    /** A clock ("10+5") or days per move ("3j"), for a game on Lichess. */
    public static function fromOnline(string $value): ?self
    {
        if (preg_match('/^(\d{1,2})j$/', $value, $m)) {
            return \in_array((int) $m[1], self::CORRESPONDENCE_DAYS, true) ? new self(0, 0, (int) $m[1]) : null;
        }

        return self::fromString($value);
    }

    /**
     * The cadence of a game imported (App\Entity\Game::getTimeControl: "600+5", "600" on Chess.com, "1/259200" in
     * correspondence), when it is one offered online. Null otherwise.
     */
    public static function fromRecorded(string $value): ?self
    {
        if (preg_match('/^1\/(\d+)$/', $value, $m)) {
            $tc = 0 === (int) $m[1] % 86400 ? self::fromOnline(((int) $m[1] / 86400).'j') : null;
        } elseif (preg_match('/^(\d+)(?:\+(\d+))?$/', $value, $m) && 0 === (int) $m[1] % 60) {
            $tc = self::fromString(((int) $m[1] / 60).'+'.(int) ($m[2] ?? 0));
        }
        $offered = array_map(static fn (self $t): string => $t->key(), [...self::online(), ...self::correspondence()]);

        return isset($tc) && \in_array($tc->key(), $offered, true) ? $tc : null;
    }

    public function isCorrespondence(): bool
    {
        return null !== $this->days;
    }

    public function key(): string
    {
        return $this->isCorrespondence() ? $this->days.'j' : $this->minutes.'+'.$this->increment;
    }

    public function speed(): Speed
    {
        return $this->isCorrespondence() ? Speed::Correspondence : Speed::fromClock($this->minutes * 60, $this->increment);
    }

    /** "10 + 5", "3 min" or "3 jours". */
    public function label(): string
    {
        if ($this->isCorrespondence()) {
            return $this->days.' jour'.($this->days > 1 ? 's' : '');
        }

        return 0 === $this->increment ? $this->minutes.' min' : $this->minutes.' + '.$this->increment;
    }
}
