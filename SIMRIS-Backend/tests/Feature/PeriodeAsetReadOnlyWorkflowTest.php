<?php

namespace Tests\Feature;

use App\Models\Ancaman;
use App\Models\AsesmenRisiko;
use App\Models\Aset;
use App\Models\JenisAncaman;
use App\Models\JenisKerentanan;
use App\Models\KategoriAset;
use App\Models\Kerentanan;
use App\Models\KlasifikasiInformasi;
use App\Models\Pegawai;
use App\Models\PenempatanPegawai;
use App\Models\PeriodePenilaian;
use App\Models\Role;
use App\Models\SeriAsesmen;
use App\Models\SumberAncaman;
use App\Models\SumberAset;
use App\Models\UnitOrganisasi;
use App\Models\User;
use App\Models\UserRoleScope;
use App\Models\VersiMetodeRisiko;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class PeriodeAsetReadOnlyWorkflowTest extends TestCase
{
    use RefreshDatabase;

    private UnitOrganisasi $satker;
    private UnitOrganisasi $bidang;
    private UnitOrganisasi $subbidang;
    private User $staffA;
    private User $staffB;
    private User $kasub;
    private Pegawai $pegawaiStaffA;
    private VersiMetodeRisiko $metode;
    private Aset $aset;
    private Ancaman $ancaman;
    private Kerentanan $kerentanan;
    private SumberAncaman $sumberAncaman;

    protected function setUp(): void
    {
        parent::setUp();

        foreach (['SUPER_ADMIN', 'ADMIN_SATKER', 'KASATKER', 'KABID', 'KASUB', 'STAFF'] as $code) {
            Role::create(['kode' => $code, 'nama' => $code]);
        }

        $this->satker = UnitOrganisasi::create([
            'parent_id' => null,
            'kode' => 'SAT-01',
            'nama' => 'Satker Test',
            'jenis' => 'SATKER',
            'aktif' => true,
        ]);
        $this->bidang = UnitOrganisasi::create([
            'parent_id' => $this->satker->id,
            'kode' => 'BID-01',
            'nama' => 'Bidang Test',
            'jenis' => 'BIDANG',
            'aktif' => true,
        ]);
        $this->subbidang = UnitOrganisasi::create([
            'parent_id' => $this->bidang->id,
            'kode' => 'SUB-01',
            'nama' => 'Subbidang Test',
            'jenis' => 'SUBBIDANG',
            'aktif' => true,
        ]);

        $this->pegawaiStaffA = Pegawai::create([
            'nip' => '199001012020011001',
            'nama' => 'Pegawai Staff A',
            'jenis_kepegawaian' => 'PNS',
            'aktif' => true,
        ]);
        PenempatanPegawai::create([
            'pegawai_id' => $this->pegawaiStaffA->id,
            'unit_id' => $this->subbidang->id,
            'mulai' => today()->subMonth(),
            'selesai' => null,
        ]);

        $this->staffA = $this->createUserWithRole('staff_a', 'STAFF', $this->subbidang->id, $this->pegawaiStaffA->id);
        $this->staffB = $this->createUserWithRole('staff_b', 'STAFF', $this->subbidang->id);
        $this->kasub = $this->createUserWithRole('kasub_a', 'KASUB', $this->subbidang->id);

        $this->metode = VersiMetodeRisiko::create([
            'kode_versi' => 'MET-TEST-01',
            'nama' => 'Metode Uji',
            'dibekukan' => true,
            'dibekukan_pada' => now(),
            'dibuat_oleh' => $this->kasub->id,
            'dibuat_pada' => now(),
            'diperbarui_pada' => now(),
        ]);

        $sumberAset = SumberAset::create(['kode' => 'INTERNAL', 'nama' => 'Internal']);
        $kategori = KategoriAset::create(['kode' => 'KAT-01', 'nama' => 'Hardware', 'deskripsi' => 'Perangkat keras']);
        $klasifikasi = KlasifikasiInformasi::create(['kode' => 'TERBATAS', 'nama' => 'Terbatas', 'deskripsi' => 'Informasi terbatas']);
        $this->aset = Aset::create([
            'sumber_id' => $sumberAset->id,
            'unit_pemilik_id' => $this->subbidang->id,
            'kategori_id' => $kategori->id,
            'klasifikasi_informasi_id' => $klasifikasi->id,
            'kode_aset' => 'AST-001',
            'nama' => 'Server Utama',
            'deskripsi' => 'Server uji',
            'merk' => 'Dell',
            'jumlah' => 1,
            'kondisi' => 'BAIK',
            'lokasi' => 'DC',
            'tanggal_pengadaan' => today()->subYear()->toDateString(),
            'status' => 'AKTIF',
            'dibuat_pada' => now(),
            'diperbarui_pada' => now(),
        ]);

        $this->sumberAncaman = SumberAncaman::create(['kode' => 'S', 'nama' => 'Sengaja']);
        $jenisAncaman = JenisAncaman::create(['kode' => 'T.1', 'nama' => 'Fisik']);
        $this->ancaman = Ancaman::create([
            'jenis_ancaman_id' => $jenisAncaman->id,
            'kode' => 'T.1.1',
            'nama' => 'Akses Ilegal',
            'deskripsi' => 'Ancaman uji',
        ]);
        $jenisKerentanan = JenisKerentanan::create(['kode' => 'V.1', 'nama' => 'Sistem']);
        $this->kerentanan = Kerentanan::create([
            'jenis_kerentanan_id' => $jenisKerentanan->id,
            'kode' => 'V.1.1',
            'nama' => 'Password Lemah',
            'deskripsi' => 'Kerentanan uji',
        ]);
    }

    public function test_all_users_and_roles_can_create_and_manage_own_periode(): void
    {
        Sanctum::actingAs($this->staffA);

        $res = $this->postJson('/api/v1/periode-penilaian', [
            'unit_id' => $this->subbidang->id,
            'nama_periode' => 'Periode Staff A',
            'tanggal_mulai' => today()->toDateString(),
            'tanggal_selesai' => today()->addMonth()->toDateString(),
            'status' => 'AKTIF',
        ])->assertCreated();

        $periodeId = $res->json('data.id');

        $this->putJson("/api/v1/periode-penilaian/{$periodeId}", [
            'nama_periode' => 'Periode Staff A Diperbarui',
        ])->assertOk();
    }

    public function test_periodic_reassessment_only_allowed_in_same_active_period_and_asset_locked_after_period_finished(): void
    {
        $periodeSelesai = PeriodePenilaian::create([
            'unit_id' => $this->subbidang->id,
            'dibuat_oleh' => $this->kasub->id,
            'nama_periode' => 'Periode 2025 Selesai',
            'tanggal_mulai' => today()->subMonths(6)->toDateString(),
            'tanggal_selesai' => today()->subMonth()->toDateString(),
            'status' => 'AKTIF',
            'dibuat_pada' => now(),
            'diperbarui_pada' => now(),
        ]);

        $seri = SeriAsesmen::create(['nama' => 'Asesmen Server 2025']);
        $asesmenLama = AsesmenRisiko::create([
            'seri_asesmen_id' => $seri->id,
            'periode_id' => $periodeSelesai->id,
            'unit_id' => $this->subbidang->id,
            'versi_metode_id' => $this->metode->id,
            'dibuat_oleh' => $this->staffA->id,
            'tujuan' => 'Audit Awal',
            'ruang_lingkup' => 'Subbidang',
            'status' => 'DRAFT',
            'nomor_versi' => 1,
            'dibuat_pada' => now(),
        ]);

        Sanctum::actingAs($this->staffA);
        $this->postJson("/api/v1/asesmen/{$asesmenLama->id}/risiko", [
            'aset_idx' => $this->aset->idx,
            'ancaman_id' => $this->ancaman->id,
            'sumber_ancaman_ids' => [$this->sumberAncaman->id],
            'kerentanan_id' => $this->kerentanan->id,
            'pemilik_risiko_id' => $this->pegawaiStaffA->id,
            'kode' => 'RSK-001',
            'skenario' => 'Skenario uji',
            'uraian_kerentanan' => 'Uraian',
            'uraian_dampak' => 'Dampak',
            'arah_dampak' => true,
        ])->assertCreated();

        // Sahkan asesmen & selesaikan periode
        $asesmenLama->update(['status' => 'DISAHKAN', 'dibekukan_pada' => now()]);
        $periodeSelesai->update(['status' => 'SELESAI']);

        // Penilaian berkala (revisi) ditolak karena periode sudah SELESAI
        $this->postJson("/api/v1/asesmen/{$asesmenLama->id}/revisi", [])
            ->assertStatus(409);

        // Buat periode baru AKTIF: aset yang sudah dinilai di periode SELESAI tidak boleh dinilai di periode baru
        $periodeBaru = PeriodePenilaian::create([
            'unit_id' => $this->subbidang->id,
            'dibuat_oleh' => $this->staffA->id,
            'nama_periode' => 'Periode 2026 Baru',
            'tanggal_mulai' => today()->toDateString(),
            'tanggal_selesai' => today()->addMonth()->toDateString(),
            'status' => 'AKTIF',
            'dibuat_pada' => now(),
            'diperbarui_pada' => now(),
        ]);

        $seriBaru = SeriAsesmen::create(['nama' => 'Asesmen Periode Baru']);
        $asesmenBaru = AsesmenRisiko::create([
            'seri_asesmen_id' => $seriBaru->id,
            'periode_id' => $periodeBaru->id,
            'unit_id' => $this->subbidang->id,
            'versi_metode_id' => $this->metode->id,
            'dibuat_oleh' => $this->staffA->id,
            'tujuan' => 'Audit Baru',
            'ruang_lingkup' => 'Subbidang',
            'status' => 'DRAFT',
            'nomor_versi' => 1,
            'dibuat_pada' => now(),
        ]);

        $this->postJson("/api/v1/asesmen/{$asesmenBaru->id}/risiko", [
            'aset_idx' => $this->aset->idx,
            'ancaman_id' => $this->ancaman->id,
            'sumber_ancaman_ids' => [$this->sumberAncaman->id],
            'kerentanan_id' => $this->kerentanan->id,
            'pemilik_risiko_id' => $this->pegawaiStaffA->id,
            'kode' => 'RSK-NEW-001',
            'skenario' => 'Skenario baru',
            'uraian_kerentanan' => 'Uraian',
            'uraian_dampak' => 'Dampak',
            'arah_dampak' => true,
        ])->assertStatus(422);

        $asetRes = $this->getJson("/api/v1/aset?periode_id={$periodeBaru->id}")->assertOk();
        $this->assertTrue((bool) $asetRes->json('data.0.terkunci_periode_selesai'));
    }

    public function test_other_users_can_view_drafts_and_previous_assessments_read_only_without_modifying(): void
    {
        $periode = PeriodePenilaian::create([
            'unit_id' => $this->subbidang->id,
            'dibuat_oleh' => $this->staffA->id,
            'nama_periode' => 'Periode Aktif',
            'tanggal_mulai' => today()->toDateString(),
            'tanggal_selesai' => today()->addMonth()->toDateString(),
            'status' => 'AKTIF',
            'dibuat_pada' => now(),
            'diperbarui_pada' => now(),
        ]);
        $seri = SeriAsesmen::create(['nama' => 'Draft Milik Staff A']);
        $draft = AsesmenRisiko::create([
            'seri_asesmen_id' => $seri->id,
            'periode_id' => $periode->id,
            'unit_id' => $this->subbidang->id,
            'versi_metode_id' => $this->metode->id,
            'dibuat_oleh' => $this->staffA->id,
            'tujuan' => 'Draft Baca Saja',
            'ruang_lingkup' => 'Subbidang',
            'status' => 'DRAFT',
            'nomor_versi' => 1,
            'dibuat_pada' => now(),
        ]);

        Sanctum::actingAs($this->staffB);
        $this->getJson('/api/v1/asesmen')->assertOk()->assertJsonFragment(['id' => $draft->id]);
        $this->getJson("/api/v1/asesmen/{$draft->id}")->assertOk();
        $this->getJson("/api/v1/asesmen/{$draft->id}/risiko")->assertOk();
        $this->getJson("/api/v1/asesmen/{$draft->id}/rencana-penanganan")->assertOk();

        // Mutasi tetap ditolak (403)
        $this->putJson("/api/v1/asesmen/{$draft->id}", ['tujuan' => 'Diubah Paksa'])->assertForbidden();

        // Admin Pusdatin / ADMIN_SATKER dapat melihat log audit, aset lintas satker, draft, dan report penilaian tanpa bisa mengubah
        $adminPusdatin = $this->createUserWithRole('admin_pusdatin', 'ADMIN_SATKER', $this->satker->id);
        Sanctum::actingAs($adminPusdatin);
        $this->getJson('/api/v1/log-audit')->assertOk();
        $this->getJson('/api/v1/aset')->assertOk()->assertJsonFragment(['idx' => $this->aset->idx]);
        $this->getJson('/api/v1/asesmen')->assertOk()->assertJsonFragment(['id' => $draft->id]);
        $this->getJson('/api/v1/report/penilaian')
            ->assertOk()
            ->assertJsonPath('summary.total_asesmen', 1);
        $this->putJson("/api/v1/asesmen/{$draft->id}", ['tujuan' => 'Ubah oleh Admin'])->assertForbidden();
        $this->postJson('/api/v1/aset', [])->assertForbidden();
    }

    private function createUserWithRole(string $username, string $roleCode, ?int $unitId, ?int $pegawaiId = null): User
    {
        $user = User::create([
            'pegawai_id' => $pegawaiId,
            'username' => $username,
            'email' => "{$username}@example.test",
            'firebase_uid' => "fb-{$username}",
            'aktif' => true,
        ]);

        UserRoleScope::create([
            'user_id' => $user->id,
            'role_id' => Role::where('kode', $roleCode)->value('id'),
            'unit_id' => $unitId,
            'mulai' => now()->subDay(),
            'selesai' => null,
        ]);

        return $user;
    }
}
