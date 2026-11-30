<?php

namespace App\Http\Controllers;

use App\Http\Resources\UnitOrganisasiResource;
use App\Models\PenempatanPegawai;
use App\Models\UnitOrganisasi;
use App\Services\AuditService;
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

        $query = UnitOrganisasi::query()
            ->where('aktif', true);

        // NULL berarti akses global SUPER_ADMIN.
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
     * Membuat unit organisasi baru (Khusus SUPER_ADMIN).
     */
    public function store(Request $request): JsonResponse
    {
        Gate::authorize('create', UnitOrganisasi::class);

        $validated = $request->validate([
            'kode' => ['required', 'string', 'max:100', 'unique:unit_organisasi,kode'],
            'nama' => ['required', 'string', 'max:255'],
            'jenis' => ['required', 'string', Rule::in(['SATKER', 'BIDANG', 'BAGIAN', 'SUBBIDANG', 'SUBBAGIAN'])],
            'parent_id' => ['nullable', 'integer', 'exists:unit_organisasi,id'],
        ]);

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
     * Memperbarui unit organisasi (Khusus SUPER_ADMIN).
     */
    public function update(Request $request, UnitOrganisasi $unit): JsonResponse
    {
        Gate::authorize('update', $unit);

        $validated = $request->validate([
            'kode' => ['sometimes', 'required', 'string', 'max:100', Rule::unique('unit_organisasi', 'kode')->ignore($unit->id)],
            'nama' => ['sometimes', 'required', 'string', 'max:255'],
            'jenis' => ['sometimes', 'required', 'string', Rule::in(['SATKER', 'BIDANG', 'BAGIAN', 'SUBBIDANG', 'SUBBAGIAN'])],
            'parent_id' => ['sometimes', 'nullable', 'integer', 'exists:unit_organisasi,id'],
        ]);

        $targetJenis = $validated['jenis'] ?? $unit->jenis;
        $targetParentId = array_key_exists('parent_id', $validated) ? $validated['parent_id'] : $unit->parent_id;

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

        if (in_array($jenis, ['BIDANG', 'BAGIAN'], true)) {
            if ($parent->jenis !== 'SATKER') {
                throw ValidationException::withMessages([
                    'parent_id' => "Parent dari {$jenis} harus bertipe SATKER.",
                ]);
            }
        } elseif (in_array($jenis, ['SUBBIDANG', 'SUBBAGIAN'], true)) {
            if (! in_array($parent->jenis, ['BIDANG', 'BAGIAN'], true)) {
                throw ValidationException::withMessages([
                    'parent_id' => "Parent dari {$jenis} harus bertipe BIDANG atau BAGIAN.",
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
