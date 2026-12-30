<?php

namespace App\Twig;

use App\Entity\User;
use App\Settings\Settings;
use Symfony\Bundle\SecurityBundle\Security;
use Twig\Extension\AbstractExtension;
use Twig\TwigFilter;
use Twig\TwigFunction;

/**
 * The coach in the templates: whose face and name to show, and which words to say. Where a sentence of the coach is
 * written, both voices are side by side: {{ say('On reprend ?', 'Et maintenant ?') }}.
 */
final class CoachExtension extends AbstractExtension
{
    public function __construct(
        private readonly Security $security,
    ) {
    }

    public function getFunctions(): array
    {
        return [
            new TwigFunction('coach_of', Settings::coachOf(...)),
            new TwigFunction('say', $this->say(...)),
        ];
    }

    public function getFilters(): array
    {
        return [new TwigFilter('typeset', self::typeset(...), ['pre_escape' => 'html', 'is_safe' => ['html']])];
    }

    /**
     * A line of the coach as it is laid out where no script does it: a sign never starts a line, and a word is not cut at
     * its hyphen (« jouerais-tu »). The same as typeset() in assets/chess/domain/coach/Terms.ts.
     */
    public static function typeset(string $html): string
    {
        $spaced = preg_replace(['/ ([!?:;»])/u', '/« /u'], ["\u{A0}$1", "«\u{A0}"], $html);

        return preg_replace('/[\p{L}’]+(?:-[\p{Ll}’]+)+/u', '<span class="coach-keep">$0</span>', $spaced);
    }

    /** What the coach of the player signed in says: Michel's words, or Véra's. A visitor hears Michel. */
    public function say(string $michel, string $vera): string
    {
        $user = $this->security->getUser();

        return Settings::speaker($user instanceof User ? $user : null)($michel, $vera);
    }
}
