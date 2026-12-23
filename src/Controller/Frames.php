<?php

namespace App\Controller;

use Symfony\Component\HttpFoundation\Request;

/**
 * A page never waits for Lichess: it shows at once what the app knows, and what Lichess tells comes in a Turbo frame,
 * asked for at the same address (the « Turbo-Frame » header says which one). Slow or silent, Lichess then holds up
 * its own part alone.
 */
trait Frames
{
    private function asksFrame(Request $request, string $frame): bool
    {
        return $frame === $request->headers->get('Turbo-Frame');
    }
}
