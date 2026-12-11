<?php

namespace App\Http\Controllers;

use App\Models\PeriodePenilaian;
use App\Services\AuditService;
use App\Services\RoleScopeService;
use App\Services\UnitAccessService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class PeriodePenilaianController extends Controller
{
    public function __construct(
        private readonly UnitAccessService $unitAccessService,
        private readonly RoleScopeService $roleScopeService,
        private readonly AuditService $auditService,
    ) {}

    public function index(Request $request): JsonResponse
    {
        Gate::authorize('viewAny', PeriodePenilaian::class);

        $accessibleUnitIds = $this->unitAccessService->getAccessibleUnitIds($request->user());

        $query = PeriodePenilaian::query()->with(['unit', 'pembuat']);

        // Perluas unit scope: unit yang dapat diakses + seluruh ancestor-nya (mis. Satker untuk Subbidang)
        $allowedUnitIds = null;
        if ($accessibleUnitIds !== null) {
            $allowedSet = [];
            foreach ($accessibleUnitIds as $uId) {
                $ancestors = $this->unitAccessService->getAncestorUnitIds($uId, true);
                foreach ($ancestors as $aId) {
                    $allowedSet[$aId] = true;
                }
            }
            $allowedUnitIds = array_keys($allowedSet);
            $query->whereIn('unit_id', $allowedUnitIds);
        }

        if ($request->filled('unit_id')) {
            $unitId = (int) $request->query('unit_id');
            if ($allowedUnitIds !== null && ! in_array($unitId, $allowedUnitIds, true)) {
                return response()->json([
                    'message' => 'Unit berada di luar cakupan akses Anda.',
                ], 403);
            }
            $query->where('unit_id', $unitId);
        }

        if ($request->filled('status')) {
            $query->where('status', $request->query('status'));
        }

        $perPage = min((int) $request->query('per_page', 15), 100);
        $paginated = $query->orderByDesc('id')->paginate($perPage);

        return response()->json($paginated);
    }

    public function show(Request $request, PeriodePenilaian $periode): JsonResponse
    {
        Gate::authorize('view', $periode);

        $periode->load(['unit', 'pembuat']);

        return response()->json([
            'data' => $periode,
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize('create', PeriodePenilaian::class);

        $validated = $request->validate([
            'unit_id' => ['required', 'integer', 'exists:unit_organisasi,id'],
            'nama_periode' => ['required', 'string', 'max:255'],
            'deskripsi' => ['nullable', 'string', 'max:2000'],
            'tanggal_mulai' => ['required', 'date'],
            'tanggal_selesai' => ['required', 'date', 'after_or_equal:tanggal_mulai'],
            'status' => ['nullable', 'string', Rule::in(['DRAFT', 'AKTIF'])],
        ]);

        $accessibleUnitIds = $this->unitAccessService->getAccessibleUnitIds($request->user());
        if ($accessibleUnitIds !== null && ! in_array((int) $validated['unit_id'], $accessibleUnitIds, true)) {
            return response()->json([
                'message' => 'Unit berada di luar cakupan Satker Anda.',
            ], 403);
        }

        $status = $validated['status'] ?? 'DRAFT';

        $periode = DB::transaction(function () use ($validated, $status, $request) {
            $created = PeriodePenilaian::create([
                'unit_id' => $validated['unit_id'],
                'dibuat_oleh' => $request->user()->id,
                'nama_periode' => $validated['nama_periode'],
                'deskripsi' => $validated['deskripsi'] ?? null,
                'tanggal_mulai' => $validated['tanggal_mulai'],
                'tanggal_selesai' => $validated['tanggal_selesai'],
                'status' => $status,
                'dibuat_pada' => now(),
                'diperbarui_pada' => now(),
            ]);

            $this->auditService->record(
                'CREATE_PERIODE_PENILAIAN',
                'periode_penilaian',
                (int) $created->id,
                null,
                [
                    'unit_id' => $created->unit_id,
                    'nama_periode' => $created->nama_periode,
                    'deskripsi' => $created->deskripsi,
                    'status' => $created->status,
                ],
                'Periode penilaian dibuat.'
            );

            return $created;
        });

        return response()->json([
            'message' => 'Periode penilaian berhasil dibuat.',
            'data' => $periode->load(['unit', 'pembuat']),
        ], 201);
    }

    public function update(Request $request, PeriodePenilaian $periode): JsonResponse
    {
        Gate::authorize('update', $periode);

        if (in_array($periode->status, ['SELESAI', 'DITUTUP'], true)) {
            return response()->json([
                'message' => 'Periode penilaian yang sudah berstatus SELESAI atau DITUTUP tidak dapat diubah.',
            ], 409);
        }

        $validated = $request->validate([
            'nama_periode' => ['sometimes', 'required', 'string', 'max:255'],
            'deskripsi' => ['sometimes', 'nullable', 'string', 'max:2000'],
            'tanggal_mulai' => ['sometimes', 'required', 'date'],
            'tanggal_selesai' => ['sometimes', 'required', 'date'],
        ]);

        $startDate = $validated['tanggal_mulai'] ?? $periode->tanggal_mulai->format('Y-m-d');
        $endDate = $validated['tanggal_selesai'] ?? $periode->tanggal_selesai->format('Y-m-d');

        if ($endDate < $startDate) {
            throw ValidationException::withMessages([
                'tanggal_selesai' => 'Tanggal selesai harus sama atau setelah tanggal mulai.',
            ]);
        }

        $oldData = [
            'nama_periode' => $periode->nama_periode,
            'deskripsi' => $periode->deskripsi,
            'tanggal_mulai' => $periode->tanggal_mulai->format('Y-m-d'),
            'tanggal_selesai' => $periode->tanggal_selesai->format('Y-m-d'),
        ];

        DB::transaction(function () use ($periode, $validated, $oldData) {
            $periode->update(array_merge($validated, ['diperbarui_pada' => now()]));

            $this->auditService->record(
                'UPDATE_PERIODE_PENILAIAN',
                'periode_penilaian',
                (int) $periode->id,
                $oldData,
                [
                    'nama_periode' => $periode->nama_periode,
                    'deskripsi' => $periode->deskripsi,
                    'tanggal_mulai' => $periode->tanggal_mulai->format('Y-m-d'),
                    'tanggal_selesai' => $periode->tanggal_selesai->format('Y-m-d'),
                ],
                'Periode penilaian diperbarui.'
            );
        });

        return response()->json([
            'message' => 'Periode penilaian berhasil diperbarui.',
            'data' => $periode->fresh(['unit', 'pembuat']),
        ]);
    }

    public function updateStatus(Request $request, PeriodePenilaian $periode): JsonResponse
    {
        Gate::authorize('update', $periode);

        $validated = $request->validate([
            'status' => ['required', 'string', Rule::in(['DRAFT', 'AKTIF', 'SELESAI', 'DITUTUP'])],
        ]);

        $newStatus = $validated['status'];
        $currentStatus = $periode->status;

        $validTransitions = [
            'DRAFT' => ['AKTIF'],
            'AKTIF' => ['SELESAI'],
            'SELESAI' => ['DITUTUP'],
            'DITUTUP' => [],
        ];

        if (! in_array($newStatus, $validTransitions[$currentStatus] ?? [], true)) {
            return response()->json([
                'message' => "Transisi status periode penilaian dari {$currentStatus} ke {$newStatus} tidak diizinkan.",
            ], 422);
        }

        DB::transaction(function () use ($periode, $newStatus, $currentStatus) {
            $periode->update([
                'status' => $newStatus,
                'diperbarui_pada' => now(),
            ]);

            $this->auditService->record(
                'UPDATE_STATUS_PERIODE_PENILAIAN',
                'periode_penilaian',
                (int) $periode->id,
                ['status' => $currentStatus],
                ['status' => $newStatus],
                "Status periode penilaian diubah dari {$currentStatus} menjadi {$newStatus}."
            );
        });

        return response()->json([
            'message' => 'Status periode penilaian berhasil diperbarui.',
            'data' => $periode->fresh(['unit', 'pembuat']),
        ]);
    }

    public function destroy(PeriodePenilaian $periode): JsonResponse
    {
        Gate::authorize('delete', $periode);

        DB::transaction(function () use ($periode) {
            $lockedPeriode = PeriodePenilaian::query()
                ->whereKey($periode->getKey())
                ->lockForUpdate()
                ->firstOrFail();

            if ($lockedPeriode->status !== 'DRAFT') {
                abort(409, 'Periode penilaian hanya dapat dihapus saat berstatus DRAFT.');
            }

            if ($lockedPeriode->asesmenRisiko()->exists()) {
                abort(409, 'Periode penilaian tidak dapat dihapus karena sudah digunakan pada berkas asesmen risiko.');
            }

            $oldData = [
                'unit_id' => $lockedPeriode->unit_id,
                'nama_periode' => $lockedPeriode->nama_periode,
                'deskripsi' => $lockedPeriode->deskripsi,
                'tanggal_mulai' => $lockedPeriode->tanggal_mulai?->format('Y-m-d'),
                'tanggal_selesai' => $lockedPeriode->tanggal_selesai?->format('Y-m-d'),
                'status' => $lockedPeriode->status,
            ];

            $this->auditService->record(
                'DELETE_PERIODE_PENILAIAN',
                'periode_penilaian',
                (int) $lockedPeriode->id,
                $oldData,
                null,
                'Periode penilaian dihapus.'
            );

            $lockedPeriode->delete();
        });

        return response()->json([
            'message' => 'Periode penilaian berhasil dihapus.',
        ]);
    }
}
