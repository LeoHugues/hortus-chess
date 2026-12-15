<?php

namespace App\Twig;

use App\Notification\WebPushSender;
use Symfony\Component\HttpFoundation\RequestStack;
use Twig\Extension\AbstractExtension;
use Twig\TwigFunction;

/**
 * The web app (docs/iphone.md): the site added to the Home Screen of an iPhone, and its notifications.
 *
 * - web_push_key(): the key the browsers subscribe with, null when the web's notifications are off;
 * - is_iphone(): the page is shown on an iPhone (or an iPod, an older iPad), to say how to install the
 *   app there rather than the Android one. A recent iPad says it is a Mac: it gets the Android one;
 * - is_phone(): on a phone or a tablet rather than a computer, where a passkey would stay out of the phone's reach.
 */
final class WebAppExtension extends AbstractExtension
{
    public function __construct(
        private readonly RequestStack $requests,
        private readonly WebPushSender $webPush,
    ) {
    }

    public function getFunctions(): array
    {
        return [
            new TwigFunction('web_push_key', $this->webPush->publicKey(...)),
            new TwigFunction('is_iphone', fn (): bool => self::isIphone($this->userAgent())),
            new TwigFunction('is_phone', fn (): bool => self::isPhone($this->userAgent())),
        ];
    }

    public static function isPhone(string $userAgent): bool
    {
        return self::isIphone($userAgent) || 1 === preg_match('/\b(Android|Mobile)\b/', $userAgent);
    }

    public static function isIphone(string $userAgent): bool
    {
        return 1 === preg_match('/\b(iPhone|iPod|iPad)\b/', $userAgent);
    }

    private function userAgent(): string
    {
        return (string) $this->requests->getCurrentRequest()?->headers->get('User-Agent');
    }
}
