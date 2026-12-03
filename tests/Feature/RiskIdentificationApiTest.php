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
use App\Models\Risiko;
use App\Models\Role;
use App\Models\SeriAsesmen;
use App\Models\SumberAncaman;
use App\Models\SumberAset;
use App\Models\UnitOrganisasi;
use App\Models\User;
use App\Models\UserRoleScope;
use App\Models\VersiMetodeRisiko;
use App\Services\AuditService;
use Database\Seeders\Db8DummySeeder;
use Database\Seeders\MetodeRisikoSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use LogicException;
use Tests\TestCase;

class RiskIdentificationApiTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        foreach ([
            'STAFF',
            'KASUB',
            'KABID',
            'KASATKER',
            'ADMIN_SATKER',
            'SUPER_ADMIN',
        ] as $code) {
            Role::create(['kode' => $code, 'nama' => $code]);
        }

        Storage::fake('local');
    }

    public function test_staff_can_list_and_view_only_own_subbidang_assets(): void
    {
        $ownUnit = $this->createUnit('SUBBIDANG');
        $otherUnit = $this->createUnit('SUBBIDANG');
        $user = $this->createStaff($ownUnit);
        $ownAsset = $this->createAsset($ownUnit);
        $otherAsset = $this->createAsset($otherUnit);

        Sanctum::actingAs($user);

        $this->getJson('/api/v1/aset')
            ->assertOk()
            ->assertJsonFragment(['idx' => $ownAsset->idx])
            ->assertJsonMissing(['idx' => $otherAsset->idx]);

        $this->getJson('/api/v1/aset/'.$otherAsset->idx)
            ->assertForbidden();

        $this->postJson('/api/v1/dokumen', [
            'unit_pemilik_id' => $ownUnit->id,
            'judul' => 'Upload umum oleh Staff',
            'jenis' => 'FOTO_KONDISI',
            'file' => UploadedFile::fake()->image('umum.jpg'),
        ])->assertForbidden();

        $this->assertDatabaseCount('dokumen', 0);
    }

    public function test_staff_without_active_placement_cannot_access_assets(): void
    {
        $unit = $this->createUnit('SUBBIDANG');
        $user = $this->createUser();
        $role = Role::where('kode', 'STAFF')->firstOrFail();
        $pegawai = $this->createPegawai();
        $user->update(['pegawai_id' => $pegawai->id]);
        UserRoleScope::create([
            'user_id' => $user->id,
            'role_id' => $role->id,
            'unit_id' => $unit->id,
            'mulai' => now()->subDay(),
            'selesai' => null,
        ]);
        $this->createAsset($unit);

        Sanctum::actingAs($user);

        $this->getJson('/api/v1/aset')
            ->assertOk()
            ->assertJsonCount(0, 'data');
    }

    public function test_staff_can_create_risk_with_asset_snapshot(): void
    {
        $fixture = $this->createRiskFixture();

        Sanctum::actingAs($fixture['staff']);

        $response = $this->postJson(
            '/api/v1/asesmen/'.$fixture['assessment']->id.'/risiko',
            $this->riskPayload($fixture)
        )->assertCreated();

        $risk = Risiko::query()->firstOrFail();

        $response->assertJsonPath('data.kode', 'RISK-001');
        $this->assertDatabaseHas('risiko_aset', [
            'risiko_id' => $risk->id,
            'aset_idx' => $fixture['asset']->idx,
            'kode_aset_snapshot' => $fixture['asset']->kode_aset,
            'nama_aset_snapshot' => $fixture['asset']->nama,
            'unit_pemilik_snapshot' => $fixture['unit']->nama,
        ]);
        $this->assertDatabaseHas('log_audit', [
            'aksi' => 'IDENTIFIKASI_RISIKO_DIBUAT',
            'entitas_id' => $risk->id,
        ]);
        $this->assertDatabaseHas('risiko_sumber_ancaman', [
            'risiko_id' => $risk->id,
            'sumber_ancaman_id' => $fixture['source']->id,
        ]);
        $response->assertJsonCount(1, 'data.sumber_ancaman_list');
        $response->assertJsonPath('data.sumber_ancaman_list.0.id', $fixture['source']->id);
    }

    public function test_staff_can_create_risk_with_multiple_threat_sources_explicitly_and_via_ancaman_mapping(): void
    {
        $fixture = $this->createRiskFixture();
        $sourceS = $fixture['source'];
        $sourceTS = SumberAncaman::firstOrCreate(['kode' => 'TS'], ['nama' => 'Tidak Sengaja']);
        $sourceL = SumberAncaman::firstOrCreate(['kode' => 'L'], ['nama' => 'Lingkungan']);

        $fixture['ancaman']->sumberAncaman()->sync([$sourceS->id, $sourceTS->id, $sourceL->id]);

        Sanctum::actingAs($fixture['staff']);

        // 1. Explicit sumber_ancaman_ids
        $explicitPayload = $this->riskPayload($fixture);
        unset($explicitPayload['sumber_ancaman_id']);
        $explicitPayload['kode'] = 'RISK-MULTI-1';
        $explicitPayload['sumber_ancaman_ids'] = [$sourceS->id, $sourceTS->id, $sourceL->id];

        $resExplicit = $this->postJson(
            '/api/v1/asesmen/'.$fixture['assessment']->id.'/risiko',
            $explicitPayload
        )->assertCreated();

        $risk1Id = $resExplicit->json('data.id');
        $resExplicit->assertJsonPath('data.sumber_ancaman_id', $sourceS->id);
        $resExplicit->assertJsonCount(3, 'data.sumber_ancaman_list');

        foreach ([$sourceS->id, $sourceTS->id, $sourceL->id] as $sid) {
            $this->assertDatabaseHas('risiko_sumber_ancaman', [
                'risiko_id' => $risk1Id,
                'sumber_ancaman_id' => $sid,
            ]);
        }

        // 2. Auto-resolve from ancaman mapping (no sumber_ancaman_id / sumber_ancaman_ids sent)
        $autoPayload = $this->riskPayload($fixture);
        unset($autoPayload['sumber_ancaman_id']);
        $autoPayload['kode'] = 'RISK-MULTI-2';

        $resAuto = $this->postJson(
            '/api/v1/asesmen/'.$fixture['assessment']->id.'/risiko',
            $autoPayload
        )->assertCreated();

        $risk2Id = $resAuto->json('data.id');
        $resAuto->assertJsonCount(3, 'data.sumber_ancaman_list');

        foreach ([$sourceS->id, $sourceTS->id, $sourceL->id] as $sid) {
            $this->assertDatabaseHas('risiko_sumber_ancaman', [
                'risiko_id' => $risk2Id,
                'sumber_ancaman_id' => $sid,
            ]);
        }

        // 3. Verify GET index and GET show return sumber_ancaman_list
        $this->getJson('/api/v1/asesmen/'.$fixture['assessment']->id.'/risiko')
            ->assertOk()
            ->assertJsonCount(3, 'data.0.sumber_ancaman_list')
            ->assertJsonCount(3, 'data.1.sumber_ancaman_list');

        $this->getJson('/api/v1/risiko/'.$risk1Id)
            ->assertOk()
            ->assertJsonCount(3, 'data.sumber_ancaman_list');

        // 4. Reject with 422 when no sumber_ancaman sent and ancaman has no mapping
        $fixture['ancaman']->sumberAncaman()->detach();
        $emptyPayload = $this->riskPayload($fixture);
        unset($emptyPayload['sumber_ancaman_id']);
        $emptyPayload['kode'] = 'RISK-EMPTY-SRC';

        $this->postJson(
            '/api/v1/asesmen/'.$fixture['assessment']->id.'/risiko',
            $emptyPayload
        )->assertUnprocessable()
            ->assertJsonPath('message', 'Sumber ancaman wajib dipilih atau dipetakan pada ancaman terkait.');
    }

    public function test_risk_creation_rolls_back_when_audit_recording_fails(): void
    {
        $fixture = $this->createRiskFixture();
        Sanctum::actingAs($fixture['staff']);

        $this->mock(AuditService::class)
            ->shouldReceive('record')
            ->once()
            ->andThrow(new LogicException('Audit service unavailable.'));

        $this->postJson(
            '/api/v1/asesmen/'.$fixture['assessment']->id.'/risiko',
            $this->riskPayload($fixture)
        )->assertUnprocessable();

        $this->assertDatabaseCount('risiko', 0);
        $this->assertDatabaseCount('risiko_aset', 0);
        $this->assertDatabaseCount('log_audit', 0);
    }

    public function test_duplicate_risk_code_is_rejected_and_cross_assessment_code_is_allowed(): void
    {
        $fixture = $this->createRiskFixture();
        Sanctum::actingAs($fixture['staff']);

        $this->postJson(
            '/api/v1/asesmen/'.$fixture['assessment']->id.'/risiko',
            $this->riskPayload($fixture)
        )->assertCreated();

        $this->postJson(
            '/api/v1/asesmen/'.$fixture['assessment']->id.'/risiko',
            $this->riskPayload($fixture)
        )->assertStatus(422);

        $secondAssessment = $this->createAssessment(
            $fixture['unit'],
            $fixture['method'],
            $fixture['series'],
            $fixture['period'],
            2
        );

        $this->postJson(
            '/api/v1/asesmen/'.$secondAssessment->id.'/risiko',
            $this->riskPayload($fixture)
        )->assertCreated();

        $this->assertSame(2, Risiko::query()->count());
    }

    public function test_staff_cannot_create_risk_with_asset_or_assessment_outside_scope(): void
    {
        $fixture = $this->createRiskFixture();
        $otherUnit = $this->createUnit('SUBBIDANG');
        $otherAsset = $this->createAsset($otherUnit);
        $otherAssessment = $this->createAssessment(
            $otherUnit,
            $fixture['method'],
            $fixture['series'],
            $fixture['period'],
            2
        );

        Sanctum::actingAs($fixture['staff']);

        $payload = $this->riskPayload($fixture);
        $payload['aset_idx'] = $otherAsset->idx;

        $this->postJson(
            '/api/v1/asesmen/'.$fixture['assessment']->id.'/risiko',
            $payload
        )->assertStatus(422);

        $payload = $this->riskPayload($fixture);
        $this->postJson(
            '/api/v1/asesmen/'.$otherAssessment->id.'/risiko',
            $payload
        )->assertForbidden();
    }

    public function test_risk_cannot_be_added_after_assessment_is_submitted(): void
    {
        $fixture = $this->createRiskFixture();
        $fixture['assessment']->update(['status' => 'DIAJUKAN']);

        Sanctum::actingAs($fixture['staff']);

        $this->postJson(
            '/api/v1/asesmen/'.$fixture['assessment']->id.'/risiko',
            $this->riskPayload($fixture)
        )->assertUnprocessable()
            ->assertJsonFragment([
                'message' => 'Identifikasi risiko hanya dapat dibuat pada asesmen DRAFT atau DIKEMBALIKAN.',
            ]);

        $this->assertDatabaseCount('risiko', 0);
        $this->assertDatabaseCount('risiko_aset', 0);
    }

    public function test_staff_can_attach_multiple_condition_evidence_documents(): void
    {
        $fixture = $this->createRiskFixture();
        Sanctum::actingAs($fixture['staff']);

        $this->postJson(
            '/api/v1/asesmen/'.$fixture['assessment']->id.'/risiko',
            $this->riskPayload($fixture)
        )->assertCreated();

        $risk = Risiko::query()->firstOrFail();

        $this->post(
            '/api/v1/risiko/'.$risk->id.'/bukti-kondisi-aset',
            [
                'bukti' => [
                    [
                        'file' => UploadedFile::fake()->image('bukti-1.jpg'),
                        'keterangan' => 'Foto kondisi awal.',
                    ],
                    [
                        'file' => UploadedFile::fake()->create('bukti-2.pdf', 100, 'application/pdf'),
                        'keterangan' => 'Dokumen inspeksi.',
                    ],
                ],
            ],
            ['Accept' => 'application/json']
        )->assertCreated();

        $this->assertDatabaseCount('bukti_kondisi_aset', 2);
        $this->assertDatabaseHas('dokumen', [
            'jenis' => 'BUKTI_KONDISI_ASET',
            'unit_pemilik_id' => $fixture['unit']->id,
        ]);
    }

    public function test_evidence_and_file_roll_back_when_audit_recording_fails(): void
    {
        $fixture = $this->createRiskFixture();
        Sanctum::actingAs($fixture['staff']);

        $this->postJson(
            '/api/v1/asesmen/'.$fixture['assessment']->id.'/risiko',
            $this->riskPayload($fixture)
        )->assertCreated();

        $risk = Risiko::query()->firstOrFail();

        $this->mock(AuditService::class)
            ->shouldReceive('record')
            ->once()
            ->andThrow(new LogicException('Audit service unavailable.'));

        $this->post(
            '/api/v1/risiko/'.$risk->id.'/bukti-kondisi-aset',
            [
                'bukti' => [
                    [
                        'file' => UploadedFile::fake()->image('bukti.jpg'),
                        'keterangan' => 'Bukti yang harus dibatalkan.',
                    ],
                ],
            ],
            ['Accept' => 'application/json']
        )->assertUnprocessable();

        $this->assertDatabaseCount('dokumen', 0);
        $this->assertDatabaseCount('bukti_kondisi_aset', 0);
        $this->assertSame([], Storage::disk('local')->allFiles());
        $this->assertDatabaseHas('risiko', ['id' => $risk->id]);
    }

    public function test_wrong_document_category_and_invalid_file_are_rejected(): void
    {
        $fixture = $this->createRiskFixture();
        Sanctum::actingAs($fixture['staff']);

        $this->postJson(
            '/api/v1/asesmen/'.$fixture['assessment']->id.'/risiko',
            $this->riskPayload($fixture)
        )->assertCreated();

        $risk = Risiko::query()->firstOrFail();

        $this->postJson(
            '/api/v1/risiko/'.$risk->id.'/bukti-kondisi-aset',
            [
                'jenis' => 'BUKTI_PENILAIAN',
                'bukti' => [
                    [
                        'file' => UploadedFile::fake()->image('bukti.jpg'),
                        'keterangan' => 'Bukti salah kategori.',
                    ],
                ],
            ]
        )->assertUnprocessable()
            ->assertJsonValidationErrors('jenis');

        $this->post(
            '/api/v1/risiko/'.$risk->id.'/bukti-kondisi-aset',
            [
                'bukti' => [
                    [
                        'file' => UploadedFile::fake()->create('virus.exe', 20, 'application/octet-stream'),
                        'keterangan' => 'Bukti tidak valid.',
                    ],
                ],
            ],
            ['Accept' => 'application/json']
        )->assertUnprocessable();

        $this->assertDatabaseCount('bukti_kondisi_aset', 0);
    }

    public function test_dummy_seeder_is_idempotent_and_does_not_duplicate_scenarios(): void
    {
        $this->seed(Db8DummySeeder::class);
        $this->seed(Db8DummySeeder::class);

        $this->assertDatabaseHas('unit_organisasi', [
            'kode' => 'DB8-SATKER-A',
        ]);
        $this->assertDatabaseHas('unit_organisasi', [
            'kode' => 'DB8-SUBBIDANG-A',
        ]);
        $this->assertDatabaseHas('aset', [
            'kode_aset' => 'DB8-AST-A',
        ]);
        $this->assertDatabaseHas('aset', [
            'kode_aset' => 'DB8-AST-B',
        ]);
        $this->assertSame(
            2,
            Aset::query()->whereIn(
                'kode_aset',
                ['DB8-AST-A', 'DB8-AST-B']
            )->count()
        );
    }

    private function createRiskFixture(): array
    {
        $unit = $this->createUnit('SUBBIDANG');
        $staff = $this->createStaff($unit);
        $asset = $this->createAsset($unit);
        $this->seed(MetodeRisikoSeeder::class);
        $method = VersiMetodeRisiko::query()
            ->where('kode_versi', 'SIMRIS-MR-001')
            ->firstOrFail();
        $series = SeriAsesmen::create([
            'kode' => fake()->unique()->bothify('SER-DB8-####'),
            'nama' => 'Seri DB-8',
        ]);
        $period = PeriodePenilaian::create([
            'unit_id' => $unit->id,
            'dibuat_oleh' => $staff->id,
            'nama_periode' => 'Periode DB-8',
            'tanggal_mulai' => today()->subMonth(),
            'tanggal_selesai' => today()->addMonth(),
            'status' => 'AKTIF',
            'dibuat_pada' => now(),
            'diperbarui_pada' => now(),
        ]);
        $assessment = $this->createAssessment(
            $unit,
            $method,
            $series,
            $period,
            1
        );

        $jenisAncaman = JenisAncaman::create([
            'kode' => fake()->unique()->bothify('JA-####'),
            'nama' => 'Jenis Ancaman',
        ]);
        $ancaman = Ancaman::create([
            'jenis_ancaman_id' => $jenisAncaman->id,
            'kode' => fake()->unique()->bothify('ANC-####'),
            'nama' => 'Ancaman Pengujian',
            'deskripsi' => 'Ancaman dummy DB-8.',
        ]);
        $jenisKerentanan = JenisKerentanan::create([
            'kode' => fake()->unique()->bothify('JK-####'),
            'nama' => 'Jenis Kerentanan',
        ]);
        $kerentanan = Kerentanan::create([
            'jenis_kerentanan_id' => $jenisKerentanan->id,
            'kode' => fake()->unique()->bothify('KER-####'),
            'nama' => 'Kerentanan Pengujian',
            'deskripsi' => 'Kerentanan dummy DB-8.',
        ]);
        $source = SumberAncaman::firstOrCreate(
            ['kode' => 'S'],
            ['nama' => 'Sengaja']
        );

        return compact(
            'unit',
            'staff',
            'asset',
            'method',
            'series',
            'period',
            'assessment',
            'ancaman',
            'kerentanan',
            'source'
        );
    }

    private function createAssessment(
        UnitOrganisasi $unit,
        VersiMetodeRisiko $method,
        SeriAsesmen $series,
        PeriodePenilaian $period,
        int $version,
    ): AsesmenRisiko {
        return AsesmenRisiko::create([
            'seri_asesmen_id' => $series->id,
            'periode_id' => $period->id,
            'unit_id' => $unit->id,
            'versi_metode_id' => $method->id,
            'dibuat_oleh' => $period->dibuat_oleh,
            'tujuan' => 'Pengujian identifikasi risiko.',
            'ruang_lingkup' => 'Subbidang pengujian.',
            'status' => 'DRAFT',
            'nomor_versi' => $version,
            'dibuat_pada' => now(),
        ]);
    }

    private function riskPayload(array $fixture): array
    {
        $pegawai = $fixture['staff']->pegawai;

        return [
            'aset_idx' => $fixture['asset']->idx,
            'ancaman_id' => $fixture['ancaman']->id,
            'sumber_ancaman_id' => $fixture['source']->id,
            'kerentanan_id' => $fixture['kerentanan']->id,
            'pemilik_risiko_id' => $pegawai->id,
            'kode' => 'RISK-001',
            'skenario' => 'Laptop mengalami gangguan operasional.',
            'uraian_kerentanan' => 'Kontrol aset belum memadai.',
            'uraian_dampak' => 'Operasional subbidang terganggu.',
            'arah_dampak' => true,
        ];
    }

    private function createStaff(UnitOrganisasi $unit): User
    {
        $pegawai = $this->createPegawai();
        $user = $this->createUser($pegawai);
        $role = Role::where('kode', 'STAFF')->firstOrFail();

        PenempatanPegawai::create([
            'pegawai_id' => $pegawai->id,
            'unit_id' => $unit->id,
            'mulai' => today()->subMonth(),
            'selesai' => null,
        ]);

        UserRoleScope::create([
            'user_id' => $user->id,
            'role_id' => $role->id,
            'unit_id' => $unit->id,
            'mulai' => now()->subDay(),
            'selesai' => null,
        ]);

        return $user;
    }

    private function createUser(?Pegawai $pegawai = null): User
    {
        return User::create([
            'pegawai_id' => $pegawai?->id,
            'username' => fake()->unique()->userName(),
            'email' => fake()->unique()->safeEmail(),
            'firebase_uid' => fake()->unique()->uuid(),
            'aktif' => true,
        ]);
    }

    private function createPegawai(): Pegawai
    {
        return Pegawai::factory()->create();
    }

    private function createUnit(string $jenis): UnitOrganisasi
    {
        return UnitOrganisasi::factory()->create([
            'jenis' => $jenis,
        ]);
    }

    private function createAsset(UnitOrganisasi $unit): Aset
    {
        $source = SumberAset::firstOrCreate(
            ['kode' => 'DB8-SRC'],
            ['nama' => 'Sumber DB-8']
        );
        $category = KategoriAset::firstOrCreate(
            ['kode' => 'DB8-KAT'],
            ['nama' => 'Kategori DB-8', 'parent_id' => null]
        );
        $classification = KlasifikasiInformasi::firstOrCreate(
            ['kode' => 'DB8-KLAS'],
            ['nama' => 'Klasifikasi DB-8', 'deskripsi' => 'Dummy DB-8']
        );

        return Aset::create([
            'sumber_id' => $source->id,
            'unit_pemilik_id' => $unit->id,
            'kategori_id' => $category->id,
            'klasifikasi_informasi_id' => $classification->id,
            'kode_aset' => fake()->unique()->bothify('AST-DB8-####'),
            'nama' => 'Aset Dummy DB-8',
            'deskripsi' => 'Aset pengujian.',
            'merk' => 'Dummy',
            'nomor_seri' => fake()->unique()->numerify('DB8-####'),
            'jumlah' => 1,
            'kondisi' => 'BAIK',
            'lokasi' => 'Ruang Dummy',
            'tanggal_pengadaan' => today()->subYear(),
            'status' => 'AKTIF',
        ]);
    }
}
