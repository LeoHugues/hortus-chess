<?php

namespace App\Notification;

/**
 * What a notification says, and where a tap leads. [channel] is one of the app's notification channels
 * (android/…/Push.kt): « turn » (à toi de jouer), « challenge », « friend », « test » (the app shows them
 * all on its one channel). [tag]: a later notice with the same tag
 * replaces this one on the phone (one notification per game, not one per move).
 */
final readonly class Notice
{
    public function __construct(
        public string $title,
        public string $body,
        public string $path,
        public string $channel,
        public string $tag,
    ) {
    }

    /** @return array<string, string> the FCM message's data: strings only */
    public function toData(): array
    {
        return ['title' => $this->title, 'body' => $this->body, 'path' => $this->path, 'channel' => $this->channel, 'tag' => $this->tag];
    }
}
