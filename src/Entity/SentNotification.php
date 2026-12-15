<?php

namespace App\Entity;

use App\Notification\Notice;
use App\Repository\SentNotificationRepository;
use Doctrine\ORM\Mapping as ORM;

/**
 * A notification already given to a player, by its key (« turn:<game>:<position> », « challenge:<id> »…):
 * the watch that runs every half minute (src/Notification/TurnWatcher.php) never says the same thing twice.
 *
 * It is also the player's inbox (the « Notifications » page): what it said, where it leads, and whether the
 * player has seen it. Older keys were kept without words: those are not shown.
 */
#[ORM\Entity(repositoryClass: SentNotificationRepository::class)]
#[ORM\UniqueConstraint(name: 'sent_notification_key', columns: ['player_id', 'notice_key'])]
#[ORM\Index(name: 'sent_notification_inbox', columns: ['player_id', 'sent_at'])]
class SentNotification
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private User $player;

    #[ORM\Column(length: 100)]
    private string $noticeKey;

    #[ORM\Column]
    private \DateTimeImmutable $sentAt;

    #[ORM\Column(length: 120, nullable: true)]
    private ?string $title = null;

    #[ORM\Column(length: 255, nullable: true)]
    private ?string $body = null;

    #[ORM\Column(length: 255, nullable: true)]
    private ?string $path = null;

    /** The notice's kind: its channel (« turn », « challenge », « friend »…). */
    #[ORM\Column(length: 20, nullable: true)]
    private ?string $kind = null;

    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $readAt = null;

    public function __construct(User $player, string $noticeKey, ?Notice $notice = null)
    {
        $this->player = $player;
        $this->noticeKey = $noticeKey;
        $this->sentAt = new \DateTimeImmutable();
        if (null !== $notice) {
            $this->title = mb_substr($notice->title, 0, 120);
            $this->body = mb_substr($notice->body, 0, 255);
            $this->path = mb_substr($notice->path, 0, 255);
            $this->kind = mb_substr($notice->channel, 0, 20);
        }
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getPlayer(): User
    {
        return $this->player;
    }

    public function getNoticeKey(): string
    {
        return $this->noticeKey;
    }

    public function getSentAt(): \DateTimeImmutable
    {
        return $this->sentAt;
    }

    public function getTitle(): ?string
    {
        return $this->title;
    }

    public function getBody(): ?string
    {
        return $this->body;
    }

    public function getPath(): ?string
    {
        return $this->path;
    }

    public function getKind(): ?string
    {
        return $this->kind;
    }

    public function isRead(): bool
    {
        return null !== $this->readAt;
    }

    public function markRead(): void
    {
        $this->readAt ??= new \DateTimeImmutable();
    }
}
