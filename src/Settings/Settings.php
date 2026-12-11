<?php

namespace App\Settings;

use App\Entity\User;

/**
 * The player's preferences, with their defaults: the board and pieces, the sounds, how moves are played.
 * They are sent as they are to the boards in the browser (data-board-settings).
 */
final class Settings
{
    public const BOARDS = [
        'noyer' => ['label' => 'Noyer', 'light' => '#EEDFC4', 'dark' => '#B5835A'],
        'sauge' => ['label' => 'Sauge', 'light' => '#E8E4D0', 'dark' => '#7C967F'],
        'ardoise' => ['label' => 'Ardoise', 'light' => '#DCDCD6', 'dark' => '#6F7F8C'],
        'sable' => ['label' => 'Sable', 'light' => '#F4E7CF', 'dark' => '#D3A86F'],
        'terre' => ['label' => 'Terre cuite', 'light' => '#F2DDC8', 'dark' => '#C77B52'],
    ];

    public const DEFAULTS = [
        'board' => 'noyer',
        'coordinates' => true,
        'legalMoves' => true,
        'lastMove' => true,
        'animation' => true,
        'sound' => true,
        'haptics' => true,
        'autoQueen' => false,
        'premove' => true,
        'confirmResign' => true,
        'zen' => false,
    ];

    /** @return array<string, mixed> */
    public static function of(User $user): array
    {
        $settings = array_intersect_key($user->getSettings(), self::DEFAULTS) + self::DEFAULTS;
        if (!isset(self::BOARDS[$settings['board']])) {
            $settings['board'] = self::DEFAULTS['board'];
        }
        $settings['colors'] = self::BOARDS[$settings['board']];

        return $settings;
    }

    /**
     * Keeps only known keys, of the right type.
     *
     * @param array<string, mixed> $input
     *
     * @return array<string, mixed>
     */
    public static function sanitize(array $input): array
    {
        $settings = [];
        foreach (self::DEFAULTS as $key => $default) {
            if (\is_bool($default)) {
                $settings[$key] = filter_var($input[$key] ?? false, \FILTER_VALIDATE_BOOL);
            } else {
                $settings[$key] = isset(self::BOARDS[$input[$key] ?? '']) ? $input[$key] : $default;
            }
        }

        return $settings;
    }
}
