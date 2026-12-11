<?php

namespace App\Enum;

/** The cadence of a game, with the boundaries Lichess uses (estimated time = base + 40 × increment). */
enum Speed: string
{
    case UltraBullet = 'ultraBullet';
    case Bullet = 'bullet';
    case Blitz = 'blitz';
    case Rapid = 'rapid';
    case Classical = 'classical';
    case Correspondence = 'correspondence';

    public static function fromClock(?int $baseSeconds, int $incrementSeconds = 0): self
    {
        if (null === $baseSeconds) {
            return self::Correspondence;
        }
        $estimate = $baseSeconds + 40 * $incrementSeconds;

        return match (true) {
            $estimate < 30 => self::UltraBullet,
            $estimate < 180 => self::Bullet,
            $estimate < 480 => self::Blitz,
            $estimate < 1500 => self::Rapid,
            default => self::Classical,
        };
    }

    /** Chess.com's "time_class" (daily, rapid, blitz, bullet). */
    public static function fromChessCom(string $timeClass): self
    {
        return match ($timeClass) {
            'bullet' => self::Bullet,
            'blitz' => self::Blitz,
            'rapid' => self::Rapid,
            'daily' => self::Correspondence,
            default => self::Classical,
        };
    }

    public function label(): string
    {
        return match ($this) {
            self::UltraBullet => 'Ultrabullet',
            self::Bullet => 'Bullet',
            self::Blitz => 'Blitz',
            self::Rapid => 'Rapide',
            self::Classical => 'Classique',
            self::Correspondence => 'Par correspondance',
        };
    }
}
