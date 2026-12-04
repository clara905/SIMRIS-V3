<?php

namespace App\Exceptions;

use Exception;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Collection;

class ActivePicConflictException extends Exception
{
    /**
     * @param Collection<int, array{id: int, kode: string, asesmen_id: int}>|array $activePlans
     */
    public function __construct(
        string $message,
        private readonly Collection|array $activePlans = []
    ) {
        parent::__construct($message);
    }

    public function getActivePlans(): array
    {
        return $this->activePlans instanceof Collection
            ? $this->activePlans->values()->all()
            : array_values($this->activePlans);
    }

    public function render(): JsonResponse
    {
        return response()->json([
            'message' => $this->getMessage(),
            'rencana_aktif' => $this->getActivePlans(),
        ], 409);
    }
}
