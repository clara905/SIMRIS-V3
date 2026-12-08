<?php

namespace App\Services;

use App\Models\KeputusanRisiko;
use App\Models\MatriksRisiko;
use App\Models\ReviewAsesmen;
use App\Models\Risiko;
use App\Models\User;
use App\Models\UsulanKeputusan;
use Illuminate\Support\Facades\DB;
use LogicException;

class DecisionWorkflowService
{
    public function __construct(
        private readonly RoleScopeService $roleScopeService,
        private readonly UnitAccessService $unitAccessService,
        private readonly AuditService $auditService,
    ) {}

    public function evaluate(Risiko $risiko, ?User $actor = null): array
    {
        if ($actor) {
            $accessibleUnitIds = $this->unitAccessService->getAccessibleUnitIds($actor);
            $unitId = $risiko->asesmen?->unit_id;

            if (
                $accessibleUnitIds === null
                || $unitId === null
                || ! in_array((int) $unitId, $accessibleUnitIds, true)
            ) {
                throw new LogicException('Anda tidak memiliki akses ke risiko ini.');
            }
        }

        $ratings = $risiko->penilaianRisiko()
            ->with(['matriks.kemungkinan', 'matriks.dampak', 'matriks.tingkatRisiko'])
            ->get();
        $inherentRatings = $ratings->where('jenis_penilaian', 'INHEREN');
        $residualRatings = $ratings->where('jenis_penilaian', 'RESIDUAL');

        if ($inherentRatings->count() !== 1 || $residualRatings->count() !== 1) {
            throw new LogicException(
                'Evaluasi membutuhkan tepat satu penilaian INHEREN dan satu RESIDUAL.'
            );
        }

        $assessment = $risiko->asesmen;
        $method = $assessment?->versiMetode;
        $methodId = $assessment?->versi_metode_id;
        $inherent = $inherentRatings->first();
        $residual = $residualRatings->first();

        if (
            ! $methodId
            || ! $method?->dibekukan
            || ! $inherent?->matriks
            || ! $residual?->matriks
            || ! $this->matrixMatchesMethod($inherent->matriks, (int) $methodId)
            || ! $this->matrixMatchesMethod($residual->matriks, (int) $methodId)
        ) {
            throw new LogicException(
                'Penilaian evaluasi tidak konsisten dengan metode beku asesmen.'
            );
        }

        return [
            'risiko_id' => $risiko->id,
            'metode_id' => (int) $methodId,
            'inheren' => [
                'skor' => $inherent->matriks->skor,
                'rekomendasi' => $inherent->matriks->rekomendasi_keputusan,
                'level' => $inherent->matriks->tingkatRisiko?->kode,
            ],
            'residual' => [
                'skor' => $residual->matriks->skor,
                'rekomendasi' => $residual->matriks->rekomendasi_keputusan,
                'level' => $residual->matriks->tingkatRisiko?->kode,
            ],
        ];
    }

    private function matrixMatchesMethod(MatriksRisiko $matrix, int $methodId): bool
    {
        return (int) $matrix->versi_metode_id === $methodId
            && (int) $matrix->kemungkinan?->versi_metode_id === $methodId
            && (int) $matrix->dampak?->versi_metode_id === $methodId
            && (int) $matrix->tingkatRisiko?->versi_metode_id === $methodId;
    }

    public function store(
        Risiko $risiko,
        User $actor,
        array $data,
    ): UsulanKeputusan|KeputusanRisiko {
        return DB::transaction(function () use ($risiko, $actor, $data) {
            $locked = Risiko::query()->lockForUpdate()->findOrFail($risiko->id);
            $locked->asesmen()->lockForUpdate()->firstOrFail();
            $role = $this->roleScopeService->getActiveRoleCode($actor);
            $accessibleUnitIds = $this->unitAccessService->getAccessibleUnitIds($actor);
            $unitId = $locked->asesmen?->unit_id;

            if (
                $accessibleUnitIds === null
                || $unitId === null
                || ! in_array((int) $unitId, $accessibleUnitIds, true)
            ) {
                throw new LogicException('Anda tidak memiliki akses ke risiko ini.');
            }

            if (! in_array($role, ['KASUB', 'KABID', 'KASATKER'], true)) {
                throw new LogicException('Role Anda tidak memiliki wewenang untuk mengusulkan atau menetapkan keputusan risiko.');
            }

            $keputusanValue = strtoupper(trim((string) ($data['status_keputusan'] ?? $data['keputusan'] ?? '')));
            $alasanValue = trim((string) ($data['deskripsi_keputusan'] ?? $data['alasan'] ?? ''));
            $tindakLanjutValue = isset($data['tindak_lanjut']) ? trim((string) $data['tindak_lanjut']) : null;
            $isKasatkerAcceptReject = in_array($keputusanValue, ['ACCEPT', 'REJECT'], true);

            $proposal = (bool) ($data['usulkan'] ?? false);

            if (! $isKasatkerAcceptReject && ! $proposal) {
                $this->evaluate($locked);
            } elseif ($proposal) {
                $hasInheren = $locked->penilaianRisiko()->where('jenis_penilaian', 'INHEREN')->exists();
                if (! $hasInheren) {
                    throw new LogicException('Risiko harus memiliki penilaian INHEREN sebelum usulan keputusan diajukan.');
                }
            }

            if ($proposal && $role !== 'KASUB') {
                throw new LogicException('Hanya role KASUB yang dapat mengajukan usulan keputusan risiko.');
            }

            if (! $proposal) {
                if (! in_array($role, ['KASUB', 'KABID', 'KASATKER'], true)) {
                    throw new LogicException('Hanya role reviewer yang dapat membuat keputusan final.');
                }

                if ($isKasatkerAcceptReject && $role !== 'KASATKER') {
                    throw new LogicException('Hanya role KASATKER yang dapat menetapkan keputusan Accept/Reject.');
                }

                $existingDecision = KeputusanRisiko::query()->where('risiko_id', $locked->id)->first();

                if ($existingDecision) {
                    if ($role === 'KASATKER' && $isKasatkerAcceptReject) {
                        $existingDecision->update([
                            'diputuskan_oleh' => $actor->id,
                            'keputusan' => $keputusanValue,
                            'alasan' => $alasanValue,
                            'tindak_lanjut' => $tindakLanjutValue !== '' ? $tindakLanjutValue : null,
                            'diputuskan_pada' => now(),
                        ]);

                        $this->auditService->record(
                            'KEPUTUSAN_KASATKER_DIPERBARUI',
                            'keputusan_risiko',
                            (int) $existingDecision->id,
                            null,
                            [
                                'risiko_id' => $locked->id,
                                'keputusan' => $existingDecision->keputusan,
                                'alasan' => $existingDecision->alasan,
                                'tindak_lanjut' => $existingDecision->tindak_lanjut,
                            ]
                        );

                        return $existingDecision->fresh();
                    }

                    throw new LogicException(
                        'Keputusan final untuk risiko ini sudah tercatat.'
                    );
                }

                $decision = KeputusanRisiko::create([
                    'risiko_id' => $locked->id,
                    'diputuskan_oleh' => $actor->id,
                    'keputusan' => $keputusanValue,
                    'alasan' => $alasanValue,
                    'tindak_lanjut' => $tindakLanjutValue !== '' ? $tindakLanjutValue : null,
                    'diputuskan_pada' => now(),
                ]);

                $this->auditService->record(
                    'KEPUTUSAN_RISIKO_DIBUAT',
                    'keputusan_risiko',
                    (int) $decision->id,
                    null,
                    [
                        'risiko_id' => $locked->id,
                        'keputusan' => $decision->keputusan,
                        'alasan' => $decision->alasan,
                        'tindak_lanjut' => $decision->tindak_lanjut,
                    ]
                );

                return $decision;
            }

            $hasResidual = $locked->penilaianRisiko()->where('jenis_penilaian', 'RESIDUAL')->exists();
            $requiresMitigationReturn = in_array($keputusanValue, ['MODIFIKASI', 'TRANSFER', 'HINDARI'], true) && ! $hasResidual;
            $kembalikanKeStaff = (bool) ($data['kembalikan_ke_staff'] ?? false) || $requiresMitigationReturn;

            $proposalRecord = UsulanKeputusan::create([
                'risiko_id' => $locked->id,
                'diusulkan_oleh' => $actor->id,
                'keputusan' => $keputusanValue,
                'alasan' => $alasanValue,
                'kembalikan_ke_staff' => $kembalikanKeStaff,
                'diusulkan_pada' => now(),
            ]);

            if (
                $kembalikanKeStaff
                && $locked->asesmen
                && in_array($locked->asesmen->status, ['DRAFT', 'DIAJUKAN', 'DIREVIU'], true)
                && (int) $locked->asesmen->dibuat_oleh !== (int) $actor->id
            ) {
                $asesmenLocked = $locked->asesmen;
                $oldAsesmenStatus = $asesmenLocked->status;
                $asesmenLocked->status = 'DIKEMBALIKAN';
                $asesmenLocked->save();

                $catatanReview = $alasanValue !== ''
                    ? "[{$keputusanValue}] {$alasanValue}"
                    : "[{$keputusanValue}] Dikembalikan ke Staff untuk melengkapi rencana penanganan / mitigasi risiko.";

                ReviewAsesmen::create([
                    'asesmen_id' => $asesmenLocked->id,
                    'reviewer_id' => $actor->id,
                    'tahap' => 'KASUB',
                    'keputusan' => 'DIKEMBALIKAN',
                    'catatan' => $catatanReview,
                    'waktu' => now(),
                ]);

                $this->auditService->record(
                    'ASESMEN_DIKEMBALIKAN_UNTUK_MITIGASI',
                    'asesmen_risiko',
                    (int) $asesmenLocked->id,
                    ['status' => $oldAsesmenStatus],
                    ['status' => 'DIKEMBALIKAN', 'risiko_id' => $locked->id],
                    'Asesmen dikembalikan ke Staff dari halaman usulan keputusan risiko.'
                );
            }

            $this->auditService->record(
                'USULAN_KEPUTUSAN_RISIKO_DIBUAT',
                'usulan_keputusan',
                (int) $proposalRecord->id,
                null,
                [
                    'risiko_id' => $locked->id,
                    'keputusan' => $proposalRecord->keputusan,
                    'alasan' => $proposalRecord->alasan,
                ]
            );

            return $proposalRecord;
        });
    }
}
