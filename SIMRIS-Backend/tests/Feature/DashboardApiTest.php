<?php

namespace Tests\Feature;

use App\Models\Ancaman;
use App\Models\AsesmenRisiko;
use App\Models\Aset;
use App\Models\Kerentanan;
use App\Models\KlasifikasiInformasi;
use App\Models\KategoriAset;
use App\Models\MatriksRisiko;
use App\Models\Pegawai;
use App\Models\PenempatanPegawai;
use App\Models\PenilaianRisiko;
use App\Models\PeriodePenilaian;
use App\Models\RencanaPenanganan;
use App\Models\ReviewAsesmen;
use App\Models\Risiko;
use App\Models\Role;
use App\Models\SumberAset;
use App\Models\SeriAsesmen;
use App\Models\SkalaDampak;
use App\Models\SkalaKemungkinan;
use App\Models\SumberAncaman;
use App\Models\TingkatRisiko;
use App\Models\UnitOrganisasi;
use App\Models\User;
use App\Models\UserRoleScope;
use App\Models\VersiMetodeRisiko;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class DashboardApiTest extends TestCase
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

    private function setupMetodeRisiko(): VersiMetodeRisiko
    {
        $metode = VersiMetodeRisiko::create([
            'kode_versi' => 'TEST-MR-1',
            'nama' => 'Metode Test',
            'deskripsi' => 'Metode Test',
            'dibekukan' => true,
            'dibekukan_pada' => now(),
        ]);

        $kemungkinan = SkalaKemungkinan::create([
            'versi_metode_id' => $metode->id,
            'nilai' => 1,
            'nama' => 'Rendah',
            'deskripsi' => 'Rendah',
        ]);

        $dampak = SkalaDampak::create([
            'versi_metode_id' => $metode->id,
            'nilai' => 1,
            'nama' => 'Rendah',
            'deskripsi' => 'Rendah',
        ]);

        $tingkat = TingkatRisiko::create([
            'versi_metode_id' => $metode->id,
            'kode' => 'L',
            'nama' => 'Low',
            'urutan' => 1,
        ]);

        MatriksRisiko::create([
            'versi_metode_id' => $metode->id,
            'kemungkinan_id' => $kemungkinan->id,
            'dampak_id' => $dampak->id,
            'tingkat_risiko_id' => $tingkat->id,
            'skor' => 1,
            'rekomendasi_keputusan' => 'MENERIMA',
        ]);

        return $metode;
    }

    public function test_dashboard_summary_returns_aggregated_metrics_scoped_to_user(): void
    {
        $satkerA = $this->createUnit('SATKER');
        $satkerB = $this->createUnit('SATKER');

        $user = $this->createUser();
        $this->assignRole($user, 'ADMIN_SATKER', $satkerA->id);

        $sumber = SumberAset::create([
            'kode' => 'SRC-1',
            'nama' => 'Sumber 1',
        ]);

        $kategori = KategoriAset::create([
            'kode' => 'KAT-1',
            'nama' => 'Kategori 1',
        ]);

        $klasifikasi = KlasifikasiInformasi::create([
            'kode' => 'RESTRICTED',
            'nama' => 'Terbatas',
            'deskripsi' => 'Terbatas',
        ]);

        // Aset di Satker A
        Aset::create([
            'sumber_id' => $sumber->id,
            'kategori_id' => $kategori->id,
            'unit_pemilik_id' => $satkerA->id,
            'klasifikasi_informasi_id' => $klasifikasi->id,
            'kode_aset' => 'AST-A1',
            'nama' => 'Laptop Satker A',
            'deskripsi' => 'Deskripsi Laptop Satker A',
            'merk' => 'DELL',
            'nomor_seri' => 'SN-A1',
            'jumlah' => 1,
            'kondisi' => 'BAIK',
            'lokasi' => 'Gedung A',
            'tanggal_pengadaan' => '2026-01-01',
            'status' => 'AKTIF',
        ]);

        // Aset di Satker B (tidak boleh terhitung)
        Aset::create([
            'sumber_id' => $sumber->id,
            'kategori_id' => $kategori->id,
            'unit_pemilik_id' => $satkerB->id,
            'klasifikasi_informasi_id' => $klasifikasi->id,
            'kode_aset' => 'AST-B1',
            'nama' => 'Laptop Satker B',
            'deskripsi' => 'Deskripsi Laptop Satker B',
            'merk' => 'DELL',
            'nomor_seri' => 'SN-B1',
            'jumlah' => 1,
            'kondisi' => 'BAIK',
            'lokasi' => 'Gedung B',
            'tanggal_pengadaan' => '2026-01-01',
            'status' => 'AKTIF',
        ]);

        Sanctum::actingAs($user);

        $response = $this->getJson('/api/v1/dashboard/summary');

        $response->assertOk()
            ->assertJsonPath('data.ringkasan_aset.total_aktif', 1)
            ->assertJsonPath('data.ringkasan_aset.per_klasifikasi.0.kode', 'RESTRICTED')
            ->assertJsonPath('data.ringkasan_aset.per_klasifikasi.0.jumlah', 1);
    }

    public function test_dashboard_summary_rejects_unit_outside_scope(): void
    {
        $satkerA = $this->createUnit('SATKER');
        $satkerB = $this->createUnit('SATKER');

        $user = $this->createUser();
        $this->assignRole($user, 'ADMIN_SATKER', $satkerA->id);

        Sanctum::actingAs($user);

        $response = $this->getJson('/api/v1/dashboard/summary?unit_id='.$satkerB->id);

        $response->assertStatus(403)
            ->assertJsonPath('message', 'Unit organisasi di luar cakupan kewenangan Anda.');
    }

    public function test_dashboard_heatmap_returns_complete_grid(): void
    {
        $metode = $this->setupMetodeRisiko();
        $satker = $this->createUnit('SATKER');

        $user = $this->createUser();
        $this->assignRole($user, 'ADMIN_SATKER', $satker->id);

        Sanctum::actingAs($user);

        $response = $this->getJson('/api/v1/dashboard/heatmap?versi_metode_id='.$metode->id);

        $response->assertOk()
            ->assertJsonPath('data.versi_metode.id', $metode->id)
            ->assertJsonPath('data.jenis_penilaian', 'RESIDUAL')
            ->assertJsonCount(1, 'data.grid')
            ->assertJsonPath('data.grid.0.jumlah_risiko', 0);
    }

    public function test_antrean_review_workflow_and_isolation(): void
    {
        $satker = $this->createUnit('SATKER');
        $bidang = $this->createUnit('BIDANG', $satker->id);
        $subbidang = $this->createUnit('SUBBIDANG', $bidang->id);

        $otherSatker = $this->createUnit('SATKER');
        $otherSub = $this->createUnit('SUBBIDANG', $otherSatker->id);

        // Pengguna
        $staff = $this->createUser(['username' => 'staff1']);
        $this->assignRole($staff, 'STAFF', $subbidang->id);

        $kasub = $this->createUser(['username' => 'kasub1']);
        $this->assignRole($kasub, 'KASUB', $subbidang->id);

        $kabid = $this->createUser(['username' => 'kabid1']);
        $this->assignRole($kabid, 'KABID', $bidang->id);

        $kasatker = $this->createUser(['username' => 'kasatker1']);
        $this->assignRole($kasatker, 'KASATKER', $satker->id);

        $kasubOther = $this->createUser(['username' => 'kasub_other']);
        $this->assignRole($kasubOther, 'KASUB', $otherSub->id);

        // Buat seri, periode, dan asesmen
        $seri = SeriAsesmen::create(['kode' => 'S1', 'nama' => 'Seri 1']);
        $periode = PeriodePenilaian::create([
            'unit_id' => $subbidang->id,
            'nama_periode' => 'P1',
            'dibuat_oleh' => $staff->id,
            'tanggal_mulai' => now()->toDateString(),
            'tanggal_selesai' => now()->addMonth()->toDateString(),
            'status' => 'AKTIF',
            'dibuat_pada' => now(),
            'diperbarui_pada' => now(),
        ]);
        $metode = $this->setupMetodeRisiko();

        $asesmen = AsesmenRisiko::create([
            'seri_asesmen_id' => $seri->id,
            'versi_sebelumnya_id' => null,
            'periode_id' => $periode->id,
            'unit_id' => $subbidang->id,
            'versi_metode_id' => $metode->id,
            'dibuat_oleh' => $staff->id,
            'tujuan' => 'Test',
            'ruang_lingkup' => 'Test',
            'status' => 'DIAJUKAN',
            'nomor_versi' => 1,
            'dibuat_pada' => now(),
        ]);

        // 1. KASUB di unit terkait melihat asesmen berstatus DIAJUKAN
        Sanctum::actingAs($kasub);
        $resKasub = $this->getJson('/api/v1/asesmen/antrean-review');
        $resKasub->assertOk()->assertJsonCount(1, 'data');
        $this->assertSame($asesmen->id, $resKasub->json('data.0.id'));

        // 2. KASUB di unit lain TIDAK boleh melihat asesmen ini (Isolasi Unit)
        Sanctum::actingAs($kasubOther);
        $resKasubOther = $this->getJson('/api/v1/asesmen/antrean-review');
        $resKasubOther->assertOk()->assertJsonCount(0, 'data');

        // 3. KABID dan KASATKER belum melihat asesmen karena belum di-review KASUB
        Sanctum::actingAs($kabid);
        $this->getJson('/api/v1/asesmen/antrean-review')->assertOk()->assertJsonCount(0, 'data');

        Sanctum::actingAs($kasatker);
        $this->getJson('/api/v1/asesmen/antrean-review')->assertOk()->assertJsonCount(0, 'data');

        // 4. KASUB menyetujui asesmen
        ReviewAsesmen::create([
            'asesmen_id' => $asesmen->id,
            'reviewer_id' => $kasub->id,
            'tahap' => 'KASUB',
            'keputusan' => 'DISETUJUI',
            'catatan' => 'OK Kasub',
            'waktu' => now(),
        ]);
        $asesmen->update(['status' => 'DIREVIU']);

        // Sekarang KABID harus melihat asesmen, KASUB dan KASATKER tidak melihat
        Sanctum::actingAs($kasub);
        $this->getJson('/api/v1/asesmen/antrean-review')->assertOk()->assertJsonCount(0, 'data');

        Sanctum::actingAs($kabid);
        $resKabid = $this->getJson('/api/v1/asesmen/antrean-review');
        $resKabid->assertOk()->assertJsonCount(1, 'data');

        Sanctum::actingAs($kasatker);
        $this->getJson('/api/v1/asesmen/antrean-review')->assertOk()->assertJsonCount(0, 'data');

        // 5. KABID menyetujui asesmen
        ReviewAsesmen::create([
            'asesmen_id' => $asesmen->id,
            'reviewer_id' => $kabid->id,
            'tahap' => 'KABID',
            'keputusan' => 'DISETUJUI',
            'catatan' => 'OK Kabid',
            'waktu' => now(),
        ]);

        // Sekarang KASATKER melihat asesmen, KASUB dan KABID tidak melihat
        Sanctum::actingAs($kabid);
        $this->getJson('/api/v1/asesmen/antrean-review')->assertOk()->assertJsonCount(0, 'data');

        Sanctum::actingAs($kasatker);
        $resKasatker = $this->getJson('/api/v1/asesmen/antrean-review');
        $resKasatker->assertOk()->assertJsonCount(1, 'data');

        // 6. Skenario Pengembalian oleh KASATKER lalu Submit Ulang
        ReviewAsesmen::create([
            'asesmen_id' => $asesmen->id,
            'reviewer_id' => $kasatker->id,
            'tahap' => 'KASATKER',
            'keputusan' => 'DIKEMBALIKAN',
            'catatan' => 'Perbaiki poin 2',
            'waktu' => now(),
        ]);
        $asesmen->update(['status' => 'DIKEMBALIKAN']);

        // Staff submit ulang -> status DIAJUKAN
        $asesmen->update(['status' => 'DIAJUKAN']);

        // KASATKER dan KABID TIDAK boleh melihat asesmen sebelum KASUB & KABID menyetujui ulang
        Sanctum::actingAs($kasatker);
        $this->getJson('/api/v1/asesmen/antrean-review')->assertOk()->assertJsonCount(0, 'data');

        Sanctum::actingAs($kabid);
        $this->getJson('/api/v1/asesmen/antrean-review')->assertOk()->assertJsonCount(0, 'data');

        // KASUB melihat lagi asesmen untuk siklus baru
        Sanctum::actingAs($kasub);
        $this->getJson('/api/v1/asesmen/antrean-review')->assertOk()->assertJsonCount(1, 'data');
    }

    public function test_staff_cannot_access_review_queue(): void
    {
        $satker = $this->createUnit('SATKER');
        $staff = $this->createUser();
        $this->assignRole($staff, 'STAFF', $satker->id);

        Sanctum::actingAs($staff);

        $this->getJson('/api/v1/asesmen/antrean-review')
            ->assertStatus(403)
            ->assertJsonPath('message', 'Role Anda tidak memiliki akses ke antrean review asesmen.');
    }
}
