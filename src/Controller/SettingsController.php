<?php

namespace App\Controller;

use App\Entity\User;
use App\Enum\GameSource;
use App\Settings\Habits;
use App\Settings\Settings;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\RedirectResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\CurrentUser;

/** The settings: the board, the sounds, the play aids. Each switch saves at once. */
final class SettingsController extends AbstractController
{
    #[Route('/reglages', name: 'settings_index', methods: ['GET', 'POST'])]
    public function index(#[CurrentUser] User $user, Request $request, EntityManagerInterface $em): Response
    {
        if ($request->isMethod('POST')) {
            if (!$this->isCsrfTokenValid('settings', $request->request->getString('_token'))) {
                throw $this->createAccessDeniedException();
            }
            $input = $request->request->all('settings');
            // Unchecked boxes are not sent: every switch the form shows is false unless present.
            foreach (Settings::DEFAULTS as $key => $default) {
                if (\is_bool($default)) {
                    $input[$key] = isset($input[$key]);
                }
            }
            // What the form does not know (the last choices, src/Settings/Habits.php) stays.
            $user->setSettings(Settings::applyChange(Settings::of($user), $input) + $user->getSettings());
            $em->flush();

            return $this->redirectToRoute('settings_index', status: Response::HTTP_SEE_OTHER);
        }

        return $this->render('settings/index.html.twig', [
            'settings' => Settings::of($user),
            'boards' => Settings::BOARDS,
            'pieces' => Settings::PIECES,
            'tables' => Settings::TABLES,
        ]);
    }

    /** The site whose figures to show (templates/_ui/platform_picker.html.twig): kept, then back to the page. */
    #[Route('/reglages/plateforme', name: 'settings_platform', methods: ['POST'])]
    public function platform(#[CurrentUser] User $user, Request $request, EntityManagerInterface $em): RedirectResponse
    {
        if (!$this->isCsrfTokenValid('platform', $request->request->getString('_token'))) {
            throw $this->createAccessDeniedException();
        }
        $platform = GameSource::tryFrom($request->request->getString('plateforme'));
        if (null !== $platform && GameSource::Bot !== $platform) {
            Habits::keepPlatform($user, $platform);
            $em->flush();
        }
        $back = $request->request->getString('back');

        // A path of ours only: neither « //site » nor « /\site ».
        return $this->redirect(preg_match('#^/(?![/\\\\])#', $back) ? $back : $this->generateUrl('profile_me'), Response::HTTP_SEE_OTHER);
    }
}
