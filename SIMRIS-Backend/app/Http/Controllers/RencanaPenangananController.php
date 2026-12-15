<?php

namespace App\Http\Controllers;

use App\Http\Requests\StoreRencanaPenangananRequest;
use App\Models\AsesmenRisiko;
use App\Models\RencanaPenanganan;
use App\Services\RencanaPenangananService;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use LogicException;

class RencanaPenangananController extends Controller
{
    public function __construct(
        private readonly RencanaPenangananService $service,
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

        $query = RencanaPenanganan::query()
            ->where('asesmen_id', $asesmen->id)
            ->with([
                'pic',
                'risiko:id,kode,skenario',
                'progres' => fn ($q) => $q->with([
                    'pelapor:id,username,pegawai_id',
                    'pelapor.pegawai:id,nama',
                    'bukti',
                ])->orderByDesc('id'),
            ])
            ->withCount('progres');

        $perPage = min((int) $request->query('per_page', 25), 100);
        $paginated = $query->orderBy('kode')->paginate($perPage);

        return response()->json($paginated);
    }

    public function show(Request $request, RencanaPenanganan $rencana): JsonResponse
    {
        $unitAccess = app(\App\Services\UnitAccessService::class);
        $accessibleUnitIds = $unitAccess->getAccessibleUnitIds($request->user());

        $unitId = $rencana->asesmen?->unit_id;
        if ($accessibleUnitIds !== null && ($unitId === null || ! in_array((int) $unitId, $accessibleUnitIds, true))) {
            return response()->json([
                'message' => 'Anda tidak memiliki akses ke rencana penanganan ini.',
            ], 403);
        }

        if (
            $this->isActiveRoleStaff($request->user())
            && (int) $rencana->asesmen?->dibuat_oleh !== (int) $request->user()->id
            && (int) $rencana->pic_id !== (int) $request->user()->pegawai_id
        ) {
            return response()->json([
                'message' => 'Anda tidak memiliki akses ke rencana penanganan ini.',
            ], 403);
        }

        $rencana->load([
            'asesmen',
            'pic',
            'risiko',
            'progres.pelapor.pegawai',
            'progres.bukti',
        ]);

        return response()->json([
            'data' => $rencana,
        ]);
    }

    public function store(
        StoreRencanaPenangananRequest $request,
        AsesmenRisiko $asesmen,
    ): JsonResponse {
        try {
            $plan = $this->service->create(
                $asesmen,
                $request->user(),
                $request->validated(),
            );

            return response()->json([
                'message' => 'Rencana penanganan berhasil dibuat.',
                'data' => $plan,
            ], 201);
        } catch (LogicException $exception) {
            return response()->json(['message' => $exception->getMessage()], 409);
        } catch (QueryException $exception) {
            if (! $this->isUniqueConstraintViolation($exception)) {
                throw $exception;
            }

            return response()->json([
                'message' => 'Kode rencana sudah digunakan pada asesmen ini.',
            ], 409);
        }
    }

    public function updateCategory(
        RencanaPenanganan $rencana,
        Request $request,
    ): JsonResponse {
        $validated = $request->validate([
            'kategori_penanganan' => [
                'required',
                'string',
                'in:HINDARI,MITIGASI,ALIH_BAGI,TERIMA',
            ],
        ]);

        try {
            $plan = $this->service->updateCategory(
                $rencana,
                $request->user(),
                $validated['kategori_penanganan'],
            );

            return response()->json([
                'message' => 'Kategori rencana penanganan berhasil diubah.',
                'data' => $plan,
            ]);
        } catch (LogicException $exception) {
            return response()->json(['message' => $exception->getMessage()], 409);
        }
    }

    public function updatePic(
        RencanaPenanganan $rencana,
        Request $request,
    ): JsonResponse {
        $validated = $request->validate([
            'pic_id' => [
                'required',
                'integer',
                'exists:pegawai,id',
            ],
        ]);

        try {
            $plan = $this->service->updatePic(
                $rencana,
                $request->user(),
                (int) $validated['pic_id'],
            );

            return response()->json([
                'message' => 'PIC rencana penanganan berhasil diubah.',
                'data' => $plan,
            ]);
        } catch (LogicException $exception) {
            return response()->json(['message' => $exception->getMessage()], 409);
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

    private function isActiveRoleStaff(\App\Models\User $user): bool
    {
        try {
            return app(\App\Services\RoleScopeService::class)->getActiveRoleCode($user) === 'STAFF';
        } catch (LogicException) {
            return false;
        }
    }
}
