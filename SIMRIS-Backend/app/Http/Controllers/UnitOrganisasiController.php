<?php

namespace App\Http\Controllers;

use App\Http\Resources\UnitOrganisasiResource;
use App\Models\PenempatanPegawai;
use App\Models\UnitOrganisasi;
use App\Services\AuditService;
use App\Services\RoleScopeService;
use App\Services\UnitAccessService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class UnitOrganisasiController extends Controller
{
    public function __construct(
        private readonly UnitAccessService $unitAccessService,
        private readonly RoleScopeService $roleScopeService,
        private readonly AuditService $auditService
    ) {}

    /**
     * Menampilkan daftar unit sesuai cakupan akses pengguna.
     */
    public function index(Request $request)
    {
        Gate::authorize('viewAny', UnitOrganisasi::class);

        $accessibleUnitIds = $this->unitAccessService
            ->getAccessibleUnitIds($request->user());

        $query = UnitOrganisasi::query();

        // NULL berarti akses global SUPER_ADMIN; boleh menyertakan unit nonaktif jika diminta.
        $includeInactive = $accessibleUnitIds === null && $request->boolean('include_inactive', false);
        if (! $includeInactive) {
            $query->where('aktif', true);
        }

        if ($accessibleUnitIds !== null) {
            $query->whereIn('id', $accessibleUnitIds);
        }

        $units = $query
            ->with($this->visibleHierarchyRelations($accessibleUnitIds))
            ->orderBy('kode')
            ->get();

        return UnitOrganisasiResource::collection($units);
    }

    /**
     * Menampilkan detail unit sesuai cakupan akses pengguna.
     */
    public function show(UnitOrganisasi $unit)
    {
        Gate::authorize('view', $unit);

        $accessibleUnitIds = $this->unitAccessService
            ->getAccessibleUnitIds(request()->user());

        $unit->load(
            $this->visibleHierarchyRelations($accessibleUnitIds)
        );

        return new UnitOrganisasiResource($unit);
    }

    /**
     * Membuat unit organisasi baru (SUPER_ADMIN bebas, ADMIN_SATKER hanya sub-unit dalam Satker-nya).
     */
    public function store(Request $request): JsonResponse
    {
        Gate::authorize('create', UnitOrganisasi::class);

        $validated = $request->validate([
            'kode' => ['required', 'string', 'max:100', 'unique:unit_organisasi,kode'],
            'nama' => ['required', 'string', 'max:255'],
            'jenis' => ['required', 'string', Rule::in(['SATKER', 'BIDANG', 'SUBBIDANG'])],
            'parent_id' => ['nullable', 'integer', 'exists:unit_organisasi,id'],
        ]);

        $user = $request->user();
        $isSuperAdmin = $this->unitAccessService->getAccessibleUnitIds($user) === null;

        // Pengecekan otorisasi spesifik jika pembuat adalah ADMIN_SATKER
        if (! $isSuperAdmin) {
            if ($validated['jenis'] === 'SATKER') {
                abort(403, 'ADMIN_SATKER tidak berwenang membuat unit tingkat SATKER.');
            }

            if (empty($validated['parent_id'])) {
                abort(403, 'Pembuatan sub-unit oleh ADMIN_SATKER wajib menyertakan parent_id.');
            }

            $accessibleUnitIds = $this->unitAccessService->getAccessibleUnitIds($user) ?? [];
            if (! in_array((int) $validated['parent_id'], $accessibleUnitIds, true)) {
                abort(403, 'Parent unit yang dipilih berada di luar kewenangan Satker Anda.');
            }
        }

        $this->validateHierarchy($validated['jenis'], $validated['parent_id'] ?? null);

        $unit = DB::transaction(function () use ($validated) {
            $created = UnitOrganisasi::create([
                'kode' => $validated['kode'],
                'nama' => $validated['nama'],
                'jenis' => $validated['jenis'],
                'parent_id' => $validated['parent_id'] ?? null,
                'aktif' => true,
            ]);

            $this->auditService->record(
                'CREATE_UNIT_ORGANISASI',
                'unit_organisasi',
                (int) $created->id,
                null,
                [
                    'kode' => $created->kode,
                    'nama' => $created->nama,
                    'jenis' => $created->jenis,
                    'parent_id' => $created->parent_id,
                ],
                'Unit organisasi dibuat.'
            );

            return $created;
        });

        return (new UnitOrganisasiResource($unit))
            ->response()
            ->setStatusCode(201);
    }

    /**
     * Memperbarui unit organisasi (SUPER_ADMIN bebas, ADMIN_SATKER hanya sub-unit dalam Satker-nya).
     */
    public function update(Request $request, UnitOrganisasi $unit): JsonResponse
    {
        Gate::authorize('update', $unit);

        $validated = $request->validate([
            'kode' => ['sometimes', 'required', 'string', 'max:100', Rule::unique('unit_organisasi', 'kode')->ignore($unit->id)],
            'nama' => ['sometimes', 'required', 'string', 'max:255'],
            'jenis' => ['sometimes', 'required', 'string', Rule::in(['SATKER', 'BIDANG', 'SUBBIDANG'])],
            'parent_id' => ['sometimes', 'nullable', 'integer', 'exists:unit_organisasi,id'],
        ]);

        $user = $request->user();
        $isSuperAdmin = $this->unitAccessService->getAccessibleUnitIds($user) === null;

        $targetJenis = $validated['jenis'] ?? $unit->jenis;
        $targetParentId = array_key_exists('parent_id', $validated) ? $validated['parent_id'] : $unit->parent_id;

        // Validasi batasan ADMIN_SATKER
        if (! $isSuperAdmin) {
            if ($targetJenis === 'SATKER') {
                abort(403, 'ADMIN_SATKER tidak berwenang mengubah jenis unit menjadi SATKER.');
            }

            if ($targetParentId !== null) {
                $accessibleUnitIds = $this->unitAccessService->getAccessibleUnitIds($user) ?? [];
                if (! in_array((int) $targetParentId, $accessibleUnitIds, true)) {
                    abort(403, 'Parent unit yang dipilih berada di luar kewenangan Satker Anda.');
                }
            } else {
                abort(403, 'Sub-unit wajib memiliki parent_id di dalam Satker.');
            }
        }

        // Cegah perubahan jenis jika unit sudah memiliki sub-unit aktif
        if (isset($validated['jenis']) && $validated['jenis'] !== $unit->jenis) {
            $hasActiveChildren = UnitOrganisasi::query()
                ->where('parent_id', $unit->id)
                ->where('aktif', true)
                ->exists();

            if ($hasActiveChildren) {
                return response()->json([
                    'message' => 'Jenis unit organisasi tidak dapat diubah karena masih memiliki sub-unit aktif.',
                ], 409);
            }
        }

        if (array_key_exists('parent_id', $validated) || isset($validated['jenis'])) {
            $this->validateHierarchy($targetJenis, $targetParentId, $unit->id);
        }

        $oldData = [
            'kode' => $unit->kode,
            'nama' => $unit->nama,
            'jenis' => $unit->jenis,
            'parent_id' => $unit->parent_id,
        ];

        DB::transaction(function () use ($unit, $validated, $oldData) {
            $unit->update($validated);

            $this->auditService->record(
                'UPDATE_UNIT_ORGANISASI',
                'unit_organisasi',
                (int) $unit->id,
                $oldData,
                [
                    'kode' => $unit->kode,
                    'nama' => $unit->nama,
                    'jenis' => $unit->jenis,
                    'parent_id' => $unit->parent_id,
                ],
                'Unit organisasi diperbarui.'
            );
        });

        return (new UnitOrganisasiResource($unit->fresh()))
            ->response()
            ->setStatusCode(200);
    }

    /**
     * Menonaktifkan unit organisasi (Khusus SUPER_ADMIN).
     */
    public function deactivate(Request $request, UnitOrganisasi $unit): JsonResponse
    {
        Gate::authorize('deactivate', $unit);

        if (! $unit->aktif) {
            return response()->json([
                'message' => 'Unit organisasi sudah dalam keadaan nonaktif.',
            ], 422);
        }

        // Cek 1: Sub-unit aktif
        $activeChildrenCount = UnitOrganisasi::query()
            ->where('parent_id', $unit->id)
            ->where('aktif', true)
            ->count();

        if ($activeChildrenCount > 0) {
            return response()->json([
                'message' => 'Unit organisasi tidak dapat dinonaktifkan karena masih memiliki sub-unit yang aktif.',
            ], 409);
        }

        // Cek 2: Penempatan pegawai aktif
        $activePlacementsCount = PenempatanPegawai::query()
            ->where('unit_id', $unit->id)
            ->whereDate('mulai', '<=', today())
            ->where(function ($query) {
                $query->whereNull('selesai')
                    ->orWhereDate('selesai', '>=', today());
            })
            ->count();

        if ($activePlacementsCount > 0) {
            return response()->json([
                'message' => 'Unit organisasi tidak dapat dinonaktifkan karena masih memiliki penempatan pegawai aktif.',
            ], 409);
        }

        DB::transaction(function () use ($unit) {
            $unit->update(['aktif' => false]);

            $this->auditService->record(
                'DEACTIVATE_UNIT_ORGANISASI',
                'unit_organisasi',
                (int) $unit->id,
                ['aktif' => true],
                ['aktif' => false],
                'Unit organisasi dinonaktifkan.'
            );
        });

        return response()->json([
            'message' => 'Unit organisasi berhasil dinonaktifkan.',
            'data' => [
                'id' => $unit->id,
                'kode' => $unit->kode,
                'aktif' => false,
            ],
        ]);
    }

    /**
     * Mengaktifkan kembali unit organisasi (Khusus SUPER_ADMIN).
     */
    public function reactivate(Request $request, UnitOrganisasi $unit): JsonResponse
    {
        Gate::authorize('reactivate', $unit);

        if ($unit->aktif) {
            return response()->json([
                'message' => 'Unit organisasi sudah dalam keadaan aktif.',
            ], 422);
        }

        if ($unit->parent_id !== null) {
            $parent = UnitOrganisasi::find($unit->parent_id);
            if (! $parent || ! $parent->aktif) {
                return response()->json([
                    'message' => 'Unit induk (parent) harus dalam keadaan aktif sebelum mengaktifkan unit ini.',
                ], 409);
            }
        }

        DB::transaction(function () use ($unit) {
            $unit->update(['aktif' => true]);

            $this->auditService->record(
                'REACTIVATE_UNIT_ORGANISASI',
                'unit_organisasi',
                (int) $unit->id,
                ['aktif' => false],
                ['aktif' => true],
                'Unit organisasi diaktifkan kembali.'
            );
        });

        return response()->json([
            'message' => 'Unit organisasi berhasil diaktifkan kembali.',
            'data' => [
                'id' => $unit->id,
                'kode' => $unit->kode,
                'aktif' => true,
            ],
        ]);
    }

    private function validateHierarchy(string $jenis, ?int $parentId, ?int $currentId = null): void
    {
        if ($currentId !== null && $parentId !== null) {
            if ($parentId === $currentId) {
                throw ValidationException::withMessages([
                    'parent_id' => 'Unit tidak boleh menjadi induk untuk dirinya sendiri.',
                ]);
            }

            // Cegah siklus (circular reference)
            $ancestorId = $parentId;
            while ($ancestorId !== null) {
                if ($ancestorId === $currentId) {
                    throw ValidationException::withMessages([
                        'parent_id' => 'Struktur hierarki membentuk siklus melingkar yang tidak valid.',
                    ]);
                }
                $ancestor = UnitOrganisasi::find($ancestorId);
                $ancestorId = $ancestor?->parent_id;
            }
        }

        if ($jenis === 'SATKER') {
            if ($parentId !== null) {
                throw ValidationException::withMessages([
                    'parent_id' => 'Unit dengan jenis SATKER tidak boleh memiliki parent (harus root level).',
                ]);
            }

            return;
        }

        if ($parentId === null) {
            throw ValidationException::withMessages([
                'parent_id' => "Unit dengan jenis {$jenis} wajib memiliki parent_id.",
            ]);
        }

        $parent = UnitOrganisasi::findOrFail($parentId);

        if ($jenis === 'BIDANG') {
            if ($parent->jenis !== 'SATKER') {
                throw ValidationException::withMessages([
                    'parent_id' => "Parent dari {$jenis} harus bertipe SATKER.",
                ]);
            }
        } elseif ($jenis === 'SUBBIDANG') {
            if ($parent->jenis !== 'BIDANG') {
                throw ValidationException::withMessages([
                    'parent_id' => "Parent dari {$jenis} harus bertipe BIDANG.",
                ]);
            }
        }
    }

    /**
     * Membatasi parent dan children berdasarkan unit yang boleh diakses.
     */
    private function visibleHierarchyRelations(?array $accessibleUnitIds): array
    {
        $constraint = function ($query) use ($accessibleUnitIds) {
            $query->where('aktif', true);

            if ($accessibleUnitIds !== null) {
                $query->whereIn('id', $accessibleUnitIds);
            }
        };

        return [
            'parentUnit' => $constraint,
            'children' => $constraint,
        ];
    }
}
