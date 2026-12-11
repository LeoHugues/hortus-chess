<?php

namespace App\Rating;

final readonly class Rating
{
    public function __construct(
        public float $rating,
        public float $deviation,
        public float $volatility = 0.06,
    ) {
    }
}
