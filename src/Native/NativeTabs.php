<?php

namespace App\Native;

use Symfony\Component\HttpFoundation\RequestStack;
use Twig\Extension\AbstractExtension;
use Twig\TwigFunction;

/**
 * The Android app draws the tab bar itself (android/…/MainActivity.kt) from the build that knows the bridge
 * component "tabs": the pages then leave theirs out (base.html.twig). An older build, or a browser, keeps the
 * tab bar of the pages (templates/_ui/nav.html.twig).
 */
final class NativeTabs extends AbstractExtension
{
    public function __construct(
        private readonly RequestStack $requests,
    ) {
    }

    public function getFunctions(): array
    {
        return [new TwigFunction('native_tabs', $this->shown(...))];
    }

    /** The app showing the page draws the tab bar. */
    public function shown(): bool
    {
        return self::fromUserAgent((string) $this->requests->getCurrentRequest()?->headers->get('User-Agent'));
    }

    public static function fromUserAgent(string $userAgent): bool
    {
        if (!preg_match('~bridge-components: \[([^\]]*)\]~', $userAgent, $match)) {
            return false;
        }

        return \in_array('tabs', preg_split('~\s+~', trim($match[1])) ?: [], true);
    }
}
