<?php

namespace Tests\Feature;

use App\Models\AsesmenRisiko;
use App\Models\Pegawai;
use App\Models\PenempatanPegawai;
use App\Models\PeriodePenilaian;
use App\Models\Role;
use App\Models\SeriAsesmen;
use App\Models\UnitOrganisasi;
use App\Models\User;
use App\Models\UserRoleScope;
use App\Models\VersiMetodeRisiko;
use Database\Seeders\MetodeRisikoSeeder;
use Database\Seeders\RoleSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class AsesmenExportApiTest extends TestCase
{
    use RefreshDatabase;

    public function test_export_pdf_and_xlsx_return_200_with_valid_headers(): void
    {
        $this->seed([RoleSeeder::class, MetodeRisikoSeeder::class]);

        $unit = UnitOrganisasi::create([
            'kode' => 'SATKER-EXP',
            'nama' => 'Satker Export Test',
            'jenis' => 'SATKER',
            'aktif' => true,
        ]);

        $pegawai = Pegawai::create([
            'nip' => '199001012020011001',
            'nama' => 'Pegawai Export',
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
            'username' => 'staff.export',
            'email' => 'staff.export@example.test',
            'firebase_uid' => 'uid-staff-export',
            'aktif' => true,
        ]);

        $role = Role::where('kode', 'STAFF')->firstOrFail();
        UserRoleScope::create([
            'user_id' => $user->id,
            'role_id' => $role->id,
            'unit_id' => $unit->id,
            'mulai' => now()->subDay(),
            'selesai' => null,
        ]);

        $periode = PeriodePenilaian::create([
            'unit_id' => $unit->id,
            'nama_periode' => 'Periode 2026',
            'tanggal_mulai' => '2026-01-01',
            'tanggal_selesai' => '2026-12-31',
            'status' => 'AKTIF',
            'dibuat_oleh' => $user->id,
            'dibuat_pada' => now(),
            'diperbarui_pada' => now(),
        ]);

        $seri = SeriAsesmen::create([
            'kode' => 'ASS-EXP-001',
            'nama' => 'Asesmen Export Test',
        ]);

        $versi = VersiMetodeRisiko::firstOrFail();

        $asesmen = AsesmenRisiko::create([
            'seri_asesmen_id' => $seri->id,
            'periode_id' => $periode->id,
            'unit_id' => $unit->id,
            'versi_metode_id' => $versi->id,
            'nomor_versi' => 1,
            'tujuan' => 'Pengujian export PDF & XLSX',
            'ruang_lingkup' => 'Ruang lingkup export',
            'status' => 'DRAFT',
            'dibuat_oleh' => $user->id,
            'dibuat_pada' => now(),
            'diperbarui_pada' => now(),
        ]);

        Sanctum::actingAs($user);

        $pdfResponse = $this->get("/api/v1/asesmen/{$asesmen->id}/export/pdf");
        $pdfResponse->assertOk();
        $this->assertSame('application/pdf', $pdfResponse->headers->get('Content-Type'));
        $this->assertStringContainsString('attachment; filename=', (string) $pdfResponse->headers->get('Content-Disposition'));

        $xlsxResponse = $this->get("/api/v1/asesmen/{$asesmen->id}/export/xlsx");
        $xlsxResponse->assertOk();
        $this->assertSame(
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            $xlsxResponse->headers->get('Content-Type')
        );
        $this->assertStringContainsString('attachment; filename=', (string) $xlsxResponse->headers->get('Content-Disposition'));
    }
}
