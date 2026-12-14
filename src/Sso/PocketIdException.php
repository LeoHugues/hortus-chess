<?php

namespace App\Sso;

/** Pocket ID refused or did not answer: the message is for the player. */
final class PocketIdException extends \RuntimeException
{
    /** @param string|null $property what is already taken there: "email" or "username" */
    public function __construct(string $message, public readonly ?string $property = null)
    {
        parent::__construct($message);
    }
}
