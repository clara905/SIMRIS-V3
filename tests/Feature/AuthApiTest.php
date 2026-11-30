<?php

namespace Tests\Feature;

use App\Models\Pegawai;
use App\Models\PengajuanAkun;
use App\Models\Role;
use App\Models\UnitOrganisasi;
use App\Models\User;
use App\Models\UserRoleScope;
use App\Services\Contracts\FirebaseTokenVerifier;
use Exception;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Mockery;
use Tests\TestCase;

class AuthApiTest extends TestCase
{
    use RefreshDatabase;

    private function createUnit(string $jenis = 'SATKER'): UnitOrganisasi
    {
        return UnitOrganisasi::create([
            'kode' => 'UNIT-'.fake()->unique()->lexify('???'),
            'nama' => 'Unit '.fake()->word(),
            'jenis' => $jenis,
            'aktif' => true,
        ]);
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

    public function test_firebase_login_returns_token_and_user_profile(): void
    {
        $satker = $this->createUnit('SATKER');
        $user = $this->createUser(['firebase_uid' => 'firebase-test-123']);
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
                    'user' => ['id', 'username', 'email', 'aktif'],
                    'active_role',
                    'role_scope' => ['kode', 'unit_id'],
                    'accessible_unit_ids',
                ],
            ])
            ->assertJsonPath('data.active_role', 'ADMIN_SATKER')
            ->assertJsonPath('data.user.id', $user->id);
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
            ->assertJsonPath('message', 'Autentikasi Firebase gagal: Token expired');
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
        $user = $this->createUser([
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
}
