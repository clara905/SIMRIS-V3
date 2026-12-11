<?php

namespace App\Http\Controllers;

use App\Models\Dokumen;
use App\Models\Sop;
use App\Models\SopVersi;
use App\Services\AuditService;
use App\Services\RoleScopeService;
use App\Services\UnitAccessService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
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

        return response()->json($query->orderBy('kode')->paginate($perPage));
    }

    public function show(Request $request, Sop $sop): JsonResponse
    {
        $this->ensureReadableUnitAccess($request, (int) $sop->unit_pemilik_id);

        return response()->json([
            'data' => $sop->load(['unit', 'versi.dokumen', 'versi.controls']),
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $this->ensureKasub($request);

        $validated = $request->validate([
            'unit_pemilik_id' => ['required', 'integer', 'exists:unit_organisasi,id'],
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

        $sop = DB::transaction(function () use ($validated) {
            $created = Sop::create([
                'unit_pemilik_id' => $validated['unit_pemilik_id'],
                'kode' => $validated['kode'],
                'judul' => $validated['judul'],
                'deskripsi' => filled($validated['deskripsi'] ?? null) ? $validated['deskripsi'] : '-',
                'aktif' => $validated['aktif'] ?? true,
            ]);

            $this->auditService->record('CREATE_SOP', 'sop', (int) $created->id, null, $validated);

            return $created;
        });

        return response()->json(['message' => 'SOP berhasil dibuat.', 'data' => $sop->load('unit')], 201);
    }

    public function update(Request $request, Sop $sop): JsonResponse
    {
        $this->ensureKasub($request);
        $this->ensureUnitAccess($request, (int) $sop->unit_pemilik_id);

        $validated = $request->validate([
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

        DB::transaction(function () use ($sop, $validated, $oldData) {
            $sop->update($validated);
            $this->auditService->record('UPDATE_SOP', 'sop', (int) $sop->id, $oldData, $validated);
        });

        return response()->json(['message' => 'SOP berhasil diperbarui.', 'data' => $sop->fresh(['unit', 'versi'])]);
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

        $versi = DB::transaction(function () use ($validated, $request) {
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

            return $created;
        });

        return response()->json(['message' => 'Versi SOP berhasil dibuat.', 'data' => $versi->load(['sop', 'dokumen'])], 201);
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
}
