<?php

namespace App\Http\Controllers;

use App\Http\Requests\StorePenilaianRisikoRequest;
use App\Http\Resources\PenilaianRisikoResource;
use App\Models\Risiko;
use App\Services\PenilaianRisikoService;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Gate;
use LogicException;

class PenilaianRisikoController extends Controller
{
    public function __construct(
        private readonly PenilaianRisikoService $service,
    ) {}

    public function index(Risiko $risiko)
    {
        Gate::authorize('viewPenilaian', $risiko);

        $penilaian = $risiko->penilaianRisiko()
            ->with([
                'matriks.kemungkinan',
                'matriks.dampak',
                'matriks.tingkatRisiko',
                'penilai.pegawai',
            ])
            ->orderBy('dinilai_pada')
            ->orderBy('id')
            ->get();

        return PenilaianRisikoResource::collection($penilaian);
    }

    public function store(
        StorePenilaianRisikoRequest $request,
        Risiko $risiko,
    ): JsonResponse|PenilaianRisikoResource {
        Gate::authorize('createPenilaian', $risiko);

        try {
            $penilaian = $this->service->create(
                $risiko,
                $request->user(),
                $request->validated(),
            );

            return (new PenilaianRisikoResource($penilaian))
                ->response()
                ->setStatusCode(201);
        } catch (LogicException $exception) {
            return response()->json([
                'message' => $exception->getMessage(),
            ], 409);
        } catch (QueryException $exception) {
            if (! $this->isDuplicateRatingTypeViolation($exception)) {
                throw $exception;
            }

            return response()->json([
                'message' => 'Penilaian dengan jenis tersebut sudah ada untuk risiko ini.',
            ], 409);
        }
    }

    private function isDuplicateRatingTypeViolation(QueryException $exception): bool
    {
        $sqlState = $exception->errorInfo[0] ?? null;
        $driverCode = (int) ($exception->errorInfo[1] ?? 0);
        $driverMessage = strtolower((string) ($exception->errorInfo[2] ?? ''));

        if ($sqlState === '23505') {
            return str_contains($driverMessage, 'uq_penilaian_risiko_risiko_jenis');
        }

        return $sqlState === '23000'
            && (
                (
                    $driverCode === 1062
                    && str_contains($driverMessage, 'uq_penilaian_risiko_risiko_jenis')
                )
                || (
                    $driverCode === 19
                    && str_contains(
                        $driverMessage,
                        'unique constraint failed: penilaian_risiko.risiko_id, penilaian_risiko.jenis_penilaian'
                    )
                )
            );
    }
}
