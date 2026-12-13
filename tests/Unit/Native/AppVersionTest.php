<?php

namespace App\Tests\Unit\Native;

use App\Native\AppVersion;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class AppVersionTest extends TestCase
{
    #[DataProvider('userAgents')]
    public function testTheVersionIsReadInTheUserAgent(string $userAgent, ?string $version): void
    {
        self::assertSame($version, AppVersion::fromUserAgent($userAgent));
    }

    public static function userAgents(): iterable
    {
        yield 'announced' => ['HortusChess/1.0.71; Hotwire Native Android; Turbo Native Android; bridge-components: [haptics diagnostic update]; Mozilla/5.0', '1.0.71'];
        yield '1.0.70' => ['HortusChess; Hotwire Native Android; Turbo Native Android; bridge-components: [haptics diagnostic update]; Mozilla/5.0', '1.0.70'];
        yield '1.0.66' => ['HortusChess; Hotwire Native Android; Turbo Native Android; bridge-components: [haptics diagnostic]; Mozilla/5.0', '1.0.66'];
        yield 'older' => ['HortusChess; Hotwire Native Android; Turbo Native Android; bridge-components: [haptics]; Mozilla/5.0', null];
        yield 'a browser' => ['Mozilla/5.0 (Linux; Android 14) Chrome/131.0', null];
    }
}
