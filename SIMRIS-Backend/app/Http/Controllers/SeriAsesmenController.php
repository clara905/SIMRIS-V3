<?php

namespace App\Http\Controllers;

use App\Models\AsesmenRisiko;
use App\Models\SeriAsesmen;
use App\Services\AuditService;
use App\Services\RoleScopeService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class SeriAsesmenController extends Controller
{
    public function __construct(
        private readonly RoleScopeService $roleScopeService,
        private readonly AuditService $auditService,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $query = SeriAsesmen::query();

        if ($request->filled('q')) {
            $q = $request->query('q');
            $query->where(function ($sub) use ($q) {
                $sub->where('kode', 'like', "%{$q}%")
                    ->orWhere('nama', 'like', "%{$q}%");
            });
        }

        if ($request->boolean('available_for_create')) {
            $query->whereNotIn(
                'id',
                AsesmenRisiko::query()->select('seri_asesmen_id')
            );
        }

        $perPage = min((int) $request->query('per_page', 25), 100);
        $paginated = $query->orderBy('kode')->paginate($perPage);

        return response()->json($paginated);
    }

    public function store(Request $request): JsonResponse
    {
        $role = $this->roleScopeService->getActiveRoleCode($request->user());
        if (! in_array($role, ['STAFF', 'KASUB'], true)) {
            return response()->json([
                'message' => 'Hanya role STAFF atau KASUB yang dapat membuat seri asesmen baru.',
            ], 403);
        }

        $validated = $request->validate([
            'kode' => ['required', 'string', 'max:50', Rule::unique('seri_asesmen', 'kode')],
            'nama' => ['required', 'string', 'max:255'],
        ]);

        $seri = DB::transaction(function () use ($validated) {
            $created = SeriAsesmen::create($validated);

            $this->auditService->record(
                'CREATE_SERI_ASESMEN',
                'seri_asesmen',
                (int) $created->id,
                null,
                [
                    'kode' => $created->kode,
                    'nama' => $created->nama,
                ],
                'Seri asesmen dibuat.'
            );

            return $created;
        });

        return response()->json([
            'message' => 'Seri asesmen berhasil dibuat.',
            'data' => $seri,
        ], 201);
    }
}
