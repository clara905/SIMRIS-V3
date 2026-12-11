<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class RencanaPenangananWorkflowApiTest extends TestCase
{
    use RefreshDatabase;

    public function test_plan_category_and_progress_lifecycle_preserve_evidence_and_audit(): void
    {
        $references = $this->createDomainReferences();
        $assessmentId = $this->createAssessment($references);
        $riskId = $this->createRisk($references, $assessmentId);
        $this->grantStaffScope($references, $references['unit_id']);
        $documentId = $this->createDocument($references, $references['unit_id']);

        Sanctum::actingAs($this->user($references));

        $planResponse = $this->postJson(
            '/api/v1/asesmen/'.$assessmentId.'/rencana-penanganan',
            $this->planPayload($references['pegawai_id'], [$riskId])
        )->assertCreated()
            ->assertJsonPath('data.status', 'SEDANG_DILAKSANAKAN');

        $planId = (int) $planResponse->json('data.id');

        $this->patchJson('/api/v1/rencana-penanganan/'.$planId.'/kategori', [
            'kategori_penanganan' => 'MITIGASI',
        ])->assertOk()
            ->assertJsonPath('data.kategori_penanganan', 'MITIGASI');

        $progressResponse = $this->postJson('/api/v1/rencana-penanganan/'.$planId.'/progres', [
            'uraian' => 'Progres implementasi kontrol.',
            'hasil' => 'Kontrol telah diterapkan.',
            'kendala' => 'Tidak ada kendala.',
            'status' => 'SELESAI',
            'bukti' => [
                [
                    'dokumen_id' => $documentId,
                    'keterangan' => 'Bukti pelaksanaan.',
                ],
            ],
        ])->assertCreated()
            ->assertJsonPath('data.status', 'SELESAI');
        $progressId = (int) $progressResponse->json('data.id');

        $this->assertDatabaseHas('bukti_penanganan', [
            'progres_penanganan_id' => $progressId,
            'dokumen_id' => $documentId,
            'keterangan' => 'Bukti pelaksanaan.',
        ]);
        $this->assertDatabaseHas('rencana_penanganan', [
            'id' => $planId,
            'kategori_penanganan' => 'MITIGASI',
            'status' => 'SELESAI',
        ]);

        $this->postJson('/api/v1/rencana-penanganan/'.$planId.'/progres', [
            'uraian' => 'Progres setelah selesai.',
            'hasil' => 'Tidak valid.',
            'kendala' => 'Tidak ada.',
            'status' => 'SELESAI',
        ])->assertConflict();

        $this->patchJson('/api/v1/rencana-penanganan/'.$planId.'/kategori', [
            'kategori_penanganan' => 'TERIMA',
        ])->assertConflict();

        $this->assertDatabaseCount('progres_penanganan', 1);
        $this->assertDatabaseCount('log_audit', 3);
    }

    public function test_plan_rejects_risks_from_another_assessment_and_pic_outside_unit(): void
    {
        $references = $this->createDomainReferences();
        $firstAssessmentId = $this->createAssessment($references, 'A');
        $secondAssessmentId = $this->createAssessment($references, 'B');
        $riskId = $this->createRisk($references, $firstAssessmentId);
        $this->grantStaffScope($references, $references['unit_id']);

        Sanctum::actingAs($this->user($references));

        $this->postJson(
            '/api/v1/asesmen/'.$secondAssessmentId.'/rencana-penanganan',
            $this->planPayload($references['pegawai_id'], [$riskId])
        )->assertConflict()
            ->assertJsonFragment([
                'message' => 'Seluruh risiko harus berasal dari asesmen yang sama.',
            ]);

        $otherUnitId = $this->createUnit('UNIT-LAIN');
        $otherPegawaiId = $this->createPegawai('1980000000099', $otherUnitId);

        $this->postJson(
            '/api/v1/asesmen/'.$firstAssessmentId.'/rencana-penanganan',
            $this->planPayload($otherPegawaiId, [$riskId])
        )->assertConflict()
            ->assertJsonFragment([
                'message' => 'PIC harus memiliki penempatan aktif pada unit asesmen.',
            ]);

        $this->assertDatabaseCount('rencana_penanganan', 0);
    }

    public function test_plan_code_is_unique_per_assessment_and_invalid_category_is_rejected(): void
    {
        $references = $this->createDomainReferences();
        $assessmentId = $this->createAssessment($references);
        $riskId = $this->createRisk($references, $assessmentId);
        $this->grantStaffScope($references, $references['unit_id']);

        Sanctum::actingAs($this->user($references));

        $payload = $this->planPayload($references['pegawai_id'], [$riskId]);
        $this->postJson('/api/v1/asesmen/'.$assessmentId.'/rencana-penanganan', $payload)
            ->assertCreated();

        $this->postJson('/api/v1/asesmen/'.$assessmentId.'/rencana-penanganan', $payload)
            ->assertConflict()
            ->assertJsonFragment([
                'message' => 'Kode rencana sudah digunakan pada asesmen ini.',
            ]);

        $payload['kode'] = 'RENCANA-INVALID';
        $payload['kategori_penanganan'] = 'MODIFIKASI';

        $this->postJson('/api/v1/asesmen/'.$assessmentId.'/rencana-penanganan', $payload)
            ->assertUnprocessable()
            ->assertJsonValidationErrors('kategori_penanganan');

        $this->assertDatabaseCount('rencana_penanganan', 1);
    }

    public function test_out_of_scope_staff_cannot_modify_plan_or_add_progress(): void
    {
        $references = $this->createDomainReferences();
        $assessmentId = $this->createAssessment($references);
        $riskId = $this->createRisk($references, $assessmentId);
        $planId = $this->createPlan(
            $assessmentId,
            $references['pegawai_id'],
            [$riskId]
        );
        $outsideUnitId = $this->createUnit('UNIT-LAIN');
        $this->grantStaffScope($references, $outsideUnitId);

        Sanctum::actingAs($this->user($references));

        $this->patchJson('/api/v1/rencana-penanganan/'.$planId.'/kategori', [
            'kategori_penanganan' => 'MITIGASI',
        ])->assertConflict()
            ->assertJsonFragment([
                'message' => 'User tidak berwenang mengubah rencana ini.',
            ]);

        $this->postJson('/api/v1/rencana-penanganan/'.$planId.'/progres', [
            'uraian' => 'Progres tanpa scope.',
            'hasil' => 'Tidak ada.',
            'kendala' => 'Tidak ada.',
            'status' => 'SEDANG_DILAKSANAKAN',
        ])->assertConflict()
            ->assertJsonFragment([
                'message' => 'Anda tidak berwenang mencatat progres rencana ini.',
            ]);

        $this->assertDatabaseHas('rencana_penanganan', [
            'id' => $planId,
            'kategori_penanganan' => 'HINDARI',
        ]);
        $this->assertDatabaseCount('progres_penanganan', 0);
    }

    public function test_progress_rejects_evidence_document_from_another_unit(): void
    {
        $references = $this->createDomainReferences();
        $assessmentId = $this->createAssessment($references);
        $riskId = $this->createRisk($references, $assessmentId);
        $planId = $this->createPlan(
            $assessmentId,
            $references['pegawai_id'],
            [$riskId]
        );
        $this->grantStaffScope($references, $references['unit_id']);
        $otherUnitId = $this->createUnit('UNIT-DOKUMEN-LAIN');
        $foreignDocumentId = $this->createDocument($references, $otherUnitId);

        Sanctum::actingAs($this->user($references));

        $this->postJson('/api/v1/rencana-penanganan/'.$planId.'/progres', [
            'uraian' => 'Progres dengan dokumen lintas unit.',
            'hasil' => 'Tidak boleh tersimpan.',
            'kendala' => 'Tidak ada.',
            'status' => 'SEDANG_DILAKSANAKAN',
            'bukti' => [
                [
                    'dokumen_id' => $foreignDocumentId,
                    'keterangan' => 'Dokumen di luar unit.',
                ],
            ],
        ])->assertConflict()
            ->assertJsonFragment([
                'message' => 'Dokumen bukti progres harus berasal dari unit asesmen.',
            ]);

        $this->assertDatabaseCount('progres_penanganan', 0);
        $this->assertDatabaseCount('bukti_penanganan', 0);
    }

    public function test_staff_and_kasub_can_update_pic_within_same_unit(): void
    {
        $references = $this->createDomainReferences();
        $assessmentId = $this->createAssessment($references);
        $riskId = $this->createRisk($references, $assessmentId);
        $planId = $this->createPlan(
            $assessmentId,
            $references['pegawai_id'],
            [$riskId]
        );

        $newPegawaiId = $this->createPegawai('1980000000002', $references['unit_id']);
        $this->grantStaffScope($references, $references['unit_id']);

        Sanctum::actingAs($this->user($references));

        // Ubah PIC
        $response = $this->patchJson('/api/v1/rencana-penanganan/'.$planId.'/pic', [
            'pic_id' => $newPegawaiId,
        ]);

        $response->assertOk()
            ->assertJsonPath('message', 'PIC rencana penanganan berhasil diubah.')
            ->assertJsonPath('data.pic_id', $newPegawaiId);

        $this->assertDatabaseHas('rencana_penanganan', [
            'id' => $planId,
            'pic_id' => $newPegawaiId,
        ]);

        // Verifikasi audit log
        $this->assertDatabaseHas('log_audit', [
            'aksi' => 'GANTI_PIC_RENCANA_PENANGANAN',
            'entitas' => 'rencana_penanganan',
            'entitas_id' => $planId,
        ]);
    }

    public function test_pegawai_cannot_be_deactivated_or_transferred_when_assigned_as_active_pic(): void
    {
        $references = $this->createDomainReferences();
        $assessmentId = $this->createAssessment($references);
        $riskId = $this->createRisk($references, $assessmentId);
        $planId = $this->createPlan(
            $assessmentId,
            $references['pegawai_id'],
            [$riskId]
        );

        // Cek transfer penempatan
        $otherUnitId = $this->createUnit('UNIT-TUJUAN');
        $pegawai = \App\Models\Pegawai::findOrFail($references['pegawai_id']);

        $service = app(\App\Services\PenempatanPegawaiService::class);

        try {
            $service->transfer(
                $pegawai,
                $otherUnitId,
                now()->addDay()->toDateString()
            );
            $this->fail('Harus melempar ActivePicConflictException saat transfer');
        } catch (\App\Exceptions\ActivePicConflictException $e) {
            $this->assertCount(1, $e->getActivePlans());
            $this->assertSame($planId, $e->getActivePlans()[0]['id']);
        }

        // Cek deactivate endpoint
        $adminSatkerRole = \App\Models\Role::firstOrCreate(
            ['kode' => 'ADMIN_SATKER'],
            ['nama' => 'Admin Satker']
        );
        $adminUserId = (int) DB::table('users')->insertGetId([
            'pegawai_id' => null,
            'username' => 'admin.satker',
            'email' => 'admin.satker@example.test',
            'firebase_uid' => 'firebase-admin-satker',
            'aktif' => true,
        ]);
        DB::table('user_role_scope')->insert([
            'user_id' => $adminUserId,
            'role_id' => $adminSatkerRole->id,
            'unit_id' => $references['unit_id'],
            'mulai' => now()->subDay()->toDateTimeString(),
            'selesai' => null,
        ]);
        $adminUser = \App\Models\User::find($adminUserId);
        Sanctum::actingAs($adminUser);

        $response = $this->patchJson("/api/v1/pegawai/{$pegawai->id}/nonaktifkan", [
            'tanggal_selesai' => now()->toDateString(),
            'catatan' => 'Nonaktifkan pegawai PIC',
        ]);

        $response->assertStatus(409)
            ->assertJsonStructure(['message', 'rencana_aktif']);
    }

    /**
     * @return array{
     *     unit_id: int,
     *     user_id: int,
     *     pegawai_id: int,
     *     versi_metode_id: int,
     *     sumber_ancaman_id: int,
     *     ancaman_id: int,
     *     kerentanan_id: int
     * }
     */
    private function createDomainReferences(): array
    {
        $unitId = $this->createUnit('UNIT-UJI');
        $pegawaiId = $this->createPegawai('1980000000001', $unitId);
        $userId = (int) DB::table('users')->insertGetId([
            'pegawai_id' => $pegawaiId,
            'username' => 'user.uji',
            'email' => 'user.uji@example.test',
            'firebase_uid' => 'firebase-user-uji',
            'aktif' => true,
        ]);
        $methodId = (int) DB::table('versi_metode_risiko')->insertGetId([
            'kode_versi' => 'METODE-UJI',
            'nama' => 'Metode Pengujian',
            'deskripsi' => null,
            'dibekukan' => false,
            'dibekukan_pada' => null,
        ]);
        $sourceId = (int) DB::table('sumber_ancaman')->insertGetId([
            'kode' => 'S',
            'nama' => 'Sumber Pengujian',
            'deskripsi' => null,
        ]);
        $threatTypeId = (int) DB::table('jenis_ancaman')->insertGetId([
            'kode' => 'JAT-UJI',
            'nama' => 'Jenis Ancaman Pengujian',
            'deskripsi' => null,
        ]);
        $threatId = (int) DB::table('ancaman')->insertGetId([
            'jenis_ancaman_id' => $threatTypeId,
            'kode' => 'ANC-UJI',
            'nama' => 'Ancaman Pengujian',
            'deskripsi' => 'Ancaman untuk pengujian.',
        ]);
        $vulnerabilityTypeId = (int) DB::table('jenis_kerentanan')->insertGetId([
            'kode' => 'JK-UJI',
            'nama' => 'Jenis Kerentanan Pengujian',
            'deskripsi' => null,
        ]);
        $vulnerabilityId = (int) DB::table('kerentanan')->insertGetId([
            'jenis_kerentanan_id' => $vulnerabilityTypeId,
            'kode' => 'KER-UJI',
            'nama' => 'Kerentanan Pengujian',
            'deskripsi' => 'Kerentanan untuk pengujian.',
        ]);

        return [
            'unit_id' => $unitId,
            'user_id' => $userId,
            'pegawai_id' => $pegawaiId,
            'versi_metode_id' => $methodId,
            'sumber_ancaman_id' => $sourceId,
            'ancaman_id' => $threatId,
            'kerentanan_id' => $vulnerabilityId,
        ];
    }

    private function createUnit(string $code): int
    {
        return (int) DB::table('unit_organisasi')->insertGetId([
            'parent_id' => null,
            'kode' => $code,
            'nama' => 'Unit '.$code,
            'jenis' => 'SATKER',
            'aktif' => true,
        ]);
    }

    private function createPegawai(string $nip, int $unitId): int
    {
        $pegawaiId = (int) DB::table('pegawai')->insertGetId([
            'nip' => $nip,
            'nama' => 'Pegawai '.$nip,
            'email_kontak' => null,
            'jenis_kepegawaian' => 'PNS',
            'aktif' => true,
        ]);

        DB::table('penempatan_pegawai')->insert([
            'pegawai_id' => $pegawaiId,
            'unit_id' => $unitId,
            'mulai' => today()->subDay()->toDateString(),
            'selesai' => null,
        ]);

        return $pegawaiId;
    }

    private function grantStaffScope(array $references, int $unitId): void
    {
        $roleId = (int) DB::table('roles')->insertGetId([
            'kode' => 'STAFF',
            'nama' => 'Staff',
        ]);

        DB::table('user_role_scope')->insert([
            'user_id' => $references['user_id'],
            'role_id' => $roleId,
            'unit_id' => $unitId,
            'mulai' => now()->subDay()->toDateTimeString(),
            'selesai' => null,
        ]);

        if ($unitId !== $references['unit_id']) {
            DB::table('penempatan_pegawai')
                ->where('pegawai_id', $references['pegawai_id'])
                ->update(['unit_id' => $unitId]);
        }
    }

    private function user(array $references): User
    {
        return User::findOrFail($references['user_id']);
    }

    private function createAssessment(array $references, string $suffix = 'A'): int
    {
        $seriesId = (int) DB::table('seri_asesmen')->insertGetId([
            'kode' => 'SERI-'.$suffix,
            'nama' => 'Seri Pengujian '.$suffix,
        ]);
        $periodId = (int) DB::table('periode_penilaian')->insertGetId([
            'unit_id' => $references['unit_id'],
            'dibuat_oleh' => $references['user_id'],
            'nama_periode' => 'Periode Pengujian '.$suffix,
            'tanggal_mulai' => '2026-01-01',
            'tanggal_selesai' => '2026-12-31',
            'status' => 'DRAFT',
            'dibuat_pada' => '2026-01-01 00:00:00',
            'diperbarui_pada' => '2026-01-01 00:00:00',
        ]);

        return (int) DB::table('asesmen_risiko')->insertGetId([
            'seri_asesmen_id' => $seriesId,
            'versi_sebelumnya_id' => null,
            'periode_id' => $periodId,
            'unit_id' => $references['unit_id'],
            'versi_metode_id' => $references['versi_metode_id'],
            'dibuat_oleh' => $references['user_id'],
            'tujuan' => 'Pengujian rencana penanganan.',
            'ruang_lingkup' => 'Ruang lingkup pengujian.',
            'status' => 'DRAFT',
            'nomor_versi' => 1,
            'dibuat_pada' => '2026-01-01 00:00:00',
            'dibekukan_pada' => null,
        ]);
    }

    private function createRisk(array $references, int $assessmentId): int
    {
        return (int) DB::table('risiko')->insertGetId([
            'asesmen_id' => $assessmentId,
            'ancaman_id' => $references['ancaman_id'],
            'sumber_ancaman_id' => $references['sumber_ancaman_id'],
            'kerentanan_id' => $references['kerentanan_id'],
            'pemilik_risiko_id' => $references['pegawai_id'],
            'dibuat_oleh' => $references['user_id'],
            'kode' => 'RISIKO-'.$assessmentId,
            'skenario' => 'Skenario pengujian.',
            'uraian_kerentanan' => 'Uraian kerentanan pengujian.',
            'uraian_dampak' => 'Uraian dampak pengujian.',
            'arah_dampak' => true,
            'dibuat_pada' => '2026-01-01 00:00:00',
        ]);
    }

    private function createPlan(
        int $assessmentId,
        int $pegawaiId,
        array $riskIds
    ): int {
        $planId = (int) DB::table('rencana_penanganan')->insertGetId([
            'asesmen_id' => $assessmentId,
            'pic_id' => $pegawaiId,
            'kode' => 'RENCANA-'.$assessmentId,
            'uraian' => 'Rencana pengujian.',
            'target_selesai' => '2026-12-31',
            'kategori_penanganan' => 'HINDARI',
            'status' => 'SEDANG_DILAKSANAKAN',
            'dibuat_pada' => now()->toDateTimeString(),
        ]);

        foreach ($riskIds as $riskId) {
            DB::table('risiko_penanganan')->insert([
                'asesmen_id' => $assessmentId,
                'risiko_id' => $riskId,
                'rencana_penanganan_id' => $planId,
            ]);
        }

        return $planId;
    }

    private function planPayload(int $picId, array $riskIds): array
    {
        return [
            'kode' => 'RENCANA-UJI',
            'uraian' => 'Rencana mitigasi risiko pengujian.',
            'pic_id' => $picId,
            'target_selesai' => '2026-12-31',
            'kategori_penanganan' => 'HINDARI',
            'risiko_ids' => $riskIds,
        ];
    }

    public function test_staff_can_create_plan_when_kasub_mitigation_guidance_exists_but_not_on_initial_draft(): void
    {
        $references = $this->createDomainReferences();
        $this->grantStaffScope($references, $references['unit_id']);
        Sanctum::actingAs($this->user($references));

        // 1. DRAFT awal tanpa review/rekomendasi Kasub -> ditolak 409
        $draftId = $this->createAssessment($references, 'DRAFT-INIT');
        $draftRiskId = $this->createRisk($references, $draftId);

        $this->postJson(
            '/api/v1/asesmen/'.$draftId.'/rencana-penanganan',
            $this->planPayload($references['pegawai_id'], [$draftRiskId])
        )->assertConflict()
            ->assertJsonFragment([
                'message' => 'Rencana penanganan hanya dapat dibuat setelah asesmen direview oleh Kasub atau memiliki rekomendasi mitigasi.',
            ]);

        // 1b. Diizinkan jika risiko sudah memiliki penilaian dengan rekomendasi matriks MODIFIKASI
        $matriksId = (int) DB::table('matriks_risiko')->insertGetId([
            'versi_metode_id' => $references['versi_metode_id'],
            'kemungkinan_id' => (int) DB::table('skala_kemungkinan')->insertGetId([
                'versi_metode_id' => $references['versi_metode_id'],
                'nilai' => 4,
                'nama' => 'Sering',
                'deskripsi' => 'Sering terjadi',
            ]),
            'dampak_id' => (int) DB::table('skala_dampak')->insertGetId([
                'versi_metode_id' => $references['versi_metode_id'],
                'nilai' => 4,
                'nama' => 'Signifikan',
                'deskripsi' => 'Dampak signifikan',
            ]),
            'tingkat_risiko_id' => (int) DB::table('tingkat_risiko')->insertGetId([
                'versi_metode_id' => $references['versi_metode_id'],
                'kode' => 'HIGH',
                'nama' => 'Tinggi',
                'urutan' => 3,
            ]),
            'skor' => 16,
            'rekomendasi_keputusan' => 'MODIFIKASI',
        ]);
        DB::table('penilaian_risiko')->insert([
            'risiko_id' => $draftRiskId,
            'matriks_id' => $matriksId,
            'dinilai_oleh' => $references['user_id'],
            'jenis_penilaian' => 'INHEREN',
            'alasan_kemungkinan' => 'Sering',
            'alasan_dampak' => 'Signifikan',
            'kesimpulan' => 'Perlu mitigasi',
            'dinilai_pada' => now()->toDateTimeString(),
        ]);

        $this->postJson(
            '/api/v1/asesmen/'.$draftId.'/rencana-penanganan',
            $this->planPayload($references['pegawai_id'], [$draftRiskId])
        )->assertCreated();

        // 2. Diizinkan jika ada usulan_keputusan MODIFIKASI dari Kasub
        $usulanId = $this->createAssessment($references, 'USULAN');
        $usulanRiskId = $this->createRisk($references, $usulanId);
        DB::table('usulan_keputusan')->insert([
            'risiko_id' => $usulanRiskId,
            'diusulkan_oleh' => $references['user_id'],
            'keputusan' => 'MODIFIKASI',
            'alasan' => 'Perlu mitigasi segera.',
            'kembalikan_ke_staff' => false,
            'diusulkan_pada' => now()->toDateTimeString(),
        ]);

        $this->postJson(
            '/api/v1/asesmen/'.$usulanId.'/rencana-penanganan',
            $this->planPayload($references['pegawai_id'], [$usulanRiskId])
        )->assertCreated();

        // 3. Diizinkan jika ada keputusan_risiko MODIFIKASI
        $keputusanId = $this->createAssessment($references, 'KEPUTUSAN');
        $keputusanRiskId = $this->createRisk($references, $keputusanId);
        DB::table('keputusan_risiko')->insert([
            'risiko_id' => $keputusanRiskId,
            'diputuskan_oleh' => $references['user_id'],
            'keputusan' => 'MODIFIKASI',
            'alasan' => 'Wajib dibuat rencana penanganan.',
            'diputuskan_pada' => now()->toDateTimeString(),
        ]);

        $this->postJson(
            '/api/v1/asesmen/'.$keputusanId.'/rencana-penanganan',
            $this->planPayload($references['pegawai_id'], [$keputusanRiskId])
        )->assertCreated();

        // 4. Diizinkan jika ada review_asesmen tahap KASUB
        $reviewId = $this->createAssessment($references, 'REVIEW-KASUB');
        $reviewRiskId = $this->createRisk($references, $reviewId);
        DB::table('review_asesmen')->insert([
            'asesmen_id' => $reviewId,
            'reviewer_id' => $references['user_id'],
            'tahap' => 'KASUB',
            'keputusan' => 'DISETUJUI',
            'catatan' => 'Lengkapi rencana mitigasi.',
            'waktu' => now()->toDateTimeString(),
        ]);

        $this->postJson(
            '/api/v1/asesmen/'.$reviewId.'/rencana-penanganan',
            $this->planPayload($references['pegawai_id'], [$reviewRiskId])
        )->assertCreated();

        // 5. Diizinkan jika status asesmen DIKEMBALIKAN
        $returnedId = $this->createAssessment($references, 'RETURNED');
        DB::table('asesmen_risiko')->where('id', $returnedId)->update(['status' => 'DIKEMBALIKAN']);
        $returnedRiskId = $this->createRisk($references, $returnedId);

        $this->postJson(
            '/api/v1/asesmen/'.$returnedId.'/rencana-penanganan',
            $this->planPayload($references['pegawai_id'], [$returnedRiskId])
        )->assertCreated();
    }

    private function createDocument(array $references, int $unitId): int
    {
        return (int) DB::table('dokumen')->insertGetId([
            'unit_pemilik_id' => $unitId,
            'dibuat_oleh' => $references['user_id'],
            'kode' => 'DOC-PROGRES-UJI',
            'judul' => 'Bukti progres',
            'jenis' => 'DOKUMEN_UJI',
            'nama_file_asli' => 'progres.pdf',
            'storage_key' => 'dokumen/'.$unitId.'/progres.pdf',
            'ekstensi' => 'pdf',
            'mime_type' => 'application/pdf',
            'ukuran_byte' => 100,
            'checksum_sha256' => str_repeat('a', 64),
            'status_pemeriksaan' => 'MENUNGGU_PEMERIKSAAN',
            'dibuat_pada' => now()->toDateTimeString(),
        ]);
    }
}
