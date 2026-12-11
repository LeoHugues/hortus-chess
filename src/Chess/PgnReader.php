<?php

namespace App\Chess;

/**
 * Reads what the server needs from a PGN: its tags and its main line in SAN. Comments, variations,
 * annotations and move numbers are skipped. The moves themselves are checked in the browser (chess.js).
 */
final class PgnReader
{
    /** @return array{tags: array<string, string>, moves: list<string>} */
    public static function read(string $pgn): array
    {
        $tags = [];
        if (preg_match_all('/^\s*\[(\w+)\s+"((?:[^"\\\\]|\\\\.)*)"\]\s*$/m', $pgn, $matches, \PREG_SET_ORDER)) {
            foreach ($matches as $m) {
                $tags[$m[1]] = stripcslashes($m[2]);
            }
        }
        $movetext = preg_replace('/^\s*\[.*\]\s*$/m', '', $pgn) ?? '';

        return ['tags' => $tags, 'moves' => self::sanMoves($movetext)];
    }

    /** @return list<string> */
    public static function sanMoves(string $movetext): array
    {
        $text = preg_replace('/\{[^}]*\}/s', ' ', $movetext) ?? '';     // {comments}
        $text = preg_replace('/;[^\n]*/', ' ', $text) ?? '';            // ; comments
        // (variations), nested: removed from the innermost out.
        do {
            $text = preg_replace('/\([^()]*\)/s', ' ', $text, -1, $count) ?? '';
        } while ($count > 0);
        $text = preg_replace('/\$\d+/', ' ', $text) ?? '';             // $NAG
        $moves = [];
        foreach (preg_split('/\s+/', trim($text)) ?: [] as $token) {
            $token = preg_replace('/^\d+\.(\.\.)?/', '', $token) ?? '';  // "12." "12..."
            $token = rtrim($token, '!?');
            if ('' === $token || \in_array($token, ['1-0', '0-1', '1/2-1/2', '*', '...', '..'], true) || ctype_digit($token)) {
                continue;
            }
            $moves[] = $token;
        }

        return $moves;
    }
}
