<?php

namespace App\Http\Controllers;

use App\Models\Pegawai;
use App\Models\PenempatanPegawai;
use App\Models\PengajuanAkun;
use App\Models\User;
use App\Services\AuditService;
use App\Services\Contracts\FirebaseTokenVerifier;
use App\Services\FirebaseAuthFactory;
use App\Services\RecaptchaService;
use App\Services\RoleScopeService;
use App\Services\UserSessionPayloadService;
use Exception;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Kreait\Firebase\Exception\Auth\UserNotFound;
use LogicException;
use RuntimeException;
use Throwable;

class AuthController extends Controller
{
    public function __construct(
        private readonly UserSessionPayloadService $sessionPayloadService,
        private readonly RoleScopeService $roleScopeService,
        private readonly AuditService $auditService,
        private readonly FirebaseAuthFactory $firebaseAuthFactory,
        private readonly RecaptchaService $recaptchaService,
    ) {}

    /**
     * Cek eligibilitas NIP/NRP kepegawaian sebelum pendaftaran akun.
     */
    public function checkNip(Request $request): JsonResponse
    {
        $validated = $request->validate(
            [
                'nip' => ['required', 'string', 'regex:/^[0-9]{1,18}$/'],
            ],
            [
                'nip.regex' => 'NIP/NRP wajib berupa angka maksimal 18 digit.',
            ]
        );

        $pegawai = Pegawai::query()
            ->where('nip', $validated['nip'])
            ->first();

        $activePlacement = $this->resolveEligiblePlacementForRegistration(
            $pegawai,
            notFoundAs404: true
        );

        return response()->json([
            'message' => 'NIP terdaftar dan siap didaftarkan.',
            'data' => [
                'pegawai_id' => $pegawai->id,
                'nip' => $pegawai->nip,
                'nama' => $pegawai->nama,
                'jenis_kepegawaian' => $pegawai->jenis_kepegawaian,
                'unit_id' => $activePlacement->unit_id,
                'unit_nama' => $activePlacement->unit->nama,
                'unit_jenis' => $activePlacement->unit->jenis,
            ],
        ]);
    }

    /**
     * Menyiapkan akun Firebase sementara untuk verifikasi kepemilikan email sebelum pendaftaran.
     */
    public function prepareEmailVerification(Request $request): JsonResponse
    {
        $validated = $request->validate(
            [
                'nip' => ['required', 'string', 'regex:/^[0-9]{1,18}$/'],
                'username' => ['required', 'string', 'min:3', 'max:60', 'alpha_dash', 'unique:users,username'],
                'email' => ['required', 'email', 'max:150', 'unique:users,email'],
                'password' => ['required', 'string', 'min:6', 'max:100'],
            ],
            [
                'nip.regex' => 'NIP/NRP wajib berupa angka maksimal 18 digit.',
            ]
        );

        $pegawai = Pegawai::query()
            ->where('nip', $validated['nip'])
            ->first();

        $this->resolveEligiblePlacementForRegistration(
            $pegawai,
            notFoundAs404: true
        );

        $email = trim($validated['email']);
        $password = (string) $validated['password'];

        try {
            $firebaseAuth = $this->firebaseAuthFactory->makeAuth();
        } catch (RuntimeException $e) {
            if ($e->getCode() === 503) {
                return response()->json([
                    'message' => 'Layanan autentikasi belum dikonfigurasi pada server.',
                    'code' => 'FIREBASE_NOT_CONFIGURED',
                ], 503);
            }

            Log::warning('Firebase init failed during prepareEmailVerification', ['error' => $e->getMessage()]);

            return response()->json([
                'message' => 'Autentikasi Firebase gagal. Silakan periksa sesi atau coba lagi.',
                'code' => 'FIREBASE_TOKEN_INVALID',
            ], 401);
        } catch (Throwable $e) {
            Log::warning('Unexpected Firebase error during prepareEmailVerification', ['error' => $e->getMessage()]);

            return response()->json([
                'message' => 'Autentikasi Firebase gagal. Silakan periksa sesi atau coba lagi.',
                'code' => 'FIREBASE_TOKEN_INVALID',
            ], 401);
        }

        $alreadyVerified = false;

        try {
            try {
                $existingUser = $firebaseAuth->getUserByEmail($email);
                $alreadyVerified = (bool) ($existingUser->emailVerified ?? false);
                $firebaseAuth->changeUserPassword($existingUser->uid, $password);
            } catch (UserNotFound) {
                $firebaseAuth->createUser([
                    'email' => $email,
                    'emailVerified' => false,
                    'password' => $password,
                    'displayName' => $pegawai->nama,
                ]);
                $alreadyVerified = false;
            }
        } catch (Throwable $e) {
            Log::warning('Failed to prepare Firebase email verification', ['error' => $e->getMessage()]);

            return response()->json([
                'message' => 'Gagal menyiapkan verifikasi email. Silakan coba lagi.',
            ], 502);
        }

        return response()->json([
            'message' => 'Sesi verifikasi email Firebase siap.',
            'data' => [
                'already_verified' => $alreadyVerified,
            ],
        ]);
    }

    /**
     * Pendaftaran akun publik berbasis NIP terdaftar + Firebase ID Token terverifikasi email.
     */
    public function register(Request $request): JsonResponse
    {
        $validated = $request->validate(
            [
                'id_token' => ['required', 'string'],
                'nip' => ['required', 'string', 'regex:/^[0-9]{1,18}$/'],
                'username' => ['required', 'string', 'min:3', 'max:60', 'alpha_dash', 'unique:users,username'],
            ],
            [
                'nip.regex' => 'NIP/NRP wajib berupa angka maksimal 18 digit.',
            ]
        );

        $payload = $this->verifyFirebaseTokenOrAbort($validated['id_token']);

        if (empty($payload['email_verified'])) {
            return response()->json([
                'message' => 'Email Anda belum diverifikasi. Silakan klik tautan verifikasi yang dikirim Firebase ke Gmail Anda.',
                'errors' => [
                    'email' => ['Email belum diverifikasi melalui Firebase.'],
                ],
            ], 422);
        }

        $firebaseUid = (string) ($payload['uid'] ?? '');
        $email = isset($payload['email']) ? trim((string) $payload['email']) : '';

        if ($firebaseUid === '' || $email === '') {
            return response()->json([
                'message' => 'Identitas email atau UID pada akun Firebase tidak lengkap.',
                'errors' => [
                    'id_token' => ['Identitas email atau UID pada akun Firebase tidak lengkap.'],
                ],
            ], 422);
        }

        $result = DB::transaction(function () use ($validated, $firebaseUid, $email) {
            $pegawai = Pegawai::query()
                ->where('nip', $validated['nip'])
                ->lockForUpdate()
                ->first();

            $this->resolveEligiblePlacementForRegistration(
                $pegawai,
                notFoundAs404: false
            );

            if (
                User::query()->where('firebase_uid', $firebaseUid)->exists() ||
                User::query()->where('email', $email)->exists()
            ) {
                throw new HttpResponseException(response()->json([
                    'message' => 'Email atau akun Firebase ini sudah terdaftar di SIMRIS. Silakan langsung masuk melalui halaman Sign In.',
                    'errors' => [
                        'email' => ['Email atau akun Firebase ini sudah terdaftar di SIMRIS.'],
                    ],
                ], 422));
            }

            $user = User::query()->create([
                'pegawai_id' => $pegawai->id,
                'username' => $validated['username'],
                'email' => $email,
                'firebase_uid' => $firebaseUid,
                'aktif' => false,
            ]);

            $pengajuan = PengajuanAkun::query()->create([
                'user_id' => $user->id,
                'status' => PengajuanAkun::STATUS_MENUNGGU,
                'diajukan_pada' => now(),
            ]);

            $this->auditService->record(
                'REGISTER_PENGAJUAN_AKUN',
                'pengajuan_akun',
                (int) $pengajuan->id,
                null,
                [
                    'user_id' => $user->id,
                    'pegawai_id' => $pegawai->id,
                    'nip' => $pegawai->nip,
                    'username' => $user->username,
                    'email' => $user->email,
                    'status_pengajuan' => PengajuanAkun::STATUS_MENUNGGU,
                ],
                'Pendaftaran akun baru berbasis NIP terdaftar.'
            );

            return [
                'user' => $user,
                'pegawai' => $pegawai,
                'pengajuan' => $pengajuan,
            ];
        });

        return response()->json([
            'message' => 'Email terverifikasi dan pengajuan akun berhasil dikirim. Tautan pembuatan kata sandi akan dikirim ke email Anda setelah disetujui Admin Satker.',
            'data' => [
                'user_id' => $result['user']->id,
                'email' => $result['user']->email,
                'nip' => $result['pegawai']->nip,
                'nama' => $result['pegawai']->nama,
                'status_pengajuan' => $result['pengajuan']->status,
            ],
        ], 201);
    }

    /**
     * Autentikasi via Firebase ID Token tanpa input NIP (berdasarkan akun pegawai terhubung).
     */
    public function firebaseLogin(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'id_token' => ['required', 'string'],
            'recaptcha_token' => ['nullable', 'string'],
            'g-recaptcha-response' => ['nullable', 'string'],
        ]);

        $recaptchaToken = $validated['recaptcha_token'] ?? $validated['g-recaptcha-response'] ?? null;
        $this->recaptchaService->verify($recaptchaToken, $request->ip());

        $payload = $this->verifyFirebaseTokenOrAbort($validated['id_token']);

        $firebaseUid = (string) ($payload['uid'] ?? '');
        $email = isset($payload['email']) ? trim((string) $payload['email']) : '';

        $user = User::query()
            ->with(['pegawai.penempatan.unit'])
            ->where('firebase_uid', $firebaseUid)
            ->first();

        if (! $user && $email !== '') {
            $user = User::query()
                ->with(['pegawai.penempatan.unit'])
                ->where('email', $email)
                ->first();
        }

        if (! $user) {
            return response()->json([
                'message' => 'Akun pengguna belum terdaftar di SIMRIS.',
                'code' => 'ACCOUNT_NOT_FOUND',
            ], 404);
        }

        // 1. Wajib Terhubung ke Pegawai dengan NIP terisi
        if ($user->pegawai_id === null || $user->pegawai === null || trim((string) $user->pegawai->nip) === '') {
            return response()->json([
                'message' => 'Akun Anda belum terhubung dengan NIP/NRP kepegawaian terdaftar. Hubungi Admin Satker.',
                'code' => 'NIP_NOT_REGISTERED',
            ], 403);
        }

        // 2. Wajib Pegawai Aktif
        if (! $user->pegawai->aktif) {
            return response()->json([
                'message' => 'Status kepegawaian Anda nonaktif. Hubungi Admin Satker.',
                'code' => 'EMPLOYEE_INACTIVE',
            ], 403);
        }

        // 3. Wajib Akun Aktif (users.aktif === true)
        if (! $user->aktif) {
            return $this->inactiveAccountResponse($user);
        }

        // 4. Wajib Punya Role Aktif di user_role_scope
        try {
            $activeScope = $this->roleScopeService->getActiveScope($user);
        } catch (LogicException $e) {
            return response()->json([
                'message' => $e->getMessage(),
                'code' => 'ROLE_CONFLICT',
            ], 403);
        }

        if (! $activeScope) {
            return response()->json([
                'message' => 'Akun Anda belum memiliki peran (role) aktif. Hubungi Admin Satker.',
                'code' => 'NO_ACTIVE_ROLE',
            ], 403);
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
     * Verifikasi token Firebase secara lazy dan kembalikan respons JSON 503/401 jika gagal.
     *
     * @return array{uid: string, email?: string|null}
     */
    private function verifyFirebaseTokenOrAbort(string $idToken): array
    {
        try {
            return app(FirebaseTokenVerifier::class)->verifyIdToken($idToken);
        } catch (RuntimeException $e) {
            if ($e->getCode() === 503) {
                throw new HttpResponseException(response()->json([
                    'message' => 'Layanan autentikasi belum dikonfigurasi pada server.',
                    'code' => 'FIREBASE_NOT_CONFIGURED',
                ], 503));
            }

            Log::warning('Firebase token verification runtime error', ['error' => $e->getMessage()]);

            throw new HttpResponseException(response()->json([
                'message' => 'Autentikasi Firebase gagal. Silakan periksa sesi atau coba masuk kembali.',
                'code' => 'FIREBASE_TOKEN_INVALID',
            ], 401));
        } catch (Exception $e) {
            Log::warning('Firebase token verification failed', ['error' => $e->getMessage()]);

            throw new HttpResponseException(response()->json([
                'message' => 'Autentikasi Firebase gagal. Silakan periksa sesi atau coba masuk kembali.',
                'code' => 'FIREBASE_TOKEN_INVALID',
            ], 401));
        }
    }

    /**
     * Memvalidasi eligibilitas data pegawai dan penempatan aktif untuk pendaftaran akun.
     */
    private function resolveEligiblePlacementForRegistration(
        ?Pegawai $pegawai,
        bool $notFoundAs404
    ): PenempatanPegawai {
        if (! $pegawai) {
            throw new HttpResponseException(response()->json(
                $notFoundAs404
                    ? ['message' => 'NIP/NRP belum terdaftar di data kepegawaian SIMRIS. Silakan hubungi Admin Satker Anda.']
                    : [
                        'message' => 'NIP/NRP belum terdaftar di data kepegawaian SIMRIS. Silakan hubungi Admin Satker Anda.',
                        'errors' => [
                            'nip' => ['NIP/NRP belum terdaftar di data kepegawaian SIMRIS.'],
                        ],
                    ],
                $notFoundAs404 ? 404 : 422
            ));
        }

        if (! $pegawai->aktif) {
            throw new HttpResponseException(response()->json([
                'message' => 'Status kepegawaian Anda nonaktif. Hubungi Admin Satker.',
                'errors' => [
                    'nip' => ['Status kepegawaian Anda nonaktif.'],
                ],
            ], 422));
        }

        if (User::query()->where('pegawai_id', $pegawai->id)->exists()) {
            throw new HttpResponseException(response()->json([
                'message' => 'NIP/NRP ini sudah memiliki akun terdaftar. Silakan langsung masuk melalui halaman Sign In.',
                'errors' => [
                    'nip' => ['NIP/NRP ini sudah memiliki akun terdaftar.'],
                ],
            ], 422));
        }

        $activePlacement = PenempatanPegawai::query()
            ->with('unit')
            ->where('pegawai_id', $pegawai->id)
            ->whereDate('mulai', '<=', today())
            ->where(function ($query) {
                $query->whereNull('selesai')
                    ->orWhereDate('selesai', '>=', today());
            })
            ->whereHas('unit', fn ($unitQuery) => $unitQuery->where('aktif', true))
            ->orderByDesc('id')
            ->first();

        if (! $activePlacement || ! $activePlacement->unit) {
            throw new HttpResponseException(response()->json([
                'message' => 'Pegawai belum memiliki penempatan unit kerja aktif. Hubungi Admin Satker.',
                'errors' => [
                    'nip' => ['Pegawai belum memiliki penempatan unit kerja aktif.'],
                ],
            ], 422));
        }

        return $activePlacement;
    }

    /**
     * Respons standar untuk akun yang belum aktif / menunggu persetujuan.
     */
    private function inactiveAccountResponse(User $user): JsonResponse
    {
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

    /**
     * Helper response autentikasi.
     */
    private function generateAuthResponse(User $user): JsonResponse
    {
        if (! $user->aktif) {
            return $this->inactiveAccountResponse($user);
        }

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
        return $this->sessionPayloadService->build($user);
    }
}
