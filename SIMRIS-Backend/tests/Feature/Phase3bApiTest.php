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
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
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

        // Kasatker berhasil membuat periode dengan deskripsi opsional
        $res = $this->actingAs($this->kasatker, 'sanctum')
            ->postJson('/api/v1/periode-penilaian', [
                'unit_id' => $this->satker->id,
                'nama_periode' => 'Periode Semester II',
                'deskripsi' => 'Deskripsi siklus penilaian risiko semester II ISO 27005',
                'tanggal_mulai' => now()->toDateString(),
                'tanggal_selesai' => now()->addMonth()->toDateString(),
                'status' => 'DRAFT',
            ])
            ->assertStatus(201)
            ->assertJsonPath('data.deskripsi', 'Deskripsi siklus penilaian risiko semester II ISO 27005');

        $periodeId = $res->json('data.id');

        // Kasatker berhasil update deskripsi periode
        $this->actingAs($this->kasatker, 'sanctum')
            ->putJson("/api/v1/periode-penilaian/{$periodeId}", [
                'deskripsi' => 'Deskripsi diperbarui untuk pengujian',
            ])
            ->assertStatus(200)
            ->assertJsonPath('data.deskripsi', 'Deskripsi diperbarui untuk pengujian');

        $this->assertDatabaseHas('periode_penilaian', [
            'id' => $periodeId,
            'deskripsi' => 'Deskripsi diperbarui untuk pengujian',
        ]);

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

    public function test_kontrol_keamanan_and_sop_kabid_governance_and_child_read_visibility(): void
    {
        $standar = StandarKontrol::create(['kode' => 'ISO-27001', 'nama' => 'ISO 27001', 'versi' => '2022', 'referensi' => 'ISO Standard']);

        // Staff & Kasub dilarang menambah kontrol keamanan / SOP (403)
        $this->actingAs($this->staff, 'sanctum')
            ->postJson('/api/v1/kontrol-keamanan', [
                'standar_kontrol_id' => $standar->id,
                'unit_pemilik_id' => $this->subbidang->id,
                'kode' => 'CTRL-ILLEGAL',
                'nama' => 'Ilegal Control',
                'jenis' => 'PREVENTIVE',
            ])
            ->assertStatus(403);

        $this->actingAs($this->kasub, 'sanctum')
            ->postJson('/api/v1/kontrol-keamanan', [
                'standar_kontrol_id' => $standar->id,
                'unit_pemilik_id' => $this->subbidang->id,
                'kode' => 'CTRL-KASUB-ILLEGAL',
                'nama' => 'Kasub Control',
                'jenis' => 'PREVENTIVE',
            ])
            ->assertStatus(403);

        $this->actingAs($this->kasub, 'sanctum')
            ->postJson('/api/v1/sop', [
                'unit_pemilik_id' => $this->subbidang->id,
                'kode' => 'SOP-KASUB-ILLEGAL',
                'judul' => 'SOP Kasub',
            ])
            ->assertStatus(403);

        // Kabid berhasil menambah kontrol keamanan di unit BIDANG-nya
        $resCtrl = $this->actingAs($this->kabid, 'sanctum')
            ->postJson('/api/v1/kontrol-keamanan', [
                'standar_kontrol_id' => $standar->id,
                'unit_pemilik_id' => $this->bidang->id,
                'kode' => 'CTRL-BID-01',
                'nama' => 'Firewall Hardening Rule',
                'jenis' => 'PREVENTIVE',
                'deskripsi' => 'Pengaturan konfigurasi firewall ingress/egress',
            ])
            ->assertStatus(201);

        $ctrlId = $resCtrl->json('data.id');

        // Kabid berhasil menambah SOP di unit BIDANG-nya
        $resSop = $this->actingAs($this->kabid, 'sanctum')
            ->postJson('/api/v1/sop', [
                'unit_pemilik_id' => $this->bidang->id,
                'kode' => 'SOP-BID-001',
                'judul' => 'SOP Manajemen Insiden Keamanan Siber',
                'deskripsi' => 'Prosedur operasional standar penanganan insiden',
            ])
            ->assertStatus(201);

        $sopId = $resSop->json('data.id');

        // Buat dokumen milik unit BIDANG
        $dokumen = Dokumen::create([
            'unit_pemilik_id' => $this->bidang->id,
            'dibuat_oleh' => $this->kabid->id,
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

        // Kasub dilarang membuat versi SOP (403)
        $this->actingAs($this->kasub, 'sanctum')
            ->postJson('/api/v1/sop-versi', [
                'sop_id' => $sopId,
                'dokumen_id' => $dokumen->id,
                'nomor_versi' => '1.0',
                'tanggal_berlaku' => now()->toDateString(),
                'status' => 'DRAFT',
            ])
            ->assertStatus(403);

        // Kabid berhasil membuat versi SOP
        $resVersi = $this->actingAs($this->kabid, 'sanctum')
            ->postJson('/api/v1/sop-versi', [
                'sop_id' => $sopId,
                'dokumen_id' => $dokumen->id,
                'nomor_versi' => '1.0',
                'tanggal_berlaku' => now()->toDateString(),
                'status' => 'DRAFT',
            ])
            ->assertStatus(201);

        $versiId = $resVersi->json('data.id');

        // Transisi status versi SOP oleh Kabid: DRAFT -> AKTIF
        $this->actingAs($this->kabid, 'sanctum')
            ->patchJson("/api/v1/sop-versi/{$versiId}/status", ['status' => 'AKTIF'])
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'AKTIF');

        // Kasub dan Staff di Subbidang bawahannya tetap dapat membaca kontrol, SOP, versi SOP, & dokumen BIDANG induk
        $this->actingAs($this->kasub, 'sanctum')
            ->getJson('/api/v1/kontrol-keamanan')
            ->assertStatus(200)
            ->assertJsonFragment(['id' => $ctrlId]);

        $this->actingAs($this->staff, 'sanctum')
            ->getJson('/api/v1/sop')
            ->assertStatus(200)
            ->assertJsonFragment(['id' => $sopId]);

        $this->actingAs($this->kasub, 'sanctum')
            ->getJson('/api/v1/sop-versi')
            ->assertStatus(200)
            ->assertJsonFragment(['id' => $versiId]);
    }

    public function test_super_admin_can_update_sumber_ancaman_and_non_super_admin_is_forbidden(): void
    {
        $sa = SumberAncaman::firstOrCreate(['kode' => 'S'], ['nama' => 'Sengaja']);

        // Non-super admin ditolak (403)
        $this->actingAs($this->adminSatker, 'sanctum')
            ->putJson("/api/v1/sumber-ancaman/{$sa->id}", [
                'nama' => 'Sengaja Diubah',
                'deskripsi' => 'Deskripsi baru',
            ])
            ->assertStatus(403);

        // Super admin berhasil
        $this->actingAs($this->superAdmin, 'sanctum')
            ->putJson("/api/v1/sumber-ancaman/{$sa->id}", [
                'nama' => 'Sengaja Diperbarui',
                'deskripsi' => 'Deskripsi sumber ancaman sengaja diperbarui ISO 27005',
            ])
            ->assertStatus(200)
            ->assertJsonPath('data.nama', 'Sengaja Diperbarui')
            ->assertJsonPath('data.deskripsi', 'Deskripsi sumber ancaman sengaja diperbarui ISO 27005');

        $this->assertDatabaseHas('sumber_ancaman', [
            'id' => $sa->id,
            'nama' => 'Sengaja Diperbarui',
        ]);
    }

    public function test_super_admin_can_create_update_and_delete_custom_sumber_ancaman(): void
    {
        // Non-super admin ditolak (403)
        $this->actingAs($this->adminSatker, 'sanctum')
            ->postJson('/api/v1/sumber-ancaman', [
                'kode' => 'EKSTERNAL',
                'nama' => 'Pihak Eksternal',
                'deskripsi' => 'Ancaman dari vendor atau mitra eksternal.',
            ])
            ->assertStatus(403);

        // Super admin berhasil menambah sumber ancaman baru secara fleksibel
        $createRes = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson('/api/v1/sumber-ancaman', [
                'kode' => ' eksternal ',
                'nama' => 'Pihak Eksternal',
                'deskripsi' => 'Ancaman dari vendor atau mitra eksternal.',
            ]);

        $createRes->assertStatus(201)
            ->assertJsonPath('data.kode', 'EKSTERNAL')
            ->assertJsonPath('data.nama', 'Pihak Eksternal');

        $createdId = (int) $createRes->json('data.id');

        // Duplikat kode ditolak (422)
        $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson('/api/v1/sumber-ancaman', [
                'kode' => 'EKSTERNAL',
                'nama' => 'Duplikat Eksternal',
            ])
            ->assertStatus(422);

        // Super admin dapat memperbarui kode, nama, dan deskripsi
        $this->actingAs($this->superAdmin, 'sanctum')
            ->putJson("/api/v1/sumber-ancaman/{$createdId}", [
                'kode' => 'MITRA_LUAR',
                'nama' => 'Mitra Eksternal',
                'deskripsi' => 'Pihak ketiga di luar organisasi.',
            ])
            ->assertStatus(200)
            ->assertJsonPath('data.kode', 'MITRA_LUAR')
            ->assertJsonPath('data.nama', 'Mitra Eksternal');

        // Non-super admin dilarang menghapus (403)
        $this->actingAs($this->adminSatker, 'sanctum')
            ->deleteJson("/api/v1/sumber-ancaman/{$createdId}")
            ->assertStatus(403);

        // Jika sumber ancaman terikat ke ancaman, penghapusan ditolak 409
        $jenis = JenisAncaman::create(['kode' => 'JA-SA-DEL', 'nama' => 'Jenis Test Hapus SA']);
        $anc = \App\Models\Ancaman::create([
            'jenis_ancaman_id' => $jenis->id,
            'kode' => 'ANC-SA-DEL',
            'nama' => 'Ancaman Terikat SA',
            'deskripsi' => 'Test',
        ]);
        $anc->sumberAncaman()->sync([$createdId]);

        $this->actingAs($this->superAdmin, 'sanctum')
            ->deleteJson("/api/v1/sumber-ancaman/{$createdId}")
            ->assertStatus(409);

        // Lepas relasi, lalu super admin berhasil menghapus
        $anc->sumberAncaman()->sync([]);
        $this->actingAs($this->superAdmin, 'sanctum')
            ->deleteJson("/api/v1/sumber-ancaman/{$createdId}")
            ->assertStatus(200);

        $this->assertDatabaseMissing('sumber_ancaman', ['id' => $createdId]);
    }

    public function test_super_admin_can_batch_create_ancaman_with_pivot_sumber_ancaman(): void
    {
        $jenis = JenisAncaman::create(['kode' => 'JA-TEST', 'nama' => 'Jenis Ancaman Batch']);
        $saS = SumberAncaman::firstOrCreate(['kode' => 'S'], ['nama' => 'Sengaja']);
        $saTS = SumberAncaman::firstOrCreate(['kode' => 'TS'], ['nama' => 'Tidak Sengaja']);

        // Non-super admin ditolak (403)
        $this->actingAs($this->adminSatker, 'sanctum')
            ->postJson('/api/v1/ancaman/batch', [
                'jenis_ancaman_id' => $jenis->id,
                'items' => [
                    ['kode' => 'ANC-B01', 'nama' => 'Batch Ancaman 1', 'sumber_ancaman_ids' => [$saS->id]],
                ],
            ])
            ->assertStatus(403);

        // Duplikat kode dalam batch ditolak 422
        $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson('/api/v1/ancaman/batch', [
                'jenis_ancaman_id' => $jenis->id,
                'items' => [
                    ['kode' => 'ANC-DUP', 'nama' => 'Batch Ancaman D1'],
                    ['kode' => 'ANC-DUP', 'nama' => 'Batch Ancaman D2'],
                ],
            ])
            ->assertStatus(422);

        // Berhasil simpan batch dan relasi pivot
        $res = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson('/api/v1/ancaman/batch', [
                'jenis_ancaman_id' => $jenis->id,
                'items' => [
                    ['kode' => 'ANC-B01', 'nama' => 'Batch Ancaman 1', 'sumber_ancaman_ids' => [$saS->id, $saTS->id]],
                    ['kode' => 'ANC-B02', 'nama' => 'Batch Ancaman 2', 'sumber_ancaman_ids' => [$saTS->id]],
                ],
            ])
            ->assertStatus(201);

        $ancaman1Id = $res->json('data.0.id');
        $ancaman2Id = $res->json('data.1.id');

        $this->assertDatabaseHas('ancaman', ['id' => $ancaman1Id, 'kode' => 'ANC-B01']);
        $this->assertDatabaseHas('ancaman_sumber_ancaman', ['ancaman_id' => $ancaman1Id, 'sumber_ancaman_id' => $saS->id]);
        $this->assertDatabaseHas('ancaman_sumber_ancaman', ['ancaman_id' => $ancaman1Id, 'sumber_ancaman_id' => $saTS->id]);
        $this->assertDatabaseHas('ancaman_sumber_ancaman', ['ancaman_id' => $ancaman2Id, 'sumber_ancaman_id' => $saTS->id]);

        // Verifikasi get list menyertakan sumber_ancaman
        $listRes = $this->actingAs($this->superAdmin, 'sanctum')
            ->getJson('/api/v1/ancaman')
            ->assertStatus(200);

        $found = collect($listRes->json('data'))->firstWhere('kode', 'ANC-B01');
        $this->assertNotNull($found);
        $this->assertCount(2, $found['sumber_ancaman']);
    }

    public function test_super_admin_can_batch_create_kerentanan(): void
    {
        $jenis = JenisKerentanan::create(['kode' => 'JK-TEST', 'nama' => 'Jenis Kerentanan Batch']);

        // Non-super admin ditolak (403)
        $this->actingAs($this->adminSatker, 'sanctum')
            ->postJson('/api/v1/kerentanan/batch', [
                'jenis_kerentanan_id' => $jenis->id,
                'items' => [
                    ['kode' => 'KRN-B01', 'nama' => 'Batch Kerentanan 1'],
                ],
            ])
            ->assertStatus(403);

        // Duplikat kode dalam batch ditolak 422
        $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson('/api/v1/kerentanan/batch', [
                'jenis_kerentanan_id' => $jenis->id,
                'items' => [
                    ['kode' => 'KRN-DUP', 'nama' => 'Batch KRN D1'],
                    ['kode' => 'KRN-DUP', 'nama' => 'Batch KRN D2'],
                ],
            ])
            ->assertStatus(422);

        // Berhasil simpan batch
        $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson('/api/v1/kerentanan/batch', [
                'jenis_kerentanan_id' => $jenis->id,
                'items' => [
                    ['kode' => 'KRN-B01', 'nama' => 'Batch Kerentanan 1'],
                    ['kode' => 'KRN-B02', 'nama' => 'Batch Kerentanan 2'],
                ],
            ])
            ->assertStatus(201);

        $this->assertDatabaseHas('kerentanan', ['kode' => 'KRN-B01']);
        $this->assertDatabaseHas('kerentanan', ['kode' => 'KRN-B02']);
    }

    public function test_staff_in_subbidang_can_view_and_use_satker_active_periode(): void
    {
        // 1. Verifikasi STAFF di subbidang dapat melihat periode milik satker induknya via index
        $resIndex = $this->actingAs($this->staff, 'sanctum')
            ->getJson('/api/v1/periode-penilaian?status=AKTIF')
            ->assertStatus(200);

        $periodeList = $resIndex->json('data');
        $found = collect($periodeList)->firstWhere('id', $this->periodeAktif->id);
        $this->assertNotNull($found, 'Periode aktif Satker harus muncul di daftar periode staff subbidang');

        // 2. Verifikasi STAFF di subbidang dapat melihat detail periode via show
        $this->actingAs($this->staff, 'sanctum')
            ->getJson("/api/v1/periode-penilaian/{$this->periodeAktif->id}")
            ->assertStatus(200)
            ->assertJsonPath('data.id', $this->periodeAktif->id);

        // 3. Verifikasi STAFF berhasil membuat Asesmen di subbidang menggunakan periode aktif milik Satker induk
        $this->actingAs($this->staff, 'sanctum')
            ->postJson('/api/v1/asesmen', [
                'seri_asesmen_id' => $this->seriAsesmen->id,
                'periode_id' => $this->periodeAktif->id,
                'versi_metode_id' => $this->metodeBeku->id,
                'unit_id' => $this->subbidang->id,
                'tujuan' => 'Uji Asesmen Menggunakan Periode Satker',
                'ruang_lingkup' => 'Ruang Lingkup Siber',
            ])
            ->assertStatus(201);

        // 4. Verifikasi ditolak (422) jika memakai periode dari Satker lain yang bukan ancestor
        $periodeSatkerLain = PeriodePenilaian::create([
            'unit_id' => $this->satkerLain->id,
            'dibuat_oleh' => $this->kasatker->id,
            'nama_periode' => 'Periode Satker Lain',
            'tanggal_mulai' => now()->toDateString(),
            'tanggal_selesai' => now()->addMonths(6)->toDateString(),
            'status' => 'AKTIF',
            'dibuat_pada' => now(),
            'diperbarui_pada' => now(),
        ]);

        $this->actingAs($this->staff, 'sanctum')
            ->postJson('/api/v1/asesmen', [
                'seri_asesmen_id' => $this->seriAsesmen->id,
                'periode_id' => $periodeSatkerLain->id,
                'versi_metode_id' => $this->metodeBeku->id,
                'unit_id' => $this->subbidang->id,
                'tujuan' => 'Uji Asesmen Periode Satker Lain',
                'ruang_lingkup' => 'Ruang Lingkup Ilegal',
            ])
            ->assertStatus(422)
            ->assertJsonPath('message', 'Periode penilaian yang dipilih tidak berlaku untuk unit kerja Anda.');
    }

    public function test_kasatker_can_create_periode_on_bidang_and_subbidang_in_scope(): void
    {
        // 1. Kasatker berhasil buat periode pada unit BIDANG di dalam Satker-nya
        $resBidang = $this->actingAs($this->kasatker, 'sanctum')
            ->postJson('/api/v1/periode-penilaian', [
                'unit_id' => $this->bidang->id,
                'nama_periode' => 'Periode Khusus Bidang TI',
                'tanggal_mulai' => now()->toDateString(),
                'tanggal_selesai' => now()->addMonths(3)->toDateString(),
                'status' => 'AKTIF',
            ])
            ->assertStatus(201)
            ->assertJsonPath('data.unit_id', $this->bidang->id);

        $periodeBidangId = $resBidang->json('data.id');

        // 2. Kasatker berhasil buat periode pada unit SUBBIDANG di dalam Satker-nya
        $resSub = $this->actingAs($this->kasatker, 'sanctum')
            ->postJson('/api/v1/periode-penilaian', [
                'unit_id' => $this->subbidang->id,
                'nama_periode' => 'Periode Khusus Subbidang Siber',
                'tanggal_mulai' => now()->toDateString(),
                'tanggal_selesai' => now()->addMonths(3)->toDateString(),
                'status' => 'AKTIF',
            ])
            ->assertStatus(201)
            ->assertJsonPath('data.unit_id', $this->subbidang->id);

        $periodeSubId = $resSub->json('data.id');

        // 3. Kasatker ditolak (403) jika mencoba membuat periode pada unit di luar Satker miliknya
        $this->actingAs($this->kasatker, 'sanctum')
            ->postJson('/api/v1/periode-penilaian', [
                'unit_id' => $this->satkerLain->id,
                'nama_periode' => 'Periode Ilegal Satker Lain',
                'tanggal_mulai' => now()->toDateString(),
                'tanggal_selesai' => now()->addMonths(3)->toDateString(),
            ])
            ->assertStatus(403);

        // 4. Staff di subbidang dapat melihat periode Bidang induknya dan periode Subbidangnya sendiri
        $resStaff = $this->actingAs($this->staff, 'sanctum')
            ->getJson('/api/v1/periode-penilaian')
            ->assertStatus(200);

        $staffPeriodes = collect($resStaff->json('data'));
        $this->assertNotNull($staffPeriodes->firstWhere('id', $periodeBidangId), 'Staff harus bisa melihat periode Bidang induk');
        $this->assertNotNull($staffPeriodes->firstWhere('id', $periodeSubId), 'Staff harus bisa melihat periode Subbidangnya');

        // 5. Staff dapat membuat asesmen menggunakan periode milik Bidang induknya
        $seriBidang = SeriAsesmen::create([
            'nama' => 'Seri Asesmen Bidang',
        ]);

        $this->actingAs($this->staff, 'sanctum')
            ->postJson('/api/v1/asesmen', [
                'seri_asesmen_id' => $seriBidang->id,
                'periode_id' => $periodeBidangId,
                'versi_metode_id' => $this->metodeBeku->id,
                'unit_id' => $this->subbidang->id,
                'tujuan' => 'Uji Asesmen Menggunakan Periode Bidang Induk',
                'ruang_lingkup' => 'Ruang Lingkup TI',
            ])
            ->assertStatus(201);

        // 6. Staff dapat membuat asesmen menggunakan periode milik Subbidang itu sendiri
        $seriSub = SeriAsesmen::create([
            'nama' => 'Seri Asesmen Subbidang',
        ]);

        $this->actingAs($this->staff, 'sanctum')
            ->postJson('/api/v1/asesmen', [
                'seri_asesmen_id' => $seriSub->id,
                'periode_id' => $periodeSubId,
                'versi_metode_id' => $this->metodeBeku->id,
                'unit_id' => $this->subbidang->id,
                'tujuan' => 'Uji Asesmen Menggunakan Periode Subbidang Sendiri',
                'ruang_lingkup' => 'Ruang Lingkup Siber Khusus',
            ])
            ->assertStatus(201);
    }

    public function test_export_laporan_penilaian_risiko_pdf_and_xlsx_and_notifications(): void
    {
        $seri = SeriAsesmen::create([
            'nama' => 'Seri Uji Ekspor',
        ]);

        $resAsesmen = $this->actingAs($this->staff, 'sanctum')
            ->postJson('/api/v1/asesmen', [
                'seri_asesmen_id' => $seri->id,
                'periode_id' => $this->periodeAktif->id,
                'versi_metode_id' => $this->metodeBeku->id,
                'unit_id' => $this->subbidang->id,
                'tujuan' => 'Tujuan Uji Ekspor',
                'ruang_lingkup' => 'Ruang Lingkup Ekspor',
            ]);
        $resAsesmen->assertStatus(201);
        $asesmenId = $resAsesmen->json('data.id');

        // 1. Ekspor PDF oleh Staff yang memiliki akses
        $pdfResponse = $this->actingAs($this->staff, 'sanctum')
            ->get("/api/v1/asesmen/{$asesmenId}/export/pdf");
        $pdfResponse->assertStatus(200);
        $this->assertEquals('application/pdf', $pdfResponse->headers->get('Content-Type'));

        // 2. Ekspor Excel (XLSX) oleh Staff yang memiliki akses
        $xlsxResponse = $this->actingAs($this->staff, 'sanctum')
            ->get("/api/v1/asesmen/{$asesmenId}/export/xlsx");
        $xlsxResponse->assertStatus(200);
        $this->assertEquals('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', $xlsxResponse->headers->get('Content-Type'));

        // 3. Ekspor ditolak 403 untuk user di luar scope
        $roleStaff = Role::where('kode', 'STAFF')->first();
        $userAsing = $this->createUserWithRole($roleStaff, $this->satkerLain);

        $this->actingAs($userAsing, 'sanctum')
            ->get("/api/v1/asesmen/{$asesmenId}/export/pdf")
            ->assertStatus(403);

        // 4. Endpoint Notifikasi Terpadu untuk berbagai role
        $this->actingAs($this->staff, 'sanctum')
            ->getJson('/api/v1/notifikasi')
            ->assertStatus(200)
            ->assertJsonStructure(['data']);

        $this->actingAs($this->kasub, 'sanctum')
            ->getJson('/api/v1/notifikasi')
            ->assertStatus(200)
            ->assertJsonStructure(['data']);

        $this->actingAs($this->superAdmin, 'sanctum')
            ->getJson('/api/v1/notifikasi')
            ->assertStatus(200)
            ->assertJsonStructure(['data']);
    }

    public function test_periode_penilaian_destroy_rules_and_audit(): void
    {
        // 1. Buat Periode DRAFT kosong di Satker milik KASATKER
        $periodeDraftKosong = PeriodePenilaian::create([
            'unit_id' => $this->satker->id,
            'dibuat_oleh' => $this->kasatker->id,
            'nama_periode' => 'Periode Draft Kosong',
            'tanggal_mulai' => now()->toDateString(),
            'tanggal_selesai' => now()->addMonths(3)->toDateString(),
            'status' => 'DRAFT',
            'dibuat_pada' => now(),
            'diperbarui_pada' => now(),
        ]);

        // 2. Role selain KASATKER (STAFF, KABID, SUPER_ADMIN, atau KASATKER satker lain) ditolak 403
        $this->actingAs($this->staff, 'sanctum')
            ->deleteJson("/api/v1/periode-penilaian/{$periodeDraftKosong->id}")
            ->assertStatus(403);

        $this->actingAs($this->kabid, 'sanctum')
            ->deleteJson("/api/v1/periode-penilaian/{$periodeDraftKosong->id}")
            ->assertStatus(403);

        $this->actingAs($this->superAdmin, 'sanctum')
            ->deleteJson("/api/v1/periode-penilaian/{$periodeDraftKosong->id}")
            ->assertStatus(403);

        $roleKasatker = Role::where('kode', 'KASATKER')->first();
        $kasatkerLain = $this->createUserWithRole($roleKasatker, $this->satkerLain);
        $this->actingAs($kasatkerLain, 'sanctum')
            ->deleteJson("/api/v1/periode-penilaian/{$periodeDraftKosong->id}")
            ->assertStatus(403);

        // 3. KASATKER pemilik satker berhasil menghapus periode DRAFT kosong (200) + audit tercatat
        $this->actingAs($this->kasatker, 'sanctum')
            ->deleteJson("/api/v1/periode-penilaian/{$periodeDraftKosong->id}")
            ->assertStatus(200)
            ->assertJsonPath('message', 'Periode penilaian berhasil dihapus.');

        $this->assertDatabaseMissing('periode_penilaian', ['id' => $periodeDraftKosong->id]);
        $this->assertDatabaseHas('log_audit', [
            'aksi' => 'DELETE_PERIODE_PENILAIAN',
            'entitas' => 'periode_penilaian',
            'entitas_id' => $periodeDraftKosong->id,
        ]);

        // 4. Periode berstatus AKTIF ditolak 409 Conflict
        $this->actingAs($this->kasatker, 'sanctum')
            ->deleteJson("/api/v1/periode-penilaian/{$this->periodeAktif->id}")
            ->assertStatus(409)
            ->assertJsonPath('message', 'Periode penilaian hanya dapat dihapus saat berstatus DRAFT.');

        // 5. Periode DRAFT yang sudah memiliki asesmen ditolak 409 Conflict
        $periodeDraftTerpakai = PeriodePenilaian::create([
            'unit_id' => $this->satker->id,
            'dibuat_oleh' => $this->kasatker->id,
            'nama_periode' => 'Periode Draft Terpakai',
            'tanggal_mulai' => now()->toDateString(),
            'tanggal_selesai' => now()->addMonths(3)->toDateString(),
            'status' => 'DRAFT',
            'dibuat_pada' => now(),
            'diperbarui_pada' => now(),
        ]);

        $seri = SeriAsesmen::create([
            'nama' => 'Seri Uji Hapus Periode',
        ]);

        AsesmenRisiko::create([
            'seri_asesmen_id' => $seri->id,
            'periode_id' => $periodeDraftTerpakai->id,
            'versi_metode_id' => $this->metodeBeku->id,
            'unit_id' => $this->subbidang->id,
            'nomor_versi' => 1,
            'tujuan' => 'Uji Keterkaitan Asesmen',
            'ruang_lingkup' => 'Subbidang Siber',
            'status' => 'DRAFT',
            'dibuat_oleh' => $this->staff->id,
            'dibuat_pada' => now(),
            'diperbarui_pada' => now(),
        ]);

        $this->actingAs($this->kasatker, 'sanctum')
            ->deleteJson("/api/v1/periode-penilaian/{$periodeDraftTerpakai->id}")
            ->assertStatus(409)
            ->assertJsonPath('message', 'Periode penilaian tidak dapat dihapus karena sudah digunakan pada berkas asesmen risiko.');

        $this->assertDatabaseHas('periode_penilaian', ['id' => $periodeDraftTerpakai->id]);
    }

    public function test_super_admin_can_show_update_and_delete_threat_and_vulnerability_catalogs_with_409_guards(): void
    {
        $sumber1 = SumberAncaman::create(['kode' => 'SRC-1', 'nama' => 'Eksternal']);
        $sumber2 = SumberAncaman::create(['kode' => 'SRC-2', 'nama' => 'Internal']);

        $jenisAncamanKosong = JenisAncaman::create(['kode' => 'JA-EMPTY', 'nama' => 'Jenis Ancaman Kosong']);
        $jenisAncamanTerisi = JenisAncaman::create(['kode' => 'JA-USED', 'nama' => 'Jenis Ancaman Terisi']);

        $ancamanBebas = Ancaman::create([
            'jenis_ancaman_id' => $jenisAncamanTerisi->id,
            'kode' => 'ANC-FREE',
            'nama' => 'Ancaman Bebas',
            'deskripsi' => 'Deskripsi bebas',
        ]);
        $ancamanBebas->sumberAncaman()->sync([$sumber1->id]);

        $ancamanTerpakai = Ancaman::create([
            'jenis_ancaman_id' => $jenisAncamanTerisi->id,
            'kode' => 'ANC-USED',
            'nama' => 'Ancaman Terpakai',
            'deskripsi' => 'Deskripsi terpakai',
        ]);

        $jenisKerentananKosong = JenisKerentanan::create(['kode' => 'JK-EMPTY', 'nama' => 'Jenis Kerentanan Kosong']);
        $jenisKerentananTerisi = JenisKerentanan::create(['kode' => 'JK-USED', 'nama' => 'Jenis Kerentanan Terisi']);

        $kerentananBebas = Kerentanan::create([
            'jenis_kerentanan_id' => $jenisKerentananTerisi->id,
            'kode' => 'KER-FREE',
            'nama' => 'Kerentanan Bebas',
            'deskripsi' => 'Deskripsi kerentanan bebas',
        ]);

        $kerentananTerpakai = Kerentanan::create([
            'jenis_kerentanan_id' => $jenisKerentananTerisi->id,
            'kode' => 'KER-USED',
            'nama' => 'Kerentanan Terpakai',
            'deskripsi' => 'Deskripsi kerentanan terpakai',
        ]);

        $asesmen = AsesmenRisiko::create([
            'seri_asesmen_id' => $this->seriAsesmen->id,
            'periode_id' => $this->periodeAktif->id,
            'versi_metode_id' => $this->metodeBeku->id,
            'unit_id' => $this->subbidang->id,
            'nomor_versi' => 1,
            'tujuan' => 'Uji Guard Katalog',
            'ruang_lingkup' => 'Subbidang Siber',
            'status' => 'DRAFT',
            'dibuat_oleh' => $this->staff->id,
            'dibuat_pada' => now(),
        ]);

        Risiko::create([
            'asesmen_id' => $asesmen->id,
            'ancaman_id' => $ancamanTerpakai->id,
            'sumber_ancaman_id' => $sumber1->id,
            'kerentanan_id' => $kerentananTerpakai->id,
            'pemilik_risiko_id' => $this->staff->pegawai->id,
            'dibuat_oleh' => $this->staff->id,
            'kode' => 'RSK-KAT-001',
            'skenario' => 'Skenario Uji Guard',
            'uraian_kerentanan' => 'Uraian',
            'uraian_dampak' => 'Dampak',
            'arah_dampak' => true,
            'dibuat_pada' => now(),
        ]);

        // 1. Role selain SUPER_ADMIN ditolak 403 saat PUT & DELETE
        foreach ([$this->adminSatker, $this->kasatker, $this->kabid, $this->kasub, $this->staff] as $nonSuperAdmin) {
            $this->actingAs($nonSuperAdmin, 'sanctum')
                ->deleteJson("/api/v1/jenis-ancaman/{$jenisAncamanKosong->id}")
                ->assertStatus(403);
            $this->actingAs($nonSuperAdmin, 'sanctum')
                ->deleteJson("/api/v1/ancaman/{$ancamanBebas->id}")
                ->assertStatus(403);
            $this->actingAs($nonSuperAdmin, 'sanctum')
                ->deleteJson("/api/v1/jenis-kerentanan/{$jenisKerentananKosong->id}")
                ->assertStatus(403);
            $this->actingAs($nonSuperAdmin, 'sanctum')
                ->deleteJson("/api/v1/kerentanan/{$kerentananBebas->id}")
                ->assertStatus(403);
            $this->actingAs($nonSuperAdmin, 'sanctum')
                ->putJson("/api/v1/ancaman/{$ancamanBebas->id}", ['nama' => 'Ilegal'])
                ->assertStatus(403);
        }

        // 2. SUPER_ADMIN berhasil GET detail (dengan relasi) & PUT (abaikan unique kode sendiri + sync sumber_ancaman_ids)
        $this->actingAs($this->superAdmin, 'sanctum')
            ->getJson("/api/v1/jenis-ancaman/{$jenisAncamanKosong->id}")
            ->assertStatus(200)
            ->assertJsonPath('data.kode', 'JA-EMPTY');

        $this->actingAs($this->superAdmin, 'sanctum')
            ->getJson("/api/v1/ancaman/{$ancamanBebas->id}")
            ->assertStatus(200)
            ->assertJsonPath('data.jenis_ancaman.kode', 'JA-USED')
            ->assertJsonCount(1, 'data.sumber_ancaman');

        $this->actingAs($this->superAdmin, 'sanctum')
            ->getJson("/api/v1/jenis-kerentanan/{$jenisKerentananKosong->id}")
            ->assertStatus(200)
            ->assertJsonPath('data.kode', 'JK-EMPTY');

        $this->actingAs($this->superAdmin, 'sanctum')
            ->getJson("/api/v1/kerentanan/{$kerentananBebas->id}")
            ->assertStatus(200)
            ->assertJsonPath('data.jenis_kerentanan.kode', 'JK-USED');

        $this->actingAs($this->superAdmin, 'sanctum')
            ->putJson("/api/v1/jenis-ancaman/{$jenisAncamanKosong->id}", [
                'kode' => 'JA-EMPTY',
                'nama' => 'Jenis Ancaman Kosong Edit',
            ])
            ->assertStatus(200)
            ->assertJsonPath('data.nama', 'Jenis Ancaman Kosong Edit');

        $this->actingAs($this->superAdmin, 'sanctum')
            ->putJson("/api/v1/ancaman/{$ancamanBebas->id}", [
                'kode' => 'ANC-FREE',
                'nama' => 'Ancaman Bebas Edit',
                'sumber_ancaman_ids' => [$sumber1->id, $sumber2->id],
            ])
            ->assertStatus(200)
            ->assertJsonPath('data.nama', 'Ancaman Bebas Edit')
            ->assertJsonCount(2, 'data.sumber_ancaman');

        $this->actingAs($this->superAdmin, 'sanctum')
            ->putJson("/api/v1/jenis-kerentanan/{$jenisKerentananKosong->id}", [
                'kode' => 'JK-EMPTY',
                'nama' => 'Jenis Kerentanan Kosong Edit',
            ])
            ->assertStatus(200)
            ->assertJsonPath('data.nama', 'Jenis Kerentanan Kosong Edit');

        $this->actingAs($this->superAdmin, 'sanctum')
            ->putJson("/api/v1/kerentanan/{$kerentananBebas->id}", [
                'kode' => 'KER-FREE',
                'nama' => 'Kerentanan Bebas Edit',
            ])
            ->assertStatus(200)
            ->assertJsonPath('data.nama', 'Kerentanan Bebas Edit');

        // 3. Guard 409 Conflict saat masih memiliki anak / sudah dipakai di risiko
        $this->actingAs($this->superAdmin, 'sanctum')
            ->deleteJson("/api/v1/jenis-ancaman/{$jenisAncamanTerisi->id}")
            ->assertStatus(409)
            ->assertJsonPath('message', 'Jenis ancaman tidak dapat dihapus karena masih memiliki daftar ancaman di dalamnya.');

        $this->actingAs($this->superAdmin, 'sanctum')
            ->deleteJson("/api/v1/ancaman/{$ancamanTerpakai->id}")
            ->assertStatus(409)
            ->assertJsonPath('message', 'Ancaman tidak dapat dihapus karena sudah digunakan pada identifikasi risiko.');

        $this->actingAs($this->superAdmin, 'sanctum')
            ->deleteJson("/api/v1/jenis-kerentanan/{$jenisKerentananTerisi->id}")
            ->assertStatus(409)
            ->assertJsonPath('message', 'Jenis kerentanan tidak dapat dihapus karena masih memiliki daftar kerentanan di dalamnya.');

        $this->actingAs($this->superAdmin, 'sanctum')
            ->deleteJson("/api/v1/kerentanan/{$kerentananTerpakai->id}")
            ->assertStatus(409)
            ->assertJsonPath('message', 'Kerentanan tidak dapat dihapus karena sudah digunakan pada identifikasi risiko.');

        // 4. SUPER_ADMIN berhasil menghapus record yang belum terpakai + detach pivot + tercatat di log_audit
        $this->actingAs($this->superAdmin, 'sanctum')
            ->deleteJson("/api/v1/jenis-ancaman/{$jenisAncamanKosong->id}")
            ->assertStatus(200);
        $this->assertDatabaseMissing('jenis_ancaman', ['id' => $jenisAncamanKosong->id]);
        $this->assertDatabaseHas('log_audit', [
            'aksi' => 'DELETE_JENIS_ANCAMAN',
            'entitas' => 'jenis_ancaman',
            'entitas_id' => $jenisAncamanKosong->id,
        ]);

        $this->actingAs($this->superAdmin, 'sanctum')
            ->deleteJson("/api/v1/ancaman/{$ancamanBebas->id}")
            ->assertStatus(200);
        $this->assertDatabaseMissing('ancaman', ['id' => $ancamanBebas->id]);
        $this->assertDatabaseMissing('ancaman_sumber_ancaman', ['ancaman_id' => $ancamanBebas->id]);
        $this->assertDatabaseHas('log_audit', [
            'aksi' => 'DELETE_ANCAMAN',
            'entitas' => 'ancaman',
            'entitas_id' => $ancamanBebas->id,
        ]);

        $this->actingAs($this->superAdmin, 'sanctum')
            ->deleteJson("/api/v1/jenis-kerentanan/{$jenisKerentananKosong->id}")
            ->assertStatus(200);
        $this->assertDatabaseMissing('jenis_kerentanan', ['id' => $jenisKerentananKosong->id]);
        $this->assertDatabaseHas('log_audit', [
            'aksi' => 'DELETE_JENIS_KERENTANAN',
            'entitas' => 'jenis_kerentanan',
            'entitas_id' => $jenisKerentananKosong->id,
        ]);

        $this->actingAs($this->superAdmin, 'sanctum')
            ->deleteJson("/api/v1/kerentanan/{$kerentananBebas->id}")
            ->assertStatus(200);
        $this->assertDatabaseMissing('kerentanan', ['id' => $kerentananBebas->id]);
        $this->assertDatabaseHas('log_audit', [
            'aksi' => 'DELETE_KERENTANAN',
            'entitas' => 'kerentanan',
            'entitas_id' => $kerentananBebas->id,
        ]);
    }

    public function test_standar_kontrol_document_upload_replace_preview_download_and_destroy(): void
    {
        Storage::fake('local');

        $pdf1 = UploadedFile::fake()->create('iso-27001.pdf', 200, 'application/pdf');

        $createRes = $this->actingAs($this->superAdmin, 'sanctum')
            ->post('/api/v1/standar-kontrol', [
                'kode' => 'ISO-27001-DOC',
                'nama' => 'ISO/IEC 27001:2022',
                'versi' => '2022',
                'referensi' => 'Lampiran A',
                'file' => $pdf1,
            ], ['Accept' => 'application/json'])
            ->assertStatus(201)
            ->assertJsonPath('data.has_dokumen', true)
            ->assertJsonPath('data.dokumen_nama', 'iso-27001.pdf');

        $standarId = $createRes->json('data.id');
        $standar = StandarKontrol::findOrFail($standarId);
        $oldPath = $standar->dokumen_path;
        $this->assertNotNull($oldPath);
        Storage::disk('local')->assertExists($oldPath);

        // Replace document via POST + _method=PUT
        $pdf2 = UploadedFile::fake()->create('iso-27001-rev.pdf', 250, 'application/pdf');
        $this->actingAs($this->superAdmin, 'sanctum')
            ->post("/api/v1/standar-kontrol/{$standarId}", [
                '_method' => 'PUT',
                'nama' => 'ISO/IEC 27001:2022 Rev',
                'file' => $pdf2,
            ], ['Accept' => 'application/json'])
            ->assertStatus(200)
            ->assertJsonPath('data.has_dokumen', true)
            ->assertJsonPath('data.dokumen_nama', 'iso-27001-rev.pdf');

        $standar->refresh();
        $newPath = $standar->dokumen_path;
        $this->assertNotSame($oldPath, $newPath);
        Storage::disk('local')->assertMissing($oldPath);
        Storage::disk('local')->assertExists($newPath);

        // Preview & Download terbuka untuk role aktif (STAFF)
        $this->actingAs($this->staff, 'sanctum')
            ->get("/api/v1/standar-kontrol/{$standarId}/preview")
            ->assertStatus(200);

        $this->actingAs($this->staff, 'sanctum')
            ->get("/api/v1/standar-kontrol/{$standarId}/download")
            ->assertStatus(200);

        // Destroy menghapus record & berkas fisik
        $this->actingAs($this->superAdmin, 'sanctum')
            ->deleteJson("/api/v1/standar-kontrol/{$standarId}")
            ->assertStatus(200);

        $this->assertDatabaseMissing('standar_kontrol', ['id' => $standarId]);
        Storage::disk('local')->assertMissing($newPath);
    }

    public function test_ancaman_and_kerentanan_allow_missing_or_null_deskripsi_without_sql_error(): void
    {
        $ja = JenisAncaman::create(['kode' => 'JA-OPT', 'nama' => 'Jenis Ancaman Opsional']);
        $jk = JenisKerentanan::create(['kode' => 'JK-OPT', 'nama' => 'Jenis Kerentanan Opsional']);

        // Single store without deskripsi
        $ancRes = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson('/api/v1/ancaman', [
                'jenis_ancaman_id' => $ja->id,
                'kode' => 'ANC-OPT-1',
                'nama' => 'Ancaman Tanpa Deskripsi',
            ])
            ->assertStatus(201)
            ->assertJsonPath('data.deskripsi', '');

        $kerRes = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson('/api/v1/kerentanan', [
                'jenis_kerentanan_id' => $jk->id,
                'kode' => 'KER-OPT-1',
                'nama' => 'Kerentanan Tanpa Deskripsi',
            ])
            ->assertStatus(201)
            ->assertJsonPath('data.deskripsi', '');

        // Batch store without deskripsi
        $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson('/api/v1/ancaman/batch', [
                'jenis_ancaman_id' => $ja->id,
                'items' => [
                    ['kode' => 'ANC-OPT-2', 'nama' => 'Ancaman Batch Tanpa Deskripsi'],
                ],
            ])
            ->assertStatus(201)
            ->assertJsonPath('data.0.deskripsi', '');

        $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson('/api/v1/kerentanan/batch', [
                'jenis_kerentanan_id' => $jk->id,
                'items' => [
                    ['kode' => 'KER-OPT-2', 'nama' => 'Kerentanan Batch Tanpa Deskripsi'],
                ],
            ])
            ->assertStatus(201)
            ->assertJsonPath('data.0.deskripsi', '');

        // Update with null deskripsi
        $ancId = $ancRes->json('data.id');
        $kerId = $kerRes->json('data.id');

        $this->actingAs($this->superAdmin, 'sanctum')
            ->putJson("/api/v1/ancaman/{$ancId}", [
                'nama' => 'Ancaman Edit Null Deskripsi',
                'deskripsi' => null,
            ])
            ->assertStatus(200)
            ->assertJsonPath('data.deskripsi', '');

        $this->actingAs($this->superAdmin, 'sanctum')
            ->putJson("/api/v1/kerentanan/{$kerId}", [
                'nama' => 'Kerentanan Edit Null Deskripsi',
                'deskripsi' => null,
            ])
            ->assertStatus(200)
            ->assertJsonPath('data.deskripsi', '');
    }

    public function test_batch_store_returns_specific_duplicate_messages_and_records_single_audit_and_supports_all_param(): void
    {
        $ja = JenisAncaman::create(['kode' => 'JA-BATCH', 'nama' => 'Jenis Ancaman Batch']);
        $jk = JenisKerentanan::create(['kode' => 'JK-BATCH', 'nama' => 'Jenis Kerentanan Batch']);

        Ancaman::create([
            'jenis_ancaman_id' => $ja->id,
            'kode' => 'T.2.3',
            'nama' => 'Ancaman Eksisting',
            'deskripsi' => '',
        ]);

        Kerentanan::create([
            'jenis_kerentanan_id' => $jk->id,
            'kode' => 'V.2.1',
            'nama' => 'Kerentanan Eksisting',
            'deskripsi' => '',
        ]);

        // 1. Duplikat dengan database & duplikat antar-baris pada ancaman/batch
        $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson('/api/v1/ancaman/batch', [
                'jenis_ancaman_id' => $ja->id,
                'items' => [
                    ['kode' => ' T.2.3 ', 'nama' => 'Bentrok DB'],
                    ['kode' => 'T.2.4', 'nama' => 'Baris Dua'],
                    ['kode' => 't.2.4', 'nama' => 'Duplikat Form'],
                ],
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['items.0.kode', 'items.2.kode'])
            ->assertJsonFragment([
                'items.0.kode' => ["Baris 1: Kode 'T.2.3' sudah terdaftar di katalog ancaman."],
                'items.2.kode' => ["Baris 3: Kode 't.2.4' duplikat dengan baris lain di form ini."],
            ]);

        // 2. Duplikat pada kerentanan/batch
        $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson('/api/v1/kerentanan/batch', [
                'jenis_kerentanan_id' => $jk->id,
                'items' => [
                    ['kode' => 'V.2.1', 'nama' => 'Bentrok DB'],
                ],
            ])
            ->assertStatus(422)
            ->assertJsonPath('message', "Baris 1: Kode 'V.2.1' sudah terdaftar di katalog kerentanan.");

        // 3. Batch sukses mencatat tepat 1 audit log (CREATE_ANCAMAN_BATCH / CREATE_KERENTANAN_BATCH)
        $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson('/api/v1/ancaman/batch', [
                'jenis_ancaman_id' => $ja->id,
                'items' => [
                    ['kode' => ' T.2.5 ', 'nama' => ' Ancaman Lima '],
                    ['kode' => ' T.2.6 ', 'nama' => ' Ancaman Enam '],
                ],
            ])
            ->assertStatus(201)
            ->assertJsonCount(2, 'data');

        $this->assertDatabaseCount('log_audit', 1);
        $this->assertDatabaseHas('log_audit', [
            'aksi' => 'CREATE_ANCAMAN_BATCH',
            'entitas' => 'ancaman',
        ]);

        // 4. GET /ancaman?all=1 dan per_page=500 mengembalikan semua item
        $this->actingAs($this->superAdmin, 'sanctum')
            ->getJson('/api/v1/ancaman?all=1')
            ->assertOk()
            ->assertJsonCount(3, 'data');

        $this->actingAs($this->superAdmin, 'sanctum')
            ->getJson('/api/v1/kerentanan?per_page=500')
            ->assertOk()
            ->assertJsonPath('per_page', 500);
    }

    public function test_two_staff_in_same_unit_have_isolated_assessments_and_dashboard(): void
    {
        $staffRole = Role::where('kode', 'STAFF')->firstOrFail();
        $staffBaru = $this->createUserWithRole($staffRole, $this->subbidang);

        $seriA = SeriAsesmen::create([
            'nama' => 'Seri Milik Staff A',
        ]);
        $seriB = SeriAsesmen::create([
            'nama' => 'Seri Milik Staff B',
        ]);

        // Staff A membuat asesmen pada subbidang yang sama
        $resA = $this->actingAs($this->staff, 'sanctum')
            ->postJson('/api/v1/asesmen', [
                'seri_asesmen_id' => $seriA->id,
                'periode_id' => $this->periodeAktif->id,
                'versi_metode_id' => $this->metodeBeku->id,
                'unit_id' => $this->subbidang->id,
                'tujuan' => 'Asesmen Staff A',
                'ruang_lingkup' => 'Ruang Lingkup Staff A',
            ])
            ->assertCreated();
        $asesmenAId = (int) $resA->json('data.id');

        // Staff B (baru di subbidang yang sama) masih kosong daftar asesmen & dashboard ringkasannya
        $this->actingAs($staffBaru, 'sanctum')
            ->getJson('/api/v1/asesmen')
            ->assertOk()
            ->assertJsonCount(0, 'data')
            ->assertJsonPath('total', 0);

        $this->actingAs($staffBaru, 'sanctum')
            ->getJson('/api/v1/dashboard/summary?unit_id='.$this->subbidang->id)
            ->assertOk()
            ->assertJsonPath('data.ringkasan_asesmen.total', 0)
            ->assertJsonPath('data.ringkasan_risiko.total', 0)
            ->assertJsonPath('data.ringkasan_mitigasi.total', 0);

        // Staff B tidak boleh melihat/mengubah/mengekspor asesmen Staff A (403)
        $this->actingAs($staffBaru, 'sanctum')
            ->getJson("/api/v1/asesmen/{$asesmenAId}")
            ->assertForbidden();

        $this->actingAs($staffBaru, 'sanctum')
            ->putJson("/api/v1/asesmen/{$asesmenAId}", [
                'tujuan' => 'Diubah Staff B',
            ])
            ->assertForbidden();

        // Seri A yang sudah dipakai Staff A tidak muncul di ?available_for_create=1 dan ditolak 422 jika dipaksa
        $availableIds = collect(
            $this->actingAs($staffBaru, 'sanctum')
                ->getJson('/api/v1/seri-asesmen?available_for_create=1')
                ->assertOk()
                ->json('data')
        )->pluck('id')->all();

        $this->assertNotContains($seriA->id, $availableIds);
        $this->assertContains($seriB->id, $availableIds);

        $this->actingAs($staffBaru, 'sanctum')
            ->postJson('/api/v1/asesmen', [
                'seri_asesmen_id' => $seriA->id,
                'periode_id' => $this->periodeAktif->id,
                'versi_metode_id' => $this->metodeBeku->id,
                'unit_id' => $this->subbidang->id,
                'tujuan' => 'Mencoba seri sama',
                'ruang_lingkup' => 'Test',
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('seri_asesmen_id');

        // Staff B membuat asesmennya sendiri menggunakan Seri B
        $resB = $this->actingAs($staffBaru, 'sanctum')
            ->postJson('/api/v1/asesmen', [
                'seri_asesmen_id' => $seriB->id,
                'periode_id' => $this->periodeAktif->id,
                'versi_metode_id' => $this->metodeBeku->id,
                'unit_id' => $this->subbidang->id,
                'tujuan' => 'Asesmen Staff B',
                'ruang_lingkup' => 'Ruang Lingkup Staff B',
            ])
            ->assertCreated();
        $asesmenBId = (int) $resB->json('data.id');

        // Staff A hanya melihat asesmen A; Staff B hanya melihat asesmen B
        $this->actingAs($this->staff, 'sanctum')
            ->getJson('/api/v1/asesmen')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $asesmenAId);

        $this->actingAs($staffBaru, 'sanctum')
            ->getJson('/api/v1/asesmen')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $asesmenBId);

        // KASUB pada subbidang yang sama tetap melihat kedua pengajuan asesmen tersebut
        $this->actingAs($this->kasub, 'sanctum')
            ->getJson('/api/v1/asesmen')
            ->assertOk()
            ->assertJsonCount(2, 'data');
    }

    public function test_one_step_asesmen_creation_and_duplicate_prevention_per_unit_periode(): void
    {
        $staffRole = Role::where('kode', 'STAFF')->firstOrFail();
        $staffB = $this->createUserWithRole($staffRole, $this->subbidang);

        // 1. Staff A membuat asesmen langsung 1 langkah dengan nama_asesmen
        $res1 = $this->actingAs($this->staff, 'sanctum')
            ->postJson('/api/v1/asesmen', [
                'nama_asesmen' => '  Audit Keamanan   Server ',
                'periode_id' => $this->periodeAktif->id,
                'versi_metode_id' => $this->metodeBeku->id,
                'unit_id' => $this->subbidang->id,
                'tujuan' => 'Identifikasi risiko server',
                'ruang_lingkup' => 'Datacenter subbidang',
            ])
            ->assertCreated();

        $res1->assertJsonPath('data.seri.nama', 'Audit Keamanan Server');

        // 2. Staff A mencoba mengirim nama yang sama (case-insensitive & spasi berlebih) di periode/unit sama -> 422
        $this->actingAs($this->staff, 'sanctum')
            ->postJson('/api/v1/asesmen', [
                'nama_asesmen' => 'audit keamanan server',
                'periode_id' => $this->periodeAktif->id,
                'versi_metode_id' => $this->metodeBeku->id,
                'unit_id' => $this->subbidang->id,
                'tujuan' => 'Duplikat',
                'ruang_lingkup' => 'Duplikat',
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('nama_asesmen');

        // 3. Staff B di unit/periode yang sama masih boleh membuat asesmen dengan nama sama (Opsi B: unik per pembuat+unit+periode)
        $this->actingAs($staffB, 'sanctum')
            ->postJson('/api/v1/asesmen', [
                'nama_asesmen' => 'Audit Keamanan Server',
                'periode_id' => $this->periodeAktif->id,
                'versi_metode_id' => $this->metodeBeku->id,
                'unit_id' => $this->subbidang->id,
                'tujuan' => 'Asesmen Staff B',
                'ruang_lingkup' => 'Ruang lingkup B',
            ])
            ->assertCreated();

        // 4. Staff A boleh memakai nama yang sama pada periode berbeda
        $periodeBerikutnya = PeriodePenilaian::create([
            'unit_id' => $this->satker->id,
            'dibuat_oleh' => $this->kasatker->id,
            'nama_periode' => 'Periode Aktif 2027',
            'tanggal_mulai' => now()->addYear()->toDateString(),
            'tanggal_selesai' => now()->addYear()->addMonths(6)->toDateString(),
            'status' => 'AKTIF',
            'dibuat_pada' => now(),
            'diperbarui_pada' => now(),
        ]);

        $this->actingAs($this->staff, 'sanctum')
            ->postJson('/api/v1/asesmen', [
                'nama_asesmen' => 'Audit Keamanan Server',
                'periode_id' => $periodeBerikutnya->id,
                'versi_metode_id' => $this->metodeBeku->id,
                'unit_id' => $this->subbidang->id,
                'tujuan' => 'Asesmen tahun 2027',
                'ruang_lingkup' => 'Datacenter 2027',
            ])
            ->assertCreated();
    }

    public function test_unified_sop_kontrol_keamanan_syncs_control_and_sop_version_automatically(): void
    {
        $standar = StandarKontrol::create([
            'kode' => 'ISO-UNIFIED',
            'nama' => 'ISO 27001 Unified',
            'versi' => '2022',
            'referensi' => 'ISO Standard',
        ]);

        $resSop = $this->actingAs($this->kasub, 'sanctum')
            ->postJson('/api/v1/sop', [
                'unit_pemilik_id' => $this->subbidang->id,
                'standar_kontrol_id' => $standar->id,
                'jenis' => 'PREVENTIF',
                'sync_kontrol' => true,
                'kode' => 'SOP-KTR-01',
                'judul' => 'SOP Akses Datacenter',
                'deskripsi' => 'Prosedur keluar masuk ruang datacenter.',
            ])
            ->assertCreated();

        $sopId = (int) $resSop->json('data.id');
        $kontrolId = (int) $resSop->json('data.kontrol.id');
        $this->assertGreaterThan(0, $kontrolId);

        $this->assertDatabaseHas('kontrol_keamanan', [
            'id' => $kontrolId,
            'unit_pemilik_id' => $this->subbidang->id,
            'standar_kontrol_id' => $standar->id,
            'kode' => 'SOP-KTR-01',
            'nama' => 'SOP Akses Datacenter',
            'jenis' => 'PREVENTIF',
        ]);

        $dokumen = Dokumen::create([
            'unit_pemilik_id' => $this->subbidang->id,
            'dibuat_oleh' => $this->kasub->id,
            'kode' => 'DOC-SOP-UNIFIED',
            'judul' => 'SK SOP Datacenter',
            'jenis' => 'SOP',
            'nama_file_asli' => 'sop-dc.pdf',
            'storage_key' => 'dokumen/sop-dc.pdf',
            'ekstensi' => 'pdf',
            'mime_type' => 'application/pdf',
            'ukuran_byte' => 512,
            'checksum_sha256' => hash('sha256', 'sop-dc'),
            'status_pemeriksaan' => 'DITERIMA',
            'dibuat_pada' => now(),
        ]);

        $resVersi = $this->actingAs($this->kasub, 'sanctum')
            ->postJson('/api/v1/sop-versi', [
                'sop_id' => $sopId,
                'dokumen_id' => $dokumen->id,
                'nomor_versi' => 'v1.0',
                'tanggal_berlaku' => now()->toDateString(),
                'status' => 'DRAFT',
                'sync_kontrol' => true,
            ])
            ->assertCreated();

        $versiId = (int) $resVersi->json('data.id');
        $this->assertDatabaseHas('sop_kontrol', [
            'sop_versi_id' => $versiId,
            'kontrol_id' => $kontrolId,
        ]);

        $this->actingAs($this->kasub, 'sanctum')
            ->putJson("/api/v1/sop/{$sopId}", [
                'standar_kontrol_id' => $standar->id,
                'jenis' => 'DETEKTIF',
                'sync_kontrol' => true,
                'kode' => 'SOP-KTR-01-REV',
                'judul' => 'SOP Audit Akses Datacenter',
                'deskripsi' => 'Prosedur audit keluar masuk datacenter.',
            ])
            ->assertOk()
            ->assertJsonPath('data.kontrol.kode', 'SOP-KTR-01-REV')
            ->assertJsonPath('data.kontrol.jenis', 'DETEKTIF');

        // Staff dilarang menghapus versi maupun SOP (403)
        $this->actingAs($this->staff, 'sanctum')
            ->deleteJson("/api/v1/sop-versi/{$versiId}")
            ->assertForbidden();

        $this->actingAs($this->staff, 'sanctum')
            ->deleteJson("/api/v1/sop/{$sopId}")
            ->assertForbidden();

        // Kasub berhasil menghapus versi SOP (membersihkan sop_kontrol)
        $this->actingAs($this->kasub, 'sanctum')
            ->deleteJson("/api/v1/sop-versi/{$versiId}")
            ->assertOk();

        $this->assertDatabaseMissing('sop_versi', ['id' => $versiId]);
        $this->assertDatabaseMissing('sop_kontrol', ['sop_versi_id' => $versiId]);

        // Kasub berhasil menghapus SOP Kontrol Keamanan beserta kontrol pasangannya
        $this->actingAs($this->kasub, 'sanctum')
            ->deleteJson("/api/v1/sop/{$sopId}")
            ->assertOk();

        $this->assertDatabaseMissing('sop', ['id' => $sopId]);
        $this->assertDatabaseMissing('kontrol_keamanan', ['id' => $kontrolId]);
    }
}
