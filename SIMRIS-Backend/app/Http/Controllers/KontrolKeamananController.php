<?php

namespace App\Http\Controllers;

use App\Models\KontrolKeamanan;
use App\Services\AuditService;
use App\Services\RoleScopeService;
use App\Services\UnitAccessService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class KontrolKeamananController extends Controller
{
    public function __construct(
        private readonly UnitAccessService $unitAccessService,
        private readonly RoleScopeService $roleScopeService,
        private readonly AuditService $auditService,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $readableUnitIds = $this->unitAccessService->getGovernanceReadableUnitIds($request->user());

        $query = KontrolKeamanan::query()->with(['standar', 'unit']);

        if ($readableUnitIds !== null) {
            $query->whereIn('unit_pemilik_id', $readableUnitIds);
        }

        if ($request->filled('standar_kontrol_id')) {
            $query->where('standar_kontrol_id', (int) $request->query('standar_kontrol_id'));
        }

        if ($request->has('aktif')) {
            $query->where('aktif', filter_var($request->query('aktif'), FILTER_VALIDATE_BOOLEAN));
        }

        if ($request->filled('q')) {
            $q = $request->query('q');
            $query->where(function ($sub) use ($q) {
                $sub->where('kode', 'like', "%{$q}%")
                    ->orWhere('nama', 'like', "%{$q}%")
                    ->orWhere('deskripsi', 'like', "%{$q}%");
            });
        }

        $perPage = min((int) $request->query('per_page', 25), 100);

        return response()->json($query->orderBy('kode')->paginate($perPage));
    }

    public function show(Request $request, KontrolKeamanan $kontrolKeamanan): JsonResponse
    {
        $readableUnitIds = $this->unitAccessService->getGovernanceReadableUnitIds($request->user());

        if ($readableUnitIds !== null && ! in_array((int) $kontrolKeamanan->unit_pemilik_id, $readableUnitIds, true)) {
            return response()->json(['message' => 'Anda tidak memiliki akses ke kontrol keamanan ini.'], 403);
        }

        return response()->json(['data' => $kontrolKeamanan->load(['standar', 'unit'])]);
    }

    public function store(Request $request): JsonResponse
    {
        $this->ensureKasub($request);

        $validated = $request->validate([
            'standar_kontrol_id' => ['required', 'integer', 'exists:standar_kontrol,id'],
            'unit_pemilik_id' => ['required', 'integer', 'exists:unit_organisasi,id'],
            'parent_id' => ['nullable', 'integer', 'exists:kontrol_keamanan,id'],
            'kode' => [
                'required',
                'string',
                'max:50',
                Rule::unique('kontrol_keamanan', 'kode')->where(
                    fn ($q) => $q->where('standar_kontrol_id', (int) $request->input('standar_kontrol_id'))
                ),
            ],
            'nama' => ['required', 'string', 'max:255'],
            'jenis' => ['required', 'string', 'max:100'],
            'deskripsi' => ['nullable', 'string'],
            'aktif' => ['nullable', 'boolean'],
        ]);

        $this->ensureUnitInScope($request, (int) $validated['unit_pemilik_id']);

        $item = DB::transaction(function () use ($validated, $request) {
            $created = KontrolKeamanan::create([
                'standar_kontrol_id' => $validated['standar_kontrol_id'],
                'unit_pemilik_id' => $validated['unit_pemilik_id'],
                'parent_id' => $validated['parent_id'] ?? null,
                'kode' => $validated['kode'],
                'nama' => $validated['nama'],
                'jenis' => $validated['jenis'],
                'deskripsi' => filled($validated['deskripsi'] ?? null) ? $validated['deskripsi'] : '-',
                'aktif' => $validated['aktif'] ?? true,
                'dibuat_oleh' => $request->user()->id,
                'dibuat_pada' => now(),
                'diperbarui_pada' => now(),
            ]);

            $this->auditService->record('CREATE_KONTROL_KEAMANAN', 'kontrol_keamanan', (int) $created->id, null, $validated);

            return $created;
        });

        return response()->json(['message' => 'Kontrol keamanan berhasil dibuat.', 'data' => $item->load(['standar', 'unit'])], 201);
    }

    public function update(Request $request, KontrolKeamanan $kontrolKeamanan): JsonResponse
    {
        $this->ensureKasub($request);
        $this->ensureUnitInScope($request, (int) $kontrolKeamanan->unit_pemilik_id);

        $standarId = (int) ($request->input('standar_kontrol_id') ?? $kontrolKeamanan->standar_kontrol_id);
        $validated = $request->validate([
            'standar_kontrol_id' => ['sometimes', 'required', 'integer', 'exists:standar_kontrol,id'],
            'parent_id' => ['sometimes', 'nullable', 'integer', 'exists:kontrol_keamanan,id'],
            'kode' => [
                'sometimes',
                'required',
                'string',
                'max:50',
                Rule::unique('kontrol_keamanan', 'kode')
                    ->where(fn ($q) => $q->where('standar_kontrol_id', $standarId))
                    ->ignore($kontrolKeamanan->id),
            ],
            'nama' => ['sometimes', 'required', 'string', 'max:255'],
            'jenis' => ['sometimes', 'required', 'string', 'max:100'],
            'deskripsi' => ['nullable', 'string'],
            'aktif' => ['nullable', 'boolean'],
        ]);

        if (array_key_exists('deskripsi', $validated) && ! filled($validated['deskripsi'])) {
            $validated['deskripsi'] = '-';
        }

        if (array_key_exists('parent_id', $validated) && $validated['parent_id'] !== null) {
            if ($validated['parent_id'] === $kontrolKeamanan->id) {
                throw ValidationException::withMessages(['parent_id' => 'Kontrol tidak boleh menjadi induk untuk dirinya sendiri.']);
            }
            // Circular check
            $ancestorId = $validated['parent_id'];
            while ($ancestorId !== null) {
                if ($ancestorId === $kontrolKeamanan->id) {
                    throw ValidationException::withMessages(['parent_id' => 'Struktur hierarki kontrol membentuk siklus melingkar.']);
                }
                $ancestor = KontrolKeamanan::find($ancestorId);
                $ancestorId = $ancestor?->parent_id;
            }
        }

        $oldData = $kontrolKeamanan->toArray();

        DB::transaction(function () use ($kontrolKeamanan, $validated, $oldData) {
            $kontrolKeamanan->update(array_merge($validated, ['diperbarui_pada' => now()]));
            $this->auditService->record('UPDATE_KONTROL_KEAMANAN', 'kontrol_keamanan', (int) $kontrolKeamanan->id, $oldData, $validated);
        });

        return response()->json(['message' => 'Kontrol keamanan berhasil diperbarui.', 'data' => $kontrolKeamanan->fresh(['standar', 'unit'])]);
    }

    private function ensureKasub(Request $request): void
    {
        $role = $this->roleScopeService->getActiveRoleCode($request->user());
        if ($role !== 'KASUB') {
            abort(response()->json(['message' => 'Hanya role KASUB yang memiliki wewenang mengelola kontrol keamanan unit.'], 403));
        }
    }

    private function ensureUnitInScope(Request $request, int $unitId): void
    {
        $accessibleUnitIds = $this->unitAccessService->getAccessibleUnitIds($request->user());
        if ($accessibleUnitIds !== null && ! in_array($unitId, $accessibleUnitIds, true)) {
            abort(response()->json(['message' => 'Unit berada di luar cakupan wewenang Anda.'], 403));
        }
    }
}
