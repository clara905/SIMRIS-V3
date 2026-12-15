<?php

namespace App\Http\Controllers;

use App\Http\Requests\ApprovePengajuanPemindahanRequest;
use App\Http\Requests\RejectPengajuanPemindahanRequest;
use App\Http\Requests\StorePengajuanPemindahanRequest;
use App\Http\Resources\PengajuanPemindahanResource;
use App\Http\Resources\UnitOrganisasiResource;
use App\Models\PengajuanPemindahan;
use App\Services\PengajuanPemindahanService;
use App\Services\RoleScopeService;
use App\Services\UnitAccessService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use LogicException;
use RuntimeException;

class PengajuanPemindahanController extends Controller
{
    public function __construct(
        private readonly PengajuanPemindahanService $service,
        private readonly RoleScopeService $roleScopeService,
        private readonly UnitAccessService $unitAccessService,
    ) {}

    public function index(Request $request)
    {
        Gate::authorize('viewAny', PengajuanPemindahan::class);

        $user = $request->user();
        $pegawaiId = $user->pegawai_id;
        $isAdminSatker = Gate::allows('viewAdminList', PengajuanPemindahan::class);

        $dueQuery = PengajuanPemindahan::query()
            ->where('status', PengajuanPemindahan::STATUS_DISETUJUI)
            ->whereNull('diaktifkan_pada')
            ->whereDate('tanggal_efektif', '<=', today()->toDateString())
            ->where(function ($builder) use ($pegawaiId, $user, $isAdminSatker) {
                if ($pegawaiId) {
                    $builder->where('pegawai_id', $pegawaiId);
                    if ($isAdminSatker) {
                        $builder->orWhere('diajukan_oleh', $user->id);
                    }
                } elseif ($isAdminSatker) {
                    $builder->where('diajukan_oleh', $user->id);
                } else {
                    $builder->whereRaw('1 = 0');
                }
            });

        if ($dueQuery->exists()) {
            app(\App\Services\PengajuanPemindahanActivationService::class)->activateDue();
        }

        $pengajuan = PengajuanPemindahan::query()
            ->with([
                'pegawai',
                'unitAsal',
                'unitTujuan',
                'dokumen',
                'pengaju',
                'pemroses',
            ])
            ->where(function ($builder) use ($pegawaiId, $user, $isAdminSatker) {
                if ($pegawaiId) {
                    $builder->where('pegawai_id', $pegawaiId);
                    if ($isAdminSatker) {
                        $builder->orWhere('diajukan_oleh', $user->id);
                    }
                } elseif ($isAdminSatker) {
                    $builder->where('diajukan_oleh', $user->id);
                } else {
                    $builder->whereRaw('1 = 0');
                }
            })
            ->orderByDesc('diajukan_pada')
            ->paginate(15);

        return PengajuanPemindahanResource::collection($pengajuan);
    }

    public function unitOptions(Request $request)
    {
        Gate::authorize('viewAny', PengajuanPemindahan::class);

        $targetPegawaiId = $request->filled('pegawai_id')
            ? (int) $request->input('pegawai_id')
            : null;

        $units = $this->service->getInternalUnitOptions($request->user(), $targetPegawaiId);

        return UnitOrganisasiResource::collection($units);
    }

    public function adminIndex(Request $request)
    {
        Gate::authorize('viewAdminList', PengajuanPemindahan::class);

        $accessible = $this->unitAccessService
            ->getAccessibleUnitIds($request->user());

        $query = PengajuanPemindahan::query()
            ->with([
                'pegawai',
                'unitAsal',
                'unitTujuan',
                'dokumen',
                'pengaju',
                'pemroses',
                'roleBaru',
                'unitScopeBaru',
            ])
            ->where('status', PengajuanPemindahan::STATUS_MENUNGGU)
            ->orderByDesc('diajukan_pada');

        if ($accessible === null) {
            return PengajuanPemindahanResource::collection(
                $query->paginate(15)
            );
        }

        $query->whereIn('unit_tujuan_id', $accessible);

        return PengajuanPemindahanResource::collection(
            $query->paginate(15)
        );
    }

    public function adminShow(
        PengajuanPemindahan $pengajuan
    ): PengajuanPemindahanResource {
        Gate::authorize('manage', $pengajuan);

        $pengajuan->load([
            'pegawai',
            'unitAsal',
            'unitTujuan',
            'dokumen',
            'pengaju',
            'pemroses',
            'roleBaru',
            'unitScopeBaru',
        ]);

        return new PengajuanPemindahanResource($pengajuan);
    }

    public function adminDocument(
        Request $request,
        PengajuanPemindahan $pengajuan
    ) {
        Gate::authorize('viewAdminDocument', $pengajuan);

        return $this->service->downloadDocumentForAdmin(
            $pengajuan,
            $request->user()
        );
    }

    public function approve(
        ApprovePengajuanPemindahanRequest $request,
        PengajuanPemindahan $pengajuan
    ): JsonResponse {
        Gate::authorize('manage', $pengajuan);

        try {
            $approved = $this->service->approve(
                $pengajuan,
                $request->user(),
                $request->validated('role_code'),
                (int) $request->validated('unit_scope_id'),
                $request->validated('catatan'),
                $request->validated('tanggal_efektif'),
            );

            return response()->json([
                'message' => 'Pengajuan pemindahan berhasil disetujui.',
                'data' => new PengajuanPemindahanResource($approved),
            ]);
        } catch (LogicException $exception) {
            return response()->json([
                'message' => $exception->getMessage(),
            ], 422);
        }
    }

    public function reject(
        RejectPengajuanPemindahanRequest $request,
        PengajuanPemindahan $pengajuan
    ): JsonResponse {
        Gate::authorize('manage', $pengajuan);

        try {
            $rejected = $this->service->reject(
                $pengajuan,
                $request->user(),
                $request->validated('catatan'),
            );

            return response()->json([
                'message' => 'Pengajuan pemindahan berhasil ditolak.',
                'data' => new PengajuanPemindahanResource($rejected),
            ]);
        } catch (LogicException $exception) {
            return response()->json([
                'message' => $exception->getMessage(),
            ], 422);
        }
    }

    public function store(
        StorePengajuanPemindahanRequest $request
    ): JsonResponse|PengajuanPemindahanResource {
        Gate::authorize('create', PengajuanPemindahan::class);

        try {
            $targetPegawaiId = $request->filled('pegawai_id')
                ? (int) $request->validated('pegawai_id')
                : null;

            $pengajuan = $this->service->create(
                $request->user(),
                (int) $request->validated('unit_tujuan_id'),
                $request->validated('tanggal_efektif'),
                $request->file('dokumen'),
                $request->validated('catatan'),
                $targetPegawaiId,
            );

            return (new PengajuanPemindahanResource($pengajuan))
                ->response()
                ->setStatusCode(201);
        } catch (LogicException $exception) {
            return response()->json([
                'message' => $exception->getMessage(),
            ], 422);
        } catch (RuntimeException) {
            return response()->json([
                'message' => 'Dokumen pemindahan gagal disimpan.',
            ], 422);
        }
    }

    public function show(
        PengajuanPemindahan $pengajuan
    ): PengajuanPemindahanResource {
        Gate::authorize('view', $pengajuan);

        $pengajuan->load([
            'pegawai',
            'unitAsal',
            'unitTujuan',
            'dokumen',
            'pengaju',
            'pemroses',
        ]);

        return new PengajuanPemindahanResource($pengajuan);
    }

    public function cancel(
        Request $request,
        PengajuanPemindahan $pengajuan
    ): JsonResponse {
        Gate::authorize('cancel', $pengajuan);

        try {
            $pengajuan = $this->service->cancel(
                $pengajuan,
                $request->user()
            );

            return response()->json([
                'message' => 'Pengajuan pemindahan berhasil dibatalkan.',
                'data' => new PengajuanPemindahanResource($pengajuan),
            ]);
        } catch (LogicException $exception) {
            return response()->json([
                'message' => $exception->getMessage(),
            ], 422);
        }
    }

    public function downloadDocument(
        Request $request,
        PengajuanPemindahan $pengajuan
    ) {
        Gate::authorize('downloadDocument', $pengajuan);

        return $this->service->downloadDocument(
            $pengajuan,
            $request->user()
        );
    }
}
