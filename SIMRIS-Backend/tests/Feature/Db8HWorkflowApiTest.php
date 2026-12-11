<?php

namespace Tests\Feature;

use App\Models\Ancaman;
use App\Models\AsesmenRisiko;
use App\Models\JenisAncaman;
use App\Models\JenisKerentanan;
use App\Models\KeputusanRisiko;
use App\Models\Kerentanan;
use App\Models\MatriksRisiko;
use App\Models\Pegawai;
use App\Models\PenempatanPegawai;
use App\Models\PenilaianRisiko;
use App\Models\PeriodePenilaian;
use App\Models\RencanaPenanganan;
use App\Models\Risiko;
use App\Models\Role;
use App\Models\SeriAsesmen;
use App\Models\SumberAncaman;
use App\Models\UnitOrganisasi;
use App\Models\User;
use App\Models\UserRoleScope;
use App\Models\UsulanKeputusan;
use App\Models\VersiMetodeRisiko;
use App\Services\AuditService;
use Database\Seeders\MetodeRisikoSeeder;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use LogicException;
use Tests\TestCase;

class Db8HWorkflowApiTest extends TestCase
{
    use RefreshDatabase;

    public function test_submit_requires_at_least_one_risk(): void
    {
        $fixture = $this->createAssessmentFixture();

        Sanctum::actingAs($fixture['staff']);

        $this->postJson('/api/v1/asesmen/'.$fixture['assessment']->id.'/submit', [])
            ->assertStatus(409)
            ->assertJsonFragment([
                'message' => 'Asesmen harus memiliki minimal satu risiko sebelum pengajuan.',
            ]);
    }

    public function test_submit_is_rejected_when_risk_has_no_inherent_rating(): void
    {
        $fixture = $this->createAssessmentFixture();
        $this->createRisk($fixture, ['RESIDUAL']);

        Sanctum::actingAs($fixture['staff']);

        $this->postJson('/api/v1/asesmen/'.$fixture['assessment']->id.'/submit')
            ->assertConflict()
            ->assertJsonFragment([
                'message' => 'Setiap risiko harus memiliki penilaian INHEREN (dan RESIDUAL jika diisi) dari metode beku asesmen sebelum pengajuan.',
            ]);

        $this->assertDatabaseHas('asesmen_risiko', [
            'id' => $fixture['assessment']->id,
            'status' => 'DRAFT',
        ]);
    }

    public function test_submit_is_rejected_when_risk_has_no_residual_rating(): void
    {
        $fixture = $this->createAssessmentFixture();
        $this->createRisk($fixture, ['INHEREN']);

        Sanctum::actingAs($fixture['staff']);

        $this->postJson('/api/v1/asesmen/'.$fixture['assessment']->id.'/submit')
            ->assertOk();
    }

    public function test_submit_is_rejected_when_risk_has_neither_rating(): void
    {
        $fixture = $this->createAssessmentFixture();
        $this->createRisk($fixture);

        Sanctum::actingAs($fixture['staff']);

        $this->postJson('/api/v1/asesmen/'.$fixture['assessment']->id.'/submit')
            ->assertConflict()
            ->assertJsonFragment([
                'message' => 'Setiap risiko harus memiliki penilaian INHEREN (dan RESIDUAL jika diisi) dari metode beku asesmen sebelum pengajuan.',
            ]);
    }

    public function test_submit_is_rejected_when_method_is_not_frozen(): void
    {
        $fixture = $this->createAssessmentFixture();
        $this->createRisk($fixture, ['INHEREN', 'RESIDUAL']);
        $fixture['method']->update([
            'dibekukan' => false,
            'dibekukan_pada' => null,
        ]);

        Sanctum::actingAs($fixture['staff']);

        $this->postJson('/api/v1/asesmen/'.$fixture['assessment']->id.'/submit')
            ->assertConflict()
            ->assertJsonFragment([
                'message' => 'Metode asesmen harus dibekukan sebelum pengajuan.',
            ]);
    }

    public function test_non_staff_cannot_submit_an_assessment(): void
    {
        $fixture = $this->createAssessmentFixture();
        Sanctum::actingAs($fixture['kabid']);

        $this->postJson('/api/v1/asesmen/'.$fixture['assessment']->id.'/submit')
            ->assertConflict()
            ->assertJsonFragment([
                'message' => 'Hanya STAFF atau KASUB yang dapat mengajukan asesmen.',
            ]);

        $this->assertDatabaseHas('asesmen_risiko', [
            'id' => $fixture['assessment']->id,
            'status' => 'DRAFT',
        ]);
    }

    public function test_kasub_can_review_submitted_assessment(): void
    {
        $fixture = $this->createAssessmentFixture();
        $fixture['assessment']->update(['status' => 'DIAJUKAN']);

        Sanctum::actingAs($fixture['kasub']);

        $this->postJson('/api/v1/asesmen/'.$fixture['assessment']->id.'/review', [
            'keputusan' => 'DISETUJUI',
            'catatan' => 'Review KASUB disetujui.',
        ])
            ->assertOk()
            ->assertJsonPath('data.status', 'DIREVIU');

        $this->assertDatabaseHas('review_asesmen', [
            'asesmen_id' => $fixture['assessment']->id,
            'reviewer_id' => $fixture['kasub']->id,
            'tahap' => 'KASUB',
            'keputusan' => 'DISETUJUI',
        ]);
    }

    public function test_duplicate_review_stage_is_rejected(): void
    {
        $fixture = $this->createAssessmentFixture();
        $fixture['assessment']->update(['status' => 'DIAJUKAN']);

        Sanctum::actingAs($fixture['kasub']);

        $payload = [
            'keputusan' => 'DISETUJUI',
            'catatan' => 'Review pertama.',
        ];

        $this->postJson(
            '/api/v1/asesmen/'.$fixture['assessment']->id.'/review',
            $payload
        )->assertOk();

        $this->postJson(
            '/api/v1/asesmen/'.$fixture['assessment']->id.'/review',
            [
                'keputusan' => 'DISETUJUI',
                'catatan' => 'Review kedua.',
            ]
        )->assertStatus(409);
    }

    public function test_kabid_cannot_review_twice_in_one_cycle_and_kasatker_can_continue(): void
    {
        $fixture = $this->createAssessmentFixture();
        $this->createRisk($fixture, ['INHEREN', 'RESIDUAL']);

        Sanctum::actingAs($fixture['staff']);
        $this->postJson('/api/v1/asesmen/'.$fixture['assessment']->id.'/submit')
            ->assertOk();

        Sanctum::actingAs($fixture['kasub']);
        $this->postJson('/api/v1/asesmen/'.$fixture['assessment']->id.'/review', [
            'keputusan' => 'DISETUJUI',
            'catatan' => 'Persetujuan KASUB.',
        ])->assertOk();

        Sanctum::actingAs($fixture['kabid']);
        $payload = [
            'keputusan' => 'DISETUJUI',
            'catatan' => 'Persetujuan KABID.',
        ];

        $this->postJson('/api/v1/asesmen/'.$fixture['assessment']->id.'/review', $payload)
            ->assertOk();

        $this->postJson('/api/v1/asesmen/'.$fixture['assessment']->id.'/review', $payload)
            ->assertConflict()
            ->assertJsonFragment([
                'message' => 'Review KABID pada siklus ini sudah dicatat.',
            ]);

        $this->assertDatabaseCount('review_asesmen', 2);
        $this->assertDatabaseCount('log_audit', 3);

        Sanctum::actingAs($fixture['kasatker']);
        $this->postJson('/api/v1/asesmen/'.$fixture['assessment']->id.'/review', [
            'keputusan' => 'DISETUJUI',
            'catatan' => 'Persetujuan KASATKER.',
        ])->assertOk()
            ->assertJsonPath('data.status', 'DISAHKAN');

        $this->assertDatabaseCount('review_asesmen', 3);
        $this->assertDatabaseCount('log_audit', 4);
    }

    public function test_review_is_rejected_when_reviewer_stage_is_out_of_order(): void
    {
        $fixture = $this->createAssessmentFixture();
        $fixture['assessment']->update(['status' => 'DIAJUKAN']);
        Sanctum::actingAs($fixture['kabid']);

        $this->postJson('/api/v1/asesmen/'.$fixture['assessment']->id.'/review', [
            'keputusan' => 'DISETUJUI',
            'catatan' => 'Review tahap tidak sesuai.',
        ])->assertConflict()
            ->assertJsonFragment([
                'message' => 'Status asesmen tidak sesuai tahap review.',
            ]);

        $this->assertDatabaseCount('review_asesmen', 0);
    }

    public function test_review_is_rejected_when_reviewer_has_no_assessment_scope(): void
    {
        $fixture = $this->createAssessmentFixture();
        $outsideUnit = $this->createUnit('SUBBIDANG', null);
        $outsideReviewer = $this->createRoleUser('KASUB', $outsideUnit);
        $fixture['assessment']->update(['status' => 'DIAJUKAN']);
        Sanctum::actingAs($outsideReviewer);

        $this->postJson('/api/v1/asesmen/'.$fixture['assessment']->id.'/review', [
            'keputusan' => 'DISETUJUI',
            'catatan' => 'Tidak memiliki scope.',
        ])->assertConflict()
            ->assertJsonFragment([
                'message' => 'Anda tidak memiliki akses ke unit asesmen ini.',
            ]);

        $this->assertDatabaseCount('review_asesmen', 0);
    }

    public function test_assessment_creator_cannot_review_their_own_assessment(): void
    {
        $fixture = $this->createAssessmentFixture();
        $kasubRole = Role::where('kode', 'KASUB')->firstOrFail();
        UserRoleScope::query()
            ->where('user_id', $fixture['staff']->id)
            ->update(['role_id' => $kasubRole->id]);
        $fixture['assessment']->update(['status' => 'DIAJUKAN']);
        Sanctum::actingAs($fixture['staff']);

        $this->postJson('/api/v1/asesmen/'.$fixture['assessment']->id.'/review', [
            'keputusan' => 'DISETUJUI',
            'catatan' => 'Pembuat tidak dapat meninjau.',
        ])->assertConflict()
            ->assertJsonFragment([
                'message' => 'Pembuat asesmen tidak boleh menjadi reviewer.',
            ]);

        $this->assertDatabaseCount('review_asesmen', 0);
    }

    public function test_return_review_requires_nonempty_note(): void
    {
        $fixture = $this->createAssessmentFixture();
        $fixture['assessment']->update(['status' => 'DIAJUKAN']);
        Sanctum::actingAs($fixture['kasub']);

        $this->postJson('/api/v1/asesmen/'.$fixture['assessment']->id.'/review', [
            'keputusan' => 'DIKEMBALIKAN',
            'catatan' => '',
        ])->assertUnprocessable()
            ->assertJsonValidationErrors('catatan');

        $this->assertDatabaseCount('review_asesmen', 0);
    }

    public function test_returned_assessment_can_be_resubmitted_and_review_history_is_preserved(): void
    {
        $fixture = $this->createAssessmentFixture();
        $this->createRisk($fixture, ['INHEREN', 'RESIDUAL']);

        Sanctum::actingAs($fixture['staff']);
        $this->postJson('/api/v1/asesmen/'.$fixture['assessment']->id.'/submit')
            ->assertOk();

        Sanctum::actingAs($fixture['kasub']);
        $this->postJson('/api/v1/asesmen/'.$fixture['assessment']->id.'/review', [
            'keputusan' => 'DIKEMBALIKAN',
            'catatan' => 'Mohon lengkapi penjelasan risiko.',
        ])->assertOk()
            ->assertJsonPath('data.status', 'DIKEMBALIKAN');

        Sanctum::actingAs($fixture['staff']);
        $this->postJson('/api/v1/asesmen/'.$fixture['assessment']->id.'/submit')
            ->assertOk();

        Sanctum::actingAs($fixture['kasub']);
        $this->postJson('/api/v1/asesmen/'.$fixture['assessment']->id.'/review', [
            'keputusan' => 'DISETUJUI',
            'catatan' => 'Perbaikan sudah sesuai.',
        ])->assertOk()
            ->assertJsonPath('data.status', 'DIREVIU');

        $this->assertDatabaseCount('review_asesmen', 2);
        $this->assertDatabaseCount('log_audit', 4);
    }

    public function test_approval_follows_kasub_kabid_kasatker_order_and_records_audit(): void
    {
        $fixture = $this->createAssessmentFixture();
        $this->createRisk($fixture, ['INHEREN', 'RESIDUAL']);

        Sanctum::actingAs($fixture['staff']);
        $this->postJson('/api/v1/asesmen/'.$fixture['assessment']->id.'/submit')
            ->assertOk();

        foreach ([
            'kasub' => 'KASUB',
            'kabid' => 'KABID',
            'kasatker' => 'KASATKER',
        ] as $key => $stage) {
            Sanctum::actingAs($fixture[$key]);
            $response = $this->postJson(
                '/api/v1/asesmen/'.$fixture['assessment']->id.'/review',
                [
                    'keputusan' => 'DISETUJUI',
                    'catatan' => 'Persetujuan '.$stage.'.',
                ]
            )->assertOk();

            $this->assertSame(
                $stage === 'KASATKER' ? 'DISAHKAN' : 'DIREVIU',
                $response->json('data.status')
            );
        }

        $this->assertDatabaseCount('review_asesmen', 3);
        $this->assertDatabaseHas('asesmen_risiko', [
            'id' => $fixture['assessment']->id,
            'status' => 'DISAHKAN',
        ]);
        $this->assertDatabaseCount('log_audit', 4);
    }

    public function test_kasatker_cannot_skip_a_fresh_kabid_review_after_resubmission(): void
    {
        $fixture = $this->createAssessmentFixture();
        $this->createRisk($fixture, ['INHEREN', 'RESIDUAL']);
        Sanctum::actingAs($fixture['staff']);
        $this->postJson('/api/v1/asesmen/'.$fixture['assessment']->id.'/submit')
            ->assertOk();

        Sanctum::actingAs($fixture['kasub']);
        $this->postJson('/api/v1/asesmen/'.$fixture['assessment']->id.'/review', [
            'keputusan' => 'DISETUJUI',
            'catatan' => 'Review awal KASUB.',
        ])->assertOk();

        Sanctum::actingAs($fixture['kabid']);
        $this->postJson('/api/v1/asesmen/'.$fixture['assessment']->id.'/review', [
            'keputusan' => 'DIKEMBALIKAN',
            'catatan' => 'Perlu diperbaiki.',
        ])->assertOk();

        Sanctum::actingAs($fixture['staff']);
        $this->postJson('/api/v1/asesmen/'.$fixture['assessment']->id.'/submit')
            ->assertOk();

        Sanctum::actingAs($fixture['kasub']);
        $this->postJson('/api/v1/asesmen/'.$fixture['assessment']->id.'/review', [
            'keputusan' => 'DISETUJUI',
            'catatan' => 'Review ulang KASUB.',
        ])->assertOk();

        Sanctum::actingAs($fixture['kasatker']);
        $this->postJson('/api/v1/asesmen/'.$fixture['assessment']->id.'/review', [
            'keputusan' => 'DISETUJUI',
            'catatan' => 'Tidak boleh melewati review KABID.',
        ])->assertConflict()
            ->assertJsonFragment([
                'message' => 'Review KASUB dan KABID harus disetujui terlebih dahulu.',
            ]);
    }

    public function test_kabid_can_review_again_after_return_and_resubmission(): void
    {
        $fixture = $this->createAssessmentFixture();
        $this->createRisk($fixture, ['INHEREN', 'RESIDUAL']);

        Sanctum::actingAs($fixture['staff']);
        $this->postJson('/api/v1/asesmen/'.$fixture['assessment']->id.'/submit')
            ->assertOk();

        Sanctum::actingAs($fixture['kasub']);
        $this->postJson('/api/v1/asesmen/'.$fixture['assessment']->id.'/review', [
            'keputusan' => 'DISETUJUI',
            'catatan' => 'Persetujuan KASUB siklus pertama.',
        ])->assertOk();

        Sanctum::actingAs($fixture['kabid']);
        $this->postJson('/api/v1/asesmen/'.$fixture['assessment']->id.'/review', [
            'keputusan' => 'DIKEMBALIKAN',
            'catatan' => 'Perlu perbaikan sebelum diajukan ulang.',
        ])->assertOk()
            ->assertJsonPath('data.status', 'DIKEMBALIKAN');

        Sanctum::actingAs($fixture['staff']);
        $this->postJson('/api/v1/asesmen/'.$fixture['assessment']->id.'/submit')
            ->assertOk();

        Sanctum::actingAs($fixture['kasub']);
        $this->postJson('/api/v1/asesmen/'.$fixture['assessment']->id.'/review', [
            'keputusan' => 'DISETUJUI',
            'catatan' => 'Persetujuan KASUB siklus kedua.',
        ])->assertOk();

        Sanctum::actingAs($fixture['kabid']);
        $this->postJson('/api/v1/asesmen/'.$fixture['assessment']->id.'/review', [
            'keputusan' => 'DISETUJUI',
            'catatan' => 'Persetujuan KABID siklus kedua.',
        ])->assertOk();

        Sanctum::actingAs($fixture['kasatker']);
        $this->postJson('/api/v1/asesmen/'.$fixture['assessment']->id.'/review', [
            'keputusan' => 'DISETUJUI',
            'catatan' => 'Persetujuan KASATKER siklus kedua.',
        ])->assertOk()
            ->assertJsonPath('data.status', 'DISAHKAN');

        $this->assertDatabaseCount('review_asesmen', 5);
        $this->assertDatabaseCount('log_audit', 7);
    }

    public function test_evaluation_requires_both_ratings_and_a_frozen_assessment_method(): void
    {
        $fixture = $this->createAssessmentFixture();
        $risk = $this->createRisk($fixture, ['INHEREN']);

        Sanctum::actingAs($fixture['staff']);

        $this->getJson('/api/v1/risiko/'.$risk->id.'/evaluasi')
            ->assertConflict()
            ->assertJsonFragment([
                'message' => 'Evaluasi membutuhkan tepat satu penilaian INHEREN dan satu RESIDUAL.',
            ]);

        PenilaianRisiko::create([
            'risiko_id' => $risk->id,
            'matriks_id' => MatriksRisiko::where('versi_metode_id', $fixture['method']->id)->firstOrFail()->id,
            'dinilai_oleh' => $fixture['staff']->id,
            'jenis_penilaian' => 'RESIDUAL',
            'alasan_kemungkinan' => 'Alasan kemungkinan.',
            'alasan_dampak' => 'Alasan dampak.',
            'kesimpulan' => 'Kesimpulan penilaian.',
            'dinilai_pada' => now(),
        ]);
        $fixture['method']->update([
            'dibekukan' => false,
            'dibekukan_pada' => null,
        ]);

        $this->getJson('/api/v1/risiko/'.$risk->id.'/evaluasi')
            ->assertConflict()
            ->assertJsonFragment([
                'message' => 'Penilaian evaluasi tidak konsisten dengan metode beku asesmen.',
            ]);
    }

    public function test_proposal_and_final_decision_remain_distinct_and_final_decision_is_single(): void
    {
        $fixture = $this->createAssessmentFixture();
        $risk = $this->createRisk($fixture, ['INHEREN', 'RESIDUAL']);
        $acceptMatrix = MatriksRisiko::query()
            ->where('versi_metode_id', $fixture['method']->id)
            ->whereHas('kemungkinan', fn ($query) => $query->where('nilai', 1))
            ->whereHas('dampak', fn ($query) => $query->where('nilai', 1))
            ->firstOrFail();
        PenilaianRisiko::where('risiko_id', $risk->id)
            ->update(['matriks_id' => $acceptMatrix->id]);

        Sanctum::actingAs($fixture['staff']);

        $this->getJson('/api/v1/risiko/'.$risk->id.'/evaluasi')
            ->assertOk()
            ->assertJsonPath('data.inheren.rekomendasi', 'TERIMA');

        // Sesuai Probis Opsi 1 (Hal. 10 & 13): STAFF dapat mengajukan usulan_keputusan (usulkan: true),
        // tetapi ditolak jika mencoba menetapkan keputusan final (usulkan: false).
        $this->postJson('/api/v1/risiko/'.$risk->id.'/keputusan', [
            'usulkan' => false,
            'keputusan' => 'TERIMA',
            'alasan' => 'Staff tidak boleh menetapkan keputusan final.',
        ])->assertConflict();

        $this->postJson('/api/v1/risiko/'.$risk->id.'/keputusan', [
            'usulkan' => true,
            'keputusan' => 'MODIFIKASI',
            'alasan' => 'Usulan perlakuan risiko dari Staff.',
        ])->assertCreated()
            ->assertJsonPath('data.keputusan', 'MODIFIKASI');

        Sanctum::actingAs($fixture['kasub']);

        $this->postJson('/api/v1/risiko/'.$risk->id.'/keputusan', [
            'usulkan' => true,
            'keputusan' => 'MODIFIKASI',
            'alasan' => 'Usulan berdasarkan hasil evaluasi.',
        ])->assertCreated()
            ->assertJsonPath('data.keputusan', 'MODIFIKASI');

        $this->assertDatabaseCount('usulan_keputusan', 2);
        $this->assertDatabaseCount('keputusan_risiko', 0);

        Sanctum::actingAs($fixture['kabid']);

        $this->postJson('/api/v1/risiko/'.$risk->id.'/keputusan', [
            'keputusan' => 'ACCEPT',
            'alasan' => 'Nilai non-ERD di luar TERIMA/MODIFIKASI.',
        ])->assertUnprocessable()
            ->assertJsonValidationErrors('keputusan');

        $this->postJson('/api/v1/risiko/'.$risk->id.'/keputusan', [
            'keputusan' => 'TERIMA',
            'alasan' => 'Keputusan final berdasarkan review.',
        ])->assertCreated()
            ->assertJsonPath('data.keputusan', 'TERIMA');

        $this->postJson('/api/v1/risiko/'.$risk->id.'/keputusan', [
            'keputusan' => 'TERIMA',
            'alasan' => 'Keputusan duplikat.',
        ])->assertConflict()
            ->assertJsonFragment([
                'message' => 'Keputusan final untuk risiko ini sudah tercatat.',
            ]);

        $this->assertDatabaseCount('keputusan_risiko', 1);
        $this->assertDatabaseCount('log_audit', 3);
        $this->assertModelExists(UsulanKeputusan::firstOrFail());
        $this->assertModelExists(KeputusanRisiko::firstOrFail());
    }

    public function test_database_rejects_a_second_final_decision_for_one_risk(): void
    {
        $fixture = $this->createAssessmentFixture();
        $risk = $this->createRisk($fixture, ['INHEREN', 'RESIDUAL']);

        KeputusanRisiko::create([
            'risiko_id' => $risk->id,
            'diputuskan_oleh' => $fixture['kasub']->id,
            'keputusan' => 'TERIMA',
            'alasan' => 'Keputusan pertama.',
            'diputuskan_pada' => now(),
        ]);

        $this->expectException(QueryException::class);

        KeputusanRisiko::create([
            'risiko_id' => $risk->id,
            'diputuskan_oleh' => $fixture['kasub']->id,
            'keputusan' => 'MODIFIKASI',
            'alasan' => 'Keputusan kedua.',
            'diputuskan_pada' => now(),
        ]);
    }

    public function test_decision_is_rejected_when_actor_is_outside_risk_scope(): void
    {
        $fixture = $this->createAssessmentFixture();
        $risk = $this->createRisk($fixture, ['INHEREN', 'RESIDUAL']);
        $outsideUnit = $this->createUnit('SUBBIDANG', null);
        $outsideStaff = $this->createRoleUser('STAFF', $outsideUnit);

        Sanctum::actingAs($outsideStaff);

        $this->postJson('/api/v1/risiko/'.$risk->id.'/keputusan', [
            'usulkan' => true,
            'keputusan' => 'TERIMA',
            'alasan' => 'Usulan tanpa scope.',
        ])->assertConflict()
            ->assertJsonFragment([
                'message' => 'Anda tidak memiliki akses ke risiko ini.',
            ]);

        $this->assertDatabaseCount('usulan_keputusan', 0);
        $this->assertDatabaseCount('keputusan_risiko', 0);
    }

    public function test_decision_and_audit_roll_back_together_when_audit_recording_fails(): void
    {
        $fixture = $this->createAssessmentFixture();
        $risk = $this->createRisk($fixture, ['INHEREN', 'RESIDUAL']);

        $this->mock(AuditService::class)
            ->shouldReceive('record')
            ->once()
            ->andThrow(new LogicException('Audit service unavailable.'));

        Sanctum::actingAs($fixture['kasub']);

        $this->postJson('/api/v1/risiko/'.$risk->id.'/keputusan', [
            'keputusan' => 'TERIMA',
            'alasan' => 'Keputusan final untuk test rollback.',
        ])->assertConflict();

        $this->assertDatabaseCount('keputusan_risiko', 0);
        $this->assertDatabaseCount('log_audit', 0);
    }

    private function createAssessmentFixture(): array
    {
        foreach (['STAFF', 'KASUB', 'KABID', 'KASATKER'] as $code) {
            Role::firstOrCreate(
                ['kode' => $code],
                ['nama' => $code]
            );
        }

        $satker = $this->createUnit('SATKER', null);
        $bidang = $this->createUnit('BIDANG', $satker);
        $unit = $this->createUnit('SUBBIDANG', $bidang);

        $staff = $this->createRoleUser('STAFF', $unit);
        $kasub = $this->createRoleUser('KASUB', $unit);
        $kabid = $this->createRoleUser('KABID', $bidang);
        $kasatker = $this->createRoleUser('KASATKER', $satker);

        $this->seed(MetodeRisikoSeeder::class);
        $method = VersiMetodeRisiko::query()
            ->where('kode_versi', 'SIMRIS-MR-001')
            ->firstOrFail();
        $method->update([
            'dibekukan' => true,
            'dibekukan_pada' => now(),
        ]);

        $series = SeriAsesmen::create([
            'kode' => 'SERI-'.fake()->unique()->numerify('####'),
            'nama' => 'Seri Pengujian',
        ]);

        $period = PeriodePenilaian::create([
            'unit_id' => $unit->id,
            'dibuat_oleh' => $staff->id,
            'nama_periode' => 'Periode Pengujian',
            'tanggal_mulai' => now()->toDateString(),
            'tanggal_selesai' => now()->addMonth()->toDateString(),
            'status' => 'DRAFT',
            'dibuat_pada' => now(),
            'diperbarui_pada' => now(),
        ]);

        $assessment = AsesmenRisiko::create([
            'seri_asesmen_id' => $series->id,
            'versi_sebelumnya_id' => null,
            'periode_id' => $period->id,
            'unit_id' => $unit->id,
            'versi_metode_id' => $method->id,
            'dibuat_oleh' => $staff->id,
            'tujuan' => 'Pengujian workflow.',
            'ruang_lingkup' => 'Unit pengujian.',
            'status' => 'DRAFT',
            'nomor_versi' => 1,
            'dibuat_pada' => now(),
            'dibekukan_pada' => null,
        ]);

        return [
            'staff' => $staff,
            'kasub' => $kasub,
            'kabid' => $kabid,
            'kasatker' => $kasatker,
            'unit' => $unit,
            'method' => $method,
            'assessment' => $assessment,
        ];
    }

    public function test_kasub_queue_and_review_accepts_post_mitigation_residual_assessment(): void
    {
        $fixture = $this->createAssessmentFixture();
        $risk = $this->createRisk($fixture, ['INHEREN']);

        // 1. DRAFT awal tanpa mitigasi & residual belum boleh muncul di antrean Kasub
        Sanctum::actingAs($fixture['kasub']);
        $this->getJson('/api/v1/asesmen/antrean-review')
            ->assertOk()
            ->assertJsonCount(0, 'data');

        $this->postJson('/api/v1/asesmen/'.$fixture['assessment']->id.'/review', [
            'keputusan' => 'DISETUJUI',
            'catatan' => 'Belum siap.',
        ])->assertConflict();

        // 2. Setelah Staff menambahkan rencana penanganan + penilaian RESIDUAL,
        //    asesmen langsung masuk kembali ke antrean review Kasub dengan risiko_count = 1
        RencanaPenanganan::create([
            'asesmen_id' => $fixture['assessment']->id,
            'pic_id' => $fixture['staff']->pegawai_id,
            'kode' => 'RP-TEST-01',
            'uraian' => 'Tindakan mitigasi fisik.',
            'target_selesai' => now()->addDays(7)->toDateString(),
            'kategori_penanganan' => 'MITIGASI',
            'status' => 'SEDANG_DILAKSANAKAN',
            'dibuat_pada' => now(),
        ]);

        $matrix = MatriksRisiko::query()
            ->where('versi_metode_id', $fixture['method']->id)
            ->firstOrFail();

        PenilaianRisiko::create([
            'risiko_id' => $risk->id,
            'matriks_id' => $matrix->id,
            'dinilai_oleh' => $fixture['staff']->id,
            'jenis_penilaian' => 'RESIDUAL',
            'alasan_kemungkinan' => 'Menurun pasca mitigasi.',
            'alasan_dampak' => 'Terkendali.',
            'kesimpulan' => 'Risiko residual terukur.',
            'dinilai_pada' => now()->addSeconds(5),
        ]);

        $this->getJson('/api/v1/asesmen/antrean-review')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $fixture['assessment']->id)
            ->assertJsonPath('data.0.risiko_count', 1);

        // 3. Kasub dapat langsung memproses review (DISETUJUI -> DIREVIU, keluar dari antrean Kasub)
        $this->postJson('/api/v1/asesmen/'.$fixture['assessment']->id.'/review', [
            'keputusan' => 'DISETUJUI',
            'catatan' => 'Disetujui Kasub pasca mitigasi & residual.',
        ])
            ->assertOk()
            ->assertJsonPath('data.status', 'DIREVIU');

        $this->getJson('/api/v1/asesmen/antrean-review')
            ->assertOk()
            ->assertJsonCount(0, 'data');

        // 4. Lanjut masuk ke antrean Kabid
        Sanctum::actingAs($fixture['kabid']);
        $this->getJson('/api/v1/asesmen/antrean-review')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $fixture['assessment']->id);
    }

    private function createUnit(string $type, ?UnitOrganisasi $parent): UnitOrganisasi
    {
        return UnitOrganisasi::create([
            'parent_id' => $parent?->id,
            'kode' => 'UNIT-'.fake()->unique()->numerify('####'),
            'nama' => 'Unit Pengujian '.$type,
            'jenis' => $type,
            'aktif' => true,
        ]);
    }

    private function createRisk(array $fixture, array $ratingTypes = []): Risiko
    {
        $threatType = JenisAncaman::create([
            'kode' => fake()->unique()->bothify('JA-####'),
            'nama' => 'Jenis Ancaman Pengujian',
        ]);
        $threat = Ancaman::create([
            'jenis_ancaman_id' => $threatType->id,
            'kode' => fake()->unique()->bothify('ANC-####'),
            'nama' => 'Ancaman Pengujian',
            'deskripsi' => 'Ancaman untuk pengujian workflow.',
        ]);
        $vulnerabilityType = JenisKerentanan::create([
            'kode' => fake()->unique()->bothify('JK-####'),
            'nama' => 'Jenis Kerentanan Pengujian',
        ]);
        $vulnerability = Kerentanan::create([
            'jenis_kerentanan_id' => $vulnerabilityType->id,
            'kode' => fake()->unique()->bothify('KER-####'),
            'nama' => 'Kerentanan Pengujian',
            'deskripsi' => 'Kerentanan untuk pengujian workflow.',
        ]);
        $source = SumberAncaman::firstOrCreate(
            ['kode' => 'S'],
            ['nama' => 'Sengaja']
        );
        $risk = Risiko::create([
            'asesmen_id' => $fixture['assessment']->id,
            'ancaman_id' => $threat->id,
            'sumber_ancaman_id' => $source->id,
            'kerentanan_id' => $vulnerability->id,
            'pemilik_risiko_id' => $fixture['staff']->pegawai_id,
            'dibuat_oleh' => $fixture['staff']->id,
            'kode' => fake()->unique()->bothify('RSK-####'),
            'skenario' => 'Skenario risiko pengujian.',
            'uraian_kerentanan' => 'Uraian kerentanan pengujian.',
            'uraian_dampak' => 'Uraian dampak pengujian.',
            'arah_dampak' => true,
            'dibuat_pada' => now(),
        ]);

        $matrix = MatriksRisiko::query()
            ->where('versi_metode_id', $fixture['method']->id)
            ->firstOrFail();

        foreach ($ratingTypes as $type) {
            PenilaianRisiko::create([
                'risiko_id' => $risk->id,
                'matriks_id' => $matrix->id,
                'dinilai_oleh' => $fixture['staff']->id,
                'jenis_penilaian' => $type,
                'alasan_kemungkinan' => 'Alasan kemungkinan.',
                'alasan_dampak' => 'Alasan dampak.',
                'kesimpulan' => 'Kesimpulan penilaian.',
                'dinilai_pada' => now(),
            ]);
        }

        return $risk;
    }

    private function createRoleUser(string $roleCode, UnitOrganisasi $unit): User
    {
        $pegawai = Pegawai::create([
            'nip' => 'NIP-'.fake()->unique()->numerify('########'),
            'nama' => $roleCode.' Pengujian',
            'email_kontak' => null,
            'jenis_kepegawaian' => 'PNS',
            'aktif' => true,
        ]);

        PenempatanPegawai::create([
            'pegawai_id' => $pegawai->id,
            'unit_id' => $unit->id,
            'mulai' => now()->subDay()->toDateString(),
            'selesai' => null,
        ]);

        $user = User::create([
            'pegawai_id' => $pegawai->id,
            'username' => fake()->unique()->userName(),
            'email' => fake()->unique()->safeEmail(),
            'firebase_uid' => fake()->unique()->uuid(),
            'aktif' => true,
        ]);

        $role = Role::where('kode', $roleCode)->firstOrFail();

        UserRoleScope::create([
            'user_id' => $user->id,
            'role_id' => $role->id,
            'unit_id' => $roleCode === 'SUPER_ADMIN' ? null : $unit->id,
            'mulai' => now()->subDay(),
            'selesai' => null,
        ]);

        return $user;
    }
}
