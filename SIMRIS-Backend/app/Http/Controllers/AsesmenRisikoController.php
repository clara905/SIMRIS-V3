<?php

namespace App\Http\Controllers;

use App\Models\AsesmenRisiko;
use App\Models\PeriodePenilaian;
use App\Models\SeriAsesmen;
use App\Models\User;
use App\Models\VersiMetodeRisiko;
use App\Services\AsesmenReviewQueueService;
use App\Services\AuditService;
use App\Services\RoleScopeService;
use App\Services\UnitAccessService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use LogicException;

class AsesmenRisikoController extends Controller
{
    public function __construct(
        private readonly UnitAccessService $unitAccessService,
        private readonly RoleScopeService $roleScopeService,
        private readonly AuditService $auditService,
        private readonly AsesmenReviewQueueService $reviewQueueService,
    ) {}

    public function index(Request $request): JsonResponse
    {
        Gate::authorize('viewAny', AsesmenRisiko::class);

        $query = AsesmenRisiko::query()->with([
            'seri',
            'periode',
            'unit',
            'versiMetode',
            'pembuat',
            'review' => fn ($q) => $q->orderByDesc('id')->limit(1),
        ])->withCount(['risiko', 'rencanaPenanganan']);

        if ($request->boolean('mine')) {
            $query->where('dibuat_oleh', $request->user()->id);
        }

        if ($request->filled('unit_id')) {
            $unitId = (int) $request->query('unit_id');
            $query->where('unit_id', $unitId);
        }

        if ($request->filled('periode_id')) {
            $query->where('periode_id', (int) $request->query('periode_id'));
        }

        if ($request->filled('status')) {
            $rawStatus = strtoupper((string) $request->query('status'));
            if ($rawStatus === 'TINDAK_LANJUT') {
                $query->whereIn('status', ['DRAFT', 'DIKEMBALIKAN']);
            } elseif (str_contains($rawStatus, ',')) {
                $statuses = array_values(array_filter(array_map('trim', explode(',', $rawStatus))));
                if ($statuses !== []) {
                    $query->whereIn('status', $statuses);
                }
            } else {
                $query->where('status', $rawStatus);
            }
        }

        if ($request->filled('q')) {
            $q = $request->query('q');
            $query->where(function ($sub) use ($q) {
                $sub->where('tujuan', 'like', "%{$q}%")
                    ->orWhere('ruang_lingkup', 'like', "%{$q}%")
                    ->orWhereHas('seri', fn ($s) => $s->where('nama', 'like', "%{$q}%"));
            });
        }

        $perPage = min((int) $request->query('per_page', 15), 100);
        $paginated = $query->orderByDesc('id')->paginate($perPage);
        $this->reviewQueueService->attachCreatorIsKasub($paginated->getCollection());

        return response()->json($paginated);
    }

    public function show(Request $request, AsesmenRisiko $asesmen): JsonResponse
    {
        Gate::authorize('view', $asesmen);

        $asesmen->load([
            'seri',
            'periode',
            'unit',
            'versiMetode',
            'pembuat',
            'versiSebelumnya',
            'review.reviewer.pegawai',
            'risiko.penilaianRisiko.matriks.kemungkinan',
            'risiko.penilaianRisiko.matriks.dampak',
            'risiko.penilaianRisiko.matriks.tingkatRisiko',
            'risiko.usulanKeputusan.pengusul.pegawai',
            'risiko.keputusanRisiko.pemutus.pegawai',
        ])->loadCount(['risiko', 'rencanaPenanganan']);

        $this->reviewQueueService->attachCreatorIsKasub([$asesmen]);

        return response()->json([
            'data' => $asesmen,
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize('create', AsesmenRisiko::class);

        if ($request->filled('nama_asesmen')) {
            $request->merge([
                'nama_asesmen' => preg_replace('/\s+/', ' ', trim((string) $request->input('nama_asesmen'))),
            ]);
        }

        $validated = $request->validate([
            'seri_asesmen_id' => ['required_without:nama_asesmen', 'nullable', 'integer', 'exists:seri_asesmen,id'],
            'nama_asesmen' => ['required_without:seri_asesmen_id', 'nullable', 'string', 'min:3', 'max:255'],
            'periode_id' => ['required', 'integer', 'exists:periode_penilaian,id'],
            'versi_metode_id' => ['required', 'integer', 'exists:versi_metode_risiko,id'],
            'unit_id' => ['required', 'integer', 'exists:unit_organisasi,id'],
            'tujuan' => ['required', 'string'],
            'ruang_lingkup' => ['required', 'string'],
        ]);

        $accessibleUnitIds = $this->unitAccessService->getAccessibleUnitIds($request->user());
        if ($accessibleUnitIds !== null && ! in_array((int) $validated['unit_id'], $accessibleUnitIds, true)) {
            return response()->json([
                'message' => 'Unit berada di luar cakupan akses penempatan Anda.',
            ], 403);
        }

        $periode = PeriodePenilaian::findOrFail($validated['periode_id']);
        if ($periode->status !== 'AKTIF') {
            return response()->json([
                'message' => 'Periode penilaian harus dalam status AKTIF untuk membuat asesmen risiko baru.',
            ], 422);
        }

        // Periode harus dimiliki oleh unit asesmen itu sendiri atau unit ancestor-nya (mis. Satker)
        $validUnitIdsForPeriode = $this->unitAccessService->getAncestorUnitIds((int) $validated['unit_id'], true);
        if (! in_array((int) $periode->unit_id, $validUnitIdsForPeriode, true)) {
            return response()->json([
                'message' => 'Periode penilaian yang dipilih tidak berlaku untuk unit kerja Anda.',
            ], 422);
        }

        $metode = VersiMetodeRisiko::findOrFail($validated['versi_metode_id']);
        if (! $metode->dibekukan) {
            return response()->json([
                'message' => 'Versi metode risiko harus dalam status dibekukan untuk digunakan dalam asesmen.',
            ], 422);
        }

        $actorId = (int) $request->user()->id;

        if (! empty($validated['seri_asesmen_id'])) {
            $seriUsed = AsesmenRisiko::query()
                ->where('seri_asesmen_id', (int) $validated['seri_asesmen_id'])
                ->where('nomor_versi', 1)
                ->exists();

            if ($seriUsed) {
                return response()->json([
                    'message' => 'Nama/seri asesmen ini sudah digunakan pada pengajuan asesmen lain.',
                    'errors' => [
                        'seri_asesmen_id' => ['Seri asesmen sudah digunakan. Silakan buat pengajuan baru.'],
                    ],
                ], 422);
            }
        }

        $created = DB::transaction(function () use ($validated, $actorId) {
            $seriId = ! empty($validated['seri_asesmen_id'])
                ? (int) $validated['seri_asesmen_id']
                : null;

            $targetNama = $seriId !== null
                ? trim((string) SeriAsesmen::query()->lockForUpdate()->findOrFail($seriId)->nama)
                : (string) $validated['nama_asesmen'];

            $normalizedKey = mb_strtolower(preg_replace('/\s+/', ' ', $targetNama) ?? $targetNama);

            // Kunci & cek anti-duplikat Opsi B: (dibuat_oleh + unit_id + periode_id + nama asesmen)
            $duplicateExists = AsesmenRisiko::query()
                ->where('dibuat_oleh', $actorId)
                ->where('unit_id', (int) $validated['unit_id'])
                ->where('periode_id', (int) $validated['periode_id'])
                ->whereHas('seri', fn ($q) => $q->whereRaw('LOWER(TRIM(nama)) = ?', [$normalizedKey]))
                ->lockForUpdate()
                ->exists();

            if ($duplicateExists) {
                throw \Illuminate\Validation\ValidationException::withMessages([
                    'nama_asesmen' => [
                        'Nama asesmen tersebut sudah Anda ajukan pada unit dan periode penilaian ini. Gunakan nama yang berbeda atau lanjutkan draf yang sudah ada.',
                    ],
                ]);
            }

            if ($seriId === null) {
                $seri = SeriAsesmen::create([
                    'nama' => $targetNama,
                ]);
                $seriId = (int) $seri->id;

                $this->auditService->record(
                    'CREATE_SERI_ASESMEN',
                    'seri_asesmen',
                    $seriId,
                    null,
                    ['nama' => $seri->nama],
                    'Seri asesmen dibuat otomatis saat pengajuan draf asesmen.'
                );
            }

            $asesmen = AsesmenRisiko::create([
                'seri_asesmen_id' => $seriId,
                'versi_sebelumnya_id' => null,
                'periode_id' => $validated['periode_id'],
                'unit_id' => $validated['unit_id'],
                'versi_metode_id' => $validated['versi_metode_id'],
                'dibuat_oleh' => $actorId,
                'tujuan' => $validated['tujuan'],
                'ruang_lingkup' => $validated['ruang_lingkup'],
                'status' => 'DRAFT',
                'nomor_versi' => 1,
                'dibuat_pada' => now(),
            ]);

            $this->auditService->record(
                'CREATE_ASESMEN_RISIKO',
                'asesmen_risiko',
                (int) $asesmen->id,
                null,
                [
                    'seri_asesmen_id' => $asesmen->seri_asesmen_id,
                    'periode_id' => $asesmen->periode_id,
                    'unit_id' => $asesmen->unit_id,
                    'versi_metode_id' => $asesmen->versi_metode_id,
                    'nomor_versi' => $asesmen->nomor_versi,
                    'status' => $asesmen->status,
                ],
                'Draft asesmen risiko dibuat.'
            );

            return $asesmen;
        });

        return response()->json([
            'message' => 'Draft asesmen risiko berhasil dibuat.',
            'data' => $created->load(['seri', 'periode', 'unit', 'versiMetode', 'pembuat']),
        ], 201);
    }

    public function update(Request $request, AsesmenRisiko $asesmen): JsonResponse
    {
        Gate::authorize('update', $asesmen);

        if (! in_array($asesmen->status, ['DRAFT', 'DIKEMBALIKAN'], true)) {
            return response()->json([
                'message' => 'Asesmen hanya dapat diubah saat berstatus DRAFT atau DIKEMBALIKAN.',
            ], 409);
        }

        $validated = $request->validate([
            'tujuan' => ['sometimes', 'required', 'string'],
            'ruang_lingkup' => ['sometimes', 'required', 'string'],
        ]);

        $oldData = [
            'tujuan' => $asesmen->tujuan,
            'ruang_lingkup' => $asesmen->ruang_lingkup,
        ];

        DB::transaction(function () use ($asesmen, $validated, $oldData) {
            $asesmen->update($validated);

            $this->auditService->record(
                'UPDATE_ASESMEN_RISIKO',
                'asesmen_risiko',
                (int) $asesmen->id,
                $oldData,
                [
                    'tujuan' => $asesmen->tujuan,
                    'ruang_lingkup' => $asesmen->ruang_lingkup,
                ],
                'Data asesmen risiko diperbarui.'
            );
        });

        return response()->json([
            'message' => 'Data asesmen risiko berhasil diperbarui.',
            'data' => $asesmen->fresh(['seri', 'periode', 'unit', 'versiMetode', 'pembuat']),
        ]);
    }

    public function revise(Request $request, AsesmenRisiko $asesmen): JsonResponse
    {
        Gate::authorize('revise', $asesmen);

        if ($asesmen->status !== 'DISAHKAN') {
            return response()->json([
                'message' => 'Revisi asesmen hanya dapat dilakukan pada asesmen yang sudah berstatus DISAHKAN.',
            ], 409);
        }

        $asesmen->loadMissing('periode');
        if (! $asesmen->periode || $asesmen->periode->status !== 'AKTIF') {
            return response()->json([
                'message' => 'Penilaian berkala hanya dapat dilakukan pada periode penilaian yang sama selama periode tersebut masih berstatus AKTIF.',
            ], 409);
        }

        if ($request->filled('periode_id') && (int) $request->input('periode_id') !== (int) $asesmen->periode_id) {
            return response()->json([
                'message' => 'Penilaian berkala hanya dapat dilakukan pada periode penilaian yang sama.',
            ], 422);
        }

        // Cegah cabang revisi: cek apakah asesmen ini sudah punya turunan
        $hasDerivedVersion = AsesmenRisiko::query()
            ->where('versi_sebelumnya_id', $asesmen->id)
            ->exists();

        if ($hasDerivedVersion) {
            return response()->json([
                'message' => 'Asesmen ini sudah memiliki versi turunan revisi. Tidak dapat membuat cabang revisi baru.',
            ], 409);
        }

        $validated = $request->validate([
            'tujuan' => ['nullable', 'string'],
            'ruang_lingkup' => ['nullable', 'string'],
        ]);

        $newVersion = DB::transaction(function () use ($asesmen, $validated, $request) {
            $revisi = AsesmenRisiko::create([
                'seri_asesmen_id' => $asesmen->seri_asesmen_id,
                'versi_sebelumnya_id' => $asesmen->id,
                'periode_id' => $asesmen->periode_id,
                'unit_id' => $asesmen->unit_id,
                'versi_metode_id' => $asesmen->versi_metode_id,
                'dibuat_oleh' => $request->user()->id,
                'tujuan' => $validated['tujuan'] ?? $asesmen->tujuan,
                'ruang_lingkup' => $validated['ruang_lingkup'] ?? $asesmen->ruang_lingkup,
                'status' => 'DRAFT',
                'nomor_versi' => (int) $asesmen->nomor_versi + 1,
                'dibuat_pada' => now(),
            ]);

            $this->auditService->record(
                'REVISE_ASESMEN_RISIKO',
                'asesmen_risiko',
                (int) $revisi->id,
                ['versi_sebelumnya_id' => $asesmen->id, 'nomor_versi_lama' => $asesmen->nomor_versi],
                ['versi_baru_id' => $revisi->id, 'nomor_versi_baru' => $revisi->nomor_versi],
                "Revisi baru dibuat untuk asesmen versi {$asesmen->nomor_versi}."
            );

            return $revisi;
        });

        return response()->json([
            'message' => 'Versi revisi asesmen berhasil dibuat.',
            'data' => $newVersion->load(['seri', 'periode', 'unit', 'versiMetode', 'pembuat', 'versiSebelumnya']),
        ], 201);
    }

    private function isActiveRoleStaff(User $user): bool
    {
        try {
            return $this->roleScopeService->getActiveRoleCode($user) === 'STAFF';
        } catch (LogicException) {
            return false;
        }
    }
}
