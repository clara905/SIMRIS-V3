<?php

namespace Tests\Feature;

use App\Models\Dokumen;
use App\Models\Pegawai;
use App\Models\PengajuanPemindahan;
use App\Models\UnitOrganisasi;
use App\Models\User;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class PengajuanPemindahanSchemaTest extends TestCase
{
    use RefreshDatabase;

    public function test_pengajuan_pemindahan_model_persists_supported_fields_and_relations(): void
    {
        $references = $this->createReferences();

        $pengajuan = PengajuanPemindahan::create([
            'pegawai_id' => $references['pegawai']->id,
            'unit_asal_id' => $references['unit_asal']->id,
            'unit_tujuan_id' => $references['unit_tujuan']->id,
            'dokumen_id' => $references['dokumen']->id,
            'diajukan_oleh' => $references['pengaju']->id,
            'tanggal_efektif' => '2026-12-01',
            'catatan' => 'Pemindahan lintas unit.',
            'diajukan_pada' => now(),
            'aktif_key' => 'pegawai-'.$references['pegawai']->id,
        ]);

        $this->assertSame(
            PengajuanPemindahan::STATUS_MENUNGGU,
            $pengajuan->status
        );
        $this->assertSame(
            '2026-12-01',
            $pengajuan->tanggal_efektif->toDateString()
        );
        $this->assertSame(
            $references['pegawai']->id,
            $pengajuan->pegawai->id
        );
        $this->assertSame(
            $references['unit_asal']->id,
            $pengajuan->unitAsal->id
        );
        $this->assertSame(
            $references['unit_tujuan']->id,
            $pengajuan->unitTujuan->id
        );
        $this->assertSame(
            $references['dokumen']->id,
            $pengajuan->dokumen->id
        );
        $this->assertSame(
            $references['pengaju']->id,
            $pengajuan->pengaju->id
        );
        $this->assertTrue(
            $references['pegawai']->pengajuanPemindahan()
                ->whereKey($pengajuan->id)
                ->exists()
        );
        $this->assertTrue(
            $references['dokumen']->pengajuanPemindahan()
                ->whereKey($pengajuan->id)
                ->exists()
        );

        $this->assertDatabaseHas('pengajuan_pemindahan', [
            'id' => $pengajuan->id,
            'pegawai_id' => $references['pegawai']->id,
            'unit_asal_id' => $references['unit_asal']->id,
            'unit_tujuan_id' => $references['unit_tujuan']->id,
            'dokumen_id' => $references['dokumen']->id,
            'status' => PengajuanPemindahan::STATUS_MENUNGGU,
        ]);
    }

    public function test_database_rejects_second_active_pengajuan_for_same_pegawai(): void
    {
        $references = $this->createReferences();
        $attributes = [
            'pegawai_id' => $references['pegawai']->id,
            'unit_asal_id' => $references['unit_asal']->id,
            'unit_tujuan_id' => $references['unit_tujuan']->id,
            'dokumen_id' => $references['dokumen']->id,
            'diajukan_oleh' => $references['pengaju']->id,
            'tanggal_efektif' => '2026-12-01',
            'diajukan_pada' => now(),
            'aktif_key' => 'pegawai-'.$references['pegawai']->id,
        ];

        PengajuanPemindahan::create($attributes);

        $this->expectException(QueryException::class);
        PengajuanPemindahan::create($attributes);
    }

    public function test_terminal_pengajuan_can_release_active_key(): void
    {
        $references = $this->createReferences();

        $pengajuan = PengajuanPemindahan::create([
            'pegawai_id' => $references['pegawai']->id,
            'unit_asal_id' => $references['unit_asal']->id,
            'unit_tujuan_id' => $references['unit_tujuan']->id,
            'dokumen_id' => $references['dokumen']->id,
            'diajukan_oleh' => $references['pengaju']->id,
            'tanggal_efektif' => '2026-12-01',
            'diajukan_pada' => now(),
            'aktif_key' => 'pegawai-'.$references['pegawai']->id,
        ]);

        $pengajuan->update([
            'status' => PengajuanPemindahan::STATUS_DITOLAK,
            'aktif_key' => null,
            'diproses_pada' => now(),
        ]);

        $replacement = PengajuanPemindahan::create([
            'pegawai_id' => $references['pegawai']->id,
            'unit_asal_id' => $references['unit_asal']->id,
            'unit_tujuan_id' => $references['unit_tujuan']->id,
            'dokumen_id' => $references['dokumen']->id,
            'diajukan_oleh' => $references['pengaju']->id,
            'tanggal_efektif' => '2027-01-01',
            'diajukan_pada' => now(),
            'aktif_key' => 'pegawai-'.$references['pegawai']->id,
        ]);

        $this->assertDatabaseHas('pengajuan_pemindahan', [
            'id' => $pengajuan->id,
            'status' => PengajuanPemindahan::STATUS_DITOLAK,
            'aktif_key' => null,
        ]);
        $this->assertDatabaseHas('pengajuan_pemindahan', [
            'id' => $replacement->id,
            'status' => PengajuanPemindahan::STATUS_MENUNGGU,
            'aktif_key' => 'pegawai-'.$references['pegawai']->id,
        ]);
    }

    private function createReferences(): array
    {
        $unitAsal = UnitOrganisasi::create([
            'parent_id' => null,
            'kode' => fake()->unique()->bothify('SATKER-ASAL-####'),
            'nama' => 'Satker Asal Pengujian',
            'jenis' => 'SATKER',
            'aktif' => true,
        ]);

        $unitTujuan = UnitOrganisasi::create([
            'parent_id' => null,
            'kode' => fake()->unique()->bothify('SATKER-TUJUAN-####'),
            'nama' => 'Satker Tujuan Pengujian',
            'jenis' => 'SATKER',
            'aktif' => true,
        ]);

        $pegawai = Pegawai::create([
            'nip' => fake()->unique()->numerify('198#########'),
            'nama' => 'Pegawai Pengujian',
            'email_kontak' => null,
            'jenis_kepegawaian' => 'PNS',
            'aktif' => true,
        ]);

        $pengaju = User::create([
            'pegawai_id' => $pegawai->id,
            'username' => fake()->unique()->userName(),
            'email' => fake()->unique()->safeEmail(),
            'firebase_uid' => fake()->unique()->uuid(),
            'aktif' => true,
        ]);

        $dokumen = Dokumen::create([
            'unit_pemilik_id' => $unitAsal->id,
            'dibuat_oleh' => $pengaju->id,
            'kode' => 'DOC-'.$pengaju->id.'-'.fake()->unique()->numerify('####'),
            'judul' => 'Dokumen Pemindahan',
            'jenis' => 'PEMINDAHAN_PEGAWAI',
            'nama_file_asli' => 'pemindahan.pdf',
            'storage_key' => 'dokumen/'.$unitAsal->id.'/'.fake()->unique()->uuid().'.pdf',
            'ekstensi' => 'pdf',
            'mime_type' => 'application/pdf',
            'ukuran_byte' => 1024,
            'checksum_sha256' => hash('sha256', fake()->unique()->uuid()),
            'status_pemeriksaan' => 'MENUNGGU_PEMERIKSAAN',
            'dibuat_pada' => now(),
        ]);

        return [
            'unit_asal' => $unitAsal,
            'unit_tujuan' => $unitTujuan,
            'pegawai' => $pegawai,
            'pengaju' => $pengaju,
            'dokumen' => $dokumen,
        ];
    }
}
