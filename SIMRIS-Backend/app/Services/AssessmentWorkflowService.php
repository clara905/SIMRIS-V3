<?php

namespace App\Services;

use App\Models\AsesmenRisiko;
use App\Models\ReviewAsesmen;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use LogicException;

class AssessmentWorkflowService
{
    public function __construct(
        private readonly RoleScopeService $roleScopeService,
        private readonly UnitAccessService $unitAccessService,
        private readonly AuditService $auditService,
    ) {}

    public function submit(AsesmenRisiko $asesmen, User $actor): AsesmenRisiko
    {
        return DB::transaction(function () use ($asesmen, $actor): AsesmenRisiko {
            $locked = AsesmenRisiko::query()->lockForUpdate()->findOrFail($asesmen->id);

            if (! in_array($locked->status, ['DRAFT', 'DIKEMBALIKAN'], true)) {
                throw new LogicException('Asesmen tidak dapat diajukan pada status saat ini.');
            }

            $role = $this->roleScopeService->getActiveRoleCode($actor);

            if (! in_array($role, ['STAFF', 'KASUB'], true)) {
                throw new LogicException('Hanya STAFF atau KASUB yang dapat mengajukan asesmen.');
            }

            $accessibleUnitIds = $this->unitAccessService->getAccessibleUnitIds($actor);

            if (
                $accessibleUnitIds === null
                || ! in_array((int) $locked->unit_id, $accessibleUnitIds, true)
            ) {
                throw new LogicException('Anda tidak memiliki akses ke unit asesmen ini.');
            }

            if (
                (int) $locked->dibuat_oleh !== (int) $actor->id
                && $role !== 'SUPER_ADMIN'
            ) {
                throw new LogicException('Staff hanya dapat mengajukan asesmen yang dibuatnya.');
            }

            if (! $locked->versi_metode_id) {
                throw new LogicException('Asesmen belum memiliki versi metode risiko.');
            }

            $method = $locked->versiMetode()->lockForUpdate()->first();

            if (! $method || ! $method->dibekukan) {
                throw new LogicException('Metode asesmen harus dibekukan sebelum pengajuan.');
            }

            $riskCount = $locked->risiko()->count();

            if ($riskCount === 0) {
                throw new LogicException(
                    'Asesmen harus memiliki minimal satu risiko sebelum pengajuan.'
                );
            }

            $invalidRiskCount = $locked->risiko()
                ->whereDoesntHave('penilaianRisiko', function ($penilaian): void {
                    $penilaian->where('jenis_penilaian', 'INHEREN');
                })
                ->count();

            $invalidMethodAssessmentCount = $locked->risiko()
                ->where(function ($query) use ($method): void {
                    $query->whereDoesntHave(
                        'penilaianRisiko',
                        function ($penilaian) use ($method): void {
                            $penilaian->where('jenis_penilaian', 'INHEREN')
                                ->whereHas(
                                    'matriks',
                                    function ($matrix) use ($method): void {
                                        $matrix->where('versi_metode_id', $method->id)
                                            ->whereHas('kemungkinan', fn ($query) => $query->where(
                                                'versi_metode_id',
                                                $method->id
                                            ))
                                            ->whereHas('dampak', fn ($query) => $query->where(
                                                'versi_metode_id',
                                                $method->id
                                            ))
                                            ->whereHas('tingkatRisiko', fn ($query) => $query->where(
                                                'versi_metode_id',
                                                $method->id
                                            ));
                                    }
                                );
                        }
                    )->orWhereHas(
                        'penilaianRisiko',
                        function ($penilaian) use ($method): void {
                            $penilaian->where('jenis_penilaian', 'RESIDUAL')
                                ->whereDoesntHave(
                                    'matriks',
                                    function ($matrix) use ($method): void {
                                        $matrix->where('versi_metode_id', $method->id)
                                            ->whereHas('kemungkinan', fn ($query) => $query->where(
                                                'versi_metode_id',
                                                $method->id
                                            ))
                                            ->whereHas('dampak', fn ($query) => $query->where(
                                                'versi_metode_id',
                                                $method->id
                                            ))
                                            ->whereHas('tingkatRisiko', fn ($query) => $query->where(
                                                'versi_metode_id',
                                                $method->id
                                            ));
                                    }
                                );
                        }
                    );
                })
                ->count();

            if ($invalidRiskCount > 0 || $invalidMethodAssessmentCount > 0) {
                throw new LogicException(
                    'Setiap risiko harus memiliki penilaian INHEREN (dan RESIDUAL jika diisi) dari metode beku asesmen sebelum pengajuan.'
                );
            }

            $oldStatus = $locked->status;
            $locked->status = $role === 'KASUB' ? 'DIREVIU' : 'DIAJUKAN';
            $locked->save();

            $this->auditService->record(
                'ASESMEN_DIAJUKAN',
                'asesmen_risiko',
                (int) $locked->id,
                ['status' => $oldStatus],
                ['status' => $locked->status],
                'Asesmen diajukan untuk review.'
            );

            return $locked->refresh();
        });
    }

    public function review(
        AsesmenRisiko $asesmen,
        User $actor,
        string $keputusan,
        string $catatan,
    ): AsesmenRisiko {
        return DB::transaction(function () use (
            $asesmen,
            $actor,
            $keputusan,
            $catatan,
        ): AsesmenRisiko {
            $locked = AsesmenRisiko::query()->lockForUpdate()->findOrFail($asesmen->id);
            $role = $this->roleScopeService->getActiveRoleCode($actor);

            $expectedStages = [
                'KASUB' => ['DIAJUKAN'],
                'KABID' => ['DIREVIU'],
                'KASATKER' => ['DIREVIU'],
            ];

            if (! isset($expectedStages[$role])) {
                throw new LogicException('Role Anda tidak memiliki kewenangan review asesmen.');
            }

            $accessibleUnitIds = $this->unitAccessService->getAccessibleUnitIds($actor);

            if (
                $accessibleUnitIds === null
                || ! in_array((int) $locked->unit_id, $accessibleUnitIds, true)
            ) {
                throw new LogicException('Anda tidak memiliki akses ke unit asesmen ini.');
            }

            if ((int) $locked->dibuat_oleh === (int) $actor->id) {
                throw new LogicException('Pembuat asesmen tidak boleh menjadi reviewer.');
            }

            $creatorIsKasub = false;
            if ($locked->pembuat) {
                try {
                    $creatorIsKasub = $this->roleScopeService->getActiveRoleCode($locked->pembuat) === 'KASUB';
                } catch (LogicException) {
                    $creatorIsKasub = false;
                }
            }

            $isKasubPostMitigationReady = $role === 'KASUB'
                && ! $creatorIsKasub
                && $this->isReadyForKasubPostMitigationReview($locked);

            if (! in_array($locked->status, $expectedStages[$role], true) && ! $isKasubPostMitigationReady) {
                throw new LogicException('Status asesmen tidak sesuai tahap review.');
            }

            if ($role === 'KASUB') {
                if ($locked->status !== 'DIAJUKAN' && ! $isKasubPostMitigationReady) {
                    throw new LogicException('Review KASUB harus dilakukan sebelum tahapan berikutnya.');
                }
            } elseif ($role === 'KABID') {
                $latestKasubReview = $this->latestReview($locked, 'KASUB');
                $latestReturnReview = $this->latestReturnReview($locked);

                if (! $creatorIsKasub && (! $latestKasubReview || $latestKasubReview->keputusan !== 'DISETUJUI')) {
                    throw new LogicException('Review KASUB harus disetujui sebelum review KABID.');
                }

                if ($locked->status !== 'DIREVIU') {
                    throw new LogicException('Status asesmen tidak siap untuk review KABID.');
                }

                $latestKabidReview = $this->latestReview($locked, 'KABID');

                $kabidAlreadyReviewedInCycle = $latestKabidReview !== null && (
                    (! $creatorIsKasub && $latestKasubReview && $latestKabidReview->id > $latestKasubReview->id)
                    || (
                        $creatorIsKasub
                        && $latestKabidReview->keputusan === 'DISETUJUI'
                        && (! $latestReturnReview || $latestKabidReview->id > $latestReturnReview->id)
                    )
                );

                if ($kabidAlreadyReviewedInCycle) {
                    throw new LogicException('Review KABID pada siklus ini sudah dicatat.');
                }
            } elseif ($role === 'KASATKER') {
                $latestKasubReview = $this->latestReview($locked, 'KASUB');
                $latestKabidReview = $this->latestReview($locked, 'KABID');
                $latestReturnReview = $this->latestReturnReview($locked);

                if (
                    ! $latestKabidReview
                    || $latestKabidReview->keputusan !== 'DISETUJUI'
                    || ($latestReturnReview && $latestKabidReview->id < $latestReturnReview->id)
                    || (
                        ! $creatorIsKasub
                        && (
                            ! $latestKasubReview
                            || $latestKasubReview->keputusan !== 'DISETUJUI'
                            || $latestKabidReview->id < $latestKasubReview->id
                        )
                    )
                ) {
                    throw new LogicException('Review KASUB dan KABID harus disetujui terlebih dahulu.');
                }
            }

            $oldStatus = $locked->status;

            ReviewAsesmen::create([
                'asesmen_id' => $locked->id,
                'reviewer_id' => $actor->id,
                'tahap' => $role,
                'keputusan' => $keputusan,
                'catatan' => trim($catatan),
                'waktu' => now(),
            ]);

            $newStatus = match ($keputusan) {
                'DISETUJUI' => $role === 'KASATKER' ? 'DISAHKAN' : 'DIREVIU',
                'DIKEMBALIKAN', 'DIPENOLAKAN' => 'DIKEMBALIKAN',
            };

            $locked->status = $newStatus;
            if ($newStatus === 'DISAHKAN' && $locked->dibekukan_pada === null) {
                $locked->dibekukan_pada = now();
            }
            $locked->save();

            $this->auditService->record(
                'ASESMEN_REVIEW',
                'review_asesmen',
                (int) $locked->id,
                ['status' => $oldStatus],
                [
                    'status' => $newStatus,
                    'tahap' => $role,
                    'keputusan' => $keputusan,
                    'catatan' => trim($catatan),
                ],
                'Review asesmen dicatat.'
            );

            return $locked->refresh();
        });
    }

    private function latestReview(AsesmenRisiko $asesmen, string $stage): ?ReviewAsesmen
    {
        return ReviewAsesmen::query()
            ->where('asesmen_id', $asesmen->id)
            ->where('tahap', $stage)
            ->orderByDesc('id')
            ->first();
    }

    private function latestReturnReview(AsesmenRisiko $asesmen): ?ReviewAsesmen
    {
        return ReviewAsesmen::query()
            ->where('asesmen_id', $asesmen->id)
            ->whereIn('keputusan', ['DIKEMBALIKAN', 'DIPENOLAKAN'])
            ->orderByDesc('id')
            ->first();
    }

    private function isReadyForKasubPostMitigationReview(AsesmenRisiko $asesmen): bool
    {
        if (! in_array($asesmen->status, ['DRAFT', 'DIKEMBALIKAN'], true)) {
            return false;
        }

        if (! $asesmen->risiko()->exists() || ! $asesmen->rencanaPenanganan()->exists()) {
            return false;
        }

        $hasIncompleteRisk = $asesmen->risiko()
            ->where(function ($q): void {
                $q->whereDoesntHave('penilaianRisiko', fn ($p) => $p->where('jenis_penilaian', 'INHEREN'))
                    ->orWhereDoesntHave('penilaianRisiko', fn ($p) => $p->where('jenis_penilaian', 'RESIDUAL'));
            })
            ->exists();

        if ($hasIncompleteRisk) {
            return false;
        }

        $latestKasubReview = $this->latestReview($asesmen, 'KASUB');

        if (! $latestKasubReview) {
            return true;
        }

        $latestResidualAt = DB::table('penilaian_risiko as pr')
            ->join('risiko as r', 'r.id', '=', 'pr.risiko_id')
            ->where('r.asesmen_id', $asesmen->id)
            ->where('pr.jenis_penilaian', 'RESIDUAL')
            ->max('pr.dinilai_pada');

        if (! $latestResidualAt || ! $latestKasubReview->waktu) {
            return false;
        }

        return strtotime((string) $latestResidualAt) > $latestKasubReview->waktu->getTimestamp();
    }
}
