<?php

namespace App\Sso;

/** Pocket ID refused or did not answer: the message is for the player. */
final class PocketIdException extends \RuntimeException
{
    /**
     * @param string|null $property    what is already taken there: "email" or "username"
     * @param bool        $unknownUser Pocket ID answered that it has no such account
     */
    public function __construct(string $message, public readonly ?string $property = null, public readonly bool $unknownUser = false)
    {
        parent::__construct($message);
    }
}
