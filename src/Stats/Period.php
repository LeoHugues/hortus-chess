<?php

namespace App\Stats;

/** The span the figures of a profile are about, and how it is cut into the columns of a chart. */
enum Period: string
{
    case Week = 'semaine';
    case Month = 'mois';
    case Quarter = '3-mois';
    case Year = 'annee';

    public function label(): string
    {
        return match ($this) {
            self::Week => 'Semaine',
            self::Month => 'Mois',
            self::Quarter => '3 mois',
            self::Year => 'Année',
        };
    }

    /** « +32 en 30 jours » */
    public function within(): string
    {
        return match ($this) {
            self::Week => 'en 7 jours',
            self::Month => 'en 30 jours',
            self::Quarter => 'en 3 mois',
            self::Year => 'en un an',
        };
    }

    public function start(\DateTimeImmutable $now): \DateTimeImmutable
    {
        return match ($this) {
            self::Week => $now->modify('-6 days midnight'),
            self::Month => $now->modify('-29 days midnight'),
            self::Quarter => $now->modify('monday this week midnight')->modify('-12 weeks'),
            self::Year => $now->modify('first day of this month midnight')->modify('-11 months'),
        };
    }

    /**
     * Days, weeks (from a Monday) or months, up to the one under way.
     *
     * @return list<Bucket>
     */
    public function buckets(\DateTimeImmutable $now): array
    {
        [$step, $name, $tick] = match ($this) {
            self::Week => ['+1 day', 'EEEE d MMMM', 'EEE'],
            self::Month => ['+1 day', 'EEEE d MMMM', 'd MMM'],
            self::Quarter => ['+1 week', '\'Semaine du\' d MMMM', 'd MMM'],
            self::Year => ['+1 month', 'MMMM y', 'MMM'],
        };
        $name = self::format($name);
        $tick = self::format($tick);
        $buckets = [];
        for ($from = $this->start($now); $from <= $now; $from = $to) {
            $to = $from->modify($step);
            $buckets[] = new Bucket($from, $to, self::capitalized((string) $name->format($from)), rtrim((string) $tick->format($from), '.'));
        }

        return $buckets;
    }

    private static function format(string $pattern): \IntlDateFormatter
    {
        return new \IntlDateFormatter('fr_FR', \IntlDateFormatter::NONE, \IntlDateFormatter::NONE, null, null, $pattern);
    }

    private static function capitalized(string $text): string
    {
        return mb_strtoupper(mb_substr($text, 0, 1)).mb_substr($text, 1);
    }
}
