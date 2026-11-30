<?php

namespace Database\Seeders;

use App\Models\Ancaman;
use App\Models\AsesmenRisiko;
use App\Models\Aset;
use App\Models\JenisAncaman;
use App\Models\JenisKerentanan;
use App\Models\KategoriAset;
use App\Models\Kerentanan;
use App\Models\KlasifikasiInformasi;
use App\Models\MatriksRisiko;
use App\Models\Pegawai;
use App\Models\PenempatanPegawai;
use App\Models\PeriodePenilaian;
use App\Models\Role;
use App\Models\SeriAsesmen;
use App\Models\SumberAncaman;
use App\Models\SumberAset;
use App\Models\UnitOrganisasi;
use App\Models\User;
use App\Models\UserRoleScope;
use App\Models\VersiMetodeRisiko;
use Carbon\Carbon;
use DateTimeInterface;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use RuntimeException;

class Db8DummySeeder extends Seeder
{
    public function run(): void
    {
        DB::transaction(function (): void {
            $this->seedDummyData();
        });

        $this->command?->info(
            'Db8DummySeeder selesai. Data dummy DB-8 berhasil dipastikan tersedia.'
        );
    }

    private function seedDummyData(): void
    {
        $effectiveAt = now();
        $effectiveDate = Carbon::parse($effectiveAt->toDateString());
        $scopeStartsAt = $effectiveAt->copy()->subYear()->toDateTimeString();
        $placementStartsOn = $effectiveDate->copy()->subYear()->toDateString();

        $satker = $this->ensureUnit(
            'DB8-SATKER-A',
            null,
            'Dummy Satker DB-8 A',
            'SATKER'
        );

        $bidang = $this->ensureUnit(
            'DB8-BIDANG-A',
            $satker->id,
            'Dummy Bidang DB-8 A',
            'BIDANG'
        );

        $subbidangA = $this->ensureUnit(
            'DB8-SUBBIDANG-A',
            $bidang->id,
            'Dummy Subbidang DB-8 A',
            'SUBBIDANG'
        );

        $subbidangB = $this->ensureUnit(
            'DB8-SUBBIDANG-B',
            $bidang->id,
            'Dummy Subbidang DB-8 B',
            'SUBBIDANG'
        );

        $roleCodes = [
            'SUPER_ADMIN',
            'ADMIN_SATKER',
            'KASATKER',
            'KABID',
            'KASUB',
            'STAFF',
        ];

        $roleNames = [
            'SUPER_ADMIN' => ['SUPER_ADMIN', 'Super Admin', 'Super Administrator'],
            'ADMIN_SATKER' => ['ADMIN_SATKER', 'Admin Satker'],
            'KASATKER' => ['KASATKER', 'Kepala Satuan Kerja'],
            'KABID' => ['KABID', 'Kepala Bidang'],
            'KASUB' => ['KASUB', 'Kepala Subbidang'],
            'STAFF' => ['STAFF', 'Staff'],
        ];

        $roles = [];

        foreach ($roleCodes as $roleCode) {
            $role = Role::firstOrCreate(
                ['kode' => $roleCode],
                ['nama' => $roleCode]
            );

            if (! in_array($role->nama, $roleNames[$roleCode] ?? [$roleCode], true)) {
                $this->assertMatches($role, [
                    'nama' => $roleCode,
                ], 'Role '.$roleCode);
            }

            $roles[$roleCode] = $role;
        }

        /*
         * Dummy pegawai administratif.
         * SUPER_ADMIN sengaja tidak memiliki unit scope.
         */
        $administrativeUsers = [
            'SUPER_ADMIN' => null,
            'ADMIN_SATKER' => $satker->id,
            'KASATKER' => $satker->id,
            'KABID' => $bidang->id,
            'KASUB' => $subbidangA->id,
        ];

        foreach ($administrativeUsers as $roleCode => $unitId) {
            $username = 'db8-'.strtolower($roleCode);
            $nip = 'DB8-'.$roleCode;
            $email = $username.'@example.invalid';
            $firebaseUid = 'DB8-'.strtoupper($roleCode);

            $employee = Pegawai::firstOrCreate(
                ['nip' => $nip],
                [
                    'nama' => 'Dummy '.$roleCode.' DB-8',
                    'email_kontak' => $email,
                    'jenis_kepegawaian' => 'PNS',
                    'aktif' => true,
                ]
            );

            $this->assertMatches($employee, [
                'nama' => 'Dummy '.$roleCode.' DB-8',
                'email_kontak' => $email,
                'jenis_kepegawaian' => 'PNS',
                'aktif' => true,
            ], 'Pegawai '.$nip);

            $user = User::firstOrCreate(
                ['username' => $username],
                [
                    'pegawai_id' => $employee->id,
                    'email' => $email,
                    'firebase_uid' => $firebaseUid,
                    'aktif' => true,
                ]
            );

            $this->assertMatches($user, [
                'pegawai_id' => $employee->id,
                'email' => $email,
                'firebase_uid' => $firebaseUid,
                'aktif' => true,
            ], 'User '.$username);

            $scope = UserRoleScope::firstOrCreate(
                [
                    'user_id' => $user->id,
                    'role_id' => $roles[$roleCode]->id,
                ],
                [
                    'unit_id' => $unitId,
                    'mulai' => $scopeStartsAt,
                    'selesai' => null,
                ]
            );

            $this->assertEffectiveScope(
                $scope,
                (int) $user->id,
                (int) $roles[$roleCode]->id,
                $unitId === null ? null : (int) $unitId,
                $effectiveAt,
                'UserRoleScope '.$username
            );

            if ($unitId !== null) {
                $placement = PenempatanPegawai::firstOrCreate(
                    [
                        'pegawai_id' => $employee->id,
                        'unit_id' => $unitId,
                    ],
                    [
                        'mulai' => $placementStartsOn,
                        'selesai' => null,
                    ]
                );

                $this->assertEffectivePlacement(
                    $placement,
                    (int) $employee->id,
                    (int) $unitId,
                    $effectiveDate,
                    'Penempatan '.$username
                );
            }
        }

        /*
         * Dummy staff untuk menguji isolasi scope
         * antar-subbidang.
         */
        $staffScenarios = [
            [
                'username' => 'db8-staff-a',
                'nip' => 'DB8-STAFF-A',
                'unit' => $subbidangA,
            ],
            [
                'username' => 'db8-staff-b',
                'nip' => 'DB8-STAFF-B',
                'unit' => $subbidangB,
            ],
        ];

        foreach ($staffScenarios as $scenario) {
            $username = $scenario['username'];
            $nip = $scenario['nip'];
            $unit = $scenario['unit'];
            $email = $username.'@example.invalid';
            $firebaseUid = $nip;

            $employee = Pegawai::firstOrCreate(
                ['nip' => $nip],
                [
                    'nama' => 'Dummy Staff '.$unit->kode,
                    'email_kontak' => $email,
                    'jenis_kepegawaian' => 'PNS',
                    'aktif' => true,
                ]
            );

            $this->assertMatches($employee, [
                'nama' => 'Dummy Staff '.$unit->kode,
                'email_kontak' => $email,
                'jenis_kepegawaian' => 'PNS',
                'aktif' => true,
            ], 'Pegawai '.$nip);

            $user = User::firstOrCreate(
                ['username' => $username],
                [
                    'pegawai_id' => $employee->id,
                    'email' => $email,
                    'firebase_uid' => $firebaseUid,
                    'aktif' => true,
                ]
            );

            $this->assertMatches($user, [
                'pegawai_id' => $employee->id,
                'email' => $email,
                'firebase_uid' => $firebaseUid,
                'aktif' => true,
            ], 'User '.$username);

            $placement = PenempatanPegawai::firstOrCreate(
                [
                    'pegawai_id' => $employee->id,
                    'unit_id' => $unit->id,
                ],
                [
                    'mulai' => $placementStartsOn,
                    'selesai' => null,
                ]
            );

            $this->assertEffectivePlacement(
                $placement,
                (int) $employee->id,
                (int) $unit->id,
                $effectiveDate,
                'Penempatan '.$username
            );

            $scope = UserRoleScope::firstOrCreate(
                [
                    'user_id' => $user->id,
                    'role_id' => $roles['STAFF']->id,
                ],
                [
                    'unit_id' => $unit->id,
                    'mulai' => $scopeStartsAt,
                    'selesai' => null,
                ]
            );

            $this->assertEffectiveScope(
                $scope,
                (int) $user->id,
                (int) $roles['STAFF']->id,
                (int) $unit->id,
                $effectiveAt,
                'UserRoleScope '.$username
            );

            if (
                $this->roleScopeActiveUnitId((int) $user->id, $effectiveAt)
                !== (int) $unit->id
            ) {
                throw new RuntimeException(
                    'Konflik data dummy pada '.$username.': role STAFF tidak memiliki scope unit efektif yang sesuai.'
                );
            }
        }

        /*
         * Dummy master aset.
         */
        $sourceAsset = SumberAset::firstOrCreate(
            ['kode' => 'DB8-SRC'],
            ['nama' => 'Dummy Sumber Aset DB-8']
        );

        $this->assertMatches($sourceAsset, [
            'nama' => 'Dummy Sumber Aset DB-8',
        ], 'SumberAset DB8-SRC');

        $category = KategoriAset::firstOrCreate(
            ['kode' => 'DB8-KAT'],
            [
                'parent_id' => null,
                'nama' => 'Dummy Kategori Aset DB-8',
            ]
        );

        $this->assertMatches($category, [
            'parent_id' => null,
            'nama' => 'Dummy Kategori Aset DB-8',
        ], 'KategoriAset DB8-KAT');

        $classification = KlasifikasiInformasi::firstOrCreate(
            ['kode' => 'DB8-KLAS'],
            [
                'nama' => 'Dummy Klasifikasi DB-8',
                'deskripsi' => 'Data dummy tidak sensitif.',
            ]
        );

        $this->assertMatches($classification, [
            'nama' => 'Dummy Klasifikasi DB-8',
            'deskripsi' => 'Data dummy tidak sensitif.',
        ], 'KlasifikasiInformasi DB8-KLAS');

        $assetScenarios = [
            [
                'unit' => $subbidangA,
                'code' => 'DB8-AST-A',
            ],
            [
                'unit' => $subbidangB,
                'code' => 'DB8-AST-B',
            ],
        ];

        foreach ($assetScenarios as $scenario) {
            $unit = $scenario['unit'];
            $code = $scenario['code'];

            $asset = Aset::firstOrCreate(
                ['kode_aset' => $code],
                [
                    'sumber_id' => $sourceAsset->id,
                    'unit_pemilik_id' => $unit->id,
                    'kategori_id' => $category->id,
                    'klasifikasi_informasi_id' => $classification->id,
                    'external_id' => null,
                    'nama' => 'Aset Dummy '.$code,
                    'deskripsi' => 'Aset dummy DB-8.',
                    'merk' => 'DUMMY',
                    'nomor_seri' => $code.'-SN',
                    'jumlah' => 1,
                    'kondisi' => 'BAIK',
                    'lokasi' => $unit->nama,
                    'tanggal_pengadaan' => $effectiveDate->copy()->subYear()->toDateString(),
                    'status' => 'AKTIF',
                ]
            );

            $this->assertMatches($asset, [
                'unit_pemilik_id' => $unit->id,
                'sumber_id' => $sourceAsset->id,
                'kategori_id' => $category->id,
                'klasifikasi_informasi_id' => $classification->id,
                'external_id' => null,
                'nama' => 'Aset Dummy '.$code,
                'deskripsi' => 'Aset dummy DB-8.',
                'merk' => 'DUMMY',
                'nomor_seri' => $code.'-SN',
                'jumlah' => 1,
                'kondisi' => 'BAIK',
                'lokasi' => $unit->nama,
                'tanggal_pengadaan' => $effectiveDate->copy()->subYear()->toDateString(),
                'status' => 'AKTIF',
            ], 'Aset '.$code);
        }

        /*
         * Pastikan metode resmi tersedia.
         * Jika belum tersedia, jalankan Seeder metode resmi.
         */
        $method = VersiMetodeRisiko::query()
            ->where('kode_versi', 'SIMRIS-MR-001')
            ->first();

        if (! $method) {
            $this->call(MetodeRisikoSeeder::class);

            $method = VersiMetodeRisiko::query()
                ->where('kode_versi', 'SIMRIS-MR-001')
                ->first();
        }

        if (! $method) {
            throw new RuntimeException(
                'Metode risiko SIMRIS-MR-001 tidak tersedia.'
            );
        }

        $this->assertMatches($method, [
            'nama' => 'Metode Penilaian Risiko SIMRIS Versi 1',
            'deskripsi' => 'Metode penilaian risiko berdasarkan kriteria kemungkinan, dampak, matriks evaluasi, dan kriteria penerimaan risiko dari referensi penelitian.',
        ], 'VersiMetodeRisiko SIMRIS-MR-001');

        if (! $method->dibekukan) {
            $method->forceFill([
                'dibekukan' => true,
                'dibekukan_pada' => $method->dibekukan_pada ?? $effectiveAt,
            ])->save();
            $method->refresh();
        }

        $this->assertOfficialMethodComplete($method);

        /*
         * Dummy seri, periode, dan asesmen.
         */
        $series = SeriAsesmen::firstOrCreate(
            ['kode' => 'DB8-SERI-A'],
            ['nama' => 'Dummy Seri Asesmen DB-8']
        );

        $this->assertMatches($series, [
            'nama' => 'Dummy Seri Asesmen DB-8',
        ], 'SeriAsesmen DB8-SERI-A');

        $staffA = User::where('username', 'db8-staff-a')
            ->firstOrFail();

        $period = PeriodePenilaian::firstOrCreate(
            [
                'unit_id' => $subbidangA->id,
                'nama_periode' => 'Dummy Periode DB-8',
            ],
            [
                'dibuat_oleh' => $staffA->id,
                'tanggal_mulai' => $effectiveDate->copy()->subMonth()->toDateString(),
                'tanggal_selesai' => $effectiveDate->copy()->addMonth()->toDateString(),
                'status' => 'AKTIF',
                'dibuat_pada' => $effectiveAt,
                'diperbarui_pada' => $effectiveAt,
            ]
        );

        if (
            PeriodePenilaian::query()
                ->where('unit_id', $subbidangA->id)
                ->where('nama_periode', 'Dummy Periode DB-8')
                ->count() !== 1
        ) {
            throw new RuntimeException(
                'Konflik data dummy pada PeriodePenilaian DB8: ditemukan lebih dari satu record untuk unit dan nama periode.'
            );
        }

        $this->assertMatches($period, [
            'unit_id' => $subbidangA->id,
            'dibuat_oleh' => $staffA->id,
            'nama_periode' => 'Dummy Periode DB-8',
            'status' => 'AKTIF',
        ], 'PeriodePenilaian DB8');
        $this->assertPeriodEffective($period, $effectiveDate, $effectiveAt);

        $assessment = AsesmenRisiko::firstOrCreate(
            [
                'seri_asesmen_id' => $series->id,
                'nomor_versi' => 1,
            ],
            [
                'versi_sebelumnya_id' => null,
                'periode_id' => $period->id,
                'unit_id' => $subbidangA->id,
                'versi_metode_id' => $method->id,
                'dibuat_oleh' => $staffA->id,
                'tujuan' => 'Pengujian workflow identifikasi risiko DB-8.',
                'ruang_lingkup' => 'Subbidang dummy DB-8 A.',
                'status' => 'DRAFT',
                'dibuat_pada' => $effectiveAt,
                'dibekukan_pada' => null,
            ]
        );

        $this->assertMatches($assessment, [
            'seri_asesmen_id' => $series->id,
            'versi_sebelumnya_id' => null,
            'periode_id' => $period->id,
            'unit_id' => $subbidangA->id,
            'versi_metode_id' => $method->id,
            'dibuat_oleh' => $staffA->id,
            'tujuan' => 'Pengujian workflow identifikasi risiko DB-8.',
            'ruang_lingkup' => 'Subbidang dummy DB-8 A.',
            'status' => 'DRAFT',
            'nomor_versi' => 1,
            'dibekukan_pada' => null,
        ], 'Asesmen DB8');
        $this->assertCreatedAtNotFuture(
            $assessment->dibuat_pada,
            $effectiveAt,
            'Asesmen DB8'
        );

        /*
         * Dummy master ancaman dan kerentanan.
         */
        $threatSource = SumberAncaman::firstOrCreate(
            ['kode' => 'S'],
            ['nama' => 'Sengaja']
        );

        $this->assertMatches($threatSource, [
            'nama' => 'Sengaja',
        ], 'SumberAncaman S');

        $threatType = JenisAncaman::firstOrCreate(
            ['kode' => 'DB8-JA'],
            ['nama' => 'Dummy Jenis Ancaman']
        );

        $this->assertMatches($threatType, [
            'nama' => 'Dummy Jenis Ancaman',
            'deskripsi' => null,
        ], 'JenisAncaman DB8-JA');

        $threat = Ancaman::firstOrCreate(
            ['kode' => 'DB8-ANC-A'],
            [
                'jenis_ancaman_id' => $threatType->id,
                'nama' => 'Dummy Ancaman A',
                'deskripsi' => 'Ancaman dummy tidak sensitif.',
            ]
        );

        $this->assertMatches($threat, [
            'jenis_ancaman_id' => $threatType->id,
            'nama' => 'Dummy Ancaman A',
            'deskripsi' => 'Ancaman dummy tidak sensitif.',
        ], 'Ancaman DB8-ANC-A');

        $vulnerabilityType = JenisKerentanan::firstOrCreate(
            ['kode' => 'DB8-JK'],
            ['nama' => 'Dummy Jenis Kerentanan']
        );

        $this->assertMatches($vulnerabilityType, [
            'nama' => 'Dummy Jenis Kerentanan',
            'deskripsi' => null,
        ], 'JenisKerentanan DB8-JK');

        $vulnerability = Kerentanan::firstOrCreate(
            ['kode' => 'DB8-KER-A'],
            [
                'jenis_kerentanan_id' => $vulnerabilityType->id,
                'nama' => 'Dummy Kerentanan A',
                'deskripsi' => 'Kerentanan dummy tidak sensitif.',
            ]
        );

        $this->assertMatches($vulnerability, [
            'jenis_kerentanan_id' => $vulnerabilityType->id,
            'nama' => 'Dummy Kerentanan A',
            'deskripsi' => 'Kerentanan dummy tidak sensitif.',
        ], 'Kerentanan DB8-KER-A');

    }

    /**
     * Memastikan unit dummy tersedia tanpa mengubah data existing.
     */
    private function ensureUnit(
        string $code,
        ?int $parentId,
        string $name,
        string $type
    ): UnitOrganisasi {
        $unit = UnitOrganisasi::firstOrCreate(
            ['kode' => $code],
            [
                'parent_id' => $parentId,
                'nama' => $name,
                'jenis' => $type,
                'aktif' => true,
            ]
        );

        $this->assertMatches($unit, [
            'parent_id' => $parentId,
            'nama' => $name,
            'jenis' => $type,
            'aktif' => true,
        ], 'UnitOrganisasi '.$code);

        return $unit;
    }

    private function assertEffectiveScope(
        UserRoleScope $scope,
        int $userId,
        int $roleId,
        ?int $unitId,
        Carbon $effectiveAt,
        string $label
    ): void {
        $this->assertMatches($scope, [
            'user_id' => $userId,
            'role_id' => $roleId,
            'unit_id' => $unitId,
            'selesai' => null,
        ], $label);

        if (
            ! $scope->mulai
            || $scope->mulai->greaterThan($effectiveAt)
            || ($scope->selesai && ! $scope->selesai->greaterThan($effectiveAt))
        ) {
            throw new RuntimeException(
                'Konflik data dummy pada '.$label.': scope role tidak efektif pada waktu eksekusi.'
            );
        }

        $activeScopeCount = UserRoleScope::query()
            ->where('user_id', $userId)
            ->where('mulai', '<=', $effectiveAt)
            ->where(function ($query) use ($effectiveAt): void {
                $query->whereNull('selesai')
                    ->orWhere('selesai', '>', $effectiveAt);
            })
            ->count();

        if ($activeScopeCount !== 1) {
            throw new RuntimeException(
                'Konflik data dummy pada '.$label.': user harus memiliki tepat satu role scope efektif.'
            );
        }
    }

    private function assertEffectivePlacement(
        PenempatanPegawai $placement,
        int $employeeId,
        int $unitId,
        Carbon $effectiveDate,
        string $label
    ): void {
        $this->assertMatches($placement, [
            'pegawai_id' => $employeeId,
            'unit_id' => $unitId,
            'selesai' => null,
        ], $label);

        if (
            ! $placement->mulai
            || $placement->mulai->greaterThan($effectiveDate)
            || ($placement->selesai && $placement->selesai->lessThan($effectiveDate))
        ) {
            throw new RuntimeException(
                'Konflik data dummy pada '.$label.': penempatan tidak efektif pada tanggal eksekusi.'
            );
        }

        $activePlacements = PenempatanPegawai::query()
            ->where('pegawai_id', $employeeId)
            ->whereDate('mulai', '<=', $effectiveDate)
            ->where(function ($query) use ($effectiveDate): void {
                $query->whereNull('selesai')
                    ->orWhereDate('selesai', '>=', $effectiveDate);
            })
            ->get();

        if (
            $activePlacements->count() !== 1
            || (int) $activePlacements->first()->id !== (int) $placement->id
        ) {
            throw new RuntimeException(
                'Konflik data dummy pada '.$label.': pegawai harus memiliki tepat satu penempatan efektif.'
            );
        }
    }

    private function roleScopeActiveUnitId(int $userId, Carbon $effectiveAt): ?int
    {
        $activeScopes = UserRoleScope::query()
            ->with('role')
            ->where('user_id', $userId)
            ->where('mulai', '<=', $effectiveAt)
            ->where(function ($query) use ($effectiveAt): void {
                $query->whereNull('selesai')
                    ->orWhere('selesai', '>', $effectiveAt);
            })
            ->get();

        if (
            $activeScopes->count() !== 1
            || $activeScopes->first()->role?->kode !== 'STAFF'
        ) {
            return null;
        }

        return $activeScopes->first()->unit_id === null
            ? null
            : (int) $activeScopes->first()->unit_id;
    }

    private function assertPeriodEffective(
        PeriodePenilaian $period,
        Carbon $effectiveDate,
        Carbon $effectiveAt
    ): void {
        $createdAt = $period->dibuat_pada;
        $updatedAt = $period->diperbarui_pada;

        if (
            ! $period->tanggal_mulai
            || ! $period->tanggal_selesai
            || $period->tanggal_mulai->greaterThan($effectiveDate)
            || $period->tanggal_selesai->lessThan($effectiveDate)
            || $period->tanggal_selesai->lessThan($period->tanggal_mulai)
            || ! $createdAt
            || ! $updatedAt
            || $createdAt->greaterThan($effectiveAt)
            || $updatedAt->lessThan($createdAt)
            || $updatedAt->greaterThan($effectiveAt)
        ) {
            throw new RuntimeException(
                'Konflik data dummy pada PeriodePenilaian DB8: tanggal atau waktu periode tidak sesuai skenario.'
            );
        }

        $createdDate = $createdAt->copy()->startOfDay();

        $this->assertMatches($period, [
            'tanggal_mulai' => $createdDate->copy()->subMonth()->toDateString(),
            'tanggal_selesai' => $createdDate->copy()->addMonth()->toDateString(),
        ], 'PeriodePenilaian DB8');
    }

    private function assertCreatedAtNotFuture(
        ?Carbon $createdAt,
        Carbon $effectiveAt,
        string $label
    ): void {
        if (! $createdAt || $createdAt->greaterThan($effectiveAt)) {
            throw new RuntimeException(
                'Konflik data dummy pada '.$label.': waktu pembuatan tidak valid.'
            );
        }
    }

    private function assertOfficialMethodComplete(
        VersiMetodeRisiko $method
    ): void {
        $likelihoods = $method->skalaKemungkinan()
            ->orderBy('nilai')
            ->get()
            ->map(fn ($scale): array => [
                (int) $scale->nilai,
                $scale->nama,
                $scale->deskripsi,
            ])
            ->all();
        $expectedLikelihoods = [
            [1, 'Hampir Tidak Terjadi', 'Persentase kemungkinan dalam satu tahun: X ≤ 5%. Frekuensi kejadian dalam satu tahun: X < 2 kali.'],
            [2, 'Jarang Terjadi', 'Persentase kemungkinan dalam satu tahun: 5% < X ≤ 10%. Frekuensi kejadian dalam satu tahun: 2 ≤ X ≤ 5 kali.'],
            [3, 'Kadang-kadang Terjadi', 'Persentase kemungkinan dalam satu tahun: 10% < X ≤ 20%. Frekuensi kejadian dalam satu tahun: 6 ≤ X ≤ 9 kali.'],
            [4, 'Sering Terjadi', 'Persentase kemungkinan dalam satu tahun: 20% < X ≤ 50%. Frekuensi kejadian dalam satu tahun: 10 ≤ X ≤ 12 kali.'],
            [5, 'Hampir Pasti Terjadi', 'Persentase kemungkinan dalam satu tahun: X > 50%. Frekuensi kejadian dalam satu tahun: lebih dari 12 kali.'],
        ];
        $impacts = $method->skalaDampak()
            ->orderBy('nilai')
            ->get()
            ->map(fn ($scale): array => [
                (int) $scale->nilai,
                $scale->nama,
                $scale->deskripsi,
            ])
            ->all();
        $expectedImpacts = [
            [1, 'Tidak Signifikan', 'Area dampak Kinerja: peningkatan kinerja 20%; penurunan kinerja 20%.'],
            [2, 'Kurang Signifikan', 'Area dampak Kinerja: peningkatan atau penurunan kinerja 20% sampai kurang dari 40%.'],
            [3, 'Cukup Signifikan', 'Area dampak Kinerja: peningkatan atau penurunan kinerja 40% sampai kurang dari 60%.'],
            [4, 'Signifikan', 'Area dampak Kinerja: peningkatan atau penurunan kinerja 60% sampai kurang dari 80%.'],
            [5, 'Sangat Signifikan', 'Area dampak Kinerja: peningkatan atau penurunan kinerja 80% atau lebih.'],
        ];
        $riskLevels = $method->tingkatRisiko()
            ->orderBy('urutan')
            ->get()
            ->map(fn ($riskLevel): array => [
                (int) $riskLevel->urutan,
                $riskLevel->kode,
                $riskLevel->nama,
            ])
            ->all();
        $expectedRiskLevels = [
            [1, 'SANGAT_RENDAH', 'Sangat Rendah'],
            [2, 'RENDAH', 'Rendah'],
            [3, 'SEDANG', 'Sedang'],
            [4, 'TINGGI', 'Tinggi'],
            [5, 'SANGAT_TINGGI', 'Sangat Tinggi'],
        ];
        $matrices = $method->matriksRisiko()
            ->with(['kemungkinan', 'dampak', 'tingkatRisiko'])
            ->get();

        if (
            $likelihoods !== $expectedLikelihoods
            || $impacts !== $expectedImpacts
            || $riskLevels !== $expectedRiskLevels
            || $matrices->count() !== 25
        ) {
            throw new RuntimeException(
                'Konflik data dummy pada VersiMetodeRisiko SIMRIS-MR-001: konfigurasi skala atau tingkat risiko tidak sesuai.'
            );
        }

        if ($method->dibekukan !== ($method->dibekukan_pada !== null)) {
            throw new RuntimeException(
                'Konflik data dummy pada VersiMetodeRisiko SIMRIS-MR-001: status pembekuan tidak konsisten.'
            );
        }

        $scores = [
            [1, 3, 5, 8, 20],
            [2, 7, 11, 13, 21],
            [4, 10, 14, 17, 22],
            [6, 12, 16, 19, 24],
            [9, 15, 18, 23, 25],
        ];
        $decisions = [
            ['TERIMA', 'TERIMA', 'TERIMA', 'MODIFIKASI', 'MODIFIKASI'],
            ['TERIMA', 'MODIFIKASI', 'MODIFIKASI', 'MODIFIKASI', 'MODIFIKASI'],
            ['TERIMA', 'MODIFIKASI', 'MODIFIKASI', 'MODIFIKASI', 'MODIFIKASI'],
            ['MODIFIKASI', 'MODIFIKASI', 'MODIFIKASI', 'MODIFIKASI', 'MODIFIKASI'],
            ['MODIFIKASI', 'MODIFIKASI', 'MODIFIKASI', 'MODIFIKASI', 'MODIFIKASI'],
        ];
        $combinations = [];

        foreach ($matrices as $matrix) {
            /** @var MatriksRisiko $matrix */
            if (
                ! $matrix->kemungkinan
                || ! $matrix->dampak
                || ! $matrix->tingkatRisiko
                || (int) $matrix->versi_metode_id !== (int) $method->id
                || (int) $matrix->kemungkinan->versi_metode_id !== (int) $method->id
                || (int) $matrix->dampak->versi_metode_id !== (int) $method->id
                || (int) $matrix->tingkatRisiko->versi_metode_id !== (int) $method->id
            ) {
                throw new RuntimeException(
                    'Konflik data dummy pada VersiMetodeRisiko SIMRIS-MR-001: referensi matriks tidak konsisten.'
                );
            }

            $likelihood = (int) $matrix->kemungkinan->nilai;
            $impact = (int) $matrix->dampak->nilai;
            $combination = $likelihood.'-'.$impact;

            if (isset($combinations[$combination])) {
                throw new RuntimeException(
                    'Konflik data dummy pada VersiMetodeRisiko SIMRIS-MR-001: kombinasi matriks duplikat.'
                );
            }

            $score = $scores[$likelihood - 1][$impact - 1];
            $expectedRiskLevelCode = match (true) {
                $score <= 5 => 'SANGAT_RENDAH',
                $score <= 10 => 'RENDAH',
                $score <= 15 => 'SEDANG',
                $score <= 20 => 'TINGGI',
                default => 'SANGAT_TINGGI',
            };

            if (
                (int) $matrix->skor !== $score
                || $matrix->rekomendasi_keputusan !== $decisions[$likelihood - 1][$impact - 1]
                || $matrix->tingkatRisiko->kode !== $expectedRiskLevelCode
            ) {
                throw new RuntimeException(
                    'Konflik data dummy pada VersiMetodeRisiko SIMRIS-MR-001: skor, keputusan, atau tingkat matriks tidak sesuai.'
                );
            }

            $combinations[$combination] = true;
        }

        if (count($combinations) !== 25) {
            throw new RuntimeException(
                'Konflik data dummy pada VersiMetodeRisiko SIMRIS-MR-001: matriks belum mencakup 25 kombinasi.'
            );
        }
    }

    /**
     * Validasi record existing.
     *
     * Seeder tidak memperbarui record yang sudah ditemukan.
     * Jika record existing tidak sesuai skenario dummy,
     * proses dihentikan agar konflik tidak disamarkan.
     */
    private function assertMatches(
        Model $model,
        array $expected,
        string $label
    ): void {
        foreach ($expected as $attribute => $value) {
            $actual = $model->getAttribute($attribute);

            if (
                $this->normalizeAttribute($model, $attribute, $actual)
                !== $this->normalizeAttribute($model, $attribute, $value)
            ) {
                throw new RuntimeException(
                    sprintf(
                        'Konflik data dummy pada %s: atribut %s tidak sesuai. Seeder tidak mengubah record existing.',
                        $label,
                        $attribute
                    )
                );
            }
        }
    }

    private function normalizeAttribute(
        Model $model,
        string $attribute,
        mixed $value
    ): mixed {
        if ($value === null) {
            return null;
        }

        $cast = $model->getCasts()[$attribute] ?? null;

        if (in_array($cast, ['date', 'immutable_date'], true)) {
            return Carbon::parse($value)->toDateString();
        }

        if (in_array($cast, ['datetime', 'immutable_datetime'], true)) {
            return Carbon::parse($value)->format('Y-m-d H:i:s.u');
        }

        if (
            in_array($cast, ['boolean', 'bool'], true)
            || is_bool($value)
        ) {
            return (bool) $value;
        }

        if (
            in_array($cast, ['integer', 'int'], true)
            || is_int($value)
        ) {
            return (int) $value;
        }

        if ($value instanceof DateTimeInterface) {
            return Carbon::parse($value)->format('Y-m-d H:i:s.u');
        }

        return (string) $value;
    }
}
