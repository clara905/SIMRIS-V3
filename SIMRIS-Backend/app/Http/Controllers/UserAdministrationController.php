<?php

namespace App\Http\Controllers;

use App\Http\Requests\UserStatusRequest;
use App\Models\User;
use App\Services\RoleScopeService;
use App\Services\UnitAccessService;
use App\Services\UserAdministrationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use LogicException;

class UserAdministrationController extends Controller
{
    public function __construct(
        private readonly UserAdministrationService $service,
        private readonly RoleScopeService $roleScopeService,
        private readonly UnitAccessService $unitAccessService
    ) {}

    /**
     * Menampilkan daftar pengguna (scoped).
     */
    public function index(Request $request): JsonResponse
    {
        Gate::authorize('viewAny', User::class);

        $accessibleUnitIds = $this->unitAccessService
            ->getAccessibleUnitIds($request->user());

        $activeScopeFilter = static function ($scopeQuery): void {
            $scopeQuery->where('mulai', '<=', now())
                ->where(function ($q) {
                    $q->whereNull('selesai')
                        ->orWhere('selesai', '>', now());
                });
        };

        $query = User::query()
            ->with([
                'pegawai.penempatan.unit',
                'roleScopes' => function ($scopeQuery) use ($activeScopeFilter) {
                    $activeScopeFilter($scopeQuery);
                    $scopeQuery->with(['role', 'unit']);
                },
            ]);

        // Filter scope unit (SUPER_ADMIN = null/global)
        if ($accessibleUnitIds !== null) {
            $query->where(function ($q) use ($accessibleUnitIds, $activeScopeFilter) {
                // Berdasarkan penempatan pegawai
                $q->whereHas('pegawai.penempatan', function ($penempatanQuery) use ($accessibleUnitIds) {
                    $penempatanQuery->whereIn('unit_id', $accessibleUnitIds)
                        ->where('mulai', '<=', now())
                        ->where(function ($sub) {
                            $sub->whereNull('selesai')
                                ->orWhere('selesai', '>', now());
                        });
                })
                // Atau berdasarkan scope role
                ->orWhereHas('roleScopes', function ($roleQuery) use ($accessibleUnitIds, $activeScopeFilter) {
                    $roleQuery->whereIn('unit_id', $accessibleUnitIds);
                    $activeScopeFilter($roleQuery);
                });
            });
        }

        // Filter opsional: unit_id
        if ($request->filled('unit_id')) {
            $requestedUnitId = (int) $request->input('unit_id');

            if ($accessibleUnitIds !== null && ! in_array($requestedUnitId, $accessibleUnitIds, true)) {
                return response()->json([
                    'message' => 'Unit organisasi berada di luar cakupan kewenangan Anda.',
                ], 403);
            }

            $query->where(function ($q) use ($requestedUnitId, $activeScopeFilter) {
                $q->whereHas('pegawai.penempatan', function ($penempatanQuery) use ($requestedUnitId) {
                    $penempatanQuery->where('unit_id', $requestedUnitId)
                        ->where('mulai', '<=', now())
                        ->where(function ($sub) {
                            $sub->whereNull('selesai')
                                ->orWhere('selesai', '>', now());
                        });
                })->orWhereHas('roleScopes', function ($roleQuery) use ($requestedUnitId, $activeScopeFilter) {
                    $roleQuery->where('unit_id', $requestedUnitId);
                    $activeScopeFilter($roleQuery);
                });
            });
        }

        // Filter opsional: aktif
        if ($request->has('aktif')) {
            $query->where('aktif', filter_var($request->input('aktif'), FILTER_VALIDATE_BOOLEAN));
        }

        // Filter opsional: role_code
        if ($request->filled('role_code')) {
            $roleCode = $request->string('role_code')->toString();
            $query->whereHas('roleScopes', function ($roleQuery) use ($roleCode, $activeScopeFilter) {
                $roleQuery->whereHas('role', fn ($r) => $r->where('kode', $roleCode));
                $activeScopeFilter($roleQuery);
            });
        }

        // Filter opsional: status_role (SUDAH / BELUM)
        if ($request->filled('status_role')) {
            $statusRole = strtoupper(trim($request->string('status_role')->toString()));
            if ($statusRole === 'SUDAH') {
                $query->whereHas('roleScopes', $activeScopeFilter);
            } elseif ($statusRole === 'BELUM') {
                $query->whereDoesntHave('roleScopes', $activeScopeFilter);
            }
        }

        // Filter opsional: q (search)
        if ($request->filled('q')) {
            $keyword = trim($request->string('q')->toString());
            $query->where(function ($q) use ($keyword) {
                $q->where('username', 'like', "%{$keyword}%")
                    ->orWhere('email', 'like', "%{$keyword}%")
                    ->orWhereHas('pegawai', function ($pegawaiQuery) use ($keyword) {
                        $pegawaiQuery->where('nama', 'like', "%{$keyword}%")
                            ->orWhere('nip', 'like', "%{$keyword}%");
                    });
            });
        }

        $perPage = min((int) $request->query('per_page', 15), 100);
        $paginated = $query->orderBy('username')->paginate($perPage);

        $paginated->getCollection()->transform(fn ($u) => $this->transformUser($u));

        return response()->json($paginated);
    }

    /**
     * Menampilkan detail satu pengguna.
     */
    public function show(User $user): JsonResponse
    {
        Gate::authorize('view', $user);

        $user->load([
            'pegawai.penempatan.unit',
            'roleScopes' => function ($scopeQuery) {
                $scopeQuery->where('mulai', '<=', now())
                    ->where(function ($q) {
                        $q->whereNull('selesai')
                            ->orWhere('selesai', '>', now());
                    })
                    ->with(['role', 'unit']);
            },
        ]);

        return response()->json([
            'data' => $this->transformUser($user),
        ]);
    }

    private function transformUser(User $u): array
    {
        $activeScope = $u->roleScopes->first();
        $activeRole = ($activeScope && $activeScope->role) ? [
            'id' => $activeScope->role->id,
            'kode' => $activeScope->role->kode,
            'nama' => $activeScope->role->nama,
            'scope' => [
                'role_id' => $activeScope->role_id,
                'role_kode' => $activeScope->role->kode,
                'role_nama' => $activeScope->role->nama,
                'unit_id' => $activeScope->unit_id,
                'unit_nama' => $activeScope->unit?->nama,
                'unit_jenis' => $activeScope->unit?->jenis,
            ],
        ] : null;

        $today = today();
        $activePlacement = $u->pegawai?->penempatan
            ?->filter(fn ($placement) => $placement->mulai
                && $placement->mulai->lte($today)
                && ($placement->selesai === null || $placement->selesai->gte($today))
                && $placement->unit?->aktif)
            ?->sortByDesc('mulai')
            ?->first();

        $unitPenempatan = $activePlacement?->unit ? [
            'id' => $activePlacement->unit->id,
            'kode' => $activePlacement->unit->kode,
            'nama' => $activePlacement->unit->nama,
            'jenis' => $activePlacement->unit->jenis,
        ] : null;

        return [
            'id' => $u->id,
            'username' => $u->username,
            'email' => $u->email,
            'aktif' => (bool) $u->aktif,
            'has_role' => $activeRole !== null,
            'pegawai' => $u->pegawai ? [
                'id' => $u->pegawai->id,
                'nip' => $u->pegawai->nip,
                'nama' => $u->pegawai->nama,
                'jenis_kepegawaian' => $u->pegawai->jenis_kepegawaian,
                'aktif' => (bool) $u->pegawai->aktif,
                'unit_penempatan' => $unitPenempatan,
            ] : null,
            'active_role' => $activeRole,
            'unit_scope' => $activeScope ? [
                'role_id' => $activeScope->role_id,
                'role_kode' => $activeScope->role?->kode,
                'role_nama' => $activeScope->role?->nama,
                'unit_id' => $activeScope->unit_id,
                'unit_nama' => $activeScope->unit?->nama,
                'unit_jenis' => $activeScope->unit?->jenis,
            ] : null,
        ];
    }

    public function deactivate(
        UserStatusRequest $request,
        User $user
    ): JsonResponse {
        Gate::authorize('deactivate', $user);

        try {
            $result = $this->service->deactivate(
                $user,
                $request->validated('catatan')
            );

            return response()->json([
                'message' => 'Akun berhasil dinonaktifkan.',
                'data' => [
                    'id' => $result->id,
                    'username' => $result->username,
                    'aktif' => $result->aktif,
                ],
            ]);
        } catch (LogicException $exception) {
            return response()->json([
                'message' => $exception->getMessage(),
            ], 422);
        }
    }

    public function reactivate(
        UserStatusRequest $request,
        User $user
    ): JsonResponse {
        Gate::authorize('reactivate', $user);

        try {
            $result = $this->service->reactivate(
                $user,
                $request->validated('catatan')
            );

            return response()->json([
                'message' => 'Akun berhasil diaktifkan kembali.',
                'data' => [
                    'id' => $result->id,
                    'username' => $result->username,
                    'aktif' => $result->aktif,
                ],
            ]);
        } catch (LogicException $exception) {
            return response()->json([
                'message' => $exception->getMessage(),
            ], 422);
        }
    }
}
