<?php

namespace App\Controller;

use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;

/**
 * What the pages that play in the browser send (assets/chess/ui/http.ts): JSON, with the page's CSRF
 * token in the X-CSRF-Token header.
 */
trait JsonApi
{
    /** @return array<string, mixed> */
    private function readJson(Request $request): array
    {
        if (!$this->isCsrfTokenValid('api', (string) $request->headers->get('X-CSRF-Token'))) {
            throw new AccessDeniedHttpException('Invalid CSRF token.');
        }
        try {
            $data = json_decode($request->getContent() ?: '{}', true, 32, \JSON_THROW_ON_ERROR);
        } catch (\JsonException) {
            throw new BadRequestHttpException('Invalid JSON.');
        }

        return \is_array($data) ? $data : [];
    }

    private function jsonError(string $message, int $status = 400): JsonResponse
    {
        return new JsonResponse(['error' => $message], $status);
    }
}
