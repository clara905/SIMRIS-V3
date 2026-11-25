<?php

namespace App\Http\Controllers;

use App\Http\Requests\MapRisikoKontrolRequest;
use App\Http\Requests\MapSopKontrolRequest;
use App\Models\Risiko;
use App\Models\SopVersi;
use App\Services\ControlMappingService;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use LogicException;

class ControlMappingController extends Controller
{
    public function __construct(
        private readonly ControlMappingService $service,
    ) {}

    public function mapRiskControl(
        MapRisikoKontrolRequest $request,
        Risiko $risiko,
    ): JsonResponse {
        try {
            $this->service->mapRiskControl(
                $risiko,
                $request->user(),
                (int) $request->validated('kontrol_id'),
                $request->validated('uraian_penerapan'),
            );

            return response()->json([
                'message' => 'Risiko berhasil dipetakan ke kontrol.',
            ], 201);
        } catch (LogicException $exception) {
            return response()->json(['message' => $exception->getMessage()], 409);
        } catch (QueryException $exception) {
            if (! $this->isUniqueConstraintViolation($exception)) {
                throw $exception;
            }

            return response()->json([
                'message' => 'Kontrol sudah dipetakan ke risiko ini.',
            ], 409);
        }
    }

    public function mapSopControl(
        MapSopKontrolRequest $request,
        SopVersi $versi,
    ): JsonResponse {
        try {
            $this->service->mapSopControl(
                $versi,
                $request->user(),
                (int) $request->validated('kontrol_id'),
            );

            return response()->json([
                'message' => 'SOP berhasil dipetakan ke kontrol.',
            ], 201);
        } catch (LogicException $exception) {
            return response()->json(['message' => $exception->getMessage()], 409);
        } catch (QueryException $exception) {
            if (! $this->isUniqueConstraintViolation($exception)) {
                throw $exception;
            }

            return response()->json([
                'message' => 'Kontrol sudah dipetakan ke versi SOP ini.',
            ], 409);
        }
    }

    public function soa(Risiko $risiko): JsonResponse
    {
        try {
            return response()->json([
                'data' => $this->service->soa($risiko, request()->user()),
            ]);
        } catch (LogicException $exception) {
            return response()->json([
                'message' => $exception->getMessage(),
            ], 409);
        }
    }

    private function isUniqueConstraintViolation(QueryException $exception): bool
    {
        $sqlState = $exception->errorInfo[0] ?? null;
        $driverCode = $exception->errorInfo[1] ?? null;
        $message = strtolower($exception->getMessage());

        return $sqlState === '23505'
            || (
                $sqlState === '23000'
                && (
                    $driverCode === 1062
                    || str_contains($message, 'unique constraint failed')
                )
            );
    }
}
