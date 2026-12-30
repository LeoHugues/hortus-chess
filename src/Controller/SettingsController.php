<?php

namespace App\Controller;

use App\Entity\User;
use App\Enum\GameSource;
use App\Notification\NotificationTopic;
use App\Review\CoachLevel;
use App\Settings\Habits;
use App\Settings\Settings;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\RedirectResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\CurrentUser;

/** The settings (the display, the play aids, the sounds, the notifications) and, apart, the theme (the board, the pieces). Each choice saves at once. */
final class SettingsController extends AbstractController
{
    use JsonApi;

    #[Route('/reglages', name: 'settings_index', methods: ['GET', 'POST'])]
    public function index(#[CurrentUser] User $user, Request $request, EntityManagerInterface $em): Response
    {
        if ($request->isMethod('POST')) {
            return $this->save($user, $request, $em, 'settings_index', switches: true);
        }

        return $this->render('settings/index.html.twig', ['settings' => Settings::of($user), 'topics' => NotificationTopic::cases()]);
    }

    /** The look of the app, apart from the settings: the coach, the table, the board, the pieces and the moves' effects. */
    #[Route('/reglages/theme', name: 'settings_theme', methods: ['GET', 'POST'])]
    public function theme(#[CurrentUser] User $user, Request $request, EntityManagerInterface $em): Response
    {
        if ($request->isMethod('POST')) {
            return $this->save($user, $request, $em, 'settings_theme', switches: false);
        }

        return $this->render('settings/theme.html.twig', [
            'settings' => Settings::of($user),
            'boards' => Settings::BOARDS,
            'pieces' => Settings::PIECES,
            'tables' => Settings::TABLES,
            'effects' => Settings::EFFECTS,
        ]);
    }

    /**
     * Saves what a page of settings sent. $switches: the page shows every switch, so a switch not sent is off;
     * a page without them (the theme) leaves them as they are.
     */
    private function save(User $user, Request $request, EntityManagerInterface $em, string $back, bool $switches): Response
    {
        if (!$this->isCsrfTokenValid('settings', $request->request->getString('_token'))) {
            throw $this->createAccessDeniedException();
        }
        $input = $request->request->all('settings');
        // Unchecked boxes are not sent: every switch the form shows is false unless present.
        foreach (Settings::DEFAULTS as $key => $default) {
            if (\is_bool($default) && $switches) {
                $input[$key] = isset($input[$key]);
            }
        }
        Settings::change($user, $input);
        if (isset($input['coach'])) {
            Habits::metTheCoaches($user);
        }
        $em->flush();

        // Back to the very address (with its query, ?voir=notifications): Turbo keeps the scroll of the page.
        return $this->redirectToRoute($back, array_filter($request->query->all(), 'is_string'), Response::HTTP_SEE_OTHER);
    }

    /** The coach, from the home page, where Véra introduces herself once (templates/home/_meet_vera.html.twig): either answer is kept. */
    #[Route('/reglages/coach', name: 'settings_coach', methods: ['POST'])]
    public function coach(#[CurrentUser] User $user, Request $request, EntityManagerInterface $em): RedirectResponse
    {
        if (!$this->isCsrfTokenValid('settings', $request->request->getString('_token'))) {
            throw $this->createAccessDeniedException();
        }
        Settings::change($user, ['coach' => $request->request->getString('coach')]);
        Habits::metTheCoaches($user);
        $em->flush();
        $this->addFlash('success', \sprintf('%s t’accompagne. Pour changer : Thème, dans ton profil.', Settings::coachOf($user)['label']));

        return $this->redirectToRoute('app_home', [], Response::HTTP_SEE_OTHER);
    }

    /** The level the player gives themselves, from the review of a game (assets/controllers/analysis_controller.ts). */
    #[Route('/reglages/niveau', name: 'settings_level', methods: ['POST'])]
    public function level(#[CurrentUser] User $user, Request $request, EntityManagerInterface $em): JsonResponse
    {
        $level = $this->readJson($request)['level'] ?? null;
        $level = \is_string($level) ? CoachLevel::tryFrom($level) : null;
        if (null === $level) {
            return $this->jsonError('Niveau inconnu.');
        }
        Habits::keep($user, Habits::COACH_LEVEL, $level->value);
        $em->flush();

        return new JsonResponse(['level' => $level->value]);
    }

    /** The site whose figures to show (templates/_ui/platform_picker.html.twig): kept, then back to the page. */
    #[Route('/reglages/plateforme', name: 'settings_platform', methods: ['POST'])]
    public function platform(#[CurrentUser] User $user, Request $request, EntityManagerInterface $em): RedirectResponse
    {
        if (!$this->isCsrfTokenValid('platform', $request->request->getString('_token'))) {
            throw $this->createAccessDeniedException();
        }
        $platform = GameSource::tryFrom($request->request->getString('plateforme'));
        if (null !== $platform) {
            Habits::keepPlatform($user, $platform);
            $em->flush();
        }
        $back = $request->request->getString('back');

        // A path of ours only: neither « //site » nor « /\site ».
        return $this->redirect(preg_match('#^/(?![/\\\\])#', $back) ? $back : $this->generateUrl('profile_me'), Response::HTTP_SEE_OTHER);
    }
}
