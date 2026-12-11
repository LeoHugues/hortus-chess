<?php

namespace App\Sso;

use Psr\Cache\CacheItemPoolInterface;

/**
 * The shared account's sign-in for the Android app. The provider (Pocket ID) asks for a passkey, which
 * the app's WebView cannot use: the app has the sign-in done in the phone's browser (a Custom Tab), then
 * takes it back with a ticket.
 *
 * 1. In the app, the sign-in starts as usual (/connexion/sso or /comptes/sso): its state waits in the
 *    app's session. The app sends the browser to /connexion/sso/appli with that state.
 * 2. In the browser, a sign-in of its own; on its return, the account is kept here a few minutes under
 *    a random ticket, with the app's state, and the browser hands the ticket to the app (hortuschess://).
 * 3. In the app, /connexion/sso/appli/retour takes the ticket: it is honoured only by the session holding
 *    the same state. A ticket caught on the way, or a link crafted with one, opens nothing elsewhere.
 */
class AppHandoff
{
    public const SCHEME = 'hortuschess';
    private const LIFETIME = 300;

    public function __construct(private readonly CacheItemPoolInterface $cache)
    {
    }

    /**
     * @param array{subject: string, email: ?string, username: ?string, name: ?string} $account
     */
    public function issue(array $account, string $appState): string
    {
        $ticket = rtrim(strtr(base64_encode(random_bytes(32)), '+/', '-_'), '=');
        $item = $this->cache->getItem(self::key($ticket));
        $item->set(['account' => $account, 'state' => $appState]);
        $item->expiresAfter(self::LIFETIME);
        $this->cache->save($item);

        return $ticket;
    }

    /**
     * The ticket's account and the app's state, once: the ticket is spent.
     *
     * @return array{account: array{subject: string, email: ?string, username: ?string, name: ?string}, state: string}|null
     */
    public function take(string $ticket): ?array
    {
        if (!self::isToken($ticket)) {
            return null;
        }
        $item = $this->cache->getItem(self::key($ticket));
        if (!$item->isHit()) {
            return null;
        }
        $this->cache->deleteItem(self::key($ticket));

        return $item->get();
    }

    /** A state or a ticket as this app makes them: URL-safe base64, nothing else. */
    public static function isToken(string $value): bool
    {
        return 1 === preg_match('/^[A-Za-z0-9_-]{16,64}$/', $value);
    }

    public static function returnUrl(?string $ticket): string
    {
        return self::SCHEME.'://connexion'.(null !== $ticket ? '?ticket='.$ticket : '');
    }

    private static function key(string $ticket): string
    {
        return 'sso_handoff_'.hash('sha256', $ticket);
    }
}
