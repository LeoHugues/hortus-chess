<?php

namespace App\Import;

final class ImportReport
{
    /** @var array{lichess: int, chesscom: int} */
    public array $imported = ['lichess' => 0, 'chesscom' => 0];

    /** @var list<string> */
    public array $errors = [];

    public function total(): int
    {
        return array_sum($this->imported);
    }
}
