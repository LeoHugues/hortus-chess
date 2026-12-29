<?php

namespace App\Settings;

use App\Entity\User;

/**
 * The player's preferences, with their defaults: the coach, the table (board, pieces, room), the sounds, how moves
 * are played, the notifications that reach their phones. They are sent as they are to the boards in the browser (<meta name="player-settings">).
 *
 * A table is a ready-made ambiance: a board, a set of pieces and the colour of the room around them.
 * Changing the board or the pieces on their own makes the table "sur mesure".
 */
final class Settings
{
    /**
     * Who speaks to the player, everywhere in the app: the same facts and the same drawings, each in their own words
     * (speaker() here, « say » in the templates, assets/chess/domain/coaches.ts in the browser). Drawn in
     * templates/_ui/<id>.html.twig; `line`: how they speak, for the one who chooses.
     */
    public const COACHES = [
        'michel' => ['label' => 'Michel', 'role' => 'ton coach', 'text' => 'Il rassure et raconte', 'line' => 'Ça m’est arrivé cent fois ! Regarde, on va comprendre.'],
        'vera' => ['label' => 'Véra', 'role' => 'ta coach', 'text' => 'Elle questionne et défie', 'line' => 'Que veut ton adversaire ? Cherche, j’attends.'],
    ];

    /** Boards drawn without images; a texture (wood, stone, paper) is laid over them in CSS. */
    public const BOARDS = [
        'hortus' => ['label' => 'Hortus', 'light' => '#F2E3CA', 'dark' => '#B97B58', 'texture' => 'grain'],
        'noyer' => ['label' => 'Noyer', 'light' => '#EEDFC4', 'dark' => '#B5835A', 'texture' => 'wood'],
        'chene' => ['label' => 'Chêne', 'light' => '#F0D9B5', 'dark' => '#B58863', 'texture' => 'wood'],
        'acajou' => ['label' => 'Acajou', 'light' => '#E8C9A4', 'dark' => '#8E4F35', 'texture' => 'wood'],
        'tournoi' => ['label' => 'Tournoi', 'light' => '#EEEED2', 'dark' => '#769656', 'texture' => null],
        'glacier' => ['label' => 'Glacier', 'light' => '#DEE3E6', 'dark' => '#8CA2AD', 'texture' => null],
        'sauge' => ['label' => 'Sauge', 'light' => '#E8E4D0', 'dark' => '#7C967F', 'texture' => null],
        'marbre' => ['label' => 'Marbre', 'light' => '#ECEAE4', 'dark' => '#9B9A95', 'texture' => 'stone'],
        'ardoise' => ['label' => 'Ardoise', 'light' => '#DCDCD6', 'dark' => '#6F7F8C', 'texture' => 'stone'],
        'kraft' => ['label' => 'Kraft', 'light' => '#EADCC1', 'dark' => '#BC9C72', 'texture' => 'paper'],
        'sable' => ['label' => 'Sable', 'light' => '#F4E7CF', 'dark' => '#D3A86F', 'texture' => null],
        'terre' => ['label' => 'Terre cuite', 'light' => '#F2DDC8', 'dark' => '#C77B52', 'texture' => null],
        'lavande' => ['label' => 'Lavande', 'light' => '#EAE3F2', 'dark' => '#9B88B8', 'texture' => null],
        'minuit' => ['label' => 'Minuit', 'light' => '#9AA3B5', 'dark' => '#4A5366', 'texture' => null],
    ];

    /**
     * Our own set first (drawn for the app), then sets from the open-source community (public/pieces/, see
     * public/pieces/LICENCES.md), all under licences compatible with the GPL of the app.
     */
    public const PIECES = [
        'hortus' => ['label' => 'Hortus'],
        'cburnett' => ['label' => 'Classique'],
        'merida' => ['label' => 'Mérida'],
        'chessnut' => ['label' => 'Chessnut'],
        'fantasy' => ['label' => 'Fantaisie'],
        'celtic' => ['label' => 'Celtique'],
        'spatial' => ['label' => 'Spatial'],
        'mpchess' => ['label' => 'Gravure'],
        'papercut' => ['label' => 'Papier découpé'],
        'firi' => ['label' => 'Firi'],
        'totoy' => ['label' => 'Totoy'],
        'kiwen-suwi' => ['label' => 'Kiwen'],
        'rhosgfx' => ['label' => 'Rhos'],
    ];

    /** Ready-made ambiances: a board, pieces, and the room (the colour around the board during a game). */
    public const TABLES = [
        'hortus' => ['label' => 'Hortus', 'text' => 'Nos pièces, notre damier', 'board' => 'hortus', 'pieces' => 'hortus', 'room' => '#1C1612'],
        'regence' => ['label' => 'Café de la Régence', 'text' => 'Noyer ciré, pièces de club', 'board' => 'noyer', 'pieces' => 'cburnett', 'room' => '#1A1613'],
        'club' => ['label' => 'Club du dimanche', 'text' => 'Le vert des tournois', 'board' => 'tournoi', 'pieces' => 'merida', 'room' => '#131C16'],
        'bibliotheque' => ['label' => 'Bibliothèque', 'text' => 'Acajou et cuir patiné', 'board' => 'acajou', 'pieces' => 'celtic', 'room' => '#1F1414'],
        'large' => ['label' => 'Grand large', 'text' => 'Embruns et bois flotté', 'board' => 'glacier', 'pieces' => 'chessnut', 'room' => '#0F1820'],
        'atelier' => ['label' => 'Atelier', 'text' => 'Kraft, ciseaux et colle', 'board' => 'kraft', 'pieces' => 'papercut', 'room' => '#211B13'],
        'jardin' => ['label' => 'Jardin d’hiver', 'text' => 'Sauge et fer forgé', 'board' => 'sauge', 'pieces' => 'fantasy', 'room' => '#141B14'],
        'palais' => ['label' => 'Palais', 'text' => 'Marbre et gravures', 'board' => 'marbre', 'pieces' => 'mpchess', 'room' => '#17171A'],
        'minuit' => ['label' => 'Minuit', 'text' => 'Pour les parties tardives', 'board' => 'minuit', 'pieces' => 'spatial', 'room' => '#0D0F16'],
    ];

    public const CUSTOM_TABLE = 'sur-mesure';

    /** What a move leaves on the board (assets/chess/ui/MoveEffects.ts), when the animations are on. */
    public const EFFECTS = [
        'classique' => ['label' => 'Classique', 'text' => 'Un sillage discret, des éclats à la prise'],
        'poussiere' => ['label' => 'Poussière d’or', 'text' => 'Une traînée de lumière, la pièce prise en poussière'],
    ];

    public const DEFAULTS = [
        'coach' => 'michel',
        'table' => 'hortus',
        'board' => 'hortus',
        'pieces' => 'hortus',
        'effects' => 'classique',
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
        // What reaches the phones (src/Notification/NotificationTopic.php): all of it, or nothing, then topic by topic.
        'notifications' => true,
        'notifyTurn' => true,
        'notifyChallenges' => true,
        'notifyCalls' => true,
        'notifyFriends' => true,
    ];

    /** @return array<string, mixed> */
    public static function of(User $user): array
    {
        $settings = self::sanitize(array_intersect_key($user->getSettings(), self::DEFAULTS) + self::DEFAULTS);
        $settings['colors'] = self::BOARDS[$settings['board']];
        $settings['room'] = self::TABLES[$settings['table']]['room'] ?? self::TABLES[self::DEFAULTS['table']]['room'];

        return $settings;
    }

    /**
     * The coach a page shows: the player's, Michel for a visitor.
     *
     * @return array{id: string, label: string, role: string, text: string, line: string}
     */
    public static function coachOf(?User $user): array
    {
        $id = null === $user ? self::DEFAULTS['coach'] : self::of($user)['coach'];

        return ['id' => $id] + self::COACHES[$id];
    }

    /**
     * Both voices side by side, where a sentence is written: the one of the player's coach is said.
     *
     *     $say = Settings::speaker($player);
     *     $say('Tu as bien travaillé. Maintenant, place au jeu !', 'Tu as bien travaillé. Et sur l’échiquier ?');
     *
     * @return \Closure(string, string): string
     */
    public static function speaker(?User $user): \Closure
    {
        $hers = 'vera' === self::coachOf($user)['id'];

        return static fn (string $michel, string $vera): string => $hers ? $vera : $michel;
    }

    /**
     * Keeps what the player has just chosen: the rest of their settings stays as it was, and so does what the settings
     * do not know (the last choices, Habits). To be flushed by the caller.
     *
     * @param array<string, mixed> $chosen
     */
    public static function change(User $user, array $chosen): void
    {
        $previous = self::of($user);
        $user->setSettings(self::applyChange($previous, $chosen + $previous) + $user->getSettings());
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
            $value = $input[$key] ?? null;
            $settings[$key] = match ($key) {
                'coach' => \is_string($value) && isset(self::COACHES[$value]) ? $value : $default,
                'board' => \is_string($value) && isset(self::BOARDS[$value]) ? $value : $default,
                'pieces' => \is_string($value) && isset(self::PIECES[$value]) ? $value : $default,
                'table' => \is_string($value) && (isset(self::TABLES[$value]) || self::CUSTOM_TABLE === $value) ? $value : $default,
                'effects' => \is_string($value) && isset(self::EFFECTS[$value]) ? $value : $default,
                default => \is_bool($default) ? filter_var($value ?? false, \FILTER_VALIDATE_BOOL) : $default,
            };
        }

        return $settings;
    }

    /**
     * The settings after a change from the form: a new table brings its board and pieces; a board or
     * pieces of one's own make the table "sur mesure" (or the table they happen to match).
     *
     * @param array<string, mixed> $previous
     * @param array<string, mixed> $input
     *
     * @return array<string, mixed>
     */
    public static function applyChange(array $previous, array $input): array
    {
        $settings = self::sanitize($input);
        if ($settings['table'] !== ($previous['table'] ?? null) && isset(self::TABLES[$settings['table']])) {
            $settings['board'] = self::TABLES[$settings['table']]['board'];
            $settings['pieces'] = self::TABLES[$settings['table']]['pieces'];

            return $settings;
        }
        $settings['table'] = self::CUSTOM_TABLE;
        foreach (self::TABLES as $id => $table) {
            if ($table['board'] === $settings['board'] && $table['pieces'] === $settings['pieces']) {
                $settings['table'] = $id;
                break;
            }
        }

        return $settings;
    }
}
