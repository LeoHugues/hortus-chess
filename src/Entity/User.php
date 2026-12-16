<?php

namespace App\Entity;

use App\Enum\GameSource;
use App\Repository\UserRepository;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Bridge\Doctrine\Validator\Constraints\UniqueEntity;
use Symfony\Component\Security\Core\User\PasswordAuthenticatedUserInterface;
use Symfony\Component\Security\Core\User\UserInterface;
use Symfony\Component\Validator\Constraints as Assert;

/**
 * A player of the app: their account, their progress (XP, streak, rush record) and the online accounts
 * they linked (Lichess to play and solve puzzles, Chess.com to import their games).
 */
#[ORM\Entity(repositoryClass: UserRepository::class)]
#[ORM\Table(name: 'player')]
#[UniqueEntity(fields: ['email'], message: 'Un compte existe déjà avec cette adresse.')]
#[UniqueEntity(fields: ['username'], message: 'Ce pseudo est déjà pris.')]
class User implements UserInterface, PasswordAuthenticatedUserInterface
{
    /** The avatar's background, chosen at sign-up (the palette's flat colours). */
    public const AVATAR_COLORS = ['#F6C453', '#E8692C', '#D9B48C', '#F2A27A', '#93C06E', '#CDB8F2', '#8FC1E3'];
    /** The piece drawn on the avatar. */
    public const AVATAR_PIECES = ['N', 'B', 'R', 'Q', 'K', 'P'];

    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\Column(length: 180, unique: true)]
    #[Assert\NotBlank(message: 'Indique ton adresse e-mail.')]
    #[Assert\Email(message: 'Cette adresse ne semble pas valide.')]
    private string $email = '';

    #[ORM\Column(length: 24, unique: true)]
    #[Assert\NotBlank(message: 'Choisis un pseudo.')]
    #[Assert\Length(min: 3, max: 24, minMessage: 'Au moins 3 caractères.', maxMessage: '24 caractères au plus.')]
    #[Assert\Regex(pattern: '/^[\p{L}0-9_.-]+$/u', message: 'Lettres, chiffres, point, tiret et tiret bas uniquement.')]
    private string $username = '';

    /** @var list<string> */
    #[ORM\Column]
    private array $roles = [];

    #[ORM\Column]
    private string $password = '';

    #[ORM\Column(length: 7)]
    private string $avatarColor = '#F6C453';

    #[ORM\Column(length: 1)]
    private string $avatarPiece = 'N';

    /** ISO 3166-1 alpha-2, for the flag next to the name. */
    #[ORM\Column(length: 2, nullable: true)]
    private ?string $country = 'FR';

    #[ORM\Column(length: 160, nullable: true)]
    #[Assert\Length(max: 160)]
    private ?string $bio = null;

    #[ORM\Column]
    private \DateTimeImmutable $createdAt;

    // —— Progress ——

    #[ORM\Column]
    private int $xp = 0;

    #[ORM\Column]
    private int $streak = 0;

    #[ORM\Column]
    private int $bestStreak = 0;

    #[ORM\Column(type: 'date_immutable', nullable: true)]
    private ?\DateTimeImmutable $lastActiveOn = null;

    /** The last time the player opened a page, to the minute or so (App\Player\Presence): who is here now. */
    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $seenAt = null;

    #[ORM\Column]
    private int $bestRush = 0;

    /** The puzzles solved in a row, without a mistake nor a hint (PuzzleResultRecorder). */
    #[ORM\Column(options: ['default' => 0])]
    private int $puzzleStreak = 0;

    #[ORM\Column(options: ['default' => 0])]
    private int $bestPuzzleStreak = 0;

    // —— Linked accounts ——

    /** The account's "sub" at the identity provider (see SsoClient): signing in without a password. */
    #[ORM\Column(length: 255, unique: true, nullable: true)]
    private ?string $ssoSubject = null;

    #[ORM\Column(length: 30, nullable: true)]
    private ?string $lichessUsername = null;

    /** The OAuth token Lichess gave: it plays the user's online games and solves their puzzles. */
    #[ORM\Column(length: 255, nullable: true)]
    private ?string $lichessToken = null;

    /**
     * What the token may do (LichessOAuth::SCOPES when it was given): a token from before a scope was
     * asked for lacks it, and the player is asked to link the account again.
     */
    #[ORM\Column(length: 255, nullable: true)]
    private ?string $lichessScopes = null;

    /**
     * The puzzle rating Lichess last gave (after a puzzle, on the puzzle screens): only a copy, for the
     * pages that show it without asking Lichess (profile, badges). Lichess keeps the real one.
     */
    #[ORM\Column(nullable: true)]
    private ?int $lichessPuzzleRating = null;

    #[ORM\Column(length: 30, nullable: true)]
    #[Assert\Regex(pattern: '/^[A-Za-z0-9_-]+$/', message: 'Ce pseudo Chess.com ne semble pas valide.')]
    private ?string $chesscomUsername = null;

    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $gamesImportedAt = null;

    /** @var array<string, mixed> see Settings */
    #[ORM\Column]
    private array $settings = [];

    /** When the player went through the welcome (OnboardingController): until then, home leads there. */
    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $onboardedAt = null;

    public function __construct()
    {
        $this->createdAt = new \DateTimeImmutable();
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getEmail(): string
    {
        return $this->email;
    }

    public function setEmail(string $email): static
    {
        $this->email = mb_strtolower(trim($email));

        return $this;
    }

    public function getUsername(): string
    {
        return $this->username;
    }

    public function setUsername(string $username): static
    {
        $this->username = trim($username);

        return $this;
    }

    public function getUserIdentifier(): string
    {
        return $this->email;
    }

    public function getRoles(): array
    {
        return array_values(array_unique([...$this->roles, 'ROLE_USER']));
    }

    public function getPassword(): string
    {
        return $this->password;
    }

    public function setPassword(string $password): static
    {
        $this->password = $password;

        return $this;
    }

    public function eraseCredentials(): void
    {
    }

    /** The two letters on the avatar when no piece is drawn (friends lists, mini boards). */
    public function getInitials(): string
    {
        $parts = preg_split('/[\s_.-]+/u', $this->username, -1, \PREG_SPLIT_NO_EMPTY) ?: [$this->username];
        $initials = mb_substr($parts[0], 0, 1).(isset($parts[1]) ? mb_substr($parts[1], 0, 1) : mb_substr($parts[0], 1, 1));

        return mb_strtoupper($initials);
    }

    public function getAvatarColor(): string
    {
        return $this->avatarColor;
    }

    public function setAvatarColor(string $avatarColor): static
    {
        $this->avatarColor = \in_array($avatarColor, self::AVATAR_COLORS, true) ? $avatarColor : self::AVATAR_COLORS[0];

        return $this;
    }

    public function getAvatarPiece(): string
    {
        return $this->avatarPiece;
    }

    public function setAvatarPiece(string $avatarPiece): static
    {
        $this->avatarPiece = \in_array($avatarPiece, self::AVATAR_PIECES, true) ? $avatarPiece : 'N';

        return $this;
    }

    public function getCountry(): ?string
    {
        return $this->country;
    }

    public function setCountry(?string $country): static
    {
        $this->country = $country ? strtoupper($country) : null;

        return $this;
    }

    public function getBio(): ?string
    {
        return $this->bio;
    }

    public function setBio(?string $bio): static
    {
        $this->bio = $bio;

        return $this;
    }

    public function getCreatedAt(): \DateTimeImmutable
    {
        return $this->createdAt;
    }

    public function getXp(): int
    {
        return $this->xp;
    }

    public function addXp(int $amount): static
    {
        $this->xp = max(0, $this->xp + $amount);

        return $this;
    }

    public function getStreak(): int
    {
        return $this->streak;
    }

    public function getBestStreak(): int
    {
        return $this->bestStreak;
    }

    public function getLastActiveOn(): ?\DateTimeImmutable
    {
        return $this->lastActiveOn;
    }

    public function getSeenAt(): ?\DateTimeImmutable
    {
        return $this->seenAt;
    }

    /** Set by Presence only. */
    public function setSeenAt(?\DateTimeImmutable $seenAt): static
    {
        $this->seenAt = $seenAt;

        return $this;
    }

    /** Set by StreakKeeper only. */
    public function setStreak(int $streak, \DateTimeImmutable $activeOn): static
    {
        $this->streak = $streak;
        $this->bestStreak = max($this->bestStreak, $streak);
        $this->lastActiveOn = $activeOn;

        return $this;
    }

    public function getBestRush(): int
    {
        return $this->bestRush;
    }

    public function recordRush(int $score): bool
    {
        if ($score <= $this->bestRush) {
            return false;
        }
        $this->bestRush = $score;

        return true;
    }

    public function getPuzzleStreak(): int
    {
        return $this->puzzleStreak;
    }

    public function getBestPuzzleStreak(): int
    {
        return $this->bestPuzzleStreak;
    }

    /**
     * A puzzle tried: solved clean, the streak goes on; missed or helped (a hint, the solution), it starts
     * again, as a hint counts as a miss on Lichess and Chess.com.
     *
     * @return bool whether the streak has just beaten the record
     */
    public function notePuzzle(bool $clean): bool
    {
        if (!$clean) {
            $this->puzzleStreak = 0;

            return false;
        }
        ++$this->puzzleStreak;
        if ($this->puzzleStreak <= $this->bestPuzzleStreak) {
            return false;
        }
        $this->bestPuzzleStreak = $this->puzzleStreak;

        return true;
    }

    public function getSsoSubject(): ?string
    {
        return $this->ssoSubject;
    }

    public function linkSso(string $subject): static
    {
        $this->ssoSubject = $subject;

        return $this;
    }

    public function getLichessUsername(): ?string
    {
        return $this->lichessUsername;
    }

    public function getLichessToken(): ?string
    {
        return $this->lichessToken;
    }

    /** @param list<string> $scopes what the token may do */
    public function linkLichess(string $username, string $token, array $scopes): static
    {
        if (null !== $this->lichessUsername && 0 !== strcasecmp($this->lichessUsername, $username)) {
            $this->lichessPuzzleRating = null;
        }
        $this->lichessUsername = $username;
        $this->lichessToken = $token;
        $this->lichessScopes = implode(' ', $scopes);

        return $this;
    }

    public function unlinkLichess(): static
    {
        $this->lichessToken = null;
        $this->lichessScopes = null;

        return $this;
    }

    public function forgetLichess(): static
    {
        $this->unlinkLichess();
        $this->lichessUsername = null;
        $this->lichessPuzzleRating = null;

        return $this;
    }

    public function canPlayOnline(): bool
    {
        return null !== $this->lichessToken;
    }

    /** Whether the token may do this (a scope of LichessOAuth::SCOPES). */
    public function hasLichessScope(string $scope): bool
    {
        return null !== $this->lichessToken && \in_array($scope, explode(' ', (string) $this->lichessScopes), true);
    }

    /** The puzzles come from Lichess and go back to it: the token must read and write them. */
    public function canSolvePuzzles(): bool
    {
        return $this->hasLichessScope('puzzle:read') && $this->hasLichessScope('puzzle:write');
    }

    public function getLichessPuzzleRating(): ?int
    {
        return $this->lichessPuzzleRating;
    }

    public function setLichessPuzzleRating(?int $rating): static
    {
        $this->lichessPuzzleRating = $rating;

        return $this;
    }

    public function getChesscomUsername(): ?string
    {
        return $this->chesscomUsername;
    }

    public function setChesscomUsername(?string $chesscomUsername): static
    {
        $this->chesscomUsername = $chesscomUsername ? trim($chesscomUsername) : null;

        return $this;
    }

    /** The name the player linked on a site; none on our own (the bots). */
    public function accountOn(GameSource $site): ?string
    {
        return match ($site) {
            GameSource::Lichess => $this->lichessUsername ?: null,
            GameSource::ChessCom => $this->chesscomUsername ?: null,
            GameSource::Bot => null,
        };
    }

    public function getGamesImportedAt(): ?\DateTimeImmutable
    {
        return $this->gamesImportedAt;
    }

    public function setGamesImportedAt(?\DateTimeImmutable $at): static
    {
        $this->gamesImportedAt = $at;

        return $this;
    }

    public function isOnboarded(): bool
    {
        return null !== $this->onboardedAt;
    }

    public function finishOnboarding(): static
    {
        $this->onboardedAt ??= new \DateTimeImmutable();

        return $this;
    }

    /** @return array<string, mixed> */
    public function getSettings(): array
    {
        return $this->settings;
    }

    /** @param array<string, mixed> $settings */
    public function setSettings(array $settings): static
    {
        $this->settings = $settings;

        return $this;
    }
}
