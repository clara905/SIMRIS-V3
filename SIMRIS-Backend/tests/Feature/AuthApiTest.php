<?php

namespace Tests\Feature;

use App\Models\Pegawai;
use App\Models\PenempatanPegawai;
use App\Models\PengajuanAkun;
use App\Models\Role;
use App\Models\UnitOrganisasi;
use App\Models\User;
use App\Models\UserRoleScope;
use App\Services\Contracts\FirebaseTokenVerifier;
use Exception;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Laravel\Sanctum\Sanctum;
use Mockery;
use Tests\TestCase;

class AuthApiTest extends TestCase
{
    use RefreshDatabase;

    private function createUnit(string $jenis = 'SATKER', ?int $parentId = null, bool $aktif = true): UnitOrganisasi
    {
        return UnitOrganisasi::create([
            'kode' => 'UNIT-'.fake()->unique()->lexify('???'),
            'nama' => 'Unit '.fake()->word(),
            'jenis' => $jenis,
            'parent_id' => $parentId,
            'aktif' => $aktif,
        ]);
    }

    private function createPegawaiWithPlacement(
        UnitOrganisasi $unit,
        ?string $nip = null,
        bool $aktif = true,
        bool $withPlacement = true
    ): Pegawai {
        $pegawai = Pegawai::create([
            'nip' => $nip ?? fake()->unique()->numerify('1990##########'),
            'nama' => 'Pegawai '.fake()->name(),
            'email_kontak' => fake()->unique()->safeEmail(),
            'jenis_kepegawaian' => 'PNS',
            'aktif' => $aktif,
        ]);

        if ($withPlacement) {
            PenempatanPegawai::create([
                'pegawai_id' => $pegawai->id,
                'unit_id' => $unit->id,
                'mulai' => now()->subDay()->toDateString(),
                'selesai' => null,
            ]);
        }

        return $pegawai;
    }

    private function createUser(array $attributes = []): User
    {
        return User::create(array_merge([
            'username' => fake()->unique()->userName(),
            'email' => fake()->unique()->safeEmail(),
            'firebase_uid' => fake()->unique()->uuid(),
            'aktif' => true,
        ], $attributes));
    }

    private function assignRole(User $user, string $roleCode, ?int $unitId = null): void
    {
        $role = Role::firstOrCreate(['kode' => $roleCode], ['nama' => $roleCode]);

        UserRoleScope::create([
            'user_id' => $user->id,
            'role_id' => $role->id,
            'unit_id' => $unitId,
            'mulai' => now()->subDay(),
            'selesai' => null,
        ]);
    }

    public function test_check_nip_returns_200_and_pegawai_unit_info_when_eligible(): void
    {
        $satker = $this->createUnit('SATKER');
        $bidang = $this->createUnit('BIDANG', $satker->id);
        $subbidang = $this->createUnit('SUBBIDANG', $bidang->id);
        $pegawai = $this->createPegawaiWithPlacement($subbidang, '199105052020011001');

        $response = $this->getJson('/api/v1/auth/check-nip?nip=199105052020011001');

        $response->assertOk()
            ->assertJsonPath('message', 'NIP terdaftar dan siap didaftarkan.')
            ->assertJsonPath('data.pegawai_id', $pegawai->id)
            ->assertJsonPath('data.nip', '199105052020011001')
            ->assertJsonPath('data.nama', $pegawai->nama)
            ->assertJsonPath('data.jenis_kepegawaian', 'PNS')
            ->assertJsonPath('data.unit_id', $subbidang->id)
            ->assertJsonPath('data.unit_nama', $subbidang->nama)
            ->assertJsonPath('data.unit_jenis', 'SUBBIDANG');
    }

    public function test_check_nip_handles_404_and_422_eligibility_cases(): void
    {
        $satker = $this->createUnit('SATKER');

        // 1. Format NIP tidak valid -> 422
        $this->getJson('/api/v1/auth/check-nip?nip=ABC-123')
            ->assertStatus(422)
            ->assertJsonPath('errors.nip.0', 'NIP/NRP wajib berupa angka maksimal 18 digit.');

        // 2. NIP belum terdaftar -> 404
        $this->getJson('/api/v1/auth/check-nip?nip=199999999999999999')
            ->assertNotFound()
            ->assertJsonPath('message', 'NIP/NRP belum terdaftar di data kepegawaian SIMRIS. Silakan hubungi Admin Satker Anda.');

        // 3. Pegawai nonaktif -> 422
        $this->createPegawaiWithPlacement($satker, '199001012020011002', aktif: false);
        $this->getJson('/api/v1/auth/check-nip?nip=199001012020011002')
            ->assertStatus(422)
            ->assertJsonPath('errors.nip.0', 'Status kepegawaian Anda nonaktif.');

        // 4. Pegawai sudah punya akun User -> 422
        $pegawaiBerakun = $this->createPegawaiWithPlacement($satker, '199001012020011003');
        $this->createUser(['pegawai_id' => $pegawaiBerakun->id]);
        $this->getJson('/api/v1/auth/check-nip?nip=199001012020011003')
            ->assertStatus(422)
            ->assertJsonPath('errors.nip.0', 'NIP/NRP ini sudah memiliki akun terdaftar.');

        // 5. Pegawai belum punya penempatan aktif -> 422
        $this->createPegawaiWithPlacement($satker, '199001012020011004', aktif: true, withPlacement: false);
        $this->getJson('/api/v1/auth/check-nip?nip=199001012020011004')
            ->assertStatus(422)
            ->assertJsonPath('errors.nip.0', 'Pegawai belum memiliki penempatan unit kerja aktif.');
    }

    public function test_register_creates_inactive_user_and_pengajuan_akun_then_admin_satker_approves_and_login_succeeds(): void
    {
        $satker = $this->createUnit('SATKER');
        $bidang = $this->createUnit('BIDANG', $satker->id);
        $subbidang = $this->createUnit('SUBBIDANG', $bidang->id);

        $adminSatker = $this->createUser(['username' => 'admin_satker_reg']);
        $this->assignRole($adminSatker, 'ADMIN_SATKER', $satker->id);
        Role::firstOrCreate(['kode' => 'STAFF'], ['nama' => 'Staf Pelaksana']);

        $pegawai = $this->createPegawaiWithPlacement($subbidang, '199202022021011001');
        $pegawaiCountBefore = Pegawai::count();
        $placementCountBefore = PenempatanPegawai::count();

        $mockVerifier = Mockery::mock(FirebaseTokenVerifier::class);
        $mockVerifier->shouldReceive('verifyIdToken')
            ->with('reg-firebase-token')
            ->andReturn([
                'uid' => 'fb-uid-register-01',
                'email' => 'calon.staff@kemhan.go.id',
                'email_verified' => true,
            ]);
        $this->app->instance(FirebaseTokenVerifier::class, $mockVerifier);

        // 1. Pendaftaran akun baru -> 201 Created
        $registerRes = $this->postJson('/api/v1/auth/register', [
            'id_token' => 'reg-firebase-token',
            'nip' => '199202022021011001',
            'username' => 'calon_staff_01',
        ]);

        $registerRes->assertStatus(201)
            ->assertJsonPath('message', 'Email terverifikasi dan pengajuan akun berhasil dikirim. Tautan pembuatan kata sandi akan dikirim ke email Anda setelah disetujui Admin Satker.')
            ->assertJsonPath('data.email', 'calon.staff@kemhan.go.id')
            ->assertJsonPath('data.nip', '199202022021011001')
            ->assertJsonPath('data.nama', $pegawai->nama)
            ->assertJsonPath('data.status_pengajuan', 'MENUNGGU');

        // Dilarang membuat Pegawai / PenempatanPegawai baru
        $this->assertSame($pegawaiCountBefore, Pegawai::count());
        $this->assertSame($placementCountBefore, PenempatanPegawai::count());

        $newUserId = $registerRes->json('data.user_id');
        $this->assertDatabaseHas('users', [
            'id' => $newUserId,
            'pegawai_id' => $pegawai->id,
            'username' => 'calon_staff_01',
            'email' => 'calon.staff@kemhan.go.id',
            'aktif' => false,
        ]);

        $pengajuan = PengajuanAkun::where('user_id', $newUserId)->firstOrFail();
        $this->assertSame('MENUNGGU', $pengajuan->status);

        $this->assertDatabaseHas('log_audit', [
            'aksi' => 'REGISTER_PENGAJUAN_AKUN',
            'entitas' => 'pengajuan_akun',
            'entitas_id' => $pengajuan->id,
        ]);

        // 2. Sebelum disetujui Admin Satker, Sign In ditolak 403 ACCOUNT_INACTIVE
        $this->postJson('/api/v1/auth/firebase', [
            'id_token' => 'reg-firebase-token',
        ])
            ->assertStatus(403)
            ->assertJsonPath('code', 'ACCOUNT_INACTIVE')
            ->assertJsonPath('status_pengajuan', 'MENUNGGU');

        // 3. Admin Satker menyetujui pengajuan akun
        Sanctum::actingAs($adminSatker);
        $this->postJson("/api/v1/administrasi/pengajuan-akun/{$pengajuan->id}/setujui", [
            'role_code' => 'STAFF',
            'unit_id' => $subbidang->id,
            'catatan' => 'Disetujui sesuai penempatan subbidang.',
        ])->assertOk();

        // 4. Setelah disetujui, Sign In via Firebase tanpa NIP berhasil 200 OK
        $this->postJson('/api/v1/auth/firebase', [
            'id_token' => 'reg-firebase-token',
        ])
            ->assertOk()
            ->assertJsonPath('data.user.id', $newUserId)
            ->assertJsonPath('data.active_role', 'STAFF');
    }

    public function test_register_rejects_duplicate_firebase_account_or_email_with_422(): void
    {
        $satker = $this->createUnit('SATKER');
        $pegawai1 = $this->createPegawaiWithPlacement($satker, '199303032021011001');
        $this->createPegawaiWithPlacement($satker, '199303032021011002');

        $this->createUser([
            'pegawai_id' => $pegawai1->id,
            'email' => 'sudah.ada@kemhan.go.id',
            'firebase_uid' => 'fb-uid-dup',
        ]);

        $mockVerifier = Mockery::mock(FirebaseTokenVerifier::class);
        $mockVerifier->shouldReceive('verifyIdToken')
            ->once()
            ->with('dup-token')
            ->andReturn([
                'uid' => 'fb-uid-dup',
                'email' => 'sudah.ada@kemhan.go.id',
                'email_verified' => true,
            ]);
        $this->app->instance(FirebaseTokenVerifier::class, $mockVerifier);

        $this->postJson('/api/v1/auth/register', [
            'id_token' => 'dup-token',
            'nip' => '199303032021011002',
            'username' => 'username_baru_99',
        ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['email']);
    }

    public function test_register_rejects_unverified_firebase_email_with_422(): void
    {
        $satker = $this->createUnit('SATKER');
        $this->createPegawaiWithPlacement($satker, '199404042021011001');

        $mockVerifier = Mockery::mock(FirebaseTokenVerifier::class);
        $mockVerifier->shouldReceive('verifyIdToken')
            ->once()
            ->with('unverified-token')
            ->andReturn([
                'uid' => 'fb-uid-unverified',
                'email' => 'belum.verif@kemhan.go.id',
                'email_verified' => false,
            ]);
        $this->app->instance(FirebaseTokenVerifier::class, $mockVerifier);

        $this->postJson('/api/v1/auth/register', [
            'id_token' => 'unverified-token',
            'nip' => '199404042021011001',
            'username' => 'belum_verif_01',
        ])
            ->assertStatus(422)
            ->assertJsonPath('message', 'Email Anda belum diverifikasi. Silakan klik tautan verifikasi yang dikirim Firebase ke Gmail Anda.')
            ->assertJsonValidationErrors(['email']);

        $this->assertDatabaseMissing('users', ['username' => 'belum_verif_01']);
    }

    public function test_prepare_email_verification_creates_or_updates_firebase_user(): void
    {
        $satker = $this->createUnit('SATKER');
        $pegawai = $this->createPegawaiWithPlacement($satker, '199505052021011001');

        $mockAuth = Mockery::mock(\Kreait\Firebase\Contract\Auth::class);
        $mockAuth->shouldReceive('getUserByEmail')
            ->once()
            ->with('baru.verif@gmail.com')
            ->andThrow(new \Kreait\Firebase\Exception\Auth\UserNotFound('User not found'));
        $mockAuth->shouldReceive('createUser')
            ->once()
            ->withArgs(function (array $props) use ($pegawai): bool {
                return $props['email'] === 'baru.verif@gmail.com'
                    && $props['emailVerified'] === false
                    && $props['password'] === 'Rahasia123!'
                    && $props['displayName'] === $pegawai->nama;
            })
            ->andReturn(\Kreait\Firebase\Auth\UserRecord::fromResponseData([
                'localId' => 'fb-created-uid',
                'email' => 'baru.verif@gmail.com',
                'emailVerified' => false,
                'createdAt' => (string) (time() * 1000),
            ]));
        $this->app->instance(\Kreait\Firebase\Contract\Auth::class, $mockAuth);

        $createRes = $this->postJson('/api/v1/auth/prepare-email-verification', [
            'nip' => '199505052021011001',
            'username' => 'baru_verif_01',
            'email' => 'baru.verif@gmail.com',
            'password' => 'Rahasia123!',
        ]);

        $createRes->assertOk()
            ->assertJsonPath('message', 'Sesi verifikasi email Firebase siap.')
            ->assertJsonPath('data.already_verified', false);

        $existingRecord = \Kreait\Firebase\Auth\UserRecord::fromResponseData([
            'localId' => 'fb-existing-uid',
            'email' => 'sudah.verif@gmail.com',
            'emailVerified' => true,
            'createdAt' => (string) (time() * 1000),
        ]);

        $mockAuth2 = Mockery::mock(\Kreait\Firebase\Contract\Auth::class);
        $mockAuth2->shouldReceive('getUserByEmail')
            ->once()
            ->with('sudah.verif@gmail.com')
            ->andReturn($existingRecord);
        $mockAuth2->shouldReceive('changeUserPassword')
            ->once()
            ->with('fb-existing-uid', 'SandiBaru123!')
            ->andReturn($existingRecord);
        $this->app->instance(\Kreait\Firebase\Contract\Auth::class, $mockAuth2);

        $updateRes = $this->postJson('/api/v1/auth/prepare-email-verification', [
            'nip' => '199505052021011001',
            'username' => 'baru_verif_01',
            'email' => 'sudah.verif@gmail.com',
            'password' => 'SandiBaru123!',
        ]);

        $updateRes->assertOk()
            ->assertJsonPath('data.already_verified', true);
    }

    public function test_prepare_email_verification_validates_password_minimum_length(): void
    {
        $satker = $this->createUnit('SATKER');
        $this->createPegawaiWithPlacement($satker, '199505052021011002');

        $this->postJson('/api/v1/auth/prepare-email-verification', [
            'nip' => '199505052021011002',
            'username' => 'kurang_panjang',
            'email' => 'pendek@gmail.com',
            'password' => '12345',
        ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['password']);
    }

    public function test_default_firebase_token_verifier_returns_email_verified_claim(): void
    {
        $claims = new \Lcobucci\JWT\Token\DataSet([
            'sub' => 'uid-verified-123',
            'email' => 'pegawai.terverifikasi@gmail.com',
            'email_verified' => true,
        ], '');

        $mockToken = Mockery::mock(\Lcobucci\JWT\UnencryptedToken::class);
        $mockToken->shouldReceive('claims')->andReturn($claims);

        $mockAuth = Mockery::mock(\Kreait\Firebase\Contract\Auth::class);
        $mockAuth->shouldReceive('verifyIdToken')
            ->once()
            ->with('verified-jwt', false, 60)
            ->andReturn($mockToken);
        $this->app->instance(\Kreait\Firebase\Contract\Auth::class, $mockAuth);

        $payload = app(FirebaseTokenVerifier::class)->verifyIdToken('verified-jwt');

        $this->assertSame([
            'uid' => 'uid-verified-123',
            'email' => 'pegawai.terverifikasi@gmail.com',
            'email_verified' => true,
        ], $payload);
    }

    public function test_firebase_login_returns_token_and_user_profile(): void
    {
        $satker = $this->createUnit('SATKER');
        $pegawai = $this->createPegawaiWithPlacement($satker, '198801012015011001');
        $user = $this->createUser([
            'pegawai_id' => $pegawai->id,
            'firebase_uid' => 'firebase-test-123',
        ]);
        $this->assignRole($user, 'ADMIN_SATKER', $satker->id);

        $mockVerifier = Mockery::mock(FirebaseTokenVerifier::class);
        $mockVerifier->shouldReceive('verifyIdToken')
            ->once()
            ->with('valid-firebase-token')
            ->andReturn([
                'uid' => 'firebase-test-123',
                'email' => $user->email,
            ]);

        $this->app->instance(FirebaseTokenVerifier::class, $mockVerifier);

        $response = $this->postJson('/api/v1/auth/firebase', [
            'id_token' => 'valid-firebase-token',
        ]);

        $response->assertOk()
            ->assertJsonStructure([
                'message',
                'data' => [
                    'token',
                    'user' => ['id', 'username', 'email', 'aktif', 'foto_profil_url'],
                    'pegawai' => ['id', 'nip', 'nama', 'email_kontak'],
                    'active_role',
                    'role_scope' => ['kode', 'unit_id'],
                    'accessible_unit_ids',
                ],
            ])
            ->assertJsonPath('data.active_role', 'ADMIN_SATKER')
            ->assertJsonPath('data.user.id', $user->id);
    }

    public function test_firebase_login_enforces_strict_employee_and_role_checks_without_nip(): void
    {
        $satker = $this->createUnit('SATKER');

        // 1. User tanpa pegawai_id -> 403 NIP_NOT_REGISTERED
        $userTanpaPegawai = $this->createUser([
            'pegawai_id' => null,
            'firebase_uid' => 'uid-no-pegawai',
        ]);

        $mockVerifier1 = Mockery::mock(FirebaseTokenVerifier::class);
        $mockVerifier1->shouldReceive('verifyIdToken')->once()->andReturn([
            'uid' => 'uid-no-pegawai',
            'email' => $userTanpaPegawai->email,
        ]);
        $this->app->instance(FirebaseTokenVerifier::class, $mockVerifier1);

        $this->postJson('/api/v1/auth/firebase', [
            'id_token' => 'token-1',
        ])
            ->assertStatus(403)
            ->assertJsonPath('code', 'NIP_NOT_REGISTERED');

        // 2. Pegawai dengan NIP kosong -> 403 NIP_NOT_REGISTERED
        $pegawaiNipKosong = $this->createPegawaiWithPlacement($satker, '');
        $userNipKosong = $this->createUser([
            'pegawai_id' => $pegawaiNipKosong->id,
            'firebase_uid' => 'uid-empty-nip',
        ]);

        $mockVerifierEmpty = Mockery::mock(FirebaseTokenVerifier::class);
        $mockVerifierEmpty->shouldReceive('verifyIdToken')->once()->andReturn([
            'uid' => 'uid-empty-nip',
            'email' => $userNipKosong->email,
        ]);
        $this->app->instance(FirebaseTokenVerifier::class, $mockVerifierEmpty);

        $this->postJson('/api/v1/auth/firebase', [
            'id_token' => 'token-empty-nip',
        ])
            ->assertStatus(403)
            ->assertJsonPath('code', 'NIP_NOT_REGISTERED');

        // 3. Pegawai nonaktif -> 403 EMPLOYEE_INACTIVE
        $pegawaiNonaktif = $this->createPegawaiWithPlacement($satker, '198801012015011002', aktif: false);
        $userPegawaiNonaktif = $this->createUser([
            'pegawai_id' => $pegawaiNonaktif->id,
            'firebase_uid' => 'uid-inactive-emp',
        ]);

        $mockVerifier2 = Mockery::mock(FirebaseTokenVerifier::class);
        $mockVerifier2->shouldReceive('verifyIdToken')->once()->andReturn([
            'uid' => 'uid-inactive-emp',
            'email' => $userPegawaiNonaktif->email,
        ]);
        $this->app->instance(FirebaseTokenVerifier::class, $mockVerifier2);

        $this->postJson('/api/v1/auth/firebase', [
            'id_token' => 'token-2',
        ])
            ->assertStatus(403)
            ->assertJsonPath('code', 'EMPLOYEE_INACTIVE');

        // 4. User aktif + pegawai aktif, tapi belum punya role aktif -> 403 NO_ACTIVE_ROLE
        $pegawaiAktif = $this->createPegawaiWithPlacement($satker, '198801012015011003');
        $userNoRole = $this->createUser([
            'pegawai_id' => $pegawaiAktif->id,
            'firebase_uid' => 'uid-no-role',
        ]);

        $this->app->instance(FirebaseTokenVerifier::class, Mockery::mock(FirebaseTokenVerifier::class, function ($mock) use ($userNoRole) {
            $mock->shouldReceive('verifyIdToken')->once()->andReturn([
                'uid' => 'uid-no-role',
                'email' => $userNoRole->email,
            ]);
        }));

        $this->postJson('/api/v1/auth/firebase', [
            'id_token' => 'token-4',
        ])
            ->assertStatus(403)
            ->assertJsonPath('code', 'NO_ACTIVE_ROLE');
    }

    public function test_firebase_login_rejects_invalid_token(): void
    {
        $mockVerifier = Mockery::mock(FirebaseTokenVerifier::class);
        $mockVerifier->shouldReceive('verifyIdToken')
            ->once()
            ->with('invalid-token')
            ->andThrow(new Exception('Token expired'));

        $this->app->instance(FirebaseTokenVerifier::class, $mockVerifier);

        $response = $this->postJson('/api/v1/auth/firebase', [
            'id_token' => 'invalid-token',
        ]);

        $response->assertStatus(401)
            ->assertJsonPath('code', 'FIREBASE_TOKEN_INVALID')
            ->assertJsonPath('message', 'Autentikasi Firebase gagal. Silakan periksa sesi atau coba masuk kembali.');
    }

    public function test_firebase_login_returns_404_when_account_not_found(): void
    {
        $mockVerifier = Mockery::mock(FirebaseTokenVerifier::class);
        $mockVerifier->shouldReceive('verifyIdToken')
            ->once()
            ->with('unregistered-token')
            ->andReturn([
                'uid' => 'unknown-uid',
                'email' => 'unknown@example.com',
            ]);

        $this->app->instance(FirebaseTokenVerifier::class, $mockVerifier);

        $response = $this->postJson('/api/v1/auth/firebase', [
            'id_token' => 'unregistered-token',
        ]);

        $response->assertNotFound()
            ->assertJsonPath('code', 'ACCOUNT_NOT_FOUND');
    }

    public function test_firebase_login_returns_403_when_account_is_inactive(): void
    {
        $satker = $this->createUnit('SATKER');
        $pegawai = $this->createPegawaiWithPlacement($satker, '198801012015011055');
        $user = $this->createUser([
            'pegawai_id' => $pegawai->id,
            'firebase_uid' => 'inactive-uid',
            'aktif' => false,
        ]);

        PengajuanAkun::create([
            'user_id' => $user->id,
            'status' => PengajuanAkun::STATUS_MENUNGGU,
            'diajukan_pada' => now(),
        ]);

        $mockVerifier = Mockery::mock(FirebaseTokenVerifier::class);
        $mockVerifier->shouldReceive('verifyIdToken')
            ->once()
            ->with('inactive-token')
            ->andReturn([
                'uid' => 'inactive-uid',
                'email' => $user->email,
            ]);

        $this->app->instance(FirebaseTokenVerifier::class, $mockVerifier);

        $response = $this->postJson('/api/v1/auth/firebase', [
            'id_token' => 'inactive-token',
        ]);

        $response->assertStatus(403)
            ->assertJsonPath('code', 'ACCOUNT_INACTIVE')
            ->assertJsonPath('status_pengajuan', 'MENUNGGU');
    }

    public function test_dev_login_works_in_local_environment(): void
    {
        config(['app.enable_dev_login' => true]);

        $satker = $this->createUnit('SATKER');
        $user = $this->createUser(['username' => 'db8-admin_satker']);
        $this->assignRole($user, 'ADMIN_SATKER', $satker->id);

        $response = $this->postJson('/api/v1/auth/dev-login', [
            'username' => 'db8-admin_satker',
        ]);

        $response->assertOk()
            ->assertJsonStructure([
                'message',
                'data' => [
                    'token',
                    'user',
                    'active_role',
                ],
            ])
            ->assertJsonPath('data.active_role', 'ADMIN_SATKER');
    }

    public function test_dev_login_returns_404_when_disabled(): void
    {
        config(['app.enable_dev_login' => false]);

        $response = $this->postJson('/api/v1/auth/dev-login', [
            'username' => 'any-user',
        ]);

        $response->assertNotFound();
    }

    public function test_me_endpoint_returns_current_authenticated_user(): void
    {
        $satker = $this->createUnit('SATKER');
        $user = $this->createUser();
        $this->assignRole($user, 'ADMIN_SATKER', $satker->id);

        Sanctum::actingAs($user);

        $response = $this->getJson('/api/v1/auth/me');

        $response->assertOk()
            ->assertJsonPath('data.user.id', $user->id)
            ->assertJsonPath('data.active_role', 'ADMIN_SATKER');
    }

    public function test_logout_revokes_current_token(): void
    {
        $user = $this->createUser();
        $token = $user->createToken('test-token');

        $response = $this->withHeader('Authorization', 'Bearer '.$token->plainTextToken)
            ->postJson('/api/v1/auth/logout');

        $response->assertOk()
            ->assertJsonPath('message', 'Logout berhasil. Sesi telah diakhiri.');

        $this->assertDatabaseMissing('personal_access_tokens', [
            'id' => $token->accessToken->id,
        ]);
    }

    public function test_firebase_login_returns_503_when_firebase_is_not_configured(): void
    {
        config([
            'firebase.projects.app.credentials' => null,
            'services.firebase.credentials' => null,
            'services.firebase.project_id' => null,
        ]);

        $response = $this->postJson('/api/v1/auth/firebase', [
            'id_token' => 'any-token',
        ]);

        $response->assertStatus(503)
            ->assertJsonPath('code', 'FIREBASE_NOT_CONFIGURED');
    }

    public function test_firebase_login_reads_services_credentials_lazily_and_returns_401_if_file_missing(): void
    {
        config([
            'firebase.projects.app.credentials' => null,
            'services.firebase.credentials' => 'storage/app/non-existent-firebase.json',
            'services.firebase.project_id' => null,
        ]);

        $this->assertFalse($this->app->resolved(\Kreait\Firebase\Contract\Auth::class));

        $response = $this->postJson('/api/v1/auth/firebase', [
            'id_token' => 'any-token',
        ]);

        $response->assertStatus(401)
            ->assertJsonPath('code', 'FIREBASE_TOKEN_INVALID')
            ->assertJsonPath('message', 'Autentikasi Firebase gagal. Silakan periksa sesi atau coba masuk kembali.');

        $this->assertStringNotContainsString(
            'non-existent-firebase.json',
            (string) $response->json('message')
        );
    }

    public function test_firebase_login_initializes_factory_lazily_from_service_account_and_returns_401_on_invalid_token(): void
    {
        config([
            'firebase.projects.app.credentials' => null,
            'services.firebase.credentials' => 'storage/app/firebase/service-account.json',
            'services.firebase.project_id' => 'simris-fe945',
        ]);

        $response = $this->postJson('/api/v1/auth/firebase', [
            'id_token' => 'not-a-valid-jwt-token',
        ]);

        $response->assertStatus(401)
            ->assertJsonPath('code', 'FIREBASE_TOKEN_INVALID')
            ->assertJsonPath('message', 'Autentikasi Firebase gagal. Silakan periksa sesi atau coba masuk kembali.');

        $this->assertFalse(
            $this->app->resolved(\Kreait\Firebase\Contract\Auth::class),
            'Verifikasi harus memakai Kreait\Firebase\Factory eksplisit tanpa auto-discovery kreait/laravel-firebase.'
        );
    }

    public function test_firebase_login_returns_401_with_clear_message_when_token_is_expired(): void
    {
        $mockAuth = Mockery::mock(\Kreait\Firebase\Contract\Auth::class);
        $mockAuth->shouldReceive('verifyIdToken')
            ->once()
            ->with('expired-firebase-token', false, 60)
            ->andThrow(new \Kreait\Firebase\Exception\Auth\FailedToVerifyToken('The token is expired.'));
        $this->app->instance(\Kreait\Firebase\Contract\Auth::class, $mockAuth);

        $response = $this->postJson('/api/v1/auth/firebase', [
            'id_token' => 'expired-firebase-token',
        ]);

        $response->assertStatus(401)
            ->assertJsonPath('code', 'FIREBASE_TOKEN_INVALID')
            ->assertJsonPath('message', 'Autentikasi Firebase gagal. Silakan periksa sesi atau coba masuk kembali.');
    }

    public function test_api_responses_include_security_headers_and_sanctum_expiration(): void
    {
        $response = $this->postJson('/api/v1/auth/firebase', [
            'id_token' => 'invalid-token-header-check',
        ]);

        $response->assertHeader('X-Frame-Options', 'DENY')
            ->assertHeader('X-Content-Type-Options', 'nosniff')
            ->assertHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
            ->assertHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");

        $this->assertNotNull(config('sanctum.expiration'));
        $this->assertGreaterThan(0, (int) config('sanctum.expiration'));
    }

    public function test_dev_login_does_not_resolve_firebase_auth(): void
    {
        config([
            'app.enable_dev_login' => true,
            'firebase.projects.app.credentials' => null,
            'services.firebase.credentials' => null,
            'services.firebase.project_id' => null,
        ]);

        $satker = $this->createUnit('SATKER');
        $user = $this->createUser(['username' => 'dev-lazy-check']);
        $this->assignRole($user, 'STAFF', $satker->id);

        $response = $this->postJson('/api/v1/auth/dev-login', [
            'username' => 'dev-lazy-check',
        ]);

        $response->assertOk()
            ->assertJsonPath('data.active_role', 'STAFF');

        $this->assertFalse(
            $this->app->resolved(\Kreait\Firebase\Contract\Auth::class),
            'Kreait Firebase Auth tidak boleh di-resolve saat dev-login.'
        );
    }

    public function test_dev_login_allows_db8_demo_account_with_non_numeric_dummy_nip(): void
    {
        config(['app.enable_dev_login' => true]);

        $satker = $this->createUnit('SATKER');
        $pegawai = Pegawai::create([
            'nip' => 'DB8-STAFF-A',
            'nama' => 'Pegawai Demo DB8 Staff A',
            'jenis_kepegawaian' => 'PNS',
            'aktif' => true,
        ]);

        $user = $this->createUser([
            'pegawai_id' => $pegawai->id,
            'username' => 'db8-staff-a',
        ]);
        $this->assignRole($user, 'STAFF', $satker->id);

        $response = $this->postJson('/api/v1/auth/dev-login', [
            'username' => 'db8-staff-a',
        ]);

        $response->assertOk()
            ->assertJsonPath('data.user.username', 'db8-staff-a')
            ->assertJsonPath('data.pegawai.nip', 'DB8-STAFF-A')
            ->assertJsonPath('data.active_role', 'STAFF');
    }

    public function test_firebase_login_rejects_missing_recaptcha_when_secret_configured(): void
    {
        config(['services.recaptcha.secret_key' => 'test-secret-key']);

        $response = $this->postJson('/api/v1/auth/firebase', [
            'id_token' => 'fake-id-token',
        ]);

        $response->assertStatus(422)
            ->assertJsonValidationErrors(['recaptcha_token']);
    }

    public function test_firebase_login_rejects_invalid_recaptcha_from_google_siteverify(): void
    {
        config(['services.recaptcha.secret_key' => 'test-secret-key']);
        Http::fake([
            'https://www.google.com/recaptcha/api/siteverify' => Http::response([
                'success' => false,
                'error-codes' => ['invalid-input-response'],
            ], 200),
        ]);

        $response = $this->postJson('/api/v1/auth/firebase', [
            'id_token' => 'fake-id-token',
            'recaptcha_token' => 'invalid-recaptcha-token',
        ]);

        $response->assertStatus(422)
            ->assertJsonValidationErrors(['recaptcha_token']);
    }

    public function test_firebase_login_accepts_valid_recaptcha_and_proceeds_to_login(): void
    {
        config(['services.recaptcha.secret_key' => 'test-secret-key']);
        Http::fake([
            'https://www.google.com/recaptcha/api/siteverify' => Http::response([
                'success' => true,
            ], 200),
        ]);

        $satker = $this->createUnit('SATKER');
        $pegawai = $this->createPegawaiWithPlacement($satker, '199105052020011099');
        $user = $this->createUser([
            'pegawai_id' => $pegawai->id,
            'firebase_uid' => 'fb-uid-recaptcha-ok',
            'aktif' => true,
        ]);
        $this->assignRole($user, 'STAFF', $satker->id);

        $verifier = Mockery::mock(FirebaseTokenVerifier::class);
        $verifier->shouldReceive('verifyIdToken')
            ->once()
            ->with('valid-firebase-token')
            ->andReturn([
                'uid' => 'fb-uid-recaptcha-ok',
                'email' => $user->email,
                'email_verified' => true,
            ]);
        $this->app->instance(FirebaseTokenVerifier::class, $verifier);

        $response = $this->postJson('/api/v1/auth/firebase', [
            'id_token' => 'valid-firebase-token',
            'recaptcha_token' => 'valid-recaptcha-token',
        ]);

        $response->assertOk()
            ->assertJsonPath('data.user.id', $user->id)
            ->assertJsonPath('data.active_role', 'STAFF');
    }
}
