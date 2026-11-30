<?php

namespace App\Http\Controllers;

use App\Models\LogAudit;
use App\Services\AuditService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use InvalidArgumentException;

class LogAuditController extends Controller
{
    public function __construct(
        private readonly AuditService $auditService
    ) {}

    /**
     * Menampilkan daftar log audit (Khusus SUPER_ADMIN).
     */
    public function index(Request $request): JsonResponse
    {
        Gate::authorize('viewAny', LogAudit::class);

        $query = LogAudit::query()->with('pelaku');

        if ($request->filled('entitas')) {
            $query->where('entitas', $request->input('entitas'));
        }

        if ($request->filled('aksi')) {
            $query->where('aksi', $request->input('aksi'));
        }

        if ($request->filled('user_id')) {
            $query->where('user_id', $request->input('user_id'));
        }

        if ($request->filled('dari_tanggal')) {
            $query->whereDate('waktu', '>=', $request->input('dari_tanggal'));
        }

        if ($request->filled('sampai_tanggal')) {
            $query->whereDate('waktu', '<=', $request->input('sampai_tanggal'));
        }

        $perPage = min((int) $request->query('per_page', 20), 100);
        $paginated = $query->orderByDesc('waktu')->paginate($perPage);

        return response()->json($paginated);
    }

    /**
     * Menampilkan detail log audit (Khusus SUPER_ADMIN).
     */
    public function show(LogAudit $logAudit): JsonResponse
    {
        Gate::authorize('view', $logAudit);

        $logAudit->load(['pelaku', 'koreksiDari', 'koreksi']);

        return response()->json([
            'data' => $logAudit,
        ]);
    }

    /**
     * Menambahkan rekam koreksi audit (Khusus SUPER_ADMIN).
     */
    public function correct(Request $request, LogAudit $logAudit): JsonResponse
    {
        Gate::authorize('correct', $logAudit);

        $validated = $request->validate([
            'catatan' => ['required', 'string', 'min:3', 'max:5000'],
            'data_baru' => ['sometimes', 'nullable', 'array'],
        ]);

        try {
            $koreksi = $this->auditService->correct(
                $logAudit,
                $validated['catatan'],
                $validated['data_baru'] ?? null
            );

            return response()->json([
                'message' => 'Koreksi log audit berhasil dicatat.',
                'data' => $koreksi,
            ], 201);
        } catch (InvalidArgumentException $e) {
            return response()->json([
                'message' => $e->getMessage(),
            ], 422);
        }
    }
}
