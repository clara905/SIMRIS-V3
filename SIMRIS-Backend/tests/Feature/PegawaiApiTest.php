<?php

namespace Tests\Feature;

use App\Models\Pegawai;
use App\Models\PenempatanPegawai;
use App\Models\Role;
use App\Models\UnitOrganisasi;
use App\Models\User;
use App\Models\UserRoleScope;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class PegawaiApiTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        foreach ([
            'SUPER_ADMIN',
            'ADMIN_SATKER',
            'KASUB',
        ] as $code) {
            Role::create([
                'kode' => $code,
                'nama' => $code,
            ]);
        }
    }

    public function test_unauthenticated_user_cannot_access_pegawai_api(): void
    {
        $this->getJson('/api/v1/pegawai')
            ->assertUnauthorized();

        $this->postJson('/api/v1/pegawai', [])
            ->assertUnauthorized();
    }

    public function test_super_admin_can_create_pegawai(): void
    {
        $user = $this->createUser();
        $this->assignRole($user, 'SUPER_ADMIN');

        $unit = $this->createUnit('SATKER');

        $this->actingAs($user)
            ->postJson('/api/v1/pegawai', [
                'nip' => '199001012020011001',
                'nama' => 'Pegawai Pengujian',
                'email_kontak' => 'pegawai@example.com',
                'jenis_kepegawaian' => 'PNS',
                'unit_id' => $unit->id,
                'tanggal_mulai' => today()->toDateString(),
            ])
            ->assertCreated()
            ->assertJsonPath('data.nip', '199001012020011001')
            ->assertJsonPath('data.nama', 'Pegawai Pengujian');

        $this->assertDatabaseHas('pegawai', [
            'nip' => '199001012020011001',
            'aktif' => true,
        ]);

        $pegawai = Pegawai::where('nip', '199001012020011001')->firstOrFail();

        $this->assertTrue(
            PenempatanPegawai::query()
                ->where('pegawai_id', $pegawai->id)
                ->where('unit_id', $unit->id)
                ->whereDate('mulai', today())
                ->whereNull('selesai')
                ->exists()
        );

        $this->assertDatabaseHas('log_audit', [
            'aksi' => 'CREATE_PEGAWAI',
            'entitas' => 'pegawai',
        ]);

        $this->assertDatabaseHas('log_audit', [
            'aksi' => 'ASSIGN_PLACEMENT',
            'entitas' => 'penempatan_pegawai',
        ]);
    }

    public function test_admin_satker_can_create_pegawai_in_own_scope(): void
    {
        $user = $this->createUser();
        $satker = $this->createUnit('SATKER');
        $bidang = $this->createUnit('BIDANG', $satker->id);

        $this->assignRole($user, 'ADMIN_SATKER', $satker->id);

        $this->actingAs($user)
            ->postJson('/api/v1/pegawai', [
                'nip' => '199001012020011002',
                'nama' => 'Pegawai Satker',
                'jenis_kepegawaian' => 'PPPK',
                'unit_id' => $bidang->id,
                'tanggal_mulai' => today()->toDateString(),
            ])
            ->assertCreated();
    }

    public function test_admin_satker_cannot_create_pegawai_outside_scope(): void
    {
        $user = $this->createUser();

        $satkerA = $this->createUnit('SATKER');
        $satkerB = $this->createUnit('SATKER');

        $this->assignRole($user, 'ADMIN_SATKER', $satkerA->id);

        $this->actingAs($user)
            ->postJson('/api/v1/pegawai', [
                'nip' => '199001012020011003',
                'nama' => 'Pegawai Luar Satker',
                'jenis_kepegawaian' => 'PNS',
                'unit_id' => $satkerB->id,
                'tanggal_mulai' => today()->toDateString(),
            ])
            ->assertUnprocessable();

        $this->assertDatabaseMissing('pegawai', [
            'nip' => '199001012020011003',
        ]);
    }

    public function test_kasub_cannot_create_pegawai(): void
    {
        $user = $this->createUser();
        $unit = $this->createUnit('SUBBIDANG');

        $this->assignRole($user, 'KASUB', $unit->id);

        $this->actingAs($user)
            ->postJson('/api/v1/pegawai', [
                'nip' => '199001012020011004',
                'nama' => 'Pegawai Kasub',
                'jenis_kepegawaian' => 'PNS',
                'unit_id' => $unit->id,
                'tanggal_mulai' => today()->toDateString(),
            ])
            ->assertForbidden();
    }

    public function test_duplicate_nip_is_rejected(): void
    {
        $user = $this->createUser();
        $this->assignRole($user, 'SUPER_ADMIN');

        $unit = $this->createUnit('SATKER');

        Pegawai::create([
            'nip' => '199001012020011005',
            'nama' => 'Pegawai Lama',
            'jenis_kepegawaian' => 'PNS',
            'aktif' => true,
        ]);

        $this->actingAs($user)
            ->postJson('/api/v1/pegawai', [
                'nip' => '199001012020011005',
                'nama' => 'Pegawai Baru',
                'jenis_kepegawaian' => 'PNS',
                'unit_id' => $unit->id,
                'tanggal_mulai' => today()->toDateString(),
            ])
            ->assertUnprocessable();
    }

    public function test_super_admin_can_view_pegawai_list(): void
    {
        $user = $this->createUser();
        $this->assignRole($user, 'SUPER_ADMIN');

        Pegawai::create([
            'nip' => '199001012020011006',
            'nama' => 'Pegawai Daftar',
            'jenis_kepegawaian' => 'PNS',
            'aktif' => true,
        ]);

        $this->actingAs($user)
            ->getJson('/api/v1/pegawai')
            ->assertOk()
            ->assertJsonFragment([
                'nip' => '199001012020011006',
            ]);
    }

    public function test_super_admin_cannot_update_pegawai(): void
    {
        $user = $this->createUser();
        $this->assignRole($user, 'SUPER_ADMIN');

        $pegawai = $this->createPegawai();

        $this->actingAs($user)
            ->putJson("/api/v1/pegawai/{$pegawai->id}", [
                'nip' => $pegawai->nip,
                'nama' => 'Nama Diperbarui',
                'email_kontak' => 'baru@example.com',
                'jenis_kepegawaian' => 'PPPK',
            ])
            ->assertForbidden();
    }

    public function test_super_admin_cannot_deactivate_pegawai(): void
    {
        $user = $this->createUser();
        $this->assignRole($user, 'SUPER_ADMIN');

        $unit = $this->createUnit('SATKER');
        $pegawai = $this->createPegawai();

        $pegawai->penempatan()->create([
            'unit_id' => $unit->id,
            'mulai' => today()->subMonth()->toDateString(),
            'selesai' => null,
        ]);

        $this->actingAs($user)
            ->patchJson(
                "/api/v1/pegawai/{$pegawai->id}/nonaktifkan",
                [
                    'tanggal_selesai' => today()->toDateString(),
                    'catatan' => 'Data dummy dinonaktifkan.',
                ]
            )
            ->assertForbidden();
    }

    public function test_create_pegawai_rejects_nip_containing_letters(): void
    {
        $user = $this->createUser();
        $this->assignRole($user, 'SUPER_ADMIN');

        $unit = $this->createUnit('SATKER');

        $this->actingAs($user)
            ->postJson('/api/v1/pegawai', [
                'nip' => '19900101ABCDEF',
                'nama' => 'Pegawai NIP Huruf',
                'jenis_kepegawaian' => 'PNS',
                'unit_id' => $unit->id,
                'tanggal_mulai' => today()->toDateString(),
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['nip'])
            ->assertJsonFragment([
                'nip' => ['NIP/NRP hanya boleh berupa angka dan maksimal 18 digit.'],
            ]);
    }

    public function test_create_pegawai_rejects_nip_exceeding_18_digits(): void
    {
        $user = $this->createUser();
        $this->assignRole($user, 'SUPER_ADMIN');

        $unit = $this->createUnit('SATKER');

        $this->actingAs($user)
            ->postJson('/api/v1/pegawai', [
                'nip' => '199001012020011001123', // 21 digit
                'nama' => 'Pegawai NIP Terlalu Panjang',
                'jenis_kepegawaian' => 'PNS',
                'unit_id' => $unit->id,
                'tanggal_mulai' => today()->toDateString(),
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['nip'])
            ->assertJsonFragment([
                'nip' => ['NIP/NRP hanya boleh berupa angka dan maksimal 18 digit.'],
            ]);
    }

    public function test_index_supports_q_search_unit_descendant_scope_and_aktif_filters(): void
    {
        $satkerA = $this->createUnit('SATKER');
        $bidangA = $this->createUnit('BIDANG', $satkerA->id);
        $subbidangA = $this->createUnit('SUBBIDANG', $bidangA->id);
        $satkerB = $this->createUnit('SATKER');

        $pegawaiSatkerA = Pegawai::create([
            'nip' => '198801012020011001',
            'nama' => 'Budi Santoso',
            'email_kontak' => 'budi.santoso@kemhan.go.id',
            'jenis_kepegawaian' => 'PNS',
            'aktif' => true,
        ]);
        $pegawaiSatkerA->penempatan()->create([
            'unit_id' => $satkerA->id,
            'mulai' => today()->subMonth()->toDateString(),
            'selesai' => null,
        ]);

        $pegawaiSubA = Pegawai::create([
            'nip' => '198902022020011002',
            'nama' => 'Siti Rahmawati',
            'email_kontak' => 'SITI.RAHMA@kemhan.go.id',
            'jenis_kepegawaian' => 'PPPK',
            'aktif' => false,
        ]);
        $pegawaiSubA->penempatan()->create([
            'unit_id' => $subbidangA->id,
            'mulai' => today()->subMonth()->toDateString(),
            'selesai' => null,
        ]);

        $pegawaiSatkerB = Pegawai::create([
            'nip' => '199003032020011003',
            'nama' => 'Andi Wijaya',
            'email_kontak' => 'andi.wijaya@kemhan.go.id',
            'jenis_kepegawaian' => 'PNS',
            'aktif' => true,
        ]);
        $pegawaiSatkerB->penempatan()->create([
            'unit_id' => $satkerB->id,
            'mulai' => today()->subMonth()->toDateString(),
            'selesai' => null,
        ]);

        $superAdmin = $this->createUser();
        $this->assignRole($superAdmin, 'SUPER_ADMIN');

        // 1. Tanpa filter aktif: tampilkan seluruh status (aktif & nonaktif)
        $this->actingAs($superAdmin)
            ->getJson('/api/v1/pegawai')
            ->assertOk()
            ->assertJsonCount(3, 'data');

        // 2. Filter q / search terhadap nama, nip, dan email_kontak case-insensitive
        $this->actingAs($superAdmin)
            ->getJson('/api/v1/pegawai?q=siti.rahma')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.nip', '198902022020011002');

        $this->actingAs($superAdmin)
            ->getJson('/api/v1/pegawai?search=198801012020')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.nama', 'Budi Santoso');

        // 3. Filter aktif / status
        $this->actingAs($superAdmin)
            ->getJson('/api/v1/pegawai?aktif=1')
            ->assertOk()
            ->assertJsonCount(2, 'data');

        $this->actingAs($superAdmin)
            ->getJson('/api/v1/pegawai?aktif=false')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.nip', '198902022020011002');

        $this->actingAs($superAdmin)
            ->getJson('/api/v1/pegawai?status=NONAKTIF')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.nip', '198902022020011002');

        // 4. Filter unit_id: SATKER mencakup descendant (BIDANG & SUBBIDANG), SUBBIDANG hanya dirinya
        $this->actingAs($superAdmin)
            ->getJson("/api/v1/pegawai?unit_id={$satkerA->id}")
            ->assertOk()
            ->assertJsonCount(2, 'data');

        $this->actingAs($superAdmin)
            ->getJson("/api/v1/pegawai?unit_id={$bidangA->id}")
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.nip', '198902022020011002');

        $this->actingAs($superAdmin)
            ->getJson("/api/v1/pegawai?unit_id={$subbidangA->id}")
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.nip', '198902022020011002');

        // 5. ADMIN_SATKER ditolak 403 bila memfilter unit_id di luar scope
        $adminSatkerA = $this->createUser();
        $this->assignRole($adminSatkerA, 'ADMIN_SATKER', $satkerA->id);

        $this->actingAs($adminSatkerA)
            ->getJson("/api/v1/pegawai?unit_id={$satkerA->id}&aktif=true")
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.nip', '198801012020011001');

        $this->actingAs($adminSatkerA)
            ->getJson("/api/v1/pegawai?unit_id={$satkerB->id}")
            ->assertForbidden();
    }

    private function createUser(): User
    {
        return User::create([
            'pegawai_id' => null,
            'username' => fake()->unique()->userName(),
            'email' => fake()->unique()->safeEmail(),
            'firebase_uid' => fake()->unique()->uuid(),
            'aktif' => true,
        ]);
    }

    private function createUnit(
        string $jenis,
        ?int $parentId = null
    ): UnitOrganisasi {
        return UnitOrganisasi::create([
            'parent_id' => $parentId,
            'kode' => fake()->unique()->bothify('UNIT-####'),
            'nama' => 'Unit Pengujian',
            'jenis' => $jenis,
            'aktif' => true,
        ]);
    }

    private function createPegawai(): Pegawai
    {
        return Pegawai::create([
            'nip' => fake()->unique()->numerify('##################'),
            'nama' => fake()->name(),
            'jenis_kepegawaian' => 'PNS',
            'aktif' => true,
        ]);
    }

    private function assignRole(
        User $user,
        string $roleCode,
        ?int $unitId = null
    ): void {
        $role = Role::where('kode', $roleCode)->firstOrFail();

        UserRoleScope::create([
            'user_id' => $user->id,
            'role_id' => $role->id,
            'unit_id' => $unitId,
            'mulai' => now()->subDay(),
            'selesai' => null,
        ]);
    }
}
