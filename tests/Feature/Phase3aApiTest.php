<?php

namespace Tests\Feature;

use App\Models\LogAudit;
use App\Models\Pegawai;
use App\Models\PenempatanPegawai;
use App\Models\Role;
use App\Models\UnitOrganisasi;
use App\Models\User;
use App\Models\UserRoleScope;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class Phase3aApiTest extends TestCase
{
    use RefreshDatabase;

    private function createUnit(string $jenis = 'SATKER', ?int $parentId = null): UnitOrganisasi
    {
        return UnitOrganisasi::create([
            'parent_id' => $parentId,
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

    /*
    |--------------------------------------------------------------------------
    | Modul 1: Administrasi Pengguna (List & Detail)
    |--------------------------------------------------------------------------
    */

    public function test_super_admin_can_view_all_users(): void
    {
        $superAdmin = $this->createUser();
        $this->assignRole($superAdmin, 'SUPER_ADMIN', null);

        $satkerA = $this->createUnit('SATKER');
        $userA = $this->createUser(['username' => 'user_a']);
        $this->assignRole($userA, 'ADMIN_SATKER', $satkerA->id);

        Sanctum::actingAs($superAdmin);

        $response = $this->getJson('/api/v1/administrasi/pengguna');

        $response->assertOk()
            ->assertJsonStructure([
                'data' => [
                    '*' => ['id', 'username', 'email', 'aktif', 'active_role', 'unit_scope'],
                ],
            ]);
        $this->assertGreaterThanOrEqual(2, count($response->json('data')));
    }

    public function test_admin_satker_can_only_view_users_within_unit_scope(): void
    {
        $satkerA = $this->createUnit('SATKER');
        $satkerB = $this->createUnit('SATKER');

        $adminA = $this->createUser(['username' => 'admin_a']);
        $this->assignRole($adminA, 'ADMIN_SATKER', $satkerA->id);

        $userInA = $this->createUser(['username' => 'user_in_a']);
        $this->assignRole($userInA, 'STAFF', $satkerA->id);

        $userInB = $this->createUser(['username' => 'user_in_b']);
        $this->assignRole($userInB, 'STAFF', $satkerB->id);

        Sanctum::actingAs($adminA);

        $response = $this->getJson('/api/v1/administrasi/pengguna');

        $response->assertOk();
        $usernames = collect($response->json('data'))->pluck('username');
        $this->assertTrue($usernames->contains('admin_a'));
        $this->assertTrue($usernames->contains('user_in_a'));
        $this->assertFalse($usernames->contains('user_in_b'));
    }

    public function test_staff_cannot_access_user_list(): void
    {
        $satker = $this->createUnit('SATKER');
        $staff = $this->createUser();
        $this->assignRole($staff, 'STAFF', $satker->id);

        Sanctum::actingAs($staff);

        $this->getJson('/api/v1/administrasi/pengguna')->assertForbidden();
    }

    public function test_admin_satker_cannot_view_detail_user_outside_scope(): void
    {
        $satkerA = $this->createUnit('SATKER');
        $satkerB = $this->createUnit('SATKER');

        $adminA = $this->createUser();
        $this->assignRole($adminA, 'ADMIN_SATKER', $satkerA->id);

        $userB = $this->createUser();
        $this->assignRole($userB, 'STAFF', $satkerB->id);

        Sanctum::actingAs($adminA);

        $this->getJson("/api/v1/administrasi/pengguna/{$userB->id}")->assertForbidden();
    }

    /*
    |--------------------------------------------------------------------------
    | Modul 2: CRUD Unit Organisasi
    |--------------------------------------------------------------------------
    */

    public function test_super_admin_can_create_valid_hierarchy_unit(): void
    {
        $superAdmin = $this->createUser();
        $this->assignRole($superAdmin, 'SUPER_ADMIN', null);

        Sanctum::actingAs($superAdmin);

        // 1. Buat Satker (root)
        $resSatker = $this->postJson('/api/v1/unit-organisasi', [
            'kode' => 'SATKER-TEST-1',
            'nama' => 'Satuan Kerja Test 1',
            'jenis' => 'SATKER',
            'parent_id' => null,
        ]);
        $resSatker->assertCreated()
            ->assertJsonPath('data.kode', 'SATKER-TEST-1');
        $satkerId = $resSatker->json('data.id');

        // 2. Buat Bidang di bawah Satker
        $resBidang = $this->postJson('/api/v1/unit-organisasi', [
            'kode' => 'BIDANG-TEST-1',
            'nama' => 'Bidang Test 1',
            'jenis' => 'BIDANG',
            'parent_id' => $satkerId,
        ]);
        $resBidang->assertCreated()
            ->assertJsonPath('data.parent_id', $satkerId);
        $bidangId = $resBidang->json('data.id');

        // 3. Buat Subbidang di bawah Bidang
        $resSub = $this->postJson('/api/v1/unit-organisasi', [
            'kode' => 'SUB-TEST-1',
            'nama' => 'Subbidang Test 1',
            'jenis' => 'SUBBIDANG',
            'parent_id' => $bidangId,
        ]);
        $resSub->assertCreated()
            ->assertJsonPath('data.parent_id', $bidangId);
    }

    public function test_create_unit_rejects_invalid_hierarchy(): void
    {
        $superAdmin = $this->createUser();
        $this->assignRole($superAdmin, 'SUPER_ADMIN', null);

        Sanctum::actingAs($superAdmin);

        // Satker tidak boleh punya parent
        $dummy = $this->createUnit('SATKER');
        $this->postJson('/api/v1/unit-organisasi', [
            'kode' => 'SATKER-FAIL',
            'nama' => 'Satker Fail',
            'jenis' => 'SATKER',
            'parent_id' => $dummy->id,
        ])->assertUnprocessable();

        // Bidang wajib punya parent bertipe SATKER
        $bidangParent = $this->createUnit('BIDANG', $dummy->id);
        $this->postJson('/api/v1/unit-organisasi', [
            'kode' => 'BIDANG-FAIL',
            'nama' => 'Bidang Fail',
            'jenis' => 'BIDANG',
            'parent_id' => $bidangParent->id,
        ])->assertUnprocessable();
    }

    public function test_unit_with_active_pegawai_or_child_cannot_be_deactivated(): void
    {
        $superAdmin = $this->createUser();
        $this->assignRole($superAdmin, 'SUPER_ADMIN', null);

        $satker = $this->createUnit('SATKER');
        $bidang = $this->createUnit('BIDANG', $satker->id);

        Sanctum::actingAs($superAdmin);

        // Gagal 409 karena masih punya child sub-unit aktif
        $this->patchJson("/api/v1/unit-organisasi/{$satker->id}/nonaktifkan")
            ->assertStatus(409)
            ->assertJsonPath('message', 'Unit organisasi tidak dapat dinonaktifkan karena masih memiliki sub-unit yang aktif.');

        // Gagal 409 karena ada penempatan pegawai aktif di bidang
        $pegawai = Pegawai::create([
            'nip' => 'PEG-TEST-1',
            'nama' => 'Pegawai Test',
            'email_kontak' => 'test@example.com',
            'jenis_kepegawaian' => 'PNS',
            'aktif' => true,
        ]);

        PenempatanPegawai::create([
            'pegawai_id' => $pegawai->id,
            'unit_id' => $bidang->id,
            'mulai' => now()->subMonth(),
            'selesai' => null,
        ]);

        $this->patchJson("/api/v1/unit-organisasi/{$bidang->id}/nonaktifkan")
            ->assertStatus(409)
            ->assertJsonPath('message', 'Unit organisasi tidak dapat dinonaktifkan karena masih memiliki penempatan pegawai aktif.');
    }

    public function test_admin_satker_can_manage_sub_units_in_own_satker(): void
    {
        $satker = $this->createUnit('SATKER');
        $adminSatker = $this->createUser();
        $this->assignRole($adminSatker, 'ADMIN_SATKER', $satker->id);

        Sanctum::actingAs($adminSatker);

        // 1. ADMIN_SATKER berhasil membuat BIDANG di Satker-nya
        $resBidang = $this->postJson('/api/v1/unit-organisasi', [
            'kode' => 'BIDANG-ADM-1',
            'nama' => 'Bidang Kelola Admin',
            'jenis' => 'BIDANG',
            'parent_id' => $satker->id,
        ]);
        $resBidang->assertCreated()
            ->assertJsonPath('data.parent_id', $satker->id);
        $bidangId = $resBidang->json('data.id');

        // 2. ADMIN_SATKER berhasil membuat SUBBIDANG di bawah BIDANG tersebut
        $resSub = $this->postJson('/api/v1/unit-organisasi', [
            'kode' => 'SUB-ADM-1',
            'nama' => 'Subbidang Kelola Admin',
            'jenis' => 'SUBBIDANG',
            'parent_id' => $bidangId,
        ]);
        $resSub->assertCreated()
            ->assertJsonPath('data.parent_id', $bidangId);
        $subId = $resSub->json('data.id');

        // 3. ADMIN_SATKER berhasil mengubah nama SUBBIDANG
        $this->putJson("/api/v1/unit-organisasi/{$subId}", [
            'nama' => 'Subbidang Kelola Admin Update',
        ])->assertOk()
            ->assertJsonPath('data.nama', 'Subbidang Kelola Admin Update');

        // 4. ADMIN_SATKER berhasil menonaktifkan SUBBIDANG (tanpa child/pegawai)
        $this->patchJson("/api/v1/unit-organisasi/{$subId}/nonaktifkan")
            ->assertOk()
            ->assertJsonPath('data.aktif', false);

        // 5. ADMIN_SATKER berhasil mengaktifkan kembali SUBBIDANG
        $this->patchJson("/api/v1/unit-organisasi/{$subId}/aktifkan-kembali")
            ->assertOk()
            ->assertJsonPath('data.aktif', true);
    }

    public function test_admin_satker_forbidden_to_manage_satker_level_or_outside_scope(): void
    {
        $satkerA = $this->createUnit('SATKER');
        $satkerB = $this->createUnit('SATKER');
        $bidangB = $this->createUnit('BIDANG', $satkerB->id);

        $adminSatkerA = $this->createUser();
        $this->assignRole($adminSatkerA, 'ADMIN_SATKER', $satkerA->id);

        Sanctum::actingAs($adminSatkerA);

        // a. Coba buat unit tingkat SATKER -> wajib 403 Forbidden
        $this->postJson('/api/v1/unit-organisasi', [
            'kode' => 'SATKER-ILLEGAL',
            'nama' => 'Satker Baru Ilegal',
            'jenis' => 'SATKER',
            'parent_id' => null,
        ])->assertForbidden();

        // b. Coba buat unit dengan parent_id di Satker lain (Satker B) -> wajib 403 Forbidden
        $this->postJson('/api/v1/unit-organisasi', [
            'kode' => 'BIDANG-OUTSIDE',
            'nama' => 'Bidang di Luar Satker',
            'jenis' => 'BIDANG',
            'parent_id' => $satkerB->id,
        ])->assertForbidden();

        // c. Coba edit Satker-nya sendiri -> wajib 403 Forbidden
        $this->putJson("/api/v1/unit-organisasi/{$satkerA->id}", [
            'nama' => 'Ubah Nama Satker Sendiri',
        ])->assertForbidden();

        // d. Coba nonaktifkan Satker-nya sendiri -> wajib 403 Forbidden
        $this->patchJson("/api/v1/unit-organisasi/{$satkerA->id}/nonaktifkan")
            ->assertForbidden();

        // e. Coba edit unit milik Satker B -> wajib 403 Forbidden
        $this->putJson("/api/v1/unit-organisasi/{$bidangB->id}", [
            'nama' => 'Ubah Unit Milik Satker Lain',
        ])->assertForbidden();
    }

    /*
    |--------------------------------------------------------------------------
    | Modul 3: Log Audit & Koreksi
    |--------------------------------------------------------------------------
    */

    public function test_super_admin_can_view_log_audit_and_make_correction(): void
    {
        $superAdmin = $this->createUser();
        $this->assignRole($superAdmin, 'SUPER_ADMIN', null);

        Sanctum::actingAs($superAdmin);

        // Buat satu log audit awal
        $log = LogAudit::create([
            'user_id' => $superAdmin->id,
            'aksi' => 'TEST_AKSI',
            'entitas' => 'test_entitas',
            'entitas_id' => 1,
            'data_lama' => ['status' => 'A'],
            'data_baru' => ['status' => 'B'],
            'waktu' => now(),
        ]);

        // 1. GET log-audit list
        $resList = $this->getJson('/api/v1/log-audit');
        $resList->assertOk()
            ->assertJsonStructure(['data' => [['id', 'aksi', 'entitas']]]);

        // 2. GET detail log-audit
        $this->getJson("/api/v1/log-audit/{$log->id}")
            ->assertOk()
            ->assertJsonPath('data.aksi', 'TEST_AKSI');

        // 3. POST koreksi audit
        $resCorrect = $this->postJson("/api/v1/log-audit/{$log->id}/koreksi", [
            'catatan' => 'Koreksi administratif data audit.',
            'data_baru' => ['status' => 'C'],
        ]);

        $resCorrect->assertCreated()
            ->assertJsonPath('data.aksi', 'KOREKSI_AUDIT')
            ->assertJsonPath('data.koreksi_dari_id', $log->id);

        $this->assertDatabaseHas('log_audit', [
            'aksi' => 'KOREKSI_AUDIT',
            'koreksi_dari_id' => $log->id,
        ]);
    }

    public function test_admin_satker_cannot_access_log_audit(): void
    {
        $satker = $this->createUnit('SATKER');
        $admin = $this->createUser();
        $this->assignRole($admin, 'ADMIN_SATKER', $satker->id);

        Sanctum::actingAs($admin);

        $this->getJson('/api/v1/log-audit')->assertForbidden();
    }
}
