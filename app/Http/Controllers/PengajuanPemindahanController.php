<?php

namespace App\Http\Controllers;

use App\Http\Requests\StorePengajuanPemindahanRequest;
use App\Http\Resources\PengajuanPemindahanResource;
use App\Models\PengajuanPemindahan;
use App\Services\PengajuanPemindahanService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use LogicException;
use RuntimeException;

class PengajuanPemindahanController extends Controller
{
    public function __construct(
        private readonly PengajuanPemindahanService $service,
    ) {}

    public function index(Request $request)
    {
        Gate::authorize('viewAny', PengajuanPemindahan::class);

        $pegawaiId = $request->user()->pegawai_id;

        $pengajuan = PengajuanPemindahan::query()
            ->with([
                'pegawai',
                'unitAsal',
                'unitTujuan',
                'dokumen',
                'pengaju',
                'pemroses',
            ])
            ->where('pegawai_id', $pegawaiId)
            ->orderByDesc('diajukan_pada')
            ->paginate(15);

        return PengajuanPemindahanResource::collection($pengajuan);
    }

    public function store(
        StorePengajuanPemindahanRequest $request
    ): JsonResponse|PengajuanPemindahanResource {
        Gate::authorize('create', PengajuanPemindahan::class);

        try {
            $pengajuan = $this->service->create(
                $request->user(),
                (int) $request->validated('unit_tujuan_id'),
                $request->validated('tanggal_efektif'),
                $request->file('dokumen'),
                $request->validated('catatan'),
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
