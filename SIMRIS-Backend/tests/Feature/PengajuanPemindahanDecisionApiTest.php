<?php

namespace Tests\Feature;

use App\Models\Dokumen;
use App\Models\Pegawai;
use App\Models\PenempatanPegawai;
use App\Models\PengajuanPemindahan;
use App\Models\Role;
use App\Models\UnitOrganisasi;
use App\Models\User;
use App\Models\UserRoleScope;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class PengajuanPemindahanDecisionApiTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        foreach (['ADMIN_SATKER', 'KASATKER', 'KABID', 'KASUB', 'STAFF'] as $code) {
            Role::create([
                'kode' => $code,
                'nama' => $code,
            ]);
        }
    }

    public function test_admin_destination_can_list_and_approve_future_staff_transfer(): void
    {
        $fixture = $this->createFixture();
        $effectiveDate = today()->addMonth()->toDateString();
        $fixture['submission']->update([
            'tanggal_efektif' => $effectiveDate,
        ]);

        Sanctum::actingAs($fixture['admin_tujuan']);

        $this->getJson('/api/v1/administrasi/pengajuan-pemindahan')
            ->assertOk()
            ->assertJsonFragment([
                'id' => $fixture['submission']->id,
            ]);

        $this->postJson(
            '/api/v1/administrasi/pengajuan-pemindahan/'
                .$fixture['submission']->id.'/setujui',
            [
                'role_code' => 'STAFF',
                'unit_scope_id' => $fixture['subbidang_tujuan']->id,
                'catatan' => 'Dokumen dan unit tujuan sesuai.',
            ]
        )
            ->assertOk()
            ->assertJsonPath(
                'data.status',
                PengajuanPemindahan::STATUS_DISETUJUI
            )
            ->assertJsonPath(
                'data.role_baru.kode',
                'STAFF'
            )
            ->assertJsonPath(
                'data.unit_scope_baru.id',
                $fixture['subbidang_tujuan']->id
            );

        $fixture['submission']->refresh();
        $this->assertSame(
            PengajuanPemindahan::STATUS_DISETUJUI,
            $fixture['submission']->status
        );
        $this->assertSame(
            $fixture['admin_tujuan']->id,
            $fixture['submission']->diproses_oleh
        );
        $this->assertDatabaseHas('penempatan_pegawai', [
            'pegawai_id' => $fixture['pegawai']->id,
            'unit_id' => $fixture['subbidang_tujuan']->id,
            'mulai' => $effectiveDate.' 00:00:00',
        ]);
        $this->assertDatabaseHas('user_role_scope', [
            'user_id' => $fixture['target']->id,
            'role_id' => Role::where('kode', 'STAFF')->value('id'),
            'unit_id' => $fixture['subbidang_tujuan']->id,
            'mulai' => $effectiveDate.' 00:00:00',
        ]);
        $this->assertDatabaseHas('dokumen', [
            'id' => $fixture['submission']->dokumen_id,
            'status_pemeriksaan' => 'DITERIMA',
        ]);

        $this->postJson(
            '/api/v1/administrasi/pengajuan-pemindahan/'
                .$fixture['submission']->id.'/setujui',
            [
                'role_code' => 'STAFF',
                'unit_scope_id' => $fixture['subbidang_tujuan']->id,
            ]
        )
            ->assertUnprocessable()
            ->assertJsonFragment([
                'message' => 'Pengajuan yang sudah diproses tidak dapat disetujui ulang.',
            ]);
    }

    public function test_admin_origin_cannot_process_cross_satker_submission(): void
    {
        $fixture = $this->createFixture();

        Sanctum::actingAs($fixture['admin_asal']);

        $this->getJson(
            '/api/v1/administrasi/pengajuan-pemindahan/'
                .$fixture['submission']->id
        )->assertForbidden();

        $this->postJson(
            '/api/v1/administrasi/pengajuan-pemindahan/'
                .$fixture['submission']->id.'/tolak',
            ['catatan' => 'Tidak berwenang memproses pengajuan lintas satker.']
        )->assertForbidden();

        $this->assertDatabaseHas('pengajuan_pemindahan', [
            'id' => $fixture['submission']->id,
            'status' => PengajuanPemindahan::STATUS_MENUNGGU,
        ]);
    }

    public function test_admin_destination_can_reject_with_required_note_and_no_transfer(): void
    {
        $fixture = $this->createFixture();

        Sanctum::actingAs($fixture['admin_tujuan']);

        $this->postJson(
            '/api/v1/administrasi/pengajuan-pemindahan/'
                .$fixture['submission']->id.'/tolak',
            []
        )
            ->assertUnprocessable()
            ->assertJsonValidationErrors('catatan');

        $this->postJson(
            '/api/v1/administrasi/pengajuan-pemindahan/'
                .$fixture['submission']->id.'/tolak',
            ['catatan' => 'Dokumen pemindahan tidak sesuai.']
        )
            ->assertOk()
            ->assertJsonPath(
                'data.status',
                PengajuanPemindahan::STATUS_DITOLAK
            );

        $fixture['submission']->refresh();
        $this->assertSame(
            PengajuanPemindahan::STATUS_DITOLAK,
            $fixture['submission']->status
        );
        $this->assertNull($fixture['submission']->aktif_key);
        $this->assertSame(
            'Dokumen pemindahan tidak sesuai.',
            $fixture['submission']->catatan
        );
        $this->assertDatabaseHas('log_audit', [
            'aksi' => 'TOLAK_PENGAJUAN_PEMINDAHAN',
            'entitas_id' => $fixture['submission']->id,
        ]);
        $this->assertDatabaseHas('penempatan_pegawai', [
            'pegawai_id' => $fixture['pegawai']->id,
            'unit_id' => $fixture['satker_asal']->id,
        ]);
        $this->assertDatabaseHas('dokumen', [
            'id' => $fixture['submission']->dokumen_id,
            'status_pemeriksaan' => 'DITOLAK',
        ]);
    }

    private function createFixture(): array
    {
        $satkerAsal = $this->createUnit('SATKER-ASAL', 'SATKER');
        $satkerTujuan = $this->createUnit('SATKER-TUJUAN', 'SATKER');
        $bidangTujuan = $this->createUnit(
            'BIDANG-TUJUAN',
            'BIDANG',
            $satkerTujuan->id
        );
        $subbidangTujuan = $this->createUnit(
            'SUBBIDANG-TUJUAN',
            'SUBBIDANG',
            $bidangTujuan->id
        );

        $adminAsal = $this->createUser();
        $adminTujuan = $this->createUser();
        $this->createScope(
            $adminAsal,
            'ADMIN_SATKER',
            $satkerAsal->id
        );
        $this->createScope(
            $adminTujuan,
            'ADMIN_SATKER',
            $satkerTujuan->id
        );

        $pegawai = Pegawai::create([
            'nip' => fake()->unique()->numerify('198#########'),
            'nama' => 'Pegawai Pemindahan',
            'email_kontak' => null,
            'jenis_kepegawaian' => 'PNS',
            'aktif' => true,
        ]);
        PenempatanPegawai::create([
            'pegawai_id' => $pegawai->id,
            'unit_id' => $satkerAsal->id,
            'mulai' => today()->subYear()->toDateString(),
            'selesai' => null,
        ]);

        $target = $this->createUser($pegawai->id);
        $this->createScope(
            $target,
            'STAFF',
            $satkerAsal->id
        );

        $document = Dokumen::create([
            'unit_pemilik_id' => $satkerAsal->id,
            'dibuat_oleh' => $target->id,
            'kode' => 'DOC-'.fake()->unique()->numerify('########'),
            'judul' => 'Dokumen Pemindahan',
            'jenis' => 'PEMINDAHAN_PEGAWAI',
            'nama_file_asli' => 'pemindahan.pdf',
            'storage_key' => 'dokumen/'.$satkerAsal->id.'/'.fake()->unique()->uuid().'.pdf',
            'ekstensi' => 'pdf',
            'mime_type' => 'application/pdf',
            'ukuran_byte' => 1024,
            'checksum_sha256' => hash('sha256', fake()->unique()->uuid()),
            'status_pemeriksaan' => 'MENUNGGU_PEMERIKSAAN',
            'dibuat_pada' => now(),
        ]);

        $submission = PengajuanPemindahan::create([
            'pegawai_id' => $pegawai->id,
            'unit_asal_id' => $satkerAsal->id,
            'unit_tujuan_id' => $subbidangTujuan->id,
            'dokumen_id' => $document->id,
            'diajukan_oleh' => $target->id,
            'tanggal_efektif' => today()->addMonth()->toDateString(),
            'status' => PengajuanPemindahan::STATUS_MENUNGGU,
            'diajukan_pada' => now(),
            'aktif_key' => 'pegawai:'.$pegawai->id,
        ]);

        return [
            'satker_asal' => $satkerAsal,
            'satker_tujuan' => $satkerTujuan,
            'subbidang_tujuan' => $subbidangTujuan,
            'admin_asal' => $adminAsal,
            'admin_tujuan' => $adminTujuan,
            'pegawai' => $pegawai,
            'target' => $target,
            'submission' => $submission,
        ];
    }

    private function createUnit(
        string $code,
        string $jenis,
        ?int $parentId = null
    ): UnitOrganisasi {
        return UnitOrganisasi::create([
            'parent_id' => $parentId,
            'kode' => fake()->unique()->bothify($code.'-####'),
            'nama' => $code,
            'jenis' => $jenis,
            'aktif' => true,
        ]);
    }

    private function createUser(?int $pegawaiId = null): User
    {
        return User::create([
            'pegawai_id' => $pegawaiId,
            'username' => fake()->unique()->userName(),
            'email' => fake()->unique()->safeEmail(),
            'firebase_uid' => fake()->unique()->uuid(),
            'aktif' => true,
        ]);
    }

    private function createScope(
        User $user,
        string $roleCode,
        int $unitId
    ): UserRoleScope {
        return UserRoleScope::create([
            'user_id' => $user->id,
            'role_id' => Role::where('kode', $roleCode)->value('id'),
            'unit_id' => $unitId,
            'mulai' => now()->subDay(),
            'selesai' => null,
        ]);
    }
}
