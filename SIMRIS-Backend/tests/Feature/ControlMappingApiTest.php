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
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ControlMappingApiTest extends TestCase
{
    use RefreshDatabase;

    public function test_soa_contains_only_risk_mapped_controls_and_effective_sop_versions(): void
    {
        $fixture = $this->createFixture();
        $kabid = $this->createKabid($fixture['bidang']);
        $control = $this->createControl($fixture['bidang'], $kabid, 'CTRL-01');
        $earlierControl = $this->createControl(
            $fixture['bidang'],
            $kabid,
            'CTRL-00'
        );
        $unmappedControl = $this->createControl($fixture['bidang'], $kabid, 'CTRL-02');
        $sop = $this->createSop($fixture['bidang'], 'SOP-01');
        $effectiveVersion = $this->createSopVersion($sop, $kabid, today());
        $futureVersion = $this->createSopVersion(
            $sop,
            $kabid,
            today()->addDay(),
            '2.0'
        );

        Sanctum::actingAs($fixture['staff']);

        $this->postJson('/api/v1/risiko/'.$fixture['risk']->id.'/kontrol', [
            'kontrol_id' => $control->id,
            'uraian_penerapan' => 'Kontrol diterapkan pada risiko ini.',
        ])->assertCreated();
        $this->postJson('/api/v1/risiko/'.$fixture['risk']->id.'/kontrol', [
            'kontrol_id' => $earlierControl->id,
            'uraian_penerapan' => 'Kontrol tambahan pada risiko ini.',
        ])->assertCreated();
        $this->postJson('/api/v1/risiko/'.$fixture['risk']->id.'/kontrol', [
            'kontrol_id' => $control->id,
            'uraian_penerapan' => 'Pemetaan duplikat.',
        ])->assertConflict();

        // STAFF ditolak memetakan SOP ke kontrol (403)
        $this->postJson('/api/v1/sop-versi/'.$effectiveVersion->id.'/kontrol', [
            'kontrol_id' => $control->id,
        ])->assertForbidden();

        // KABID memetakan SOP ke kontrol
        Sanctum::actingAs($kabid);

        $this->postJson('/api/v1/sop-versi/'.$effectiveVersion->id.'/kontrol', [
            'kontrol_id' => $control->id,
        ])->assertCreated();
        $this->postJson('/api/v1/sop-versi/'.$effectiveVersion->id.'/kontrol', [
            'kontrol_id' => $control->id,
        ])->assertConflict();

        DB::table('sop_kontrol')->insert([
            'sop_versi_id' => $futureVersion->id,
            'kontrol_id' => $control->id,
        ]);

        Sanctum::actingAs($fixture['staff']);

        $response = $this->getJson('/api/v1/risiko/'.$fixture['risk']->id.'/soa')
            ->assertOk()
            ->assertJsonPath('data.risiko_id', $fixture['risk']->id)
            ->assertJsonFragment([
                'kode' => 'CTRL-01',
                'sop_kode' => 'SOP-01',
                'nomor_versi' => '1.0',
            ])
            ->assertJsonMissing([
                'kode' => 'CTRL-02',
            ])
            ->assertJsonMissing([
                'nomor_versi' => '2.0',
            ]);

        $controlRows = $response->json('data.kontrol');
        $this->assertSame(
            ['CTRL-00', 'CTRL-01'],
            array_column($controlRows, 'kode')
        );
        $this->assertSame([
            'id',
            'kode',
            'nama',
            'deskripsi',
            'uraian_penerapan',
            'sop_kode',
            'sop_judul',
            'nomor_versi',
        ], array_keys($controlRows[0]));

        Sanctum::actingAs($kabid);

        $this->postJson('/api/v1/sop-versi/'.$futureVersion->id.'/kontrol', [
            'kontrol_id' => $control->id,
        ])->assertConflict()
            ->assertJsonFragment([
                'message' => 'SOP harus aktif dan sudah berlaku.',
            ]);

        $this->assertDatabaseCount('sop_kontrol', 2);
    }

    public function test_mapping_and_soa_are_forbidden_outside_unit_scope(): void
    {
        $fixture = $this->createFixture();
        $otherUnit = $this->createUnit('SUBBIDANG-LAIN');
        $foreignControl = $this->createControl($otherUnit, $fixture['staff'], 'CTRL-X');
        $outsideStaff = $this->createStaff($otherUnit);

        Sanctum::actingAs($fixture['staff']);

        $this->postJson('/api/v1/risiko/'.$fixture['risk']->id.'/kontrol', [
            'kontrol_id' => $foreignControl->id,
            'uraian_penerapan' => 'Kontrol lintas unit.',
        ])->assertConflict()
            ->assertJsonFragment([
                'message' => 'Kontrol harus milik unit asesmen yang sama.',
            ]);

        Sanctum::actingAs($outsideStaff);

        $this->getJson('/api/v1/risiko/'.$fixture['risk']->id.'/soa')
            ->assertConflict()
            ->assertJsonFragment([
                'message' => 'Anda tidak memiliki akses ke SOA risiko ini.',
            ])
            ->assertJsonMissing(['kode' => 'CTRL-X']);

        $this->assertDatabaseCount('risiko_kontrol', 0);
    }

    public function test_mapping_rejects_inactive_sop_and_invalid_control_id(): void
    {
        $fixture = $this->createFixture();
        $kabid = $this->createKabid($fixture['bidang']);
        $inactiveSop = $this->createSop(
            $fixture['bidang'],
            'SOP-INACTIVE',
            false
        );
        $version = $this->createSopVersion($inactiveSop, $kabid, today());

        Sanctum::actingAs($kabid);

        $this->postJson('/api/v1/sop-versi/'.$version->id.'/kontrol', [
            'kontrol_id' => 999999,
        ])->assertUnprocessable()
            ->assertJsonValidationErrors('kontrol_id');

        $control = $this->createControl($fixture['bidang'], $kabid, 'CTRL-03');
        $this->postJson('/api/v1/sop-versi/'.$version->id.'/kontrol', [
            'kontrol_id' => $control->id,
        ])->assertConflict()
            ->assertJsonFragment([
                'message' => 'SOP harus aktif dan sudah berlaku.',
            ]);

        $this->assertDatabaseCount('sop_kontrol', 0);
    }

    public function test_database_primary_key_rejects_duplicate_risk_control_mappings(): void
    {
        $fixture = $this->createFixture();
        $control = $this->createControl(
            $fixture['unit'],
            $fixture['staff'],
            'CTRL-DUP-RISK'
        );
        $mapping = [
            'risiko_id' => $fixture['risk']->id,
            'kontrol_id' => $control->id,
            'kode_snapshot' => $control->kode,
            'nama_snapshot' => $control->nama,
            'deskripsi_snapshot' => $control->deskripsi,
            'uraian_penerapan' => 'Pemetaan untuk uji constraint database.',
        ];

        DB::table('risiko_kontrol')->insert($mapping);

        try {
            DB::table('risiko_kontrol')->insert($mapping);
            $this->fail('Duplicate risk-control mapping must be rejected by the database.');
        } catch (QueryException $exception) {
            $this->assertDatabaseConstraintError($exception, 1062);
            $this->assertDatabaseCount('risiko_kontrol', 1);
        }
    }

    public function test_database_primary_key_rejects_duplicate_sop_control_mappings(): void
    {
        $fixture = $this->createFixture();
        $control = $this->createControl(
            $fixture['unit'],
            $fixture['staff'],
            'CTRL-DUP-SOP'
        );
        $sop = $this->createSop($fixture['unit'], 'SOP-DUP');
        $version = $this->createSopVersion($sop, $fixture['staff'], today());
        $mapping = [
            'sop_versi_id' => $version->id,
            'kontrol_id' => $control->id,
        ];

        DB::table('sop_kontrol')->insert($mapping);

        try {
            DB::table('sop_kontrol')->insert($mapping);
            $this->fail('Duplicate SOP-control mapping must be rejected by the database.');
        } catch (QueryException $exception) {
            $this->assertDatabaseConstraintError($exception, 1062);
            $this->assertDatabaseCount('sop_kontrol', 1);
        }
    }

    public function test_database_foreign_keys_reject_missing_control_for_both_mappings(): void
    {
        $fixture = $this->createFixture();
        $sop = $this->createSop($fixture['unit'], 'SOP-MISSING-CONTROL');
        $version = $this->createSopVersion($sop, $fixture['staff'], today());

        try {
            DB::table('risiko_kontrol')->insert([
                'risiko_id' => $fixture['risk']->id,
                'kontrol_id' => PHP_INT_MAX,
                'kode_snapshot' => 'MISSING',
                'nama_snapshot' => 'Kontrol tidak ada',
                'deskripsi_snapshot' => 'Uji foreign key.',
                'uraian_penerapan' => 'Uji foreign key.',
            ]);
            $this->fail('Risk-control mapping must reject a missing control.');
        } catch (QueryException $exception) {
            $this->assertDatabaseConstraintError($exception, 1452);
            $this->assertDatabaseCount('risiko_kontrol', 0);
        }

        try {
            DB::table('sop_kontrol')->insert([
                'sop_versi_id' => $version->id,
                'kontrol_id' => PHP_INT_MAX,
            ]);
            $this->fail('SOP-control mapping must reject a missing control.');
        } catch (QueryException $exception) {
            $this->assertDatabaseConstraintError($exception, 1452);
            $this->assertDatabaseCount('sop_kontrol', 0);
        }
    }

    private function assertDatabaseConstraintError(
        QueryException $exception,
        int $mysqlErrorCode
    ): void {
        $this->assertSame('23000', $exception->errorInfo[0] ?? null);
        $expectedDriverCode = DB::getDriverName() === 'mysql'
            ? $mysqlErrorCode
            : 19;

        $this->assertSame(
            $expectedDriverCode,
            (int) ($exception->errorInfo[1] ?? 0)
        );
    }

    /**
     * @return array{
     *     unit: UnitOrganisasi,
     *     staff: User,
     *     risk: Risiko
     * }
     */
    private function createFixture(): array
    {
        $bidang = UnitOrganisasi::create([
            'parent_id' => null,
            'kode' => fake()->unique()->bothify('BID-####'),
            'nama' => 'Bidang Pengujian',
            'jenis' => 'BIDANG',
            'aktif' => true,
        ]);

        $unit = UnitOrganisasi::create([
            'parent_id' => $bidang->id,
            'kode' => fake()->unique()->bothify('SUB-####'),
            'nama' => 'Subbidang Pengujian',
            'jenis' => 'SUBBIDANG',
            'aktif' => true,
        ]);
        $staff = $this->createStaff($unit);
        $method = VersiMetodeRisiko::create([
            'kode_versi' => 'METODE-UJI',
            'nama' => 'Metode Pengujian',
            'deskripsi' => 'Metode untuk pengujian.',
            'dibekukan' => true,
            'dibekukan_pada' => now(),
        ]);
        $series = SeriAsesmen::create([
            'kode' => 'SERI-UJI',
            'nama' => 'Seri Pengujian',
        ]);
        $period = PeriodePenilaian::create([
            'unit_id' => $unit->id,
            'dibuat_oleh' => $staff->id,
            'nama_periode' => 'Periode Pengujian',
            'tanggal_mulai' => today()->subMonth(),
            'tanggal_selesai' => today()->addMonth(),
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
            'tujuan' => 'Pengujian pemetaan.',
            'ruang_lingkup' => 'Unit pengujian.',
            'status' => 'DRAFT',
            'nomor_versi' => 1,
            'dibuat_pada' => now(),
            'dibekukan_pada' => null,
        ]);
        $threatType = JenisAncaman::create([
            'kode' => 'JAT-UJI',
            'nama' => 'Jenis Ancaman',
            'deskripsi' => null,
        ]);
        $threat = Ancaman::create([
            'jenis_ancaman_id' => $threatType->id,
            'kode' => 'ANC-UJI',
            'nama' => 'Ancaman Pengujian',
            'deskripsi' => 'Ancaman untuk pengujian.',
        ]);
        $vulnerabilityType = JenisKerentanan::create([
            'kode' => 'JK-UJI',
            'nama' => 'Jenis Kerentanan',
            'deskripsi' => null,
        ]);
        $vulnerability = Kerentanan::create([
            'jenis_kerentanan_id' => $vulnerabilityType->id,
            'kode' => 'KER-UJI',
            'nama' => 'Kerentanan Pengujian',
            'deskripsi' => 'Kerentanan untuk pengujian.',
        ]);
        $source = SumberAncaman::create([
            'kode' => 'S',
            'nama' => 'Sumber Pengujian',
            'deskripsi' => null,
        ]);
        $risk = Risiko::create([
            'asesmen_id' => $assessment->id,
            'ancaman_id' => $threat->id,
            'sumber_ancaman_id' => $source->id,
            'kerentanan_id' => $vulnerability->id,
            'pemilik_risiko_id' => $staff->pegawai_id,
            'dibuat_oleh' => $staff->id,
            'kode' => 'RISIKO-UJI',
            'skenario' => 'Skenario pengujian.',
            'uraian_kerentanan' => 'Kerentanan pengujian.',
            'uraian_dampak' => 'Dampak pengujian.',
            'arah_dampak' => true,
            'dibuat_pada' => now(),
        ]);

        return compact('bidang', 'unit', 'staff', 'risk');
    }

    private function createKabid(UnitOrganisasi $bidang): User
    {
        $role = Role::firstOrCreate(
            ['kode' => 'KABID'],
            ['nama' => 'Kepala Bidang']
        );
        $pegawai = Pegawai::create([
            'nip' => fake()->unique()->numerify('197#########'),
            'nama' => 'Kabid Pengujian',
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
        PenempatanPegawai::create([
            'pegawai_id' => $pegawai->id,
            'unit_id' => $bidang->id,
            'mulai' => today()->subMonth(),
            'selesai' => null,
        ]);
        UserRoleScope::create([
            'user_id' => $user->id,
            'role_id' => $role->id,
            'unit_id' => $bidang->id,
            'mulai' => now()->subDay(),
            'selesai' => null,
        ]);

        return $user;
    }

    private function createUnit(string $code): UnitOrganisasi
    {
        return UnitOrganisasi::create([
            'parent_id' => null,
            'kode' => $code.'-'.fake()->unique()->numerify('####'),
            'nama' => 'Unit '.$code,
            'jenis' => 'SUBBIDANG',
            'aktif' => true,
        ]);
    }

    private function createStaff(UnitOrganisasi $unit): User
    {
        $role = Role::firstOrCreate(
            ['kode' => 'STAFF'],
            ['nama' => 'Staff']
        );
        $pegawai = Pegawai::create([
            'nip' => fake()->unique()->numerify('198#########'),
            'nama' => 'Staff Pengujian',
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

    private function createControl(
        UnitOrganisasi $unit,
        User $creator,
        string $code
    ): KontrolKeamanan {
        $standard = StandarKontrol::create([
            'kode' => 'STANDARD-'.$code,
            'nama' => 'Standar Pengujian',
            'versi' => '1.0',
            'referensi' => 'Referensi pengujian.',
        ]);

        return KontrolKeamanan::create([
            'standar_kontrol_id' => $standard->id,
            'unit_pemilik_id' => $unit->id,
            'parent_id' => null,
            'kode' => $code,
            'nama' => 'Kontrol '.$code,
            'jenis' => 'PREVENTIF',
            'deskripsi' => 'Kontrol untuk pengujian.',
            'aktif' => true,
            'dibuat_oleh' => $creator->id,
            'dibuat_pada' => now(),
            'diperbarui_pada' => now(),
        ]);
    }

    private function createSop(
        UnitOrganisasi $unit,
        string $code,
        bool $active = true
    ): Sop {
        return Sop::create([
            'unit_pemilik_id' => $unit->id,
            'kode' => $code,
            'judul' => 'SOP '.$code,
            'deskripsi' => 'SOP untuk pengujian.',
            'aktif' => $active,
        ]);
    }

    private function createSopVersion(
        Sop $sop,
        User $creator,
        Carbon $effectiveDate,
        string $version = '1.0'
    ): SopVersi {
        $document = Dokumen::create([
            'unit_pemilik_id' => $sop->unit_pemilik_id,
            'dibuat_oleh' => $creator->id,
            'kode' => 'DOC-'.fake()->unique()->numerify('####'),
            'judul' => 'Dokumen '.$sop->kode,
            'jenis' => 'DOKUMEN_UJI',
            'nama_file_asli' => 'sop.pdf',
            'storage_key' => 'dokumen/'.$sop->unit_pemilik_id.'/'.fake()->unique()->lexify('file-????').'.pdf',
            'ekstensi' => 'pdf',
            'mime_type' => 'application/pdf',
            'ukuran_byte' => 100,
            'checksum_sha256' => hash('sha256', fake()->unique()->uuid()),
            'status_pemeriksaan' => 'MENUNGGU_PEMERIKSAAN',
            'dibuat_pada' => now(),
        ]);

        return SopVersi::create([
            'sop_id' => $sop->id,
            'dokumen_id' => $document->id,
            'dibuat_oleh' => $creator->id,
            'nomor_versi' => $version,
            'tanggal_berlaku' => $effectiveDate,
            'status' => 'UJI',
            'dibuat_pada' => now(),
        ]);
    }
}
