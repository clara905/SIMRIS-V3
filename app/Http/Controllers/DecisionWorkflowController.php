<?php

namespace App\Http\Controllers;

use App\Http\Requests\StoreKeputusanRisikoRequest;
use App\Models\Risiko;
use App\Models\UsulanKeputusan;
use App\Services\DecisionWorkflowService;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use LogicException;

class DecisionWorkflowController extends Controller
{
    public function __construct(
        private readonly DecisionWorkflowService $service,
    ) {}

    public function evaluation(Risiko $risiko): JsonResponse
    {
        try {
            return response()->json([
                'data' => $this->service->evaluate($risiko, request()->user()),
            ]);
        } catch (LogicException $exception) {
            return response()->json([
                'message' => $exception->getMessage(),
            ], 409);
        }
    }

    public function store(
        StoreKeputusanRisikoRequest $request,
        Risiko $risiko,
    ): JsonResponse {
        try {
            $decision = $this->service->store(
                $risiko,
                $request->user(),
                $request->validated(),
            );

            return response()->json([
                'message' => $decision instanceof UsulanKeputusan
                    ? 'Usulan keputusan berhasil disimpan.'
                    : 'Keputusan final berhasil disimpan.',
                'data' => $decision,
            ], 201);
        } catch (LogicException $exception) {
            return response()->json([
                'message' => $exception->getMessage(),
            ], 409);
        } catch (QueryException $exception) {
            if (! $this->isUniqueConstraintViolation($exception)) {
                throw $exception;
            }

            return response()->json([
                'message' => 'Keputusan final untuk risiko ini sudah tercatat.',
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
