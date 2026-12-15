<?php

namespace App\Http\Controllers;

use App\Http\Requests\StoreBuktiKondisiAsetRequest;
use App\Http\Requests\StoreRisikoRequest;
use App\Http\Resources\RisikoResource;
use App\Models\AsesmenRisiko;
use App\Models\Risiko;
use App\Services\AsesmenReviewQueueService;
use App\Services\BuktiKondisiAsetService;
use App\Services\RiskIdentificationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use LogicException;

class RiskIdentificationController extends Controller
{
    public function __construct(
        private readonly RiskIdentificationService $riskService,
        private readonly BuktiKondisiAsetService $evidenceService,
    ) {}

    public function index(Request $request, AsesmenRisiko $asesmen): JsonResponse
    {
        $unitAccess = app(\App\Services\UnitAccessService::class);
        $accessibleUnitIds = $unitAccess->getAccessibleUnitIds($request->user());

        if ($accessibleUnitIds !== null && ! in_array((int) $asesmen->unit_id, $accessibleUnitIds, true)) {
            return response()->json([
                'message' => 'Anda tidak memiliki akses ke asesmen risiko ini.',
            ], 403);
        }

        if (
            $this->isActiveRoleStaff($request->user())
            && (int) $asesmen->dibuat_oleh !== (int) $request->user()->id
        ) {
            return response()->json([
                'message' => 'Anda tidak memiliki akses ke asesmen risiko ini.',
            ], 403);
        }

        $query = Risiko::query()
            ->where('asesmen_id', $asesmen->id)
            ->with([
                'ancaman',
                'sumberAncaman',
                'sumberAncamanList:id,kode,nama',
                'kerentanan',
                'pemilikRisiko',
                'risikoAset.aset',
                'penilaianRisiko.matriks.kemungkinan',
                'penilaianRisiko.matriks.dampak',
                'penilaianRisiko.matriks.tingkatRisiko',
                'keputusanRisiko',
                'usulanKeputusan',
            ]);

        $perPage = min((int) $request->query('per_page', 25), 100);
        $paginated = $query->orderBy('kode')->paginate($perPage);

        return response()->json($paginated);
    }

    public function show(Request $request, Risiko $risiko): JsonResponse
    {
        $unitAccess = app(\App\Services\UnitAccessService::class);
        $accessibleUnitIds = $unitAccess->getAccessibleUnitIds($request->user());

        $unitId = $risiko->asesmen?->unit_id;
        if ($accessibleUnitIds !== null && ($unitId === null || ! in_array((int) $unitId, $accessibleUnitIds, true))) {
            return response()->json([
                'message' => 'Anda tidak memiliki akses ke risiko ini.',
            ], 403);
        }

        if (
            $this->isActiveRoleStaff($request->user())
            && (int) $risiko->asesmen?->dibuat_oleh !== (int) $request->user()->id
        ) {
            return response()->json([
                'message' => 'Anda tidak memiliki akses ke risiko ini.',
            ], 403);
        }

        $risiko->load([
            'asesmen.review.reviewer.pegawai',
            'ancaman',
            'sumberAncaman',
            'sumberAncamanList:id,kode,nama',
            'kerentanan',
            'pemilikRisiko',
            'risikoAset.aset',
            'buktiKondisiAset.dokumen',
            'penilaianRisiko.matriks.kemungkinan',
            'penilaianRisiko.matriks.dampak',
            'penilaianRisiko.matriks.tingkatRisiko',
            'usulanKeputusan.pengusul',
            'keputusanRisiko.pemutus',
        ]);

        if ($risiko->asesmen) {
            app(AsesmenReviewQueueService::class)->attachCreatorIsKasub([$risiko->asesmen]);
        }

        return response()->json([
            'data' => $risiko,
        ]);
    }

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

    private function isActiveRoleStaff(\App\Models\User $user): bool
    {
        try {
            return app(\App\Services\RoleScopeService::class)->getActiveRoleCode($user) === 'STAFF';
        } catch (LogicException) {
            return false;
        }
    }
}
