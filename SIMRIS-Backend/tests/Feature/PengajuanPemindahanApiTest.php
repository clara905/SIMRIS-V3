<?php

namespace Tests\Feature;

use App\Models\Pegawai;
use App\Models\PenempatanPegawai;
use App\Models\PengajuanPemindahan;
use App\Models\UnitOrganisasi;
use App\Models\User;
use App\Services\DokumenService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use RuntimeException;
use Tests\TestCase;

class PengajuanPemindahanApiTest extends TestCase
{
    use RefreshDatabase;

    public function test_pegawai_with_active_placement_can_submit_and_unit_asal_is_derived(): void
    {
        Storage::fake('local');
        $fixture = $this->createFixture();

        Sanctum::actingAs($fixture['user']);

        $this->postJson('/api/v1/pengajuan-pemindahan', [
            'unit_asal_id' => 999999,
            'diajukan_oleh' => 999999,
            'pegawai_id' => 999999,
            'unit_tujuan_id' => $fixture['unit_tujuan']->id,
            'tanggal_efektif' => today()->addMonth()->toDateString(),
            'catatan' => 'Pemindahan lintas unit.',
            'dokumen' => UploadedFile::fake()->create(
                'pemindahan.pdf',
                100,
                'application/pdf'
            ),
        ])
            ->assertCreated()
            ->assertJsonPath(
                'data.unit_asal.id',
                $fixture['unit_asal']->id
            )
            ->assertJsonPath(
                'data.unit_tujuan.id',
                $fixture['unit_tujuan']->id
            )
            ->assertJsonPath(
                'data.status',
                PengajuanPemindahan::STATUS_MENUNGGU
            );

        $submission = PengajuanPemindahan::firstOrFail();

        $this->assertSame(
            $fixture['pegawai']->id,
            $submission->pegawai_id
        );
        $this->assertSame(
            $fixture['user']->id,
            $submission->diajukan_oleh
        );
        $this->assertSame(
            $fixture['unit_asal']->id,
            $submission->unit_asal_id
        );
        $this->assertSame(
            'pegawai:'.$fixture['pegawai']->id,
            $submission->aktif_key
        );
        $this->assertDatabaseHas('log_audit', [
            'aksi' => 'AJUKAN_PENGAJUAN_PEMINDAHAN',
        ]);
        $this->assertDatabaseHas('dokumen', [
            'id' => $submission->dokumen_id,
            'jenis' => 'PEMINDAHAN_PEGAWAI',
            'unit_pemilik_id' => $fixture['unit_asal']->id,
        ]);

        $this->get(
            '/api/v1/pengajuan-pemindahan/'.$submission->id.'/dokumen'
        )->assertOk();
    }

    public function test_submit_rejects_invalid_destination_and_effective_date(): void
    {
        Storage::fake('local');
        $fixture = $this->createFixture();
        Sanctum::actingAs($fixture['user']);

        $this->postJson('/api/v1/pengajuan-pemindahan', [
            'unit_tujuan_id' => 999999,
            'tanggal_efektif' => today()->addMonth()->toDateString(),
            'dokumen' => UploadedFile::fake()->create(
                'pemindahan.pdf',
                100,
                'application/pdf'
            ),
        ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('unit_tujuan_id');

        $this->postJson('/api/v1/pengajuan-pemindahan', [
            'unit_tujuan_id' => $fixture['unit_tujuan']->id,
            'tanggal_efektif' => today()->subDay()->toDateString(),
            'dokumen' => UploadedFile::fake()->create(
                'pemindahan.pdf',
                100,
                'application/pdf'
            ),
        ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('tanggal_efektif');
    }

    public function test_future_placement_is_not_treated_as_active_origin(): void
    {
        Storage::fake('local');
        $fixture = $this->createFixture(false);

        PenempatanPegawai::create([
            'pegawai_id' => $fixture['pegawai']->id,
            'unit_id' => $fixture['unit_tujuan']->id,
            'mulai' => today()->addMonth()->toDateString(),
            'selesai' => null,
        ]);

        Sanctum::actingAs($fixture['user']);

        $this->postJson('/api/v1/pengajuan-pemindahan', [
            'unit_tujuan_id' => $fixture['unit_asal']->id,
            'tanggal_efektif' => today()->addMonths(2)->toDateString(),
            'dokumen' => UploadedFile::fake()->create(
                'pemindahan.pdf',
                100,
                'application/pdf'
            ),
        ])
            ->assertUnprocessable()
            ->assertJsonFragment([
                'message' => 'Pegawai harus memiliki tepat satu penempatan aktif.',
            ]);

        $this->assertDatabaseCount('pengajuan_pemindahan', 0);
    }

    public function test_pegawai_without_active_placement_cannot_submit(): void
    {
        Storage::fake('local');
        $fixture = $this->createFixture(false);

        Sanctum::actingAs($fixture['user']);

        $this->postJson('/api/v1/pengajuan-pemindahan', [
            'unit_tujuan_id' => $fixture['unit_tujuan']->id,
            'tanggal_efektif' => today()->addMonth()->toDateString(),
            'dokumen' => UploadedFile::fake()->create(
                'pemindahan.pdf',
                100,
                'application/pdf'
            ),
        ])
            ->assertUnprocessable()
            ->assertJsonFragment([
                'message' => 'Pegawai harus memiliki tepat satu penempatan aktif.',
            ]);

        $this->assertDatabaseCount('pengajuan_pemindahan', 0);
        $this->assertDatabaseCount('dokumen', 0);
    }

    public function test_submit_rejects_destination_equal_to_active_origin(): void
    {
        Storage::fake('local');
        $fixture = $this->createFixture();

        Sanctum::actingAs($fixture['user']);

        $this->postJson('/api/v1/pengajuan-pemindahan', [
            'unit_tujuan_id' => $fixture['unit_asal']->id,
            'tanggal_efektif' => today()->addMonth()->toDateString(),
            'dokumen' => UploadedFile::fake()->create(
                'pemindahan.pdf',
                100,
                'application/pdf'
            ),
        ])
            ->assertUnprocessable()
            ->assertJsonFragment([
                'message' => 'Unit tujuan harus berbeda dengan unit asal.',
            ]);
    }

    public function test_submit_requires_document_and_accepts_only_supported_file_types(): void
    {
        $fixture = $this->createFixture();
        Sanctum::actingAs($fixture['user']);

        $this->postJson('/api/v1/pengajuan-pemindahan', [
            'unit_tujuan_id' => $fixture['unit_tujuan']->id,
            'tanggal_efektif' => today()->addMonth()->toDateString(),
        ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('dokumen');

        $this->postJson('/api/v1/pengajuan-pemindahan', [
            'unit_tujuan_id' => $fixture['unit_tujuan']->id,
            'tanggal_efektif' => today()->addMonth()->toDateString(),
            'dokumen' => UploadedFile::fake()->create(
                'pemindahan.exe',
                100,
                'application/x-msdownload'
            ),
        ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('dokumen');
    }

    public function test_second_active_submission_is_rejected_by_application_and_database(): void
    {
        Storage::fake('local');
        $fixture = $this->createFixture();
        Sanctum::actingAs($fixture['user']);

        $payload = [
            'unit_tujuan_id' => $fixture['unit_tujuan']->id,
            'tanggal_efektif' => today()->addMonth()->toDateString(),
            'dokumen' => UploadedFile::fake()->create(
                'pemindahan.pdf',
                100,
                'application/pdf'
            ),
        ];

        $this->postJson('/api/v1/pengajuan-pemindahan', $payload)
            ->assertCreated();

        $payload['dokumen'] = UploadedFile::fake()->create(
            'pemindahan-2.pdf',
            100,
            'application/pdf'
        );

        $this->postJson('/api/v1/pengajuan-pemindahan', $payload)
            ->assertUnprocessable()
            ->assertJsonFragment([
                'message' => 'Pegawai masih memiliki pengajuan pemindahan aktif.',
            ]);

        $this->assertDatabaseCount('pengajuan_pemindahan', 1);
    }

    public function test_cancelled_submission_releases_active_key(): void
    {
        Storage::fake('local');
        $fixture = $this->createFixture();
        Sanctum::actingAs($fixture['user']);

        $this->postJson('/api/v1/pengajuan-pemindahan', [
            'unit_tujuan_id' => $fixture['unit_tujuan']->id,
            'tanggal_efektif' => today()->addMonth()->toDateString(),
            'dokumen' => UploadedFile::fake()->create(
                'pemindahan.pdf',
                100,
                'application/pdf'
            ),
        ])->assertCreated();

        $submission = PengajuanPemindahan::firstOrFail();

        $this->postJson(
            '/api/v1/pengajuan-pemindahan/'.$submission->id.'/batal'
        )
            ->assertOk()
            ->assertJsonPath(
                'data.status',
                PengajuanPemindahan::STATUS_DIBATALKAN
            );

        $submission->refresh();

        $this->assertNull($submission->aktif_key);
        $this->assertNotNull($submission->dibatalkan_pada);
        $this->assertDatabaseHas('pengajuan_pemindahan', [
            'id' => $submission->id,
            'pegawai_id' => $fixture['pegawai']->id,
            'status' => PengajuanPemindahan::STATUS_DIBATALKAN,
        ]);
        $this->assertDatabaseHas('log_audit', [
            'aksi' => 'BATALKAN_PENGAJUAN_PEMINDAHAN',
            'entitas_id' => $submission->id,
        ]);

        $this->postJson('/api/v1/pengajuan-pemindahan', [
            'unit_tujuan_id' => $fixture['unit_tujuan']->id,
            'tanggal_efektif' => today()->addMonths(2)->toDateString(),
            'dokumen' => UploadedFile::fake()->create(
                'pemindahan-baru.pdf',
                100,
                'application/pdf'
            ),
        ])->assertCreated();
    }

    public function test_pegawai_cannot_view_cancel_or_download_another_pegawai_submission(): void
    {
        Storage::fake('local');
        $fixture = $this->createFixture();
        $otherFixture = $this->createFixture();

        Sanctum::actingAs($fixture['user']);
        $this->postJson('/api/v1/pengajuan-pemindahan', [
            'unit_tujuan_id' => $fixture['unit_tujuan']->id,
            'tanggal_efektif' => today()->addMonth()->toDateString(),
            'dokumen' => UploadedFile::fake()->create(
                'pemindahan.pdf',
                100,
                'application/pdf'
            ),
        ])->assertCreated();

        $submission = PengajuanPemindahan::firstOrFail();

        Sanctum::actingAs($otherFixture['user']);

        $this->getJson(
            '/api/v1/pengajuan-pemindahan/'.$submission->id
        )->assertForbidden();

        $this->postJson(
            '/api/v1/pengajuan-pemindahan/'.$submission->id.'/batal'
        )->assertForbidden();

        $this->get(
            '/api/v1/pengajuan-pemindahan/'.$submission->id.'/dokumen'
        )->assertForbidden();
    }

    public function test_approved_submission_cannot_be_cancelled(): void
    {
        Storage::fake('local');
        $fixture = $this->createFixture();
        Sanctum::actingAs($fixture['user']);

        $this->postJson('/api/v1/pengajuan-pemindahan', [
            'unit_tujuan_id' => $fixture['unit_tujuan']->id,
            'tanggal_efektif' => today()->addMonth()->toDateString(),
            'dokumen' => UploadedFile::fake()->create(
                'pemindahan.pdf',
                100,
                'application/pdf'
            ),
        ])->assertCreated();

        $submission = PengajuanPemindahan::firstOrFail();
        $submission->update([
            'status' => PengajuanPemindahan::STATUS_DISETUJUI,
            'diproses_pada' => now(),
        ]);

        $this->postJson(
            '/api/v1/pengajuan-pemindahan/'.$submission->id.'/batal'
        )->assertForbidden();
    }

    public function test_storage_failure_does_not_leave_pengajuan_or_document(): void
    {
        Storage::fake('local');
        $fixture = $this->createFixture();
        Sanctum::actingAs($fixture['user']);

        $this->mock(DokumenService::class)
            ->shouldReceive('upload')
            ->once()
            ->andThrow(new RuntimeException('Storage unavailable.'));

        $this->postJson('/api/v1/pengajuan-pemindahan', [
            'unit_tujuan_id' => $fixture['unit_tujuan']->id,
            'tanggal_efektif' => today()->addMonth()->toDateString(),
            'dokumen' => UploadedFile::fake()->create(
                'pemindahan.pdf',
                100,
                'application/pdf'
            ),
        ])
            ->assertUnprocessable()
            ->assertJsonFragment([
                'message' => 'Dokumen pemindahan gagal disimpan.',
            ]);

        $this->assertDatabaseCount('pengajuan_pemindahan', 0);
        $this->assertDatabaseCount('dokumen', 0);
    }

    private function createFixture(bool $withActivePlacement = true): array
    {
        $satker = UnitOrganisasi::create([
            'parent_id' => null,
            'kode' => fake()->unique()->bothify('SATKER-####'),
            'nama' => 'Satker Pengujian',
            'jenis' => 'SATKER',
            'aktif' => true,
        ]);

        $unitAsal = UnitOrganisasi::create([
            'parent_id' => $satker->id,
            'kode' => fake()->unique()->bothify('UNIT-ASAL-####'),
            'nama' => 'Unit Asal Pengujian',
            'jenis' => 'BIDANG',
            'aktif' => true,
        ]);

        $unitTujuan = UnitOrganisasi::create([
            'parent_id' => $satker->id,
            'kode' => fake()->unique()->bothify('UNIT-TUJUAN-####'),
            'nama' => 'Unit Tujuan Pengujian',
            'jenis' => 'BIDANG',
            'aktif' => true,
        ]);

        $otherSatker = UnitOrganisasi::create([
            'parent_id' => null,
            'kode' => fake()->unique()->bothify('SATKER-LAIN-####'),
            'nama' => 'Satker Lain Pengujian',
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

        $user = User::create([
            'pegawai_id' => $pegawai->id,
            'username' => fake()->unique()->userName(),
            'email' => fake()->unique()->safeEmail(),
            'firebase_uid' => fake()->unique()->uuid(),
            'aktif' => true,
        ]);

        if ($withActivePlacement) {
            PenempatanPegawai::create([
                'pegawai_id' => $pegawai->id,
                'unit_id' => $unitAsal->id,
                'mulai' => today()->subYear()->toDateString(),
                'selesai' => null,
            ]);
        } else {
            PenempatanPegawai::create([
                'pegawai_id' => $pegawai->id,
                'unit_id' => $unitAsal->id,
                'mulai' => today()->subYear()->toDateString(),
                'selesai' => today()->subDay()->toDateString(),
            ]);
        }

        return [
            'satker' => $satker,
            'other_satker' => $otherSatker,
            'unit_asal' => $unitAsal,
            'unit_tujuan' => $unitTujuan,
            'pegawai' => $pegawai,
            'user' => $user,
        ];
    }

    public function test_pegawai_cannot_submit_cross_satker_transfer(): void
    {
        Storage::fake('local');
        $fixture = $this->createFixture();
        Sanctum::actingAs($fixture['user']);

        $this->postJson('/api/v1/pengajuan-pemindahan', [
            'unit_tujuan_id' => $fixture['other_satker']->id,
            'tanggal_efektif' => today()->addMonth()->toDateString(),
            'dokumen' => UploadedFile::fake()->create('mutasi.pdf', 100, 'application/pdf'),
        ])
            ->assertUnprocessable()
            ->assertJsonPath(
                'message',
                'Pengajuan mutasi hanya diperbolehkan ke unit kerja dalam Satuan Kerja yang sama.'
            );
    }

    public function test_unit_options_returns_only_internal_satker_units_excluding_active_unit(): void
    {
        $fixture = $this->createFixture();
        Sanctum::actingAs($fixture['user']);

        $response = $this->getJson('/api/v1/pengajuan-pemindahan/unit-options');
        $response->assertOk();

        $ids = collect($response->json('data'))->pluck('id')->all();
        $this->assertContains($fixture['satker']->id, $ids);
        $this->assertContains($fixture['unit_tujuan']->id, $ids);
        $this->assertNotContains($fixture['unit_asal']->id, $ids);
        $this->assertNotContains($fixture['other_satker']->id, $ids);
    }

    public function test_diajukan_pada_and_tanggal_pengajuan_are_recorded_and_returned_in_list_and_detail(): void
    {
        Storage::fake('local');
        $fixture = $this->createFixture();
        Sanctum::actingAs($fixture['user']);

        $createRes = $this->postJson('/api/v1/pengajuan-pemindahan', [
            'unit_tujuan_id' => $fixture['unit_tujuan']->id,
            'tanggal_efektif' => today()->addMonth()->toDateString(),
            'dokumen' => UploadedFile::fake()->create('mutasi.pdf', 100, 'application/pdf'),
        ])->assertCreated();

        $diajukanPada = $createRes->json('data.diajukan_pada');
        $tanggalPengajuan = $createRes->json('data.tanggal_pengajuan');
        $id = $createRes->json('data.id');

        $this->assertNotEmpty($diajukanPada);
        $this->assertSame($diajukanPada, $tanggalPengajuan);

        $this->getJson('/api/v1/pengajuan-pemindahan')
            ->assertOk()
            ->assertJsonPath('data.0.id', $id)
            ->assertJsonPath('data.0.diajukan_pada', $diajukanPada)
            ->assertJsonPath('data.0.tanggal_pengajuan', $diajukanPada);

        $this->getJson("/api/v1/pengajuan-pemindahan/{$id}")
            ->assertOk()
            ->assertJsonPath('data.diajukan_pada', $diajukanPada)
            ->assertJsonPath('data.tanggal_pengajuan', $diajukanPada);
    }

    public function test_kasub_can_submit_mutation_and_due_approved_transfer_auto_activates(): void
    {
        Storage::fake('local');
        $fixture = $this->createFixture();

        $bidangTujuan = UnitOrganisasi::create([
            'parent_id' => $fixture['satker']->id,
            'kode' => 'BID-TARGET',
            'nama' => 'Bidang Target',
            'jenis' => 'BIDANG',
            'aktif' => true,
        ]);
        $subTujuan = UnitOrganisasi::create([
            'parent_id' => $bidangTujuan->id,
            'kode' => 'SUB-TARGET',
            'nama' => 'Subbidang Target',
            'jenis' => 'SUBBIDANG',
            'aktif' => true,
        ]);

        $kasubRole = \App\Models\Role::firstOrCreate(['kode' => 'KASUB'], ['nama' => 'Kepala Subbidang']);
        $staffRole = \App\Models\Role::firstOrCreate(['kode' => 'STAFF'], ['nama' => 'Staff']);

        \App\Models\UserRoleScope::create([
            'user_id' => $fixture['user']->id,
            'role_id' => $staffRole->id,
            'unit_id' => $fixture['unit_asal']->id,
            'mulai' => today()->subMonth()->startOfDay(),
            'selesai' => today()->startOfDay(),
        ]);
        \App\Models\UserRoleScope::create([
            'user_id' => $fixture['user']->id,
            'role_id' => $kasubRole->id,
            'unit_id' => $subTujuan->id,
            'mulai' => today()->startOfDay(),
            'selesai' => null,
        ]);

        PenempatanPegawai::query()
            ->where('pegawai_id', $fixture['pegawai']->id)
            ->update(['selesai' => today()->subDay()->toDateString()]);

        PenempatanPegawai::create([
            'pegawai_id' => $fixture['pegawai']->id,
            'unit_id' => $bidangTujuan->id,
            'mulai' => today()->toDateString(),
            'selesai' => null,
        ]);

        $dok = \App\Models\Dokumen::create([
            'unit_pemilik_id' => $fixture['unit_asal']->id,
            'dibuat_oleh' => $fixture['user']->id,
            'kode' => 'DOK-DUE-1',
            'judul' => 'SK Promosi Kasub',
            'jenis' => 'PEMINDAHAN_PEGAWAI',
            'nama_file_asli' => 'sk.pdf',
            'storage_key' => 'dokumen/'.$fixture['unit_asal']->id.'/sk.pdf',
            'ekstensi' => 'pdf',
            'mime_type' => 'application/pdf',
            'ukuran_byte' => 1024,
            'checksum_sha256' => hash('sha256', 'sk.pdf'),
            'status_pemeriksaan' => 'MENUNGGU_PEMERIKSAAN',
            'dibuat_pada' => now(),
        ]);

        $dueApproved = PengajuanPemindahan::create([
            'pegawai_id' => $fixture['pegawai']->id,
            'unit_asal_id' => $fixture['unit_asal']->id,
            'unit_tujuan_id' => $bidangTujuan->id,
            'dokumen_id' => $dok->id,
            'diajukan_oleh' => $fixture['user']->id,
            'diproses_oleh' => $fixture['user']->id,
            'role_baru_id' => $kasubRole->id,
            'unit_scope_baru_id' => $subTujuan->id,
            'tanggal_efektif' => today()->toDateString(),
            'status' => PengajuanPemindahan::STATUS_DISETUJUI,
            'diajukan_pada' => now()->subDay(),
            'diproses_pada' => now()->subDay(),
            'diaktifkan_pada' => null,
            'aktif_key' => 'pegawai:'.$fixture['pegawai']->id,
        ]);

        Sanctum::actingAs($fixture['user']);

        $this->postJson('/api/v1/pengajuan-pemindahan', [
            'unit_tujuan_id' => $fixture['unit_tujuan']->id,
            'tanggal_efektif' => today()->addDay()->toDateString(),
            'dokumen' => UploadedFile::fake()->create('mutasi-kasub.pdf', 100, 'application/pdf'),
        ])->assertCreated()
            ->assertJsonPath('data.unit_asal.id', $bidangTujuan->id)
            ->assertJsonPath('data.unit_tujuan.id', $fixture['unit_tujuan']->id);

        $dueApproved->refresh();
        $this->assertNotNull($dueApproved->diaktifkan_pada);
        $this->assertNull($dueApproved->aktif_key);
    }

    public function test_admin_satker_can_submit_and_approve_mutation_for_selected_pegawai_in_satker(): void
    {
        Storage::fake('local');
        $fixture = $this->createFixture();

        $adminRole = \App\Models\Role::firstOrCreate(
            ['kode' => 'ADMIN_SATKER'],
            ['nama' => 'Admin Satker']
        );
        \App\Models\Role::firstOrCreate(
            ['kode' => 'KABID'],
            ['nama' => 'Kabid']
        );
        $staffRole = \App\Models\Role::firstOrCreate(
            ['kode' => 'STAFF'],
            ['nama' => 'Staff']
        );

        $adminPegawai = Pegawai::create([
            'nip' => fake()->unique()->numerify('198#########'),
            'nama' => 'Admin Satker Pemohon',
            'email_kontak' => null,
            'jenis_kepegawaian' => 'PNS',
            'aktif' => true,
        ]);
        $adminUser = User::create([
            'pegawai_id' => $adminPegawai->id,
            'username' => fake()->unique()->userName(),
            'email' => fake()->unique()->safeEmail(),
            'firebase_uid' => fake()->unique()->uuid(),
            'aktif' => true,
        ]);
        PenempatanPegawai::create([
            'pegawai_id' => $adminPegawai->id,
            'unit_id' => $fixture['satker']->id,
            'mulai' => today()->subYear()->toDateString(),
            'selesai' => null,
        ]);
        \App\Models\UserRoleScope::create([
            'user_id' => $adminUser->id,
            'role_id' => $adminRole->id,
            'unit_id' => $fixture['satker']->id,
            'mulai' => now()->subDay(),
            'selesai' => null,
        ]);

        \App\Models\UserRoleScope::create([
            'user_id' => $fixture['user']->id,
            'role_id' => $staffRole->id,
            'unit_id' => $fixture['unit_asal']->id,
            'mulai' => now()->subDay(),
            'selesai' => null,
        ]);

        Sanctum::actingAs($adminUser);

        $optionsResponse = $this->getJson(
            '/api/v1/pengajuan-pemindahan/unit-options?pegawai_id='.$fixture['pegawai']->id
        )->assertOk();

        $optionIds = collect($optionsResponse->json('data'))->pluck('id')->all();
        $this->assertContains($fixture['satker']->id, $optionIds);
        $this->assertContains($fixture['unit_tujuan']->id, $optionIds);
        $this->assertNotContains($fixture['unit_asal']->id, $optionIds);

        $submitResponse = $this->postJson('/api/v1/pengajuan-pemindahan', [
            'pegawai_id' => $fixture['pegawai']->id,
            'unit_tujuan_id' => $fixture['unit_tujuan']->id,
            'tanggal_efektif' => today()->addMonth()->toDateString(),
            'catatan' => 'Mutasi pegawai oleh Admin Satker',
            'dokumen' => UploadedFile::fake()->create('sk-mutasi-target.pdf', 100, 'application/pdf'),
        ])->assertCreated();

        $submissionId = (int) $submitResponse->json('data.id');
        $submission = PengajuanPemindahan::findOrFail($submissionId);
        $this->assertSame($fixture['pegawai']->id, $submission->pegawai_id);
        $this->assertSame($adminUser->id, $submission->diajukan_oleh);
        $this->assertSame($fixture['unit_asal']->id, $submission->unit_asal_id);

        $this->getJson('/api/v1/pengajuan-pemindahan')
            ->assertOk()
            ->assertJsonFragment(['id' => $submissionId]);

        $this->postJson('/api/v1/administrasi/pengajuan-pemindahan/'.$submissionId.'/setujui', [
            'role_code' => 'KABID',
            'unit_scope_id' => $fixture['unit_tujuan']->id,
            'catatan' => 'Disetujui admin satker',
        ])->assertOk()
            ->assertJsonPath('data.status', PengajuanPemindahan::STATUS_DISETUJUI);
    }

    public function test_admin_satker_cannot_submit_mutation_for_cross_satker_pegawai_or_approve_own_transfer(): void
    {
        Storage::fake('local');
        $fixture = $this->createFixture();
        $otherFixture = $this->createFixture();

        $adminRole = \App\Models\Role::firstOrCreate(
            ['kode' => 'ADMIN_SATKER'],
            ['nama' => 'Admin Satker']
        );
        \App\Models\Role::firstOrCreate(
            ['kode' => 'KABID'],
            ['nama' => 'Kabid']
        );

        $adminPegawai = Pegawai::create([
            'nip' => fake()->unique()->numerify('198#########'),
            'nama' => 'Admin Satker Asal',
            'email_kontak' => null,
            'jenis_kepegawaian' => 'PNS',
            'aktif' => true,
        ]);
        $adminUser = User::create([
            'pegawai_id' => $adminPegawai->id,
            'username' => fake()->unique()->userName(),
            'email' => fake()->unique()->safeEmail(),
            'firebase_uid' => fake()->unique()->uuid(),
            'aktif' => true,
        ]);
        PenempatanPegawai::create([
            'pegawai_id' => $adminPegawai->id,
            'unit_id' => $fixture['satker']->id,
            'mulai' => today()->subYear()->toDateString(),
            'selesai' => null,
        ]);
        \App\Models\UserRoleScope::create([
            'user_id' => $adminUser->id,
            'role_id' => $adminRole->id,
            'unit_id' => $fixture['satker']->id,
            'mulai' => now()->subDay(),
            'selesai' => null,
        ]);

        Sanctum::actingAs($adminUser);

        $this->getJson(
            '/api/v1/pengajuan-pemindahan/unit-options?pegawai_id='.$otherFixture['pegawai']->id
        )->assertOk()
            ->assertJsonCount(0, 'data');

        $this->postJson('/api/v1/pengajuan-pemindahan', [
            'pegawai_id' => $otherFixture['pegawai']->id,
            'unit_tujuan_id' => $otherFixture['unit_tujuan']->id,
            'tanggal_efektif' => today()->addMonth()->toDateString(),
            'dokumen' => UploadedFile::fake()->create('sk-cross.pdf', 100, 'application/pdf'),
        ])->assertUnprocessable()
            ->assertJsonFragment([
                'message' => 'Pegawai yang dipilih berada di luar cakupan Satuan Kerja Anda.',
            ]);

        $selfSubmission = $this->postJson('/api/v1/pengajuan-pemindahan', [
            'pegawai_id' => $adminPegawai->id,
            'unit_tujuan_id' => $fixture['unit_tujuan']->id,
            'tanggal_efektif' => today()->addMonth()->toDateString(),
            'dokumen' => UploadedFile::fake()->create('sk-self.pdf', 100, 'application/pdf'),
        ])->assertCreated();

        $selfSubmissionId = (int) $selfSubmission->json('data.id');

        $this->postJson('/api/v1/administrasi/pengajuan-pemindahan/'.$selfSubmissionId.'/setujui', [
            'role_code' => 'KABID',
            'unit_scope_id' => $fixture['unit_tujuan']->id,
        ])->assertUnprocessable()
            ->assertJsonFragment([
                'message' => 'Admin Satker tidak diperbolehkan menyetujui pengajuan pemindahan milik sendiri.',
            ]);
    }
}
