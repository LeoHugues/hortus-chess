<?php

namespace App\Native;

use Symfony\Component\HttpFoundation\RequestStack;
use Twig\Extension\AbstractExtension;
use Twig\TwigFunction;

/**
 * The version of the Android app showing the page, read in its user agent: "HortusChess/1.0.71;" from
 * 1.0.71 on (android/…/HortusApplication.kt). Older builds only say which bridge components they know:
 * "update" came with 1.0.70, "diagnostic" with 1.0.66; before, the version is unknown.
 */
final class AppVersion extends AbstractExtension
{
    public function __construct(
        private readonly RequestStack $requests,
    ) {
    }

    public function getFunctions(): array
    {
        return [new TwigFunction('native_app_version', $this->current(...))];
    }

    /** "1.0.71", or null outside the app and in a build older than 1.0.66. */
    public function current(): ?string
    {
        return self::fromUserAgent((string) $this->requests->getCurrentRequest()?->headers->get('User-Agent'));
    }

    public static function fromUserAgent(string $userAgent): ?string
    {
        if (preg_match('~HortusChess/(\d+(?:\.\d+)*)~', $userAgent, $match)) {
            return $match[1];
        }
        if (!preg_match('~bridge-components: \[([^\]]*)\]~', $userAgent, $match)) {
            return null;
        }
        $components = preg_split('~\s+~', trim($match[1])) ?: [];

        return match (true) {
            \in_array('update', $components, true) => '1.0.70',
            \in_array('diagnostic', $components, true) => '1.0.66',
            default => null,
        };
    }
}
