<?php

namespace Tests\Feature;

use App\Models\Pegawai;
use App\Models\PenempatanPegawai;
use App\Models\Role;
use App\Models\UnitOrganisasi;
use App\Models\User;
use App\Models\UserRoleScope;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class UserAdministrationApiTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        foreach ([
            'SUPER_ADMIN',
            'ADMIN_SATKER',
            'KASATKER',
            'KABID',
            'KASUB',
            'STAFF',
        ] as $code) {
            Role::create([
                'kode' => $code,
                'nama' => $code,
            ]);
        }
    }

    /*
    |--------------------------------------------------------------------------
    | AUTHENTICATION
    |--------------------------------------------------------------------------
    */

    public function test_unauthenticated_user_cannot_deactivate_account(): void
    {
        $target = $this->createUser();

        $this->createScope($target, 'SUPER_ADMIN', null);

        $response = $this->patchJson(
            "/api/v1/administrasi/pengguna/{$target->id}/nonaktifkan"
        );

        $response->assertUnauthorized();

        $this->assertTrue($target->fresh()->aktif);
    }

    public function test_unauthenticated_user_cannot_reactivate_account(): void
    {
        $target = $this->createUser([
            'aktif' => false,
        ]);

        $this->createScope($target, 'SUPER_ADMIN', null);

        $response = $this->patchJson(
            "/api/v1/administrasi/pengguna/{$target->id}/aktifkan-kembali"
        );

        $response->assertUnauthorized();

        $this->assertFalse($target->fresh()->aktif);
    }

    /*
    |--------------------------------------------------------------------------
    | DEACTIVATE ACCOUNT
    |--------------------------------------------------------------------------
    */

    public function test_super_admin_can_deactivate_account_through_api(): void
    {
        $admin = $this->createUser();
        $target = $this->createUser();
        $satker = $this->createUnit('SATKER');

        $this->createScope($admin, 'SUPER_ADMIN', null);
        $this->createScope($target, 'ADMIN_SATKER', $satker->id);

        $targetToken = $target->createToken('target-device')->plainTextToken;

        $this->assertSame(1, $target->tokens()->count());

        Sanctum::actingAs($admin);

        $response = $this->patchJson(
            "/api/v1/administrasi/pengguna/{$target->id}/nonaktifkan",
            [
                'catatan' => 'Akun dinonaktifkan untuk pengujian.',
            ]
        );

        $response
            ->assertOk()
            ->assertJsonPath(
                'message',
                'Akun berhasil dinonaktifkan.'
            )
            ->assertJsonPath('data.id', $target->id)
            ->assertJsonPath('data.username', $target->username)
            ->assertJsonPath('data.aktif', false);

        $this->assertFalse($target->fresh()->aktif);

        // Semua token milik target harus dicabut.
        $this->assertSame(0, $target->tokens()->count());

        $this->assertDatabaseMissing('personal_access_tokens', [
            'tokenable_id' => $target->id,
            'name' => 'target-device',
        ]);

        // Audit penonaktifan harus tercatat.
        $this->assertDatabaseHas('log_audit', [
            'aksi' => 'DEACTIVATE_USER',
            'entitas' => 'users',
            'entitas_id' => $target->id,
        ]);

        $this->assertDatabaseHas('log_audit', [
            'entitas' => 'users',
            'entitas_id' => $target->id,
            'catatan' => 'Akun dinonaktifkan untuk pengujian.',
        ]);
    }

    public function test_staff_cannot_deactivate_account_through_api(): void
    {
        $admin = $this->createStaffUser();
        $target = $this->createUser();

        $this->createScope($target, 'SUPER_ADMIN', null);

        Sanctum::actingAs($admin);

        $response = $this->patchJson(
            "/api/v1/administrasi/pengguna/{$target->id}/nonaktifkan"
        );

        $response->assertForbidden();

        $this->assertTrue($target->fresh()->aktif);
    }

    public function test_user_cannot_deactivate_own_account_through_api(): void
    {
        $admin = $this->createUser();

        $this->createScope($admin, 'SUPER_ADMIN', null);

        Sanctum::actingAs($admin);

        $response = $this->patchJson(
            "/api/v1/administrasi/pengguna/{$admin->id}/nonaktifkan"
        );

        $response->assertForbidden();

        $this->assertTrue($admin->fresh()->aktif);
    }

    /*
    |--------------------------------------------------------------------------
    | REACTIVATE ACCOUNT
    |--------------------------------------------------------------------------
    */

    public function test_super_admin_can_reactivate_account_through_api(): void
    {
        $admin = $this->createUser();
        $satker = $this->createUnit('SATKER');

        $target = $this->createUser([
            'aktif' => false,
        ]);

        $this->createScope($admin, 'SUPER_ADMIN', null);
        $this->createScope($target, 'ADMIN_SATKER', $satker->id);

        Sanctum::actingAs($admin);

        $response = $this->patchJson(
            "/api/v1/administrasi/pengguna/{$target->id}/aktifkan-kembali",
            [
                'catatan' => 'Akun diaktifkan kembali untuk pengujian.',
            ]
        );

        $response
            ->assertOk()
            ->assertJsonPath(
                'message',
                'Akun berhasil diaktifkan kembali.'
            )
            ->assertJsonPath('data.id', $target->id)
            ->assertJsonPath('data.username', $target->username)
            ->assertJsonPath('data.aktif', true);

        $this->assertTrue($target->fresh()->aktif);

        $this->assertDatabaseHas('log_audit', [
            'aksi' => 'REACTIVATE_USER',
            'entitas' => 'users',
            'entitas_id' => $target->id,
        ]);

        $this->assertDatabaseHas('log_audit', [
            'entitas' => 'users',
            'entitas_id' => $target->id,
            'catatan' => 'Akun diaktifkan kembali untuk pengujian.',
        ]);
    }

    public function test_staff_cannot_reactivate_account_through_api(): void
    {
        $admin = $this->createStaffUser();
        $target = $this->createUser([
            'aktif' => false,
        ]);

        $this->createScope($target, 'SUPER_ADMIN', null);

        Sanctum::actingAs($admin);

        $response = $this->patchJson(
            "/api/v1/administrasi/pengguna/{$target->id}/aktifkan-kembali"
        );

        $response->assertForbidden();

        $this->assertFalse($target->fresh()->aktif);
    }

    /*
    |--------------------------------------------------------------------------
    | VALIDATION
    |--------------------------------------------------------------------------
    */

    public function test_deactivate_rejects_catatan_longer_than_2000_characters(): void
    {
        $admin = $this->createUser();
        $target = $this->createUser();

        $this->createScope($admin, 'SUPER_ADMIN', null);
        $this->createScope($target, 'SUPER_ADMIN', null);

        Sanctum::actingAs($admin);

        $response = $this->patchJson(
            "/api/v1/administrasi/pengguna/{$target->id}/nonaktifkan",
            [
                'catatan' => str_repeat('A', 2001),
            ]
        );

        $response
            ->assertUnprocessable()
            ->assertJsonValidationErrors('catatan');

        $this->assertTrue($target->fresh()->aktif);
    }

    public function test_reactivate_rejects_catatan_longer_than_2000_characters(): void
    {
        $admin = $this->createUser();
        $satker = $this->createUnit('SATKER');

        $target = $this->createUser([
            'aktif' => false,
        ]);

        $this->createScope($admin, 'SUPER_ADMIN', null);
        $this->createScope($target, 'ADMIN_SATKER', $satker->id);

        Sanctum::actingAs($admin);

        $response = $this->patchJson(
            "/api/v1/administrasi/pengguna/{$target->id}/aktifkan-kembali",
            [
                'catatan' => str_repeat('A', 2001),
            ]
        );

        $response
            ->assertUnprocessable()
            ->assertJsonValidationErrors('catatan');

        $this->assertFalse($target->fresh()->aktif);
    }

    /*
    |--------------------------------------------------------------------------
    | SERVICE VALIDATION THROUGH API
    |--------------------------------------------------------------------------
    */

    public function test_api_returns_422_when_target_is_already_inactive(): void
    {
        $admin = $this->createUser();
        $satker = $this->createUnit('SATKER');

        $target = $this->createUser([
            'aktif' => false,
        ]);

        $this->createScope($admin, 'SUPER_ADMIN', null);
        $this->createScope($target, 'ADMIN_SATKER', $satker->id);

        Sanctum::actingAs($admin);

        $response = $this->patchJson(
            "/api/v1/administrasi/pengguna/{$target->id}/nonaktifkan"
        );

        $response
            ->assertUnprocessable()
            ->assertJsonPath(
                'message',
                'Akun sudah dalam keadaan nonaktif.'
            );

        $this->assertFalse($target->fresh()->aktif);
    }

    public function test_api_returns_422_when_target_is_already_active(): void
    {
        $admin = $this->createUser();
        $satker = $this->createUnit('SATKER');
        $target = $this->createUser();

        $this->createScope($admin, 'SUPER_ADMIN', null);
        $this->createScope($target, 'ADMIN_SATKER', $satker->id);

        Sanctum::actingAs($admin);

        $response = $this->patchJson(
            "/api/v1/administrasi/pengguna/{$target->id}/aktifkan-kembali"
        );

        $response
            ->assertUnprocessable()
            ->assertJsonPath(
                'message',
                'Akun sudah dalam keadaan aktif.'
            );

        $this->assertTrue($target->fresh()->aktif);
    }

    public function test_index_and_show_return_active_role_object_has_role_unit_penempatan_and_status_role_filter(): void
    {
        $satker = $this->createUnit('SATKER');
        $admin = $this->createUser(['username' => 'admin_list']);
        $this->createScope($admin, 'ADMIN_SATKER', $satker->id);

        $pegawaiWithRole = Pegawai::create([
            'nip' => fake()->unique()->numerify('##################'),
            'nama' => 'Pegawai Berperan',
            'email_kontak' => 'berperan@kemhan.go.id',
            'jenis_kepegawaian' => 'PNS',
            'aktif' => true,
        ]);
        PenempatanPegawai::create([
            'pegawai_id' => $pegawaiWithRole->id,
            'unit_id' => $satker->id,
            'mulai' => today()->subDay(),
            'selesai' => null,
        ]);
        $userWithRole = $this->createUser([
            'pegawai_id' => $pegawaiWithRole->id,
            'username' => 'user_berperan',
        ]);
        $this->createScope($userWithRole, 'KASATKER', $satker->id);

        $pegawaiNoRole = Pegawai::create([
            'nip' => fake()->unique()->numerify('##################'),
            'nama' => 'Pegawai Tanpa Role',
            'email_kontak' => 'tanparole@kemhan.go.id',
            'jenis_kepegawaian' => 'PPPK',
            'aktif' => true,
        ]);
        PenempatanPegawai::create([
            'pegawai_id' => $pegawaiNoRole->id,
            'unit_id' => $satker->id,
            'mulai' => today()->subDay(),
            'selesai' => null,
        ]);
        $userNoRole = $this->createUser([
            'pegawai_id' => $pegawaiNoRole->id,
            'username' => 'user_tanpa_role',
        ]);

        Sanctum::actingAs($admin);

        // 1. Show user dengan role
        $this->getJson("/api/v1/administrasi/pengguna/{$userWithRole->id}")
            ->assertOk()
            ->assertJsonPath('data.has_role', true)
            ->assertJsonPath('data.active_role.kode', 'KASATKER')
            ->assertJsonPath('data.active_role.scope.unit_id', $satker->id)
            ->assertJsonPath('data.active_role.scope.unit_jenis', 'SATKER')
            ->assertJsonPath('data.pegawai.unit_penempatan.id', $satker->id);

        // 2. Show user tanpa role: active_role wajib null & has_role false, unit_penempatan tetap terisi
        $this->getJson("/api/v1/administrasi/pengguna/{$userNoRole->id}")
            ->assertOk()
            ->assertJsonPath('data.has_role', false)
            ->assertJsonPath('data.active_role', null)
            ->assertJsonPath('data.pegawai.unit_penempatan.id', $satker->id)
            ->assertJsonPath('data.pegawai.unit_penempatan.nama', $satker->nama);

        // 3. Filter status_role=BELUM hanya mengembalikan user tanpa role aktif
        $belumRes = $this->getJson('/api/v1/administrasi/pengguna?status_role=BELUM')
            ->assertOk();
        $belumUsernames = collect($belumRes->json('data'))->pluck('username');
        $this->assertTrue($belumUsernames->contains('user_tanpa_role'));
        $this->assertFalse($belumUsernames->contains('user_berperan'));

        // 4. Filter status_role=SUDAH hanya mengembalikan user dengan role aktif
        $sudahRes = $this->getJson('/api/v1/administrasi/pengguna?status_role=SUDAH')
            ->assertOk();
        $sudahUsernames = collect($sudahRes->json('data'))->pluck('username');
        $this->assertTrue($sudahUsernames->contains('user_berperan'));
        $this->assertFalse($sudahUsernames->contains('user_tanpa_role'));
    }

    /*
    |--------------------------------------------------------------------------
    | TEST HELPERS
    |--------------------------------------------------------------------------
    */

    private function createUnit(string $jenis = 'SATKER'): UnitOrganisasi
    {
        return UnitOrganisasi::create([
            'parent_id' => null,
            'kode' => fake()->unique()->bothify('UNIT-####'),
            'nama' => 'Unit Pengujian',
            'jenis' => $jenis,
            'aktif' => true,
        ]);
    }

    private function createUser(array $attributes = []): User
    {
        return User::create(array_merge([
            'pegawai_id' => null,
            'username' => fake()->unique()->userName(),
            'email' => fake()->unique()->safeEmail(),
            'firebase_uid' => fake()->unique()->uuid(),
            'aktif' => true,
        ], $attributes));
    }

    private function createStaffUser(): User
    {
        $unit = UnitOrganisasi::create([
            'parent_id' => null,
            'kode' => fake()->unique()->bothify('UNIT-####'),
            'nama' => 'Unit Staff Pengujian',
            'jenis' => 'SUBBIDANG',
            'aktif' => true,
        ]);
        $pegawai = Pegawai::create([
            'nip' => fake()->unique()->numerify('##################'),
            'nama' => fake()->name(),
            'email_kontak' => fake()->safeEmail(),
            'jenis_kepegawaian' => 'PNS',
            'aktif' => true,
        ]);
        $user = $this->createUser([
            'pegawai_id' => $pegawai->id,
        ]);

        PenempatanPegawai::create([
            'pegawai_id' => $pegawai->id,
            'unit_id' => $unit->id,
            'mulai' => today()->subDay(),
            'selesai' => null,
        ]);
        $this->createScope($user, 'STAFF', $unit->id);

        return $user;
    }

    private function createScope(
        User $user,
        string $roleCode,
        ?int $unitId
    ): UserRoleScope {
        $role = Role::where('kode', $roleCode)->firstOrFail();

        return UserRoleScope::create([
            'user_id' => $user->id,
            'role_id' => $role->id,
            'unit_id' => $unitId,
            'mulai' => now()->subDay(),
            'selesai' => null,
        ]);
    }
}
