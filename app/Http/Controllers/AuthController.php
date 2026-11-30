<?php

namespace App\Http\Controllers;

use App\Models\PengajuanAkun;
use App\Models\User;
use App\Services\Contracts\FirebaseTokenVerifier;
use App\Services\RoleScopeService;
use App\Services\UnitAccessService;
use Exception;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class AuthController extends Controller
{
    public function __construct(
        private readonly RoleScopeService $roleScopeService,
        private readonly UnitAccessService $unitAccessService,
        private readonly FirebaseTokenVerifier $tokenVerifier
    ) {}

    /**
     * Autentikasi via Firebase ID Token.
     */
    public function firebaseLogin(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'id_token' => ['required', 'string'],
        ]);

        try {
            $payload = $this->tokenVerifier->verifyIdToken($validated['id_token']);
        } catch (Exception $e) {
            return response()->json([
                'message' => 'Autentikasi Firebase gagal: '.$e->getMessage(),
            ], 401);
        }

        $firebaseUid = $payload['uid'];
        $user = User::query()
            ->with(['pegawai.penempatan.unit'])
            ->where('firebase_uid', $firebaseUid)
            ->first();

        if (! $user) {
            return response()->json([
                'message' => 'Akun pengguna belum terdaftar di SIMRIS.',
                'code' => 'ACCOUNT_NOT_FOUND',
            ], 404);
        }

        return $this->generateAuthResponse($user);
    }

    /**
     * Endpoint Dev-Login (khusus lokal & testing).
     */
    public function devLogin(Request $request): JsonResponse
    {
        if (
            ! app()->environment(['local', 'testing']) ||
            ! config('app.enable_dev_login', false)
        ) {
            abort(404);
        }

        $validated = $request->validate([
            'username' => ['required', 'string'],
        ]);

        $user = User::query()
            ->with(['pegawai.penempatan.unit'])
            ->where('username', $validated['username'])
            ->first();

        if (! $user) {
            return response()->json([
                'message' => 'User dummy tidak ditemukan.',
                'code' => 'ACCOUNT_NOT_FOUND',
            ], 404);
        }

        return $this->generateAuthResponse($user);
    }

    /**
     * Profil pengguna yang sedang login.
     */
    public function me(Request $request): JsonResponse
    {
        $user = $request->user()->load(['pegawai.penempatan.unit']);

        return response()->json([
            'message' => 'Profil pengguna berhasil diambil.',
            'data' => $this->buildUserData($user),
        ]);
    }

    /**
     * Logout dan revoke Sanctum token aktif.
     */
    public function logout(Request $request): JsonResponse
    {
        $token = $request->user()->currentAccessToken();

        if ($token) {
            $token->delete();
        }

        return response()->json([
            'message' => 'Logout berhasil. Sesi telah diakhiri.',
        ]);
    }

    /**
     * Helper response autentikasi.
     */
    private function generateAuthResponse(User $user): JsonResponse
    {
        // Cek status aktif user
        if (! $user->aktif) {
            $submission = PengajuanAkun::query()
                ->where('user_id', $user->id)
                ->orderByDesc('id')
                ->first();

            $statusPengajuan = $submission?->status ?? 'MENUNGGU';

            return response()->json([
                'message' => 'Akun Anda belum aktif atau sedang menunggu persetujuan Admin Satker.',
                'code' => 'ACCOUNT_INACTIVE',
                'status_pengajuan' => $statusPengajuan,
            ], 403);
        }

        // Jika terhubung pegawai, pastikan pegawai aktif
        if ($user->pegawai_id !== null && (! $user->pegawai || ! $user->pegawai->aktif)) {
            return response()->json([
                'message' => 'Pegawai yang terhubung dengan akun ini telah dinonaktifkan.',
                'code' => 'EMPLOYEE_INACTIVE',
            ], 403);
        }

        $token = $user->createToken('simris-auth-token')->plainTextToken;

        return response()->json([
            'message' => 'Autentikasi berhasil.',
            'data' => array_merge([
                'token' => $token,
            ], $this->buildUserData($user)),
        ]);
    }

    /**
     * Helper struktur data user + active role + accessible units.
     */
    private function buildUserData(User $user): array
    {
        $activeScope = $this->roleScopeService->getActiveScope($user);
        $activeRole = $activeScope?->role?->kode;
        $accessibleUnitIds = $this->unitAccessService->getAccessibleUnitIds($user);

        return [
            'user' => [
                'id' => $user->id,
                'username' => $user->username,
                'email' => $user->email,
                'aktif' => (bool) $user->aktif,
            ],
            'pegawai' => $user->pegawai ? [
                'id' => $user->pegawai->id,
                'nip' => $user->pegawai->nip,
                'nama' => $user->pegawai->nama,
                'jenis_kepegawaian' => $user->pegawai->jenis_kepegawaian,
                'aktif' => (bool) $user->pegawai->aktif,
            ] : null,
            'active_role' => $activeRole,
            'role_scope' => $activeScope ? [
                'role_id' => $activeScope->role_id,
                'kode' => $activeRole,
                'nama' => $activeScope->role?->nama,
                'unit_id' => $activeScope->unit_id,
                'unit_nama' => $activeScope->unit?->nama,
            ] : null,
            'accessible_unit_ids' => $accessibleUnitIds,
        ];
    }
}
