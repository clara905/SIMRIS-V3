<?php

namespace Tests\Feature;

use App\Models\AsesmenRisiko;
use App\Models\Dokumen;
use App\Models\Pegawai;
use App\Models\PenempatanPegawai;
use App\Models\PengajuanPemindahan;
use App\Models\PeriodePenilaian;
use App\Models\RencanaPenanganan;
use App\Models\Risiko;
use App\Models\Role;
use App\Models\SeriAsesmen;
use App\Models\UnitOrganisasi;
use App\Models\User;
use App\Models\UserRoleScope;
use App\Models\VersiMetodeRisiko;
use App\Services\Contracts\FirebaseTokenVerifier;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Mockery;
use Tests\TestCase;

class NotifikasiApiTest extends TestCase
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

    public function test_admin_satker_receives_pengajuan_akun_notification_after_public_register(): void
    {
        $satkerA = $this->createUnit('SATKER');
        $bidangA = $this->createUnit('BIDANG', $satkerA->id);
        $satkerB = $this->createUnit('SATKER');

        $adminSatkerA = $this->createUser(['username' => 'admin_satker_a']);
        $this->assignRole($adminSatkerA, 'ADMIN_SATKER', $satkerA->id);

        $adminSatkerB = $this->createUser(['username' => 'admin_satker_b']);
        $this->assignRole($adminSatkerB, 'ADMIN_SATKER', $satkerB->id);

        $superAdmin = $this->createUser(['username' => 'super_admin_notif']);
        $this->assignRole($superAdmin, 'SUPER_ADMIN', null);

        $pegawai = Pegawai::create([
            'nip' => '199101012021011009',
            'nama' => 'Budi Santoso',
            'email_kontak' => 'budi.santoso@kemhan.go.id',
            'jenis_kepegawaian' => 'PNS',
            'aktif' => true,
        ]);

        PenempatanPegawai::create([
            'pegawai_id' => $pegawai->id,
            'unit_id' => $bidangA->id,
            'mulai' => today()->subDay(),
            'selesai' => null,
        ]);

        $mockVerifier = Mockery::mock(FirebaseTokenVerifier::class);
        $mockVerifier->shouldReceive('verifyIdToken')
            ->once()
            ->with('verified-reg-token')
            ->andReturn([
                'uid' => 'fb-notif-reg-001',
                'email' => 'budi.santoso@gmail.com',
                'email_verified' => true,
            ]);
        $this->app->instance(FirebaseTokenVerifier::class, $mockVerifier);

        $registerRes = $this->postJson('/api/v1/auth/register', [
            'id_token' => 'verified-reg-token',
            'nip' => '199101012021011009',
            'username' => 'budi_santoso',
        ])->assertStatus(201);

        $newUserId = $registerRes->json('data.user_id');
        $pengajuanId = \App\Models\PengajuanAkun::where('user_id', $newUserId)->value('id');

        // 1. ADMIN_SATKER Satker A melihat notifikasi pengajuan akun tersebut
        Sanctum::actingAs($adminSatkerA);
        $resA = $this->getJson('/api/v1/notifikasi')
            ->assertOk()
            ->assertJsonPath('message', 'Daftar notifikasi berhasil dimuat.')
            ->assertJsonPath('unread_count', 1);

        $itemA = collect($resA->json('data'))->firstWhere('id', "pengajuan-akun-{$pengajuanId}");
        $this->assertNotNull($itemA);
        $this->assertSame('PENGAJUAN_AKUN', $itemA['kategori']);
        $this->assertSame('Permohonan Akun Baru', $itemA['judul']);
        $this->assertSame('Budi Santoso (199101012021011009) mengajukan aktivasi akun.', $itemA['pesan']);
        $this->assertSame('/administrasi/pengguna?tab=pengajuan', $itemA['url_executive']);
        $this->assertSame('/administrasi/pengguna?tab=pengajuan', $itemA['url_staff']);

        // 2. ADMIN_SATKER Satker B tidak boleh melihat pengajuan akun Satker A
        Sanctum::actingAs($adminSatkerB);
        $this->getJson('/api/v1/notifikasi')
            ->assertOk()
            ->assertJsonPath('unread_count', 0)
            ->assertJsonCount(0, 'data');

        // 3. SUPER_ADMIN melihat notifikasi dengan format ID dan URL yang konsisten
        Sanctum::actingAs($superAdmin);
        $resSuper = $this->getJson('/api/v1/notifikasi')
            ->assertOk()
            ->assertJsonPath('unread_count', 1);

        $itemSuper = collect($resSuper->json('data'))->firstWhere('id', "pengajuan-akun-{$pengajuanId}");
        $this->assertNotNull($itemSuper);
        $this->assertSame('/administrasi/pengguna?tab=pengajuan', $itemSuper['url_executive']);
    }

    public function test_admin_satker_receives_incoming_mutation_notification_and_kasub_staff_queues(): void
    {
        $satker = $this->createUnit('SATKER');
        $bidang = $this->createUnit('BIDANG', $satker->id);
        $subbidang = $this->createUnit('SUBBIDANG', $bidang->id);
        $satkerAsal = $this->createUnit('SATKER');

        $adminSatker = $this->createUser(['username' => 'admin_mutasi']);
        $this->assignRole($adminSatker, 'ADMIN_SATKER', $satker->id);

        $kasub = $this->createUser(['username' => 'kasub_notif']);
        $this->assignRole($kasub, 'KASUB', $subbidang->id);

        $pegawaiStaff = Pegawai::create([
            'nip' => '199202022021011010',
            'nama' => 'Siti Staff',
            'jenis_kepegawaian' => 'PNS',
            'aktif' => true,
        ]);
        PenempatanPegawai::create([
            'pegawai_id' => $pegawaiStaff->id,
            'unit_id' => $subbidang->id,
            'mulai' => today()->subDay(),
            'selesai' => null,
        ]);
        $staff = $this->createUser([
            'pegawai_id' => $pegawaiStaff->id,
            'username' => 'staff_notif',
        ]);
        $this->assignRole($staff, 'STAFF', $subbidang->id);

        // Mutasi masuk ke satker tujuan
        $pegawaiMutasi = Pegawai::create([
            'nip' => '199303032021011011',
            'nama' => 'Pegawai Mutasi',
            'jenis_kepegawaian' => 'PNS',
            'aktif' => true,
        ]);
        $dokumenMutasi = Dokumen::create([
            'unit_pemilik_id' => $satkerAsal->id,
            'dibuat_oleh' => $staff->id,
            'kode' => 'DOC-MUTASI-NOTIF-01',
            'judul' => 'Dokumen Mutasi Uji',
            'jenis' => 'PEMINDAHAN_PEGAWAI',
            'nama_file_asli' => 'mutasi.pdf',
            'storage_key' => 'dokumen/mutasi-notif-01.pdf',
            'ekstensi' => 'pdf',
            'mime_type' => 'application/pdf',
            'ukuran_byte' => 1024,
            'checksum_sha256' => hash('sha256', 'mutasi-notif-01'),
            'status_pemeriksaan' => 'MENUNGGU_PEMERIKSAAN',
            'dibuat_pada' => now(),
        ]);

        $mutasi = PengajuanPemindahan::create([
            'pegawai_id' => $pegawaiMutasi->id,
            'unit_asal_id' => $satkerAsal->id,
            'unit_tujuan_id' => $bidang->id,
            'dokumen_id' => $dokumenMutasi->id,
            'tanggal_efektif' => today()->addWeek()->toDateString(),
            'status' => PengajuanPemindahan::STATUS_MENUNGGU,
            'diajukan_oleh' => $staff->id,
            'diajukan_pada' => now(),
        ]);

        // Asesmen menunggu review KASUB & asesmen DIKEMBALIKAN milik STAFF + mitigasi SEDANG_DILAKSANAKAN
        $metode = VersiMetodeRisiko::create([
            'kode_versi' => 'V1-NOTIF',
            'nama' => 'Metode Uji',
            'dibuat_oleh' => $adminSatker->id,
            'dibuat_pada' => now(),
            'diperbarui_pada' => now(),
        ]);
        $periode = PeriodePenilaian::create([
            'unit_id' => $satker->id,
            'dibuat_oleh' => $adminSatker->id,
            'nama_periode' => 'Periode Uji',
            'tanggal_mulai' => today()->subMonth()->toDateString(),
            'tanggal_selesai' => today()->addMonth()->toDateString(),
            'status' => 'AKTIF',
            'dibuat_pada' => now(),
            'diperbarui_pada' => now(),
        ]);
        $seri = SeriAsesmen::create([
            'unit_id' => $subbidang->id,
            'kode' => 'SERI-NOTIF-01',
            'nama' => 'Seri Notif',
            'dibuat_oleh' => $staff->id,
            'dibuat_pada' => now(),
        ]);

        $asesmenDiajukan = AsesmenRisiko::create([
            'seri_asesmen_id' => $seri->id,
            'periode_id' => $periode->id,
            'unit_id' => $subbidang->id,
            'versi_metode_id' => $metode->id,
            'dibuat_oleh' => $staff->id,
            'tujuan' => 'Uji Notif Review',
            'ruang_lingkup' => 'Subbidang',
            'status' => 'DIAJUKAN',
            'nomor_versi' => 1,
            'dibuat_pada' => now(),
        ]);

        $asesmenDikembalikan = AsesmenRisiko::create([
            'seri_asesmen_id' => $seri->id,
            'periode_id' => $periode->id,
            'unit_id' => $subbidang->id,
            'versi_metode_id' => $metode->id,
            'dibuat_oleh' => $staff->id,
            'tujuan' => 'Uji Notif Dikembalikan',
            'ruang_lingkup' => 'Subbidang',
            'status' => 'DIKEMBALIKAN',
            'nomor_versi' => 2,
            'dibuat_pada' => now(),
        ]);

        $mitigasi = RencanaPenanganan::create([
            'asesmen_id' => $asesmenDikembalikan->id,
            'pic_id' => $pegawaiStaff->id,
            'kode' => 'RP-NOTIF-01',
            'uraian' => 'Perkuat kontrol akses',
            'target_selesai' => today()->addDays(5)->toDateString(),
            'kategori_penanganan' => 'MITIGASI',
            'status' => 'SEDANG_DILAKSANAKAN',
            'dibuat_pada' => now(),
        ]);

        // 1. ADMIN_SATKER melihat notifikasi mutasi masuk
        Sanctum::actingAs($adminSatker);
        $adminNotifs = $this->getJson('/api/v1/notifikasi')->assertOk()->json('data');
        $mutasiNotif = collect($adminNotifs)->firstWhere('id', "pengajuan-mutasi-{$mutasi->id}");
        $this->assertNotNull($mutasiNotif);
        $this->assertSame('/mutasi?tab=masuk', $mutasiNotif['url_executive']);

        // 2. KASUB melihat notifikasi antrean review asesmen
        Sanctum::actingAs($kasub);
        $kasubNotifs = $this->getJson('/api/v1/notifikasi')->assertOk()->json('data');
        $reviewNotif = collect($kasubNotifs)->firstWhere('id', "review-asesmen-{$asesmenDiajukan->id}");
        $this->assertNotNull($reviewNotif);
        $this->assertSame("/asesmen/{$asesmenDiajukan->id}", $reviewNotif['url_executive']);

        // 3. STAFF melihat asesmen DIKEMBALIKAN dan rencana penanganan SEDANG_DILAKSANAKAN
        Sanctum::actingAs($staff);
        $staffNotifs = $this->getJson('/api/v1/notifikasi')->assertOk()->json('data');
        $returnedNotif = collect($staffNotifs)->firstWhere('id', "asesmen-dikembalikan-{$asesmenDikembalikan->id}");
        $mitigasiNotif = collect($staffNotifs)->firstWhere('id', "rencana-penanganan-{$mitigasi->id}");
        $this->assertNotNull($returnedNotif);
        $this->assertSame("/staff/asesmen/{$asesmenDikembalikan->id}", $returnedNotif['url_staff']);
        $this->assertNotNull($mitigasiNotif);
        $this->assertSame('/staff/mitigasi', $mitigasiNotif['url_staff']);
    }

    private function createUser(array $attrs = []): User
    {
        return User::create(array_merge([
            'pegawai_id' => null,
            'username' => fake()->unique()->userName(),
            'email' => fake()->unique()->safeEmail(),
            'firebase_uid' => fake()->unique()->uuid(),
            'aktif' => true,
        ], $attrs));
    }

    private function createUnit(string $jenis, ?int $parentId = null): UnitOrganisasi
    {
        return UnitOrganisasi::create([
            'parent_id' => $parentId,
            'kode' => fake()->unique()->bothify('UNIT-####'),
            'nama' => "Unit {$jenis}",
            'jenis' => $jenis,
            'aktif' => true,
        ]);
    }

    private function assignRole(User $user, string $roleCode, ?int $unitId): void
    {
        UserRoleScope::create([
            'user_id' => $user->id,
            'role_id' => Role::where('kode', $roleCode)->value('id'),
            'unit_id' => $unitId,
            'mulai' => now()->subDay(),
            'selesai' => null,
        ]);
    }
}
