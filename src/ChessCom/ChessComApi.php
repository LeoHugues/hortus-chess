<?php

namespace App\ChessCom;

use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Contracts\HttpClient\Exception\ExceptionInterface;
use Symfony\Contracts\HttpClient\HttpClientInterface;

/**
 * Chess.com's published-data API: read only, public, one request at a time.
 * The games come by monthly archives.
 */
final readonly class ChessComApi
{
    public function __construct(
        #[Autowire(service: 'chesscom.client')]
        private HttpClientInterface $chesscom,
    ) {
    }

    /** @return array<string, mixed>|null the player's profile, null if unknown */
    public function player(string $username): ?array
    {
        return $this->get('/pub/player/'.rawurlencode(strtolower($username)));
    }

    /** @return array<string, mixed>|null ratings by "chess_rapid", "chess_blitz", "chess_bullet", "chess_daily", "tactics"… */
    public function stats(string $username): ?array
    {
        return $this->get('/pub/player/'.rawurlencode(strtolower($username)).'/stats');
    }

    /**
     * @return list<string> the URLs of the monthly archives, oldest first
     *
     * @throws ChessComException when Chess.com does not answer
     */
    public function archives(string $username): array
    {
        return array_values($this->ask('/pub/player/'.rawurlencode(strtolower($username)).'/games/archives')['archives'] ?? []);
    }

    /**
     * @return list<array<string, mixed>> the games of a month, from its archive URL
     *
     * @throws ChessComException when Chess.com does not answer
     */
    public function archive(string $url): array
    {
        $path = parse_url($url, \PHP_URL_PATH);
        if (!\is_string($path) || !str_starts_with($path, '/pub/player/')) {
            return [];
        }

        return array_values($this->ask($path)['games'] ?? []);
    }

    /** @return array<string, mixed>|null */
    private function get(string $path): ?array
    {
        try {
            return $this->ask($path);
        } catch (ChessComException) {
            return null;
        }
    }

    /**
     * @return array<string, mixed>|null null when there is nothing there
     *
     * @throws ChessComException
     */
    private function ask(string $path): ?array
    {
        for ($try = 0; $try < 3; ++$try) {
            try {
                $response = $this->chesscom->request('GET', $path);
                $status = $response->getStatusCode();
                if (429 === $status) {
                    usleep(1_000_000 * ($try + 1));
                    continue;
                }

                if (404 === $status || 410 === $status) {
                    return null;
                }

                return $response->toArray();
            } catch (ExceptionInterface $e) {
                throw new ChessComException('Chess.com does not answer: '.$e->getMessage(), previous: $e);
            }
        }

        throw new ChessComException('Chess.com asks to slow down.');
    }
}
