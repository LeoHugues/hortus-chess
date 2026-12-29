<?php

namespace App\Home;

/** What the coach says on the home page: one useful thing, and the button that does it. */
final readonly class Advice
{
    public function __construct(
        /** Plain text (names come from the players: escaped by the template). */
        public string $text,
        public string $action,
        public string $url,
        /** The coach's face (Mood of assets/chess/domain/Speech.ts). */
        public string $mood = 'happy',
    ) {
    }
}
