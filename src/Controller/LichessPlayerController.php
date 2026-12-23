<?php

namespace App\Controller;

use App\Entity\User;
use App\Enum\GameSource;
use App\Lichess\LichessApi;
use App\Lichess\LichessPlayer;
use App\Lichess\RatingHistory;
use App\Player\People;
use App\Repository\GameRepository;
use App\Stats\Curve;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\CurrentUser;

/**
 * Someone met on Lichess, in the app rather than away from it: what Lichess tells of them (title, country, since
 * when, ratings and their curve, games and wins), what the two of us scored, and our games against them. Their name
 * leads here wherever it is written (App\Player\People); a player of Hortus has their own profile.
 */
final class LichessPlayerController extends AbstractController
{
    use Frames;

    /** What Lichess tells of them (templates/lichess/_player.html.twig). */
    private const ACCOUNT = 'compte-lichess';

    /** How far back the rating's curve goes. */
    private const CURVE_SPAN = '-1 year';

    #[Route('/joueurs/lichess/{name}', name: 'lichess_player', requirements: ['name' => '[A-Za-z0-9_-]{2,30}'], methods: ['GET'])]
    public function show(#[CurrentUser] User $user, string $name, Request $request, LichessApi $lichess, RatingHistory $history, People $people, GameRepository $games): Response
    {
        $person = $people->person($name);
        if (null !== $person->user) {
            return $this->redirectToRoute('profile_show', ['username' => $person->user->getUsername()]);
        }
        if (!$this->asksFrame($request, self::ACCOUNT)) {
            return $this->render('lichess/player.html.twig', [
                'name' => $name,
                'record' => $games->record($user, $name, source: GameSource::Lichess),
                'games' => $games->findAgainst($user, $name, GameSource::Lichess),
            ]);
        }
        $me = (string) $user->getLichessUsername();
        // Asked with the player's token (it tells whether they block them); without it if Lichess refuses that one.
        [$answer, $score] = $lichess->userAndScore($name, $user, '' !== $me && 0 !== strcasecmp($me, $name) ? $me : null);
        $player = $answer ? LichessPlayer::of($answer, $score, $me) : null;

        // The cadence asked for, or the one they play most.
        $speeds = $player?->ratings ?? [];
        uasort($speeds, static fn (array $a, array $b): int => $b['games'] <=> $a['games']);
        $asked = $request->query->getString('cadence');
        $speed = isset($speeds[$asked]) ? $asked : array_key_first($speeds);
        $curve = null;
        if (null !== $speed && null !== $player) {
            $now = new \DateTimeImmutable();
            $curve = Curve::of($history->of($player->name)[$speed] ?? [], $now->modify(self::CURVE_SPAN), $now);
        }

        return $this->render('lichess/_player.html.twig', [
            'name' => $player->name ?? $name,
            'player' => $player,
            'speeds' => $speeds,
            'speed' => $speed,
            'curve' => $curve,
        ]);
    }
}
