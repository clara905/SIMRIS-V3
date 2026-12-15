<?php

namespace App\Services;

use App\Models\AsesmenRisiko;
use App\Models\Aset;
use App\Models\MatriksRisiko;
use App\Models\PengajuanAkun;
use App\Models\PengajuanPemindahan;
use App\Models\RencanaPenanganan;
use App\Models\Risiko;
use App\Models\User;
use App\Models\VersiMetodeRisiko;
use Illuminate\Support\Facades\DB;
use LogicException;

class DashboardService
{
    public function __construct(
        private readonly RoleScopeService $roleScopeService,
        private readonly UnitAccessService $unitAccessService,
        private readonly AsesmenReviewQueueService $reviewQueueService
    ) {}

    /**
     * Mengambil ringkasan metrik dashboard terstruktur.
     */
    public function getSummary(User $actor, ?int $unitId = null, ?int $periodeId = null): array
    {
        $accessibleUnitIds = $this->resolveAccessibleUnits($actor, $unitId);
        $isStaff = $this->isActiveRoleStaff($actor);

        // 1. Ringkasan Aset
        $asetQuery = Aset::query();
        if ($accessibleUnitIds !== null) {
            $asetQuery->whereIn('unit_pemilik_id', $accessibleUnitIds);
        }

        $totalAsetAktif = (clone $asetQuery)->where('status', 'AKTIF')->count();
        $asetPerKlasifikasi = (clone $asetQuery)
            ->where('status', 'AKTIF')
            ->leftJoin('klasifikasi_informasi', 'aset.klasifikasi_informasi_id', '=', 'klasifikasi_informasi.id')
            ->select(
                'klasifikasi_informasi.id',
                'klasifikasi_informasi.kode',
                'klasifikasi_informasi.nama',
                DB::raw('COUNT(aset.idx) as jumlah')
            )
            ->groupBy('klasifikasi_informasi.id', 'klasifikasi_informasi.kode', 'klasifikasi_informasi.nama')
            ->get()
            ->map(fn ($item) => [
                'id' => $item->id,
                'kode' => $item->kode ?? 'UNCLASSIFIED',
                'nama' => $item->nama ?? 'Belum Diklasifikasi',
                'jumlah' => (int) $item->jumlah,
            ]);

        // 2. Ringkasan Asesmen
        $asesmenQuery = AsesmenRisiko::query();
        if ($accessibleUnitIds !== null) {
            $asesmenQuery->whereIn('unit_id', $accessibleUnitIds);
        }
        if ($isStaff) {
            $asesmenQuery->where('dibuat_oleh', $actor->id);
        }
        if ($periodeId !== null) {
            $asesmenQuery->where('periode_id', $periodeId);
        }

        $statuses = ['DRAFT', 'DIAJUKAN', 'DIREVIU', 'DIKEMBALIKAN', 'DISAHKAN'];
        $rawStatusCounts = (clone $asesmenQuery)
            ->select('status', DB::raw('COUNT(id) as count'))
            ->groupBy('status')
            ->pluck('count', 'status')
            ->toArray();

        $ringkasanAsesmen = [];
        $totalAsesmen = 0;
        foreach ($statuses as $st) {
            $count = (int) ($rawStatusCounts[$st] ?? 0);
            $ringkasanAsesmen[$st] = $count;
            $totalAsesmen += $count;
        }
        $ringkasanAsesmen['total'] = $totalAsesmen;

        // 3. Ringkasan Risiko & Sebaran Tingkat Risiko (Inheren & Residual)
        $risikoQuery = Risiko::query()
            ->whereHas('asesmen', function ($q) use ($accessibleUnitIds, $periodeId, $isStaff, $actor) {
                if ($accessibleUnitIds !== null) {
                    $q->whereIn('unit_id', $accessibleUnitIds);
                }
                if ($isStaff) {
                    $q->where('dibuat_oleh', $actor->id);
                }
                if ($periodeId !== null) {
                    $q->where('periode_id', $periodeId);
                }
            });

        $totalRisiko = (clone $risikoQuery)->count();

        // Sebaran tingkat risiko
        $sebaranInheren = $this->getSebaranTingkatRisiko($risikoQuery, 'INHEREN');
        $sebaranResidual = $this->getSebaranTingkatRisiko($risikoQuery, 'RESIDUAL');

        // 4. Ringkasan Mitigasi / Rencana Penanganan
        $mitigasiQuery = RencanaPenanganan::query()
            ->whereHas('asesmen', function ($q) use ($accessibleUnitIds, $periodeId, $isStaff, $actor) {
                if ($accessibleUnitIds !== null) {
                    $q->whereIn('unit_id', $accessibleUnitIds);
                }
                if ($isStaff) {
                    $q->where('dibuat_oleh', $actor->id);
                }
                if ($periodeId !== null) {
                    $q->where('periode_id', $periodeId);
                }
            });

        $totalRencana = (clone $mitigasiQuery)->count();
        $sedangDilaksanakan = (clone $mitigasiQuery)->where('status', 'SEDANG_DILAKSANAKAN')->count();
        $selesai = (clone $mitigasiQuery)->where('status', 'SELESAI')->count();
        $overdue = (clone $mitigasiQuery)
            ->where('status', '!=', 'SELESAI')
            ->where('status', '!=', 'DIBATALKAN')
            ->whereDate('target_selesai', '<', today())
            ->count();

        $persentasePenyelesaian = $totalRencana > 0
            ? round(($selesai / $totalRencana) * 100, 2)
            : 0.0;

        // 5. Antrean Tindakan (per role)
        $antreanTindakan = $this->getAntreanTindakan($actor, $accessibleUnitIds);

        return [
            'ringkasan_aset' => [
                'total_aktif' => $totalAsetAktif,
                'per_klasifikasi' => $asetPerKlasifikasi,
            ],
            'ringkasan_asesmen' => $ringkasanAsesmen,
            'ringkasan_risiko' => [
                'total' => $totalRisiko,
                'inheren' => $sebaranInheren,
                'residual' => $sebaranResidual,
            ],
            'ringkasan_mitigasi' => [
                'total' => $totalRencana,
                'sedang_dilaksanakan' => $sedangDilaksanakan,
                'selesai' => $selesai,
                'overdue' => $overdue,
                'persentase_selesai' => $persentasePenyelesaian,
            ],
            'antrean_tindakan' => $antreanTindakan,
        ];
    }

    /**
     * Membangun grid Heatmap Matriks Risiko (5x5).
     */
    public function getHeatmap(
        User $actor,
        ?int $versiMetodeId = null,
        string $jenisPenilaian = 'RESIDUAL',
        ?int $unitId = null,
        ?int $periodeId = null
    ): array {
        $accessibleUnitIds = $this->resolveAccessibleUnits($actor, $unitId);
        $isStaff = $this->isActiveRoleStaff($actor);

        // Tentukan versi metode risiko
        if ($versiMetodeId) {
            $metode = VersiMetodeRisiko::findOrFail($versiMetodeId);
        } else {
            $metode = VersiMetodeRisiko::query()
                ->where('dibekukan', true)
                ->orderByDesc('id')
                ->first();

            if (! $metode) {
                $metode = VersiMetodeRisiko::query()->orderByDesc('id')->firstOrFail();
            }
        }

        // Ambil skala kemungkinan, dampak, tingkat risiko, dan matriks
        $matriksList = MatriksRisiko::query()
            ->with(['kemungkinan', 'dampak', 'tingkatRisiko'])
            ->where('versi_metode_id', $metode->id)
            ->get();

        // Hitung jumlah risiko aktual per matriks_id
        $risikoQuery = Risiko::query()
            ->whereHas('asesmen', function ($q) use ($accessibleUnitIds, $periodeId, $isStaff, $actor) {
                if ($accessibleUnitIds !== null) {
                    $q->whereIn('unit_id', $accessibleUnitIds);
                }
                if ($isStaff) {
                    $q->where('dibuat_oleh', $actor->id);
                }
                if ($periodeId !== null) {
                    $q->where('periode_id', $periodeId);
                }
            })
            ->join('penilaian_risiko', 'risiko.id', '=', 'penilaian_risiko.risiko_id')
            ->where('penilaian_risiko.jenis_penilaian', $jenisPenilaian)
            ->select('penilaian_risiko.matriks_id', DB::raw('COUNT(risiko.id) as count'))
            ->groupBy('penilaian_risiko.matriks_id')
            ->pluck('count', 'penilaian_risiko.matriks_id')
            ->toArray();

        $grid = $matriksList->map(function ($m) use ($risikoQuery) {
            return [
                'matriks_id' => $m->id,
                'kemungkinan' => [
                    'id' => $m->kemungkinan_id,
                    'nilai' => $m->kemungkinan?->nilai,
                    'nama' => $m->kemungkinan?->nama,
                ],
                'dampak' => [
                    'id' => $m->dampak_id,
                    'nilai' => $m->dampak?->nilai,
                    'nama' => $m->dampak?->nama,
                ],
                'skor' => $m->skor,
                'tingkat_risiko' => [
                    'id' => $m->tingkat_risiko_id,
                    'kode' => $m->tingkatRisiko?->kode,
                    'nama' => $m->tingkatRisiko?->nama,
                ],
                'rekomendasi_keputusan' => $m->rekomendasi_keputusan,
                'jumlah_risiko' => (int) ($risikoQuery[$m->id] ?? 0),
            ];
        });

        return [
            'versi_metode' => [
                'id' => $metode->id,
                'kode_versi' => $metode->kode_versi,
                'nama' => $metode->nama,
            ],
            'jenis_penilaian' => $jenisPenilaian,
            'grid' => $grid,
        ];
    }

    private function resolveAccessibleUnits(User $actor, ?int $unitId): ?array
    {
        $accessibleUnitIds = $this->unitAccessService->getAccessibleUnitIds($actor);

        if ($unitId !== null) {
            if ($accessibleUnitIds !== null && ! in_array($unitId, $accessibleUnitIds, true)) {
                throw new LogicException('Unit organisasi di luar cakupan kewenangan Anda.');
            }

            return [$unitId];
        }

        return $accessibleUnitIds;
    }

    private function getSebaranTingkatRisiko($baseRisikoQuery, string $jenisPenilaian): array
    {
        $results = (clone $baseRisikoQuery)
            ->join('penilaian_risiko', 'risiko.id', '=', 'penilaian_risiko.risiko_id')
            ->join('matriks_risiko', 'penilaian_risiko.matriks_id', '=', 'matriks_risiko.id')
            ->join('tingkat_risiko', 'matriks_risiko.tingkat_risiko_id', '=', 'tingkat_risiko.id')
            ->where('penilaian_risiko.jenis_penilaian', $jenisPenilaian)
            ->select(
                'tingkat_risiko.kode',
                'tingkat_risiko.nama',
                DB::raw('COUNT(risiko.id) as count')
            )
            ->groupBy('tingkat_risiko.kode', 'tingkat_risiko.nama')
            ->get();

        $sebaran = [];
        foreach ($results as $res) {
            $sebaran[$res->kode] = (int) $res->count;
        }

        return $sebaran;
    }

    private function getAntreanTindakan(User $actor, ?array $accessibleUnitIds): array
    {
        $role = $this->roleScopeService->getActiveRoleCode($actor);
        $antrean = [];

        // Pengajuan Akun
        if (in_array($role, ['SUPER_ADMIN', 'ADMIN_SATKER'], true)) {
            $queryAkun = PengajuanAkun::query()->where('status', PengajuanAkun::STATUS_MENUNGGU);
            if ($role === 'ADMIN_SATKER' && $accessibleUnitIds !== null) {
                $queryAkun->whereHas('user.pegawai.penempatan', function ($q) use ($accessibleUnitIds) {
                    $q->whereIn('unit_id', $accessibleUnitIds);
                });
            }
            $antrean['pengajuan_akun_menunggu'] = $queryAkun->count();
        }

        // Pengajuan Pemindahan
        if ($role === 'ADMIN_SATKER' && $accessibleUnitIds !== null) {
            $antrean['pengajuan_pemindahan_menunggu'] = PengajuanPemindahan::query()
                ->where('status', PengajuanPemindahan::STATUS_MENUNGGU)
                ->whereIn('unit_tujuan_id', $accessibleUnitIds)
                ->count();
        }

        // Review Asesmen (KASUB, KABID, KASATKER)
        if (in_array($role, ['KASUB', 'KABID', 'KASATKER'], true)) {
            $antrean['asesmen_menunggu_review'] = $this->reviewQueueService->countPendingReviews($actor);
        }

        return $antrean;
    }

    private function isActiveRoleStaff(User $actor): bool
    {
        try {
            return $this->roleScopeService->getActiveRoleCode($actor) === 'STAFF';
        } catch (LogicException) {
            return false;
        }
    }
}
