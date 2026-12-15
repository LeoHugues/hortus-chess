<?php

namespace App\Sso;

/** Where an account of Pocket ID stands: only one with a passkey lets its player sign in. */
enum PocketIdAccount
{
    case Ready;
    case NoPasskey;
    /** Deleted there. */
    case Missing;
}
