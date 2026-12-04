<?php

namespace Tests\Feature;

use App\Models\Dokumen;
use App\Models\LogAudit;
use App\Models\Pegawai;
use App\Models\PenempatanPegawai;
use App\Models\PengajuanPemindahan;
use App\Models\Role;
use App\Models\UnitOrganisasi;
use App\Models\User;
use App\Models\UserRoleScope;
use App\Services\AuditService;
use App\Services\PengajuanPemindahanActivationService;
use App\Services\PengajuanPemindahanService;
use App\Services\RoleScopeService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use LogicException;
use Mockery;
use PHPUnit\Framework\Attributes\DataProvider;
use RuntimeException;
use Tests\TestCase;

class PengajuanPemindahanActivationServiceTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        $this->travelTo('2026-11-26 09:00:00');

        foreach (['ADMIN_SATKER', 'KASATKER', 'KABID', 'KASUB', 'STAFF'] as $code) {
            Role::create([
                'kode' => $code,
                'nama' => $code,
            ]);
        }
    }

    public static function approvedRoles(): array
    {
        return [
            'STAFF' => ['STAFF', 'SUBBIDANG'],
            'KASUB' => ['KASUB', 'SUBBIDANG'],
            'KABID' => ['KABID', 'BIDANG'],
            'KASATKER' => ['KASATKER', 'SATKER'],
        ];
    }

    public function test_future_approved_transfer_keeps_old_placement_and_scope_active_until_effective_date(): void
    {
        $fixture = $this->createApprovedTransfer(
            'STAFF',
            today()->addDay()->toDateString()
        );

        $activatedCount = app(PengajuanPemindahanActivationService::class)
            ->activateDue();

        $activeScope = app(RoleScopeService::class)
            ->getActiveScope($fixture['pegawai_user']);
        $activeUnitId = app(RoleScopeService::class)
            ->getEffectiveUnitId($fixture['pegawai_user']);

        $this->assertSame(0, $activatedCount);
        $this->assertSame('STAFF', $activeScope?->role?->kode);
        $this->assertSame($fixture['unit_asal']->id, $activeUnitId);
        $this->assertNull($fixture['submission']->fresh()->diaktifkan_pada);
        $this->assertSame(
            'pegawai:'.$fixture['pegawai']->id,
            $fixture['submission']->fresh()->aktif_key
        );
        $this->assertDatabaseHas('penempatan_pegawai', [
            'id' => $fixture['placement_asal']->id,
            'selesai' => today()->startOfDay()->toDateTimeString(),
        ]);
        $this->assertDatabaseHas('penempatan_pegawai', [
            'pegawai_id' => $fixture['pegawai']->id,
            'unit_id' => $fixture['unit_tujuan']->id,
            'mulai' => today()->addDay()->startOfDay()->toDateTimeString(),
            'selesai' => null,
        ]);
        $this->assertDatabaseHas('user_role_scope', [
            'id' => $fixture['scope_asal']->id,
            'selesai' => today()->addDay()->startOfDay()->toDateTimeString(),
        ]);
    }

    #[DataProvider('approvedRoles')]
    public function test_due_cross_satker_transfer_activates_approved_role_scope_and_temporal_placement(
        string $roleCode,
        string $scopeUnitKind
    ): void {
        $fixture = $this->createApprovedTransfer($roleCode, today()->toDateString());

        $activatedCount = app(PengajuanPemindahanActivationService::class)
            ->activateDue();

        $submission = $fixture['submission']->fresh();
        $targetScope = UserRoleScope::query()
            ->where('user_id', $fixture['pegawai_user']->id)
            ->where('role_id', Role::where('kode', $roleCode)->value('id'))
            ->where('unit_id', $fixture['scope_units'][$scopeUnitKind]->id)
            ->where('mulai', today()->startOfDay()->toDateTimeString())
            ->firstOrFail();
        $activeScope = app(RoleScopeService::class)
            ->getActiveScope($fixture['pegawai_user']);
        $activeUnitId = app(RoleScopeService::class)
            ->getEffectiveUnitId($fixture['pegawai_user']);

        $this->assertNotSame(
            $fixture['unit_asal']->id,
            $fixture['unit_tujuan_root']->id
        );
        $this->assertSame(1, $activatedCount);
        $this->assertSame(PengajuanPemindahan::STATUS_DISETUJUI, $submission->status);
        $this->assertNotNull($submission->diaktifkan_pada);
        $this->assertNull($submission->aktif_key);
        $this->assertSame($roleCode, $activeScope?->role?->kode);
        $this->assertSame($targetScope->id, $activeScope?->id);
        $this->assertSame($fixture['scope_units'][$scopeUnitKind]->id, $activeUnitId);
        $this->assertDatabaseHas('penempatan_pegawai', [
            'id' => $fixture['placement_asal']->id,
            'selesai' => today()->subDay()->startOfDay()->toDateTimeString(),
        ]);
        $this->assertDatabaseHas('penempatan_pegawai', [
            'pegawai_id' => $fixture['pegawai']->id,
            'unit_id' => $fixture['unit_tujuan']->id,
            'mulai' => today()->startOfDay()->toDateTimeString(),
            'selesai' => null,
        ]);
        $this->assertDatabaseHas('user_role_scope', [
            'id' => $fixture['scope_asal']->id,
            'selesai' => today()->startOfDay()->toDateTimeString(),
        ]);
        $this->assertDatabaseHas('log_audit', [
            'aksi' => 'AKTIFKAN_PENGAJUAN_PEMINDAHAN',
            'entitas' => 'pengajuan_pemindahan',
            'entitas_id' => $submission->id,
        ]);
    }

    public function test_rejected_cancelled_and_pending_transfers_are_not_activated(): void
    {
        $fixtures = [
            $this->createPendingTransfer(today()->toDateString()),
            $this->createPendingTransfer(today()->toDateString()),
            $this->createPendingTransfer(today()->toDateString()),
        ];
        $fixtures[0]['submission']->update([
            'status' => PengajuanPemindahan::STATUS_DITOLAK,
            'aktif_key' => null,
        ]);
        $fixtures[1]['submission']->update([
            'status' => PengajuanPemindahan::STATUS_DIBATALKAN,
            'aktif_key' => null,
        ]);

        $activatedCount = app(PengajuanPemindahanActivationService::class)
            ->activateDue();

        $this->assertSame(0, $activatedCount);

        foreach ($fixtures as $fixture) {
            $this->assertNull($fixture['submission']->fresh()->diaktifkan_pada);
            $this->assertDatabaseMissing('penempatan_pegawai', [
                'pegawai_id' => $fixture['pegawai']->id,
                'unit_id' => $fixture['unit_tujuan']->id,
            ]);
        }

        $this->assertSame(
            0,
            LogAudit::query()
                ->where('aksi', 'AKTIFKAN_PENGAJUAN_PEMINDAHAN')
                ->count()
        );
    }

    public function test_due_transfer_activation_is_idempotent_and_command_can_run_manually(): void
    {
        $fixture = $this->createApprovedTransfer('STAFF', today()->toDateString());
        $placementsBefore = PenempatanPegawai::query()
            ->where('pegawai_id', $fixture['pegawai']->id)
            ->count();
        $scopesBefore = UserRoleScope::query()
            ->where('user_id', $fixture['pegawai_user']->id)
            ->count();

        $exitCode = Artisan::call('pemindahan:activate-due');
        $firstActivationTime = $fixture['submission']->fresh()->diaktifkan_pada;
        $secondActivationCount = app(PengajuanPemindahanActivationService::class)
            ->activateDue();

        $this->assertSame(0, $exitCode);
        $this->assertSame(0, $secondActivationCount);
        $this->assertSame(
            $placementsBefore,
            PenempatanPegawai::query()
                ->where('pegawai_id', $fixture['pegawai']->id)
                ->count()
        );
        $this->assertSame(
            $scopesBefore,
            UserRoleScope::query()
                ->where('user_id', $fixture['pegawai_user']->id)
                ->count()
        );
        $this->assertSame(
            1,
            LogAudit::query()
                ->where('aksi', 'AKTIFKAN_PENGAJUAN_PEMINDAHAN')
                ->where('entitas_id', $fixture['submission']->id)
                ->count()
        );
        $this->assertSame(
            $firstActivationTime->toISOString(),
            $fixture['submission']->fresh()->diaktifkan_pada->toISOString()
        );
    }

    public function test_activation_and_active_key_release_roll_back_when_audit_fails(): void
    {
        $fixture = $this->createApprovedTransfer('STAFF', today()->toDateString());
        $auditService = Mockery::mock(AuditService::class);
        $auditService
            ->shouldReceive('record')
            ->once()
            ->andThrow(new RuntimeException('Audit tidak tersedia.'));
        $this->app->instance(AuditService::class, $auditService);

        try {
            app(PengajuanPemindahanActivationService::class)->activateDue();

            $this->fail('Aktivasi harus gagal saat audit tidak dapat disimpan.');
        } catch (RuntimeException $exception) {
            $this->assertSame('Audit tidak tersedia.', $exception->getMessage());
        }

        $submission = $fixture['submission']->fresh();

        $this->assertSame(PengajuanPemindahan::STATUS_DISETUJUI, $submission->status);
        $this->assertNull($submission->diaktifkan_pada);
        $this->assertSame('pegawai:'.$fixture['pegawai']->id, $submission->aktif_key);
        $this->assertDatabaseMissing('log_audit', [
            'aksi' => 'AKTIFKAN_PENGAJUAN_PEMINDAHAN',
            'entitas_id' => $submission->id,
        ]);
    }

    public function test_activation_rejects_inconsistent_temporal_placement_without_marking_transfer(): void
    {
        $fixture = $this->createApprovedTransfer('STAFF', today()->toDateString());
        PenempatanPegawai::query()
            ->where('pegawai_id', $fixture['pegawai']->id)
            ->where('unit_id', $fixture['unit_tujuan']->id)
            ->update(['mulai' => today()->addDay()->toDateString()]);

        $this->expectException(LogicException::class);
        $this->expectExceptionMessage(
            'Placement tujuan pemindahan tidak konsisten dengan tanggal efektif yang disetujui.'
        );

        try {
            app(PengajuanPemindahanActivationService::class)->activateDue();
        } finally {
            $this->assertNull($fixture['submission']->fresh()->diaktifkan_pada);
            $this->assertSame(
                'pegawai:'.$fixture['pegawai']->id,
                $fixture['submission']->fresh()->aktif_key
            );
        }
    }

    public function test_approval_is_rolled_back_when_pegawai_has_no_active_scope(): void
    {
        $fixture = $this->createPendingTransfer(today()->addDay()->toDateString());
        UserRoleScope::query()
            ->where('user_id', $fixture['pegawai_user']->id)
            ->delete();

        try {
            app(PengajuanPemindahanService::class)->approve(
                $fixture['submission'],
                $fixture['admin_tujuan'],
                'STAFF',
                $fixture['scope_units']['SUBBIDANG']->id
            );

            $this->fail('Persetujuan tanpa scope aktif harus ditolak.');
        } catch (LogicException $exception) {
            $this->assertSame(
                'User wajib memiliki role aktif untuk menjadwalkan role scope transfer.',
                $exception->getMessage()
            );
        }

        $this->assertSame(
            PengajuanPemindahan::STATUS_MENUNGGU,
            $fixture['submission']->fresh()->status
        );
        $this->assertDatabaseHas('penempatan_pegawai', [
            'id' => $fixture['placement_asal']->id,
            'selesai' => null,
        ]);
        $this->assertDatabaseMissing('penempatan_pegawai', [
            'pegawai_id' => $fixture['pegawai']->id,
            'unit_id' => $fixture['unit_tujuan']->id,
        ]);
        $this->assertDatabaseCount('user_role_scope', 1);
    }

    private function createApprovedTransfer(
        string $roleCode,
        string $effectiveDate
    ): array {
        $fixture = $this->createPendingTransfer($effectiveDate);
        $scopeUnitKind = [
            'STAFF' => 'SUBBIDANG',
            'KASUB' => 'SUBBIDANG',
            'KABID' => 'BIDANG',
            'KASATKER' => 'SATKER',
        ][$roleCode];

        $fixture['submission'] = app(PengajuanPemindahanService::class)->approve(
            $fixture['submission'],
            $fixture['admin_tujuan'],
            $roleCode,
            $fixture['scope_units'][$scopeUnitKind]->id
        );

        return $fixture;
    }

    private function createPendingTransfer(string $effectiveDate): array
    {
        $unitAsal = $this->createUnit('SATKER', 'SATKER-ASAL');
        $unitTujuanRoot = $this->createUnit('SATKER', 'SATKER-TUJUAN');
        $unitBidang = $this->createUnit('BIDANG', 'BIDANG-TUJUAN', $unitTujuanRoot->id);
        $unitSubbidang = $this->createUnit('SUBBIDANG', 'SUBBIDANG-TUJUAN', $unitBidang->id);
        $scopeUnits = [
            'SATKER' => $unitTujuanRoot,
            'BIDANG' => $unitBidang,
            'SUBBIDANG' => $unitSubbidang,
        ];

        $pegawai = Pegawai::create([
            'nip' => fake()->unique()->numerify('198#########'),
            'nama' => 'Pegawai Pengujian',
            'email_kontak' => null,
            'jenis_kepegawaian' => 'PNS',
            'aktif' => true,
        ]);
        $placementAsal = PenempatanPegawai::create([
            'pegawai_id' => $pegawai->id,
            'unit_id' => $unitAsal->id,
            'mulai' => '2025-01-01',
            'selesai' => null,
        ]);
        $pegawaiUser = $this->createUser($pegawai->id);
        $scopeAsal = $this->createScope(
            $pegawaiUser,
            'STAFF',
            $unitAsal->id,
            '2025-01-01 00:00:00'
        );
        $adminTujuan = $this->createUser();
        $this->createScope(
            $adminTujuan,
            'ADMIN_SATKER',
            $unitTujuanRoot->id,
            '2025-01-01 00:00:00'
        );
        $document = Dokumen::create([
            'unit_pemilik_id' => $unitAsal->id,
            'dibuat_oleh' => $pegawaiUser->id,
            'kode' => 'DOC-'.fake()->unique()->numerify('########'),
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
        $submission = PengajuanPemindahan::create([
            'pegawai_id' => $pegawai->id,
            'unit_asal_id' => $unitAsal->id,
            'unit_tujuan_id' => $unitSubbidang->id,
            'dokumen_id' => $document->id,
            'diajukan_oleh' => $pegawaiUser->id,
            'tanggal_efektif' => $effectiveDate,
            'status' => PengajuanPemindahan::STATUS_MENUNGGU,
            'diajukan_pada' => now(),
            'aktif_key' => 'pegawai:'.$pegawai->id,
        ]);

        return [
            'unit_asal' => $unitAsal,
            'unit_tujuan_root' => $unitTujuanRoot,
            'unit_tujuan' => $unitSubbidang,
            'scope_units' => $scopeUnits,
            'pegawai' => $pegawai,
            'pegawai_user' => $pegawaiUser,
            'admin_tujuan' => $adminTujuan,
            'placement_asal' => $placementAsal,
            'scope_asal' => $scopeAsal,
            'submission' => $submission,
        ];
    }

    private function createUnit(
        string $type,
        string $name,
        ?int $parentId = null
    ): UnitOrganisasi {
        return UnitOrganisasi::create([
            'parent_id' => $parentId,
            'kode' => fake()->unique()->bothify($name.'-####'),
            'nama' => $name,
            'jenis' => $type,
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
        int $unitId,
        string $start
    ): UserRoleScope {
        return UserRoleScope::create([
            'user_id' => $user->id,
            'role_id' => Role::where('kode', $roleCode)->value('id'),
            'unit_id' => $unitId,
            'mulai' => $start,
            'selesai' => null,
        ]);
    }
}
