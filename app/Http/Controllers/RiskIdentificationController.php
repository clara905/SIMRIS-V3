<?php

namespace App\Http\Controllers;

use App\Http\Requests\StoreBuktiKondisiAsetRequest;
use App\Http\Requests\StoreRisikoRequest;
use App\Http\Resources\RisikoResource;
use App\Models\AsesmenRisiko;
use App\Models\Risiko;
use App\Services\BuktiKondisiAsetService;
use App\Services\RiskIdentificationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Gate;
use LogicException;

class RiskIdentificationController extends Controller
{
    public function __construct(
        private readonly RiskIdentificationService $riskService,
        private readonly BuktiKondisiAsetService $evidenceService,
    ) {}

    public function store(
        StoreRisikoRequest $request,
        AsesmenRisiko $asesmen,
    ): JsonResponse|RisikoResource {
        Gate::authorize('createRisk', [
            Risiko::class,
            $asesmen,
        ]);

        try {
            $risk = $this->riskService->create(
                $asesmen,
                $request->user(),
                $request->validated(),
            );

            return (new RisikoResource($risk))
                ->response()
                ->setStatusCode(201);
        } catch (LogicException $exception) {
            return response()->json([
                'message' => $exception->getMessage(),
            ], 422);
        }
    }

    public function storeEvidence(
        StoreBuktiKondisiAsetRequest $request,
        Risiko $risiko,
    ): JsonResponse {
        Gate::authorize('createBukti', $risiko);

        try {
            $items = [];

            foreach ($request->validated('bukti') as $item) {
                $items[] = [
                    'file' => $item['file'],
                    'keterangan' => $item['keterangan'],
                ];
            }

            $evidence = $this->evidenceService->create(
                $risiko,
                $request->user(),
                $items,
            );

            return response()->json([
                'message' => 'Bukti kondisi aset berhasil disimpan.',
                'data' => array_map(
                    fn ($item) => [
                        'id' => $item->id,
                        'dokumen_id' => $item->dokumen_id,
                        'keterangan' => $item->keterangan,
                        'dibuat_pada' => $item->dibuat_pada?->toISOString(),
                    ],
                    $evidence
                ),
            ], 201);
        } catch (LogicException $exception) {
            return response()->json([
                'message' => $exception->getMessage(),
            ], 422);
        }
    }
}
