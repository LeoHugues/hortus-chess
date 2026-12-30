<?php

namespace App\Tests\Unit\Twig;

use App\Entity\User;
use App\Settings\Settings;
use App\Twig\CoachExtension;
use PHPUnit\Framework\TestCase;
use Symfony\Bundle\SecurityBundle\Security;
use Twig\Environment;
use Twig\Loader\ArrayLoader;

/** The coach's words in the templates. */
final class CoachExtensionTest extends TestCase
{
    public function testTheCoachChosenSpeaks(): void
    {
        $user = new User();
        self::assertSame('On reprend ?', $this->render("{{ say('On reprend ?', 'Et maintenant ?') }}", $user));
        Settings::change($user, ['coach' => 'vera']);
        self::assertSame('Et maintenant ?', $this->render("{{ say('On reprend ?', 'Et maintenant ?') }}", $user));
        self::assertSame('On reprend ?', $this->render("{{ say('On reprend ?', 'Et maintenant ?') }}", null), 'A visitor hears Michel.');
    }

    public function testASignNeverStartsALineAndAWordIsNotCutAtItsHyphen(): void
    {
        self::assertSame(
            "«\u{A0}Le clouage\u{A0}»\u{A0}: que <span class=\"coach-keep\">sais-tu</span> déjà\u{A0}?",
            $this->render('{{ line|typeset }}', line: '« Le clouage » : que sais-tu déjà ?'),
        );
        self::assertSame('&lt;b&gt;4 minutes&lt;/b&gt;', $this->render('{{ line|typeset }}', line: '<b>4 minutes</b>'), 'What a line quotes stays text.');
    }

    private function render(string $template, ?User $user = null, string $line = ''): string
    {
        $security = self::createStub(Security::class);
        $security->method('getUser')->willReturn($user);
        $twig = new Environment(new ArrayLoader(['bubble' => $template]));
        $twig->addExtension(new CoachExtension($security));

        return $twig->render('bubble', ['line' => $line]);
    }
}
