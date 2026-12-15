<?php

namespace App\Http\Controllers;

use App\Models\Dokumen;
use App\Models\KontrolKeamanan;
use App\Models\Sop;
use App\Models\SopVersi;
use App\Models\StandarKontrol;
use App\Services\AuditService;
use App\Services\RoleScopeService;
use App\Services\UnitAccessService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class SopController extends Controller
{
    public function __construct(
        private readonly UnitAccessService $unitAccessService,
        private readonly RoleScopeService $roleScopeService,
        private readonly AuditService $auditService,
    ) {}

    // --- SOP (Header) ---
    public function index(Request $request): JsonResponse
    {
        $readableUnitIds = $this->unitAccessService->getGovernanceReadableUnitIds($request->user());

        $query = Sop::query()->with(['unit', 'versi.controls']);

        if ($readableUnitIds !== null) {
            $query->whereIn('unit_pemilik_id', $readableUnitIds);
        }

        if ($request->has('aktif')) {
            $query->where('aktif', filter_var($request->query('aktif'), FILTER_VALIDATE_BOOLEAN));
        }

        if ($request->filled('q')) {
            $q = $request->query('q');
            $query->where(function ($sub) use ($q) {
                $sub->where('kode', 'like', "%{$q}%")
                    ->orWhere('judul', 'like', "%{$q}%")
                    ->orWhere('deskripsi', 'like', "%{$q}%");
            });
        }

        $perPage = min((int) $request->query('per_page', 25), 100);
        $paginated = $query->orderBy('kode')->paginate($perPage);
        $this->attachLinkedControls($paginated->getCollection());

        return response()->json($paginated);
    }

    public function show(Request $request, Sop $sop): JsonResponse
    {
        $this->ensureReadableUnitAccess($request, (int) $sop->unit_pemilik_id);
        $sop->load(['unit', 'versi.dokumen', 'versi.controls']);
        $this->attachLinkedControls(collect([$sop]));

        return response()->json([
            'data' => $sop,
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $this->ensureKasub($request);

        $validated = $request->validate([
            'unit_pemilik_id' => ['required', 'integer', 'exists:unit_organisasi,id'],
            'standar_kontrol_id' => ['nullable', 'integer', 'exists:standar_kontrol,id'],
            'jenis' => ['nullable', 'string', 'max:100'],
            'sync_kontrol' => ['nullable', 'boolean'],
            'kode' => [
                'required',
                'string',
                'max:50',
                Rule::unique('sop', 'kode')->where(
                    fn ($q) => $q->where('unit_pemilik_id', (int) $request->input('unit_pemilik_id'))
                ),
            ],
            'judul' => ['required', 'string', 'max:255'],
            'deskripsi' => ['nullable', 'string'],
            'aktif' => ['nullable', 'boolean'],
        ]);

        $this->ensureUnitAccess($request, (int) $validated['unit_pemilik_id']);

        $sop = DB::transaction(function () use ($validated, $request) {
            $created = Sop::create([
                'unit_pemilik_id' => $validated['unit_pemilik_id'],
                'kode' => $validated['kode'],
                'judul' => $validated['judul'],
                'deskripsi' => filled($validated['deskripsi'] ?? null) ? $validated['deskripsi'] : '-',
                'aktif' => $validated['aktif'] ?? true,
            ]);

            $this->auditService->record('CREATE_SOP', 'sop', (int) $created->id, null, $validated);

            $standarId = $validated['standar_kontrol_id'] ?? null;
            if ($standarId !== null || ! empty($validated['sync_kontrol'])) {
                $this->syncLinkedControl(
                    $created,
                    (int) $request->user()->id,
                    $standarId ? (int) $standarId : null,
                    $validated['jenis'] ?? 'PREVENTIF',
                );
            }

            return $created;
        });

        $sop->load(['unit', 'versi.controls']);
        $this->attachLinkedControls(collect([$sop]));

        return response()->json(['message' => 'SOP Kontrol Keamanan berhasil dibuat.', 'data' => $sop], 201);
    }

    public function update(Request $request, Sop $sop): JsonResponse
    {
        $this->ensureKasub($request);
        $this->ensureUnitAccess($request, (int) $sop->unit_pemilik_id);

        $validated = $request->validate([
            'standar_kontrol_id' => ['nullable', 'integer', 'exists:standar_kontrol,id'],
            'jenis' => ['nullable', 'string', 'max:100'],
            'sync_kontrol' => ['nullable', 'boolean'],
            'kode' => [
                'sometimes',
                'required',
                'string',
                'max:50',
                Rule::unique('sop', 'kode')
                    ->where(fn ($q) => $q->where('unit_pemilik_id', (int) $sop->unit_pemilik_id))
                    ->ignore($sop->id),
            ],
            'judul' => ['sometimes', 'required', 'string', 'max:255'],
            'deskripsi' => ['nullable', 'string'],
            'aktif' => ['nullable', 'boolean'],
        ]);

        if (array_key_exists('deskripsi', $validated) && ! filled($validated['deskripsi'])) {
            $validated['deskripsi'] = '-';
        }

        $oldData = $sop->toArray();
        $oldKode = $sop->kode;

        DB::transaction(function () use ($sop, $validated, $oldData, $oldKode, $request) {
            $sopPayload = collect($validated)->except(['standar_kontrol_id', 'jenis', 'sync_kontrol'])->all();
            $sop->update($sopPayload);
            $this->auditService->record('UPDATE_SOP', 'sop', (int) $sop->id, $oldData, $sopPayload);

            $standarId = $validated['standar_kontrol_id'] ?? null;
            if ($standarId !== null || ! empty($validated['sync_kontrol']) || isset($validated['jenis'])) {
                $this->syncLinkedControl(
                    $sop->fresh(),
                    (int) $request->user()->id,
                    $standarId ? (int) $standarId : null,
                    $validated['jenis'] ?? null,
                    $oldKode
                );
            }
        });

        $updatedSop = $sop->fresh(['unit', 'versi.controls']);
        $this->attachLinkedControls(collect([$updatedSop]));

        return response()->json(['message' => 'SOP Kontrol Keamanan berhasil diperbarui.', 'data' => $updatedSop]);
    }

    public function destroy(Request $request, Sop $sop): JsonResponse
    {
        $this->ensureKasub($request);
        $this->ensureUnitAccess($request, (int) $sop->unit_pemilik_id);

        return DB::transaction(function () use ($sop) {
            $lockedSop = Sop::query()->lockForUpdate()->findOrFail($sop->id);
            $versiIds = $lockedSop->versi()->pluck('id')->all();
            $kontrol = $this->findPairedControl($lockedSop);

            if ($versiIds !== []) {
                $usedInRisikoSop = DB::table('risiko_sop')->whereIn('sop_versi_id', $versiIds)->exists();
                $usedInPenangananSop = DB::table('penanganan_sop')->whereIn('sop_versi_id', $versiIds)->exists();

                if ($usedInRisikoSop || $usedInPenangananSop) {
                    return response()->json([
                        'message' => 'SOP Kontrol Keamanan ini tidak dapat dihapus karena versinya sudah digunakan pada risiko atau rencana penanganan.',
                    ], 409);
                }
            }

            if ($kontrol) {
                $usedInRisikoKontrol = DB::table('risiko_kontrol')->where('kontrol_id', $kontrol->id)->exists();
                $hasChildControls = KontrolKeamanan::query()->where('parent_id', $kontrol->id)->exists();

                if ($usedInRisikoKontrol || $hasChildControls) {
                    return response()->json([
                        'message' => 'SOP Kontrol Keamanan ini tidak dapat dihapus karena sudah dipetakan pada risiko asesmen atau memiliki sub-kontrol.',
                    ], 409);
                }
            }

            $oldSnapshot = [
                'id' => $lockedSop->id,
                'kode' => $lockedSop->kode,
                'judul' => $lockedSop->judul,
                'versi_ids' => $versiIds,
                'kontrol_id' => $kontrol?->id,
            ];

            if ($versiIds !== []) {
                DB::table('sop_kontrol')->whereIn('sop_versi_id', $versiIds)->delete();
                DB::table('sop_review')->whereIn('sop_versi_id', $versiIds)->delete();
                SopVersi::query()->whereIn('id', $versiIds)->delete();
            }

            if ($kontrol) {
                $linkedElsewhere = DB::table('sop_kontrol')->where('kontrol_id', $kontrol->id)->exists();
                if (! $linkedElsewhere) {
                    $kontrol->delete();
                }
            }

            $lockedSop->delete();

            $this->auditService->record(
                'DELETE_SOP',
                'sop',
                (int) $oldSnapshot['id'],
                $oldSnapshot,
                null,
                'SOP Kontrol Keamanan dihapus.'
            );

            return response()->json([
                'message' => 'SOP Kontrol Keamanan berhasil dihapus.',
            ]);
        });
    }

    // --- SOP Versi ---
    public function versiIndex(Request $request): JsonResponse
    {
        $query = SopVersi::query()->with(['sop.unit', 'dokumen', 'controls']);

        if ($request->filled('sop_id')) {
            $query->where('sop_id', (int) $request->query('sop_id'));
        }

        if ($request->filled('status')) {
            $query->where('status', $request->query('status'));
        }

        $readableUnitIds = $this->unitAccessService->getGovernanceReadableUnitIds($request->user());
        if ($readableUnitIds !== null) {
            $query->whereHas('sop', fn ($s) => $s->whereIn('unit_pemilik_id', $readableUnitIds));
        }

        $perPage = min((int) $request->query('per_page', 25), 100);

        return response()->json($query->orderByDesc('id')->paginate($perPage));
    }

    public function versiStore(Request $request): JsonResponse
    {
        $this->ensureKasub($request);

        $validated = $request->validate([
            'sop_id' => ['required', 'integer', 'exists:sop,id'],
            'dokumen_id' => ['required', 'integer', 'exists:dokumen,id'],
            'nomor_versi' => [
                'required',
                'string',
                'max:50',
                Rule::unique('sop_versi', 'nomor_versi')->where(
                    fn ($q) => $q->where('sop_id', (int) $request->input('sop_id'))
                ),
            ],
            'tanggal_berlaku' => ['required', 'date'],
            'status' => ['nullable', 'string', Rule::in(['DRAFT', 'AKTIF', 'DIARSIPKAN'])],
        ]);

        $sop = Sop::findOrFail($validated['sop_id']);
        $this->ensureUnitAccess($request, (int) $sop->unit_pemilik_id);

        $dokumen = Dokumen::findOrFail($validated['dokumen_id']);
        if ((int) $dokumen->unit_pemilik_id !== (int) $sop->unit_pemilik_id) {
            return response()->json([
                'message' => 'Dokumen lampiran harus berasal dari unit pemilik SOP yang sama.',
            ], 422);
        }

        $versi = DB::transaction(function () use ($validated, $request, $sop) {
            $created = SopVersi::create([
                'sop_id' => $validated['sop_id'],
                'dokumen_id' => $validated['dokumen_id'],
                'dibuat_oleh' => $request->user()->id,
                'nomor_versi' => $validated['nomor_versi'],
                'tanggal_berlaku' => $validated['tanggal_berlaku'],
                'status' => $validated['status'] ?? 'DRAFT',
                'dibuat_pada' => now(),
            ]);

            $this->auditService->record('CREATE_SOP_VERSI', 'sop_versi', (int) $created->id, null, $validated);

            $kontrol = $this->findPairedControl($sop);
            if (! $kontrol && $request->boolean('sync_kontrol')) {
                $standarId = $request->filled('standar_kontrol_id')
                    ? (int) $request->input('standar_kontrol_id')
                    : null;
                $kontrol = $this->syncLinkedControl(
                    $sop,
                    (int) $request->user()->id,
                    $standarId,
                    $request->input('jenis') ?: 'PREVENTIF'
                );
            }

            if ($kontrol) {
                $created->controls()->syncWithoutDetaching([$kontrol->id]);
            }

            return $created;
        });

        return response()->json(['message' => 'Versi SOP berhasil dibuat.', 'data' => $versi->load(['sop', 'dokumen', 'controls'])], 201);
    }

    public function versiUpdateStatus(Request $request, SopVersi $versi): JsonResponse
    {
        $this->ensureKasub($request);
        $this->ensureUnitAccess($request, (int) $versi->sop->unit_pemilik_id);

        $validated = $request->validate([
            'status' => ['required', 'string', Rule::in(['DRAFT', 'AKTIF', 'DIARSIPKAN'])],
        ]);

        $newStatus = $validated['status'];
        $currentStatus = $versi->status;

        $validTransitions = [
            'DRAFT' => ['AKTIF'],
            'AKTIF' => ['DIARSIPKAN'],
            'DIARSIPKAN' => [],
        ];

        if (! in_array($newStatus, $validTransitions[$currentStatus] ?? [], true)) {
            return response()->json([
                'message' => "Transisi status versi SOP dari {$currentStatus} ke {$newStatus} tidak diizinkan.",
            ], 422);
        }

        DB::transaction(function () use ($versi, $newStatus, $currentStatus) {
            $versi->update(['status' => $newStatus]);
            $this->auditService->record('UPDATE_STATUS_SOP_VERSI', 'sop_versi', (int) $versi->id, ['status' => $currentStatus], ['status' => $newStatus]);
        });

        return response()->json(['message' => 'Status versi SOP berhasil diperbarui.', 'data' => $versi->fresh(['sop', 'dokumen'])]);
    }

    public function versiDestroy(Request $request, SopVersi $versi): JsonResponse
    {
        $this->ensureKasub($request);
        $this->ensureUnitAccess($request, (int) $versi->sop->unit_pemilik_id);

        return DB::transaction(function () use ($versi) {
            $lockedVersi = SopVersi::query()->lockForUpdate()->findOrFail($versi->id);

            $usedInRisikoSop = DB::table('risiko_sop')->where('sop_versi_id', $lockedVersi->id)->exists();
            $usedInPenangananSop = DB::table('penanganan_sop')->where('sop_versi_id', $lockedVersi->id)->exists();

            if ($usedInRisikoSop || $usedInPenangananSop) {
                return response()->json([
                    'message' => 'Versi SOP Kontrol Keamanan ini sudah tertaut pada risiko atau rencana penanganan sehingga tidak dapat dihapus.',
                ], 409);
            }

            $oldSnapshot = [
                'id' => $lockedVersi->id,
                'sop_id' => $lockedVersi->sop_id,
                'nomor_versi' => $lockedVersi->nomor_versi,
                'status' => $lockedVersi->status,
            ];

            DB::table('sop_kontrol')->where('sop_versi_id', $lockedVersi->id)->delete();
            DB::table('sop_review')->where('sop_versi_id', $lockedVersi->id)->delete();
            $lockedVersi->delete();

            $this->auditService->record(
                'DELETE_SOP_VERSI',
                'sop_versi',
                (int) $oldSnapshot['id'],
                $oldSnapshot,
                null,
                'Versi SOP Kontrol Keamanan dihapus.'
            );

            return response()->json([
                'message' => 'Versi SOP Kontrol Keamanan berhasil dihapus.',
            ]);
        });
    }

    private function ensureKasub(Request $request): void
    {
        $role = $this->roleScopeService->getActiveRoleCode($request->user());
        if ($role !== 'KASUB') {
            abort(response()->json(['message' => 'Hanya role KASUB yang memiliki wewenang mengelola SOP unit.'], 403));
        }
    }

    private function ensureReadableUnitAccess(Request $request, int $unitId): void
    {
        $readableUnitIds = $this->unitAccessService->getGovernanceReadableUnitIds($request->user());
        if ($readableUnitIds !== null && ! in_array($unitId, $readableUnitIds, true)) {
            abort(response()->json(['message' => 'Unit berada di luar cakupan wewenang Anda.'], 403));
        }
    }

    private function ensureUnitAccess(Request $request, int $unitId): void
    {
        $accessibleUnitIds = $this->unitAccessService->getAccessibleUnitIds($request->user());
        if ($accessibleUnitIds !== null && ! in_array($unitId, $accessibleUnitIds, true)) {
            abort(response()->json(['message' => 'Unit berada di luar cakupan wewenang Anda.'], 403));
        }
    }

    /**
     * @param  Collection<int, Sop>  $sops
     */
    private function attachLinkedControls(Collection $sops): void
    {
        if ($sops->isEmpty()) {
            return;
        }

        $unitIds = $sops->pluck('unit_pemilik_id')->filter()->unique()->values()->all();
        $controls = $unitIds === []
            ? collect()
            : KontrolKeamanan::query()
                ->with('standar')
                ->whereIn('unit_pemilik_id', $unitIds)
                ->get();

        foreach ($sops as $sop) {
            $linked = null;
            foreach ($sop->versi ?? [] as $v) {
                $firstCtrl = $v->controls?->first();
                if ($firstCtrl) {
                    $linked = $controls->firstWhere('id', $firstCtrl->id) ?? $firstCtrl->loadMissing('standar');
                    break;
                }
            }

            if (! $linked) {
                $linked = $controls->first(
                    fn (KontrolKeamanan $c) => (int) $c->unit_pemilik_id === (int) $sop->unit_pemilik_id
                        && strcasecmp($c->kode, (string) $sop->kode) === 0
                );
            }

            $sop->setAttribute('kontrol', $linked);
        }
    }

    private function findPairedControl(Sop $sop, ?string $oldKode = null): ?KontrolKeamanan
    {
        $sop->loadMissing('versi.controls');
        foreach ($sop->versi as $versi) {
            if ($versi->controls->isNotEmpty()) {
                return $versi->controls->first();
            }
        }

        $codes = array_values(array_filter(array_unique([$oldKode, $sop->kode])));

        return KontrolKeamanan::query()
            ->where('unit_pemilik_id', $sop->unit_pemilik_id)
            ->whereIn('kode', $codes)
            ->first();
    }

    private function syncLinkedControl(
        Sop $sop,
        int $userId,
        ?int $standarKontrolId,
        ?string $jenis = null,
        ?string $oldKode = null,
    ): ?KontrolKeamanan {
        $existing = $this->findPairedControl($sop, $oldKode);
        $resolvedStandarId = $standarKontrolId
            ?? $existing?->standar_kontrol_id
            ?? StandarKontrol::query()->orderBy('id')->value('id');

        if (! $resolvedStandarId) {
            return $existing;
        }

        if ($existing) {
            $existing->update([
                'standar_kontrol_id' => $resolvedStandarId,
                'kode' => $sop->kode,
                'nama' => $sop->judul,
                'jenis' => $jenis ?: $existing->jenis ?: 'PREVENTIF',
                'deskripsi' => $sop->deskripsi,
                'aktif' => $sop->aktif,
                'diperbarui_pada' => now(),
            ]);
            $kontrol = $existing->fresh();
        } else {
            $kontrol = KontrolKeamanan::create([
                'standar_kontrol_id' => $resolvedStandarId,
                'unit_pemilik_id' => $sop->unit_pemilik_id,
                'parent_id' => null,
                'kode' => $sop->kode,
                'nama' => $sop->judul,
                'jenis' => $jenis ?: 'PREVENTIF',
                'deskripsi' => $sop->deskripsi,
                'aktif' => $sop->aktif,
                'dibuat_oleh' => $userId,
                'dibuat_pada' => now(),
                'diperbarui_pada' => now(),
            ]);
        }

        foreach ($sop->versi()->get() as $versi) {
            $versi->controls()->syncWithoutDetaching([$kontrol->id]);
        }

        return $kontrol;
    }
}
