<?php

namespace Tests\Feature;

use App\Models\Ancaman;
use App\Models\AsesmenRisiko;
use App\Models\Dokumen;
use App\Models\JenisAncaman;
use App\Models\JenisKerentanan;
use App\Models\Kerentanan;
use App\Models\KontrolKeamanan;
use App\Models\Pegawai;
use App\Models\PenempatanPegawai;
use App\Models\PeriodePenilaian;
use App\Models\RencanaPenanganan;
use App\Models\Risiko;
use App\Models\Role;
use App\Models\SeriAsesmen;
use App\Models\Sop;
use App\Models\SopVersi;
use App\Models\StandarKontrol;
use App\Models\SumberAncaman;
use App\Models\UnitOrganisasi;
use App\Models\User;
use App\Models\UserRoleScope;
use App\Models\VersiMetodeRisiko;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class Phase3bApiTest extends TestCase
{
    use RefreshDatabase;

    private User $superAdmin;
    private User $adminSatker;
    private User $kasatker;
    private User $kabid;
    private User $kasub;
    private User $staff;

    private UnitOrganisasi $satker;
    private UnitOrganisasi $bidang;
    private UnitOrganisasi $subbidang;
    private UnitOrganisasi $satkerLain;

    private VersiMetodeRisiko $metodeBeku;
    private VersiMetodeRisiko $metodeDraft;
    private SeriAsesmen $seriAsesmen;
    private PeriodePenilaian $periodeAktif;

    protected function setUp(): void
    {
        parent::setUp();

        // 1. Roles
        $roles = [
            'SUPER_ADMIN' => Role::create(['kode' => 'SUPER_ADMIN', 'nama' => 'Super Administrator']),
            'ADMIN_SATKER' => Role::create(['kode' => 'ADMIN_SATKER', 'nama' => 'Admin Satker']),
            'KASATKER' => Role::create(['kode' => 'KASATKER', 'nama' => 'Kepala Satker']),
            'KABID' => Role::create(['kode' => 'KABID', 'nama' => 'Kepala Bidang']),
            'KASUB' => Role::create(['kode' => 'KASUB', 'nama' => 'Kepala Subbidang']),
            'STAFF' => Role::create(['kode' => 'STAFF', 'nama' => 'Staf Pelaksana']),
        ];

        // 2. Units
        $this->satker = UnitOrganisasi::create(['kode' => 'SATKER-01', 'nama' => 'Satuan Kerja Utama', 'jenis' => 'SATKER', 'aktif' => true]);
        $this->bidang = UnitOrganisasi::create(['kode' => 'BID-01', 'nama' => 'Bidang TI', 'jenis' => 'BIDANG', 'parent_id' => $this->satker->id, 'aktif' => true]);
        $this->subbidang = UnitOrganisasi::create(['kode' => 'SUB-01', 'nama' => 'Subbidang Siber', 'jenis' => 'SUBBIDANG', 'parent_id' => $this->bidang->id, 'aktif' => true]);
        $this->satkerLain = UnitOrganisasi::create(['kode' => 'SATKER-02', 'nama' => 'Satker Lain', 'jenis' => 'SATKER', 'aktif' => true]);

        // 3. Users & Pegawai
        $this->superAdmin = $this->createUserWithRole($roles['SUPER_ADMIN'], null);
        $this->adminSatker = $this->createUserWithRole($roles['ADMIN_SATKER'], $this->satker);
        $this->kasatker = $this->createUserWithRole($roles['KASATKER'], $this->satker);
        $this->kabid = $this->createUserWithRole($roles['KABID'], $this->bidang);
        $this->kasub = $this->createUserWithRole($roles['KASUB'], $this->subbidang);
        $this->staff = $this->createUserWithRole($roles['STAFF'], $this->subbidang);

        // 4. Metode Risiko (Beku & Draft)
        $this->metodeBeku = VersiMetodeRisiko::create([
            'kode_versi' => 'MR-BEKU',
            'nama' => 'Metode Risiko Beku',
            'dibekukan' => true,
            'dibuat_pada' => now(),
        ]);

        $this->metodeDraft = VersiMetodeRisiko::create([
            'kode_versi' => 'MR-DRAFT',
            'nama' => 'Metode Risiko Draft',
            'dibekukan' => false,
            'dibuat_pada' => now(),
        ]);

        // 5. Seri Asesmen
        $this->seriAsesmen = SeriAsesmen::create([
            'kode' => 'SERI-2026',
            'nama' => 'Seri Asesmen Tahunan 2026',
        ]);

        // 6. Periode Penilaian
        $this->periodeAktif = PeriodePenilaian::create([
            'unit_id' => $this->satker->id,
            'dibuat_oleh' => $this->kasatker->id,
            'nama_periode' => 'Periode Aktif 2026',
            'tanggal_mulai' => now()->toDateString(),
            'tanggal_selesai' => now()->addMonths(6)->toDateString(),
            'status' => 'AKTIF',
            'dibuat_pada' => now(),
            'diperbarui_pada' => now(),
        ]);
    }

    private function createUserWithRole(Role $role, ?UnitOrganisasi $unit): User
    {
        $pegawai = Pegawai::create([
            'nip' => 'NIP_' . uniqid(),
            'nama' => 'Pegawai ' . $role->kode,
            'jenis_kepegawaian' => 'PNS',
            'aktif' => true,
        ]);

        $user = User::create([
            'pegawai_id' => $pegawai->id,
            'username' => 'user_' . strtolower($role->kode) . '_' . uniqid(),
            'email' => 'user_' . strtolower($role->kode) . '_' . uniqid() . '@simris.test',
            'firebase_uid' => 'fb_' . uniqid(),
            'aktif' => true,
        ]);

        $pegawai->update(['user_id' => $user->id]);

        if ($unit !== null) {
            PenempatanPegawai::create([
                'pegawai_id' => $pegawai->id,
                'unit_id' => $unit->id,
                'mulai' => now()->subDay()->toDateString(),
                'selesai' => null,
            ]);
        }

        UserRoleScope::create([
            'user_id' => $user->id,
            'role_id' => $role->id,
            'unit_id' => $unit?->id,
            'mulai' => now()->subDay()->toDateString(),
            'selesai' => null,
            'aktif' => true,
        ]);

        return $user;
    }

    public function test_periode_penilaian_rbac_kasatker_only_and_lifecycle(): void
    {
        // Staff dilarang membuat periode penilaian (403)
        $this->actingAs($this->staff, 'sanctum')
            ->postJson('/api/v1/periode-penilaian', [
                'unit_id' => $this->satker->id,
                'nama_periode' => 'Periode Ilegal Staf',
                'tanggal_mulai' => now()->toDateString(),
                'tanggal_selesai' => now()->addMonth()->toDateString(),
            ])
            ->assertStatus(403);

        // Kasatker berhasil membuat periode
        $res = $this->actingAs($this->kasatker, 'sanctum')
            ->postJson('/api/v1/periode-penilaian', [
                'unit_id' => $this->satker->id,
                'nama_periode' => 'Periode Semester II',
                'tanggal_mulai' => now()->toDateString(),
                'tanggal_selesai' => now()->addMonth()->toDateString(),
                'status' => 'DRAFT',
            ])
            ->assertStatus(201);

        $periodeId = $res->json('data.id');

        // Transisi status: DRAFT -> AKTIF
        $this->actingAs($this->kasatker, 'sanctum')
            ->patchJson("/api/v1/periode-penilaian/{$periodeId}/status", ['status' => 'AKTIF'])
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'AKTIF');

        // Transisi status ilegal: AKTIF -> DRAFT ditolak (422)
        $this->actingAs($this->kasatker, 'sanctum')
            ->patchJson("/api/v1/periode-penilaian/{$periodeId}/status", ['status' => 'DRAFT'])
            ->assertStatus(422);
    }

    public function test_seri_asesmen_created_by_staff_only(): void
    {
        // Kasatker dilarang buat seri asesmen (403)
        $this->actingAs($this->kasatker, 'sanctum')
            ->postJson('/api/v1/seri-asesmen', [
                'kode' => 'SERI-KASATKER',
                'nama' => 'Seri Dibuat Kasatker',
            ])
            ->assertStatus(403);

        // Staff berhasil buat seri asesmen
        $this->actingAs($this->staff, 'sanctum')
            ->postJson('/api/v1/seri-asesmen', [
                'kode' => 'SERI-STAFF-01',
                'nama' => 'Seri Khusus Unit Siber',
            ])
            ->assertStatus(201);
    }

    public function test_asesmen_creation_requires_frozen_method_and_active_periode(): void
    {
        // Gagal jika metode belum dibekukan (422)
        $this->actingAs($this->staff, 'sanctum')
            ->postJson('/api/v1/asesmen', [
                'seri_asesmen_id' => $this->seriAsesmen->id,
                'periode_id' => $this->periodeAktif->id,
                'versi_metode_id' => $this->metodeDraft->id,
                'unit_id' => $this->subbidang->id,
                'tujuan' => 'Tujuan Uji',
                'ruang_lingkup' => 'Ruang Lingkup Uji',
            ])
            ->assertStatus(422)
            ->assertJsonPath('message', 'Versi metode risiko harus dalam status dibekukan untuk digunakan dalam asesmen.');

        // Berhasil dengan metode beku & periode aktif
        $res = $this->actingAs($this->staff, 'sanctum')
            ->postJson('/api/v1/asesmen', [
                'seri_asesmen_id' => $this->seriAsesmen->id,
                'periode_id' => $this->periodeAktif->id,
                'versi_metode_id' => $this->metodeBeku->id,
                'unit_id' => $this->subbidang->id,
                'tujuan' => 'Tujuan Asesmen 1',
                'ruang_lingkup' => 'Ruang Lingkup 1',
            ])
            ->assertStatus(201);

        $asesmenId = $res->json('data.id');
        $this->assertEquals(1, $res->json('data.nomor_versi'));
        $this->assertEquals('DRAFT', $res->json('data.status'));
    }

    public function test_asesmen_revision_branching_prevention(): void
    {
        $asesmen = AsesmenRisiko::create([
            'seri_asesmen_id' => $this->seriAsesmen->id,
            'versi_sebelumnya_id' => null,
            'periode_id' => $this->periodeAktif->id,
            'unit_id' => $this->subbidang->id,
            'versi_metode_id' => $this->metodeBeku->id,
            'dibuat_oleh' => $this->staff->id,
            'tujuan' => 'Asesmen V1',
            'ruang_lingkup' => 'Lingkup V1',
            'status' => 'DISAHKAN',
            'nomor_versi' => 1,
            'dibuat_pada' => now(),
        ]);

        // Revisi pertama sukses
        $res = $this->actingAs($this->staff, 'sanctum')
            ->postJson("/api/v1/asesmen/{$asesmen->id}/revisi", [
                'tujuan' => 'Revisi Asesmen V2',
            ])
            ->assertStatus(201);

        $this->assertEquals(2, $res->json('data.nomor_versi'));
        $this->assertEquals($asesmen->id, $res->json('data.versi_sebelumnya_id'));

        // Upaya cabang revisi kedua dari V1 yang sama harus ditolak (409)
        $this->actingAs($this->staff, 'sanctum')
            ->postJson("/api/v1/asesmen/{$asesmen->id}/revisi", [
                'tujuan' => 'Cabang Ilegal',
            ])
            ->assertStatus(409)
            ->assertJsonPath('message', 'Asesmen ini sudah memiliki versi turunan revisi. Tidak dapat membuat cabang revisi baru.');
    }

    public function test_transactional_read_endpoints_unit_isolation(): void
    {
        $sumberAncaman = SumberAncaman::create(['kode' => 'S', 'nama' => 'Sengaja', 'deskripsi' => 'Sengaja']);
        $jenisAncaman = JenisAncaman::create(['kode' => 'JA-01', 'nama' => 'Malware', 'deskripsi' => 'Malware']);
        $ancaman = Ancaman::create(['jenis_ancaman_id' => $jenisAncaman->id, 'kode' => 'ANC-01', 'nama' => 'Ransomware', 'deskripsi' => 'Ransomware']);
        $jenisKerentanan = JenisKerentanan::create(['kode' => 'JK-01', 'nama' => 'Software', 'deskripsi' => 'Software']);
        $kerentanan = Kerentanan::create(['jenis_kerentanan_id' => $jenisKerentanan->id, 'kode' => 'KER-01', 'nama' => 'Unpatched OS', 'deskripsi' => 'OS']);

        $asesmen = AsesmenRisiko::create([
            'seri_asesmen_id' => $this->seriAsesmen->id,
            'versi_sebelumnya_id' => null,
            'periode_id' => $this->periodeAktif->id,
            'unit_id' => $this->subbidang->id,
            'versi_metode_id' => $this->metodeBeku->id,
            'dibuat_oleh' => $this->staff->id,
            'tujuan' => 'Asesmen Unit Siber',
            'ruang_lingkup' => 'Lingkup Siber',
            'status' => 'DRAFT',
            'nomor_versi' => 1,
            'dibuat_pada' => now(),
        ]);

        $risiko = Risiko::create([
            'asesmen_id' => $asesmen->id,
            'ancaman_id' => $ancaman->id,
            'sumber_ancaman_id' => $sumberAncaman->id,
            'kerentanan_id' => $kerentanan->id,
            'pemilik_risiko_id' => $this->staff->pegawai->id,
            'dibuat_oleh' => $this->staff->id,
            'kode' => 'RSK-001',
            'skenario' => 'Serangan ransomware pada server database',
            'uraian_kerentanan' => 'Port terbuka',
            'uraian_dampak' => 'Data terenkripsi',
            'arah_dampak' => true,
            'dibuat_pada' => now(),
        ]);

        $rencana = RencanaPenanganan::create([
            'asesmen_id' => $asesmen->id,
            'pic_id' => $this->staff->pegawai->id,
            'kode' => 'RP-001',
            'uraian' => 'Patching berkala dan backup harian',
            'target_selesai' => now()->addMonth()->toDateString(),
            'kategori_penanganan' => 'MITIGASI',
            'status' => 'SEDANG_DILAKSANAKAN',
            'dibuat_pada' => now(),
        ]);

        // Staf di subbidang dapat membaca risiko & rencana
        $this->actingAs($this->staff, 'sanctum')
            ->getJson("/api/v1/asesmen/{$asesmen->id}/risiko")
            ->assertStatus(200)
            ->assertJsonPath('data.0.kode', 'RSK-001');

        $this->actingAs($this->staff, 'sanctum')
            ->getJson("/api/v1/risiko/{$risiko->id}")
            ->assertStatus(200)
            ->assertJsonPath('data.kode', 'RSK-001');

        $this->actingAs($this->staff, 'sanctum')
            ->getJson("/api/v1/asesmen/{$asesmen->id}/rencana-penanganan")
            ->assertStatus(200)
            ->assertJsonPath('data.0.kode', 'RP-001');

        $this->actingAs($this->staff, 'sanctum')
            ->getJson("/api/v1/rencana-penanganan/{$rencana->id}")
            ->assertStatus(200)
            ->assertJsonPath('data.kode', 'RP-001');

        // User dari satker lain ditolak (403)
        $roleKasatker = Role::where('kode', 'KASATKER')->first();
        $userAsing = $this->createUserWithRole($roleKasatker, $this->satkerLain);

        $this->actingAs($userAsing, 'sanctum')
            ->getJson("/api/v1/asesmen/{$asesmen->id}/risiko")
            ->assertStatus(403);

        $this->actingAs($userAsing, 'sanctum')
            ->getJson("/api/v1/risiko/{$risiko->id}")
            ->assertStatus(403);
    }

    public function test_master_risk_super_admin_write_rules(): void
    {
        // Sumber ancaman read-only murni
        $this->actingAs($this->staff, 'sanctum')
            ->getJson('/api/v1/sumber-ancaman')
            ->assertStatus(200);

        // Kasub dilarang menambah jenis ancaman (403)
        $this->actingAs($this->kasub, 'sanctum')
            ->postJson('/api/v1/jenis-ancaman', [
                'kode' => 'JA-ILLEGAL',
                'nama' => 'Ilegal',
            ])
            ->assertStatus(403);

        // Super Admin berhasil menambah jenis ancaman
        $resJA = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson('/api/v1/jenis-ancaman', [
                'kode' => 'JA-GLOBAL-01',
                'nama' => 'Ancaman Global Malware',
                'deskripsi' => 'Deskripsi ancaman global',
            ])
            ->assertStatus(201);

        $jaId = $resJA->json('data.id');

        // Super Admin berhasil menambah ancaman
        $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson('/api/v1/ancaman', [
                'jenis_ancaman_id' => $jaId,
                'kode' => 'ANC-GLOBAL-01',
                'nama' => 'Trojans',
                'deskripsi' => 'Trojan horse attack',
            ])
            ->assertStatus(201);

        // Super Admin berhasil menambah standar kontrol
        $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson('/api/v1/standar-kontrol', [
                'kode' => 'ISO-27001-2022',
                'nama' => 'ISO/IEC 27001:2022',
                'versi' => '2022',
                'referensi' => 'ISO/IEC 27001',
            ])
            ->assertStatus(201);
    }

    public function test_kontrol_keamanan_and_sop_kasub_unit_governance(): void
    {
        $standar = StandarKontrol::create(['kode' => 'ISO-27001', 'nama' => 'ISO 27001', 'versi' => '2022', 'referensi' => 'ISO Standard']);

        // Staff dilarang menambah kontrol keamanan unit (403)
        $this->actingAs($this->staff, 'sanctum')
            ->postJson('/api/v1/kontrol-keamanan', [
                'standar_kontrol_id' => $standar->id,
                'unit_pemilik_id' => $this->subbidang->id,
                'kode' => 'CTRL-ILLEGAL',
                'nama' => 'Ilegal Control',
                'jenis' => 'PREVENTIVE',
            ])
            ->assertStatus(403);

        // Kasub berhasil menambah kontrol keamanan di unitnya
        $resCtrl = $this->actingAs($this->kasub, 'sanctum')
            ->postJson('/api/v1/kontrol-keamanan', [
                'standar_kontrol_id' => $standar->id,
                'unit_pemilik_id' => $this->subbidang->id,
                'kode' => 'CTRL-SUB-01',
                'nama' => 'Firewall Hardening Rule',
                'jenis' => 'PREVENTIVE',
                'deskripsi' => 'Pengaturan konfigurasi firewall ingress/egress',
            ])
            ->assertStatus(201);

        $ctrlId = $resCtrl->json('data.id');

        // Kasub berhasil menambah SOP
        $resSop = $this->actingAs($this->kasub, 'sanctum')
            ->postJson('/api/v1/sop', [
                'unit_pemilik_id' => $this->subbidang->id,
                'kode' => 'SOP-SUB-001',
                'judul' => 'SOP Manajemen Insiden Keamanan Siber',
                'deskripsi' => 'Prosedur operasional standar penanganan insiden',
            ])
            ->assertStatus(201);

        $sopId = $resSop->json('data.id');

        // Buat dokumen milik unit subbidang
        $dokumen = Dokumen::create([
            'unit_pemilik_id' => $this->subbidang->id,
            'dibuat_oleh' => $this->kasub->id,
            'kode' => 'DOC-SOP-001',
            'judul' => 'File Fisik SOP Insiden',
            'jenis' => 'SOP',
            'nama_file_asli' => 'sop-insiden.pdf',
            'storage_key' => 'dokumen/sop-insiden.pdf',
            'ekstensi' => 'pdf',
            'mime_type' => 'application/pdf',
            'ukuran_byte' => 1024,
            'checksum_sha256' => 'hashdummy',
            'status_pemeriksaan' => 'DITERIMA',
            'dibuat_pada' => now(),
        ]);

        // Kasub berhasil membuat versi SOP
        $resVersi = $this->actingAs($this->kasub, 'sanctum')
            ->postJson('/api/v1/sop-versi', [
                'sop_id' => $sopId,
                'dokumen_id' => $dokumen->id,
                'nomor_versi' => '1.0',
                'tanggal_berlaku' => now()->toDateString(),
                'status' => 'DRAFT',
            ])
            ->assertStatus(201);

        $versiId = $resVersi->json('data.id');

        // Transisi status versi SOP: DRAFT -> AKTIF
        $this->actingAs($this->kasub, 'sanctum')
            ->patchJson("/api/v1/sop-versi/{$versiId}/status", ['status' => 'AKTIF'])
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'AKTIF');
    }
}
