<?php

namespace App\Services;

use App\Models\AsesmenRisiko;
use App\Models\Pegawai;
use App\Models\RencanaPenanganan;
use App\Models\Risiko;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use LogicException;

class RencanaPenangananService
{
    public function __construct(
        private readonly RoleScopeService $roleScopeService,
        private readonly UnitAccessService $unitAccessService,
        private readonly AuditService $auditService,
    ) {}

    public function create(
        AsesmenRisiko $asesmen,
        User $actor,
        array $data,
    ): RencanaPenanganan {
        return DB::transaction(function () use ($asesmen, $actor, $data): RencanaPenanganan {
            $lockedAssessment = AsesmenRisiko::query()
                ->lockForUpdate()
                ->findOrFail($asesmen->id);

            $role = $this->roleScopeService->getActiveRoleCode($actor);
            $accessibleUnitIds = $this->unitAccessService->getAccessibleUnitIds($actor);

            $canManagePlan = in_array($role, ['STAFF', 'KASUB'], true)
                && (int) $lockedAssessment->dibuat_oleh === (int) $actor->id;

            if (
                ! $canManagePlan
                || $accessibleUnitIds === null
                || ! in_array((int) $lockedAssessment->unit_id, $accessibleUnitIds, true)
            ) {
                throw new LogicException('User tidak berwenang membuat rencana untuk asesmen ini.');
            }

            $mitigationDecisions = ['MODIFIKASI', 'TRANSFER', 'HINDARI'];

            $hasMitigasiUsulan = $lockedAssessment->risiko()
                ->whereHas('usulanKeputusan', function ($q) use ($mitigationDecisions): void {
                    $q->whereIn('keputusan', $mitigationDecisions)
                        ->orWhere('kembalikan_ke_staff', true);
                })
                ->exists();

            $hasMitigasiKeputusan = $lockedAssessment->risiko()
                ->whereHas('keputusanRisiko', function ($q) use ($mitigationDecisions): void {
                    $q->whereIn('keputusan', $mitigationDecisions);
                })
                ->exists();

            $hasKasubReview = $lockedAssessment->review()
                ->where('tahap', 'KASUB')
                ->exists();

            $hasMatrixMitigasiRecommendation = $lockedAssessment->risiko()
                ->whereHas('penilaianRisiko.matriks', function ($q) use ($mitigationDecisions): void {
                    $q->whereIn('rekomendasi_keputusan', $mitigationDecisions);
                })
                ->exists();

            $isReturned = $lockedAssessment->status === 'DIKEMBALIKAN';

            if (
                ! $isReturned
                && ! $hasMitigasiUsulan
                && ! $hasMitigasiKeputusan
                && ! $hasKasubReview
                && ! $hasMatrixMitigasiRecommendation
            ) {
                throw new LogicException('Rencana penanganan hanya dapat dibuat setelah asesmen direview oleh Kasub atau memiliki rekomendasi mitigasi.');
            }

            $pic = Pegawai::query()->lockForUpdate()->findOrFail((int) $data['pic_id']);

            if (! $pic->aktif) {
                throw new LogicException('PIC rencana harus pegawai aktif.');
            }

            $effectivePlacement = $pic->penempatan()
                ->whereDate('mulai', '<=', today())
                ->where(function ($query): void {
                    $query->whereNull('selesai')
                        ->orWhereDate('selesai', '>=', today());
                })
                ->get();

            if (
                $effectivePlacement->count() !== 1
                || (int) $effectivePlacement->first()->unit_id !== (int) $lockedAssessment->unit_id
            ) {
                throw new LogicException('PIC harus memiliki penempatan aktif pada unit asesmen.');
            }

            $risks = Risiko::query()
                ->where('asesmen_id', $lockedAssessment->id)
                ->whereIn('id', $data['risiko_ids'])
                ->lockForUpdate()
                ->get();

            if ($risks->count() !== count(array_unique($data['risiko_ids']))) {
                throw new LogicException('Seluruh risiko harus berasal dari asesmen yang sama.');
            }

            $plan = RencanaPenanganan::create([
                'asesmen_id' => $lockedAssessment->id,
                'pic_id' => $pic->id,
                'kode' => trim($data['kode']),
                'uraian' => trim($data['uraian']),
                'target_selesai' => $data['target_selesai'],
                'kategori_penanganan' => $data['kategori_penanganan'],
                'status' => 'SEDANG_DILAKSANAKAN',
                'dibuat_pada' => now(),
            ]);

            foreach ($risks as $risk) {
                DB::table('risiko_penanganan')->insert([
                    'asesmen_id' => $lockedAssessment->id,
                    'risiko_id' => $risk->id,
                    'rencana_penanganan_id' => $plan->id,
                ]);
            }

            $this->auditService->record(
                'RENCANA_PENANGANAN_DIBUAT',
                'rencana_penanganan',
                (int) $plan->id,
                null,
                [
                    'asesmen_id' => $lockedAssessment->id,
                    'kategori_penanganan' => $plan->kategori_penanganan,
                    'risiko_ids' => $risks->pluck('id')->all(),
                ]
            );

            return $plan->load(['pic', 'risiko']);
        });
    }

    public function updateCategory(
        RencanaPenanganan $plan,
        User $actor,
        string $category,
    ): RencanaPenanganan {
        return DB::transaction(function () use ($plan, $actor, $category): RencanaPenanganan {
            $locked = RencanaPenanganan::query()->lockForUpdate()->findOrFail($plan->id);
            $role = $this->roleScopeService->getActiveRoleCode($actor);
            $accessibleUnitIds = $this->unitAccessService->getAccessibleUnitIds($actor);

            $canManagePlan = in_array($role, ['STAFF', 'KASUB'], true)
                && (int) $locked->asesmen->dibuat_oleh === (int) $actor->id;

            if (
                ! $canManagePlan
                || $accessibleUnitIds === null
                || ! in_array((int) $locked->asesmen->unit_id, $accessibleUnitIds, true)
            ) {
                throw new LogicException('User tidak berwenang mengubah rencana ini.');
            }

            if ($locked->status === 'SELESAI') {
                throw new LogicException('Kategori rencana selesai tidak dapat diubah.');
            }

            $old = $locked->kategori_penanganan;
            $locked->kategori_penanganan = $category;
            $locked->save();

            $this->auditService->record(
                'KATEGORI_RENCANA_PENANGANAN_DIUBAH',
                'rencana_penanganan',
                (int) $locked->id,
                ['kategori_penanganan' => $old],
                ['kategori_penanganan' => $category]
            );

            return $locked;
        });
    }

    public function updatePic(
        RencanaPenanganan $plan,
        User $actor,
        int $newPicId,
    ): RencanaPenanganan {
        return DB::transaction(function () use ($plan, $actor, $newPicId): RencanaPenanganan {
            $locked = RencanaPenanganan::query()
                ->with('asesmen')
                ->lockForUpdate()
                ->findOrFail($plan->id);

            $role = $this->roleScopeService->getActiveRoleCode($actor);
            $accessibleUnitIds = $this->unitAccessService->getAccessibleUnitIds($actor);

            if (
                ! in_array($role, ['STAFF', 'KASUB'], true)
                || $accessibleUnitIds === null
                || ! in_array((int) $locked->asesmen->unit_id, $accessibleUnitIds, true)
                || (int) $locked->asesmen->dibuat_oleh !== (int) $actor->id
            ) {
                throw new LogicException('User tidak berwenang mengubah PIC rencana ini.');
            }

            if ($locked->status !== 'SEDANG_DILAKSANAKAN') {
                throw new LogicException('PIC hanya dapat diubah pada rencana yang berstatus SEDANG_DILAKSANAKAN.');
            }

            $newPic = Pegawai::query()->lockForUpdate()->findOrFail($newPicId);

            if (! $newPic->aktif) {
                throw new LogicException('PIC rencana harus pegawai aktif.');
            }

            $effectivePlacement = $newPic->penempatan()
                ->whereDate('mulai', '<=', today())
                ->where(function ($query): void {
                    $query->whereNull('selesai')
                        ->orWhereDate('selesai', '>=', today());
                })
                ->get();

            if (
                $effectivePlacement->count() !== 1
                || (int) $effectivePlacement->first()->unit_id !== (int) $locked->asesmen->unit_id
            ) {
                throw new LogicException('PIC baru harus memiliki penempatan aktif pada unit asesmen.');
            }

            $oldPicId = (int) $locked->pic_id;

            if ($oldPicId === $newPicId) {
                return $locked->load(['pic', 'risiko']);
            }

            $locked->pic_id = $newPicId;
            $locked->save();

            $this->auditService->record(
                'GANTI_PIC_RENCANA_PENANGANAN',
                'rencana_penanganan',
                (int) $locked->id,
                ['pic_id' => $oldPicId],
                ['pic_id' => $newPicId],
                'Pengalihan tanggung jawab PIC rencana penanganan.'
            );

            return $locked->load(['pic', 'risiko']);
        });
    }
}
