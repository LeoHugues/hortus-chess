<?php

namespace App\Play;

use App\Enum\Speed;

/** A time control offered when starting a game: minutes and increment in seconds. */
final readonly class TimeControl
{
    public function __construct(
        public int $minutes,
        public int $increment,
    ) {
    }

    /** @return list<self> the controls offered, as on the "Jouer" screens */
    public static function presets(): array
    {
        return [
            new self(1, 0), new self(2, 1), new self(3, 0), new self(3, 2), new self(5, 0), new self(5, 3),
            new self(10, 0), new self(10, 5), new self(15, 10), new self(30, 0), new self(30, 20),
        ];
    }

    public static function fromString(string $value): ?self
    {
        if (!preg_match('/^(\d{1,3})\+(\d{1,2})$/', $value, $m)) {
            return null;
        }
        $minutes = (int) $m[1];
        $increment = (int) $m[2];

        return $minutes >= 1 && $minutes <= 180 ? new self($minutes, $increment) : null;
    }

    public function key(): string
    {
        return $this->minutes.'+'.$this->increment;
    }

    public function speed(): Speed
    {
        return Speed::fromClock($this->minutes * 60, $this->increment);
    }

    /** "10 + 5" or "3 min". */
    public function label(): string
    {
        return 0 === $this->increment ? $this->minutes.' min' : $this->minutes.' + '.$this->increment;
    }
}
