<?php

namespace App\Services;

use App\Models\Ancaman;
use App\Models\AsesmenRisiko;
use App\Models\Aset;
use App\Models\Kerentanan;
use App\Models\Pegawai;
use App\Models\Risiko;
use App\Models\RisikoAset;
use App\Models\SumberAncaman;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use LogicException;

class RiskIdentificationService
{
    public function __construct(
        private readonly RoleScopeService $roleScopeService,
        private readonly UnitAccessService $unitAccessService,
        private readonly AuditService $auditService,
    ) {}

    public function create(
        AsesmenRisiko $asesmen,
        User $user,
        array $data,
    ): Risiko {
        return DB::transaction(function () use (
            $asesmen,
            $user,
            $data,
        ): Risiko {
            $lockedAssessment = AsesmenRisiko::query()
                ->with(['unit'])
                ->lockForUpdate()
                ->findOrFail($asesmen->id);

            $role = $this->roleScopeService->getActiveRoleCode($user);

            if (! in_array($role, ['STAFF', 'KASUB'], true)) {
                throw new LogicException(
                    'Hanya STAFF atau KASUB yang dapat membuat identifikasi risiko.'
                );
            }

            if (in_array($role, ['STAFF', 'KASUB'], true) && (int) $lockedAssessment->dibuat_oleh !== (int) $user->id) {
                throw new LogicException(
                    'Anda hanya dapat menambah risiko pada asesmen yang dibuat sendiri.'
                );
            }

            $accessibleUnitIds = $this->unitAccessService
                ->getAccessibleUnitIds($user);

            if (
                $accessibleUnitIds === null
                || ! in_array(
                    (int) $lockedAssessment->unit_id,
                    $accessibleUnitIds,
                    true
                )
            ) {
                throw new LogicException(
                    'Anda tidak memiliki akses ke asesmen ini.'
                );
            }

            if (! in_array($lockedAssessment->status, [
                'DRAFT',
                'DIKEMBALIKAN',
            ], true)) {
                throw new LogicException(
                    'Identifikasi risiko hanya dapat dibuat pada asesmen DRAFT atau DIKEMBALIKAN.'
                );
            }

            $asset = Aset::query()
                ->with(['kategori', 'klasifikasiInformasi', 'unitPemilik'])
                ->lockForUpdate()
                ->findOrFail((int) $data['aset_idx']);

            $effectiveUnitId = $this->roleScopeService
                ->getEffectiveUnitId($user);

            if (
                $effectiveUnitId === null
                || (int) $asset->unit_pemilik_id !== $effectiveUnitId
            ) {
                throw new LogicException(
                    'Aset tidak berada pada subbidang Staff aktif.'
                );
            }

            if (
                ! $asset->unitPemilik
                || ! $asset->unitPemilik->aktif
                || $asset->unitPemilik->jenis !== 'SUBBIDANG'
            ) {
                throw new LogicException(
                    'Aset tidak memiliki SUBBIDANG pemilik aktif.'
                );
            }

            $completedPeriode = DB::table('risiko_aset')
                ->join('risiko', 'risiko.id', '=', 'risiko_aset.risiko_id')
                ->join('asesmen_risiko', 'asesmen_risiko.id', '=', 'risiko.asesmen_id')
                ->join('periode_penilaian', 'periode_penilaian.id', '=', 'asesmen_risiko.periode_id')
                ->where('risiko_aset.aset_idx', $asset->idx)
                ->where('asesmen_risiko.periode_id', '!=', (int) $lockedAssessment->periode_id)
                ->whereIn('periode_penilaian.status', ['SELESAI', 'DITUTUP'])
                ->select('periode_penilaian.nama_periode', 'periode_penilaian.status')
                ->first();

            if ($completedPeriode) {
                throw new LogicException(
                    "Aset '{$asset->nama}' sudah dinilai pada periode '{$completedPeriode->nama_periode}' yang berstatus {$completedPeriode->status}, sehingga tidak dapat dinilai kembali di periode baru."
                );
            }

            $ancaman = Ancaman::query()->findOrFail((int) $data['ancaman_id']);
            $resolvedSumberIds = $this->resolveSumberAncamanIds($ancaman, $data);
            Kerentanan::query()->findOrFail((int) $data['kerentanan_id']);

            $riskOwner = Pegawai::query()
                ->with('penempatan')
                ->lockForUpdate()
                ->findOrFail((int) $data['pemilik_risiko_id']);

            if (! $riskOwner->aktif) {
                throw new LogicException(
                    'Pemilik risiko harus merupakan pegawai aktif.'
                );
            }

            $ownerPlacement = $riskOwner->penempatan()
                ->whereDate('mulai', '<=', today())
                ->where(function ($query) {
                    $query->whereNull('selesai')
                        ->orWhereDate('selesai', '>=', today());
                })
                ->lockForUpdate()
                ->get();

            if (
                $ownerPlacement->count() !== 1
                || (int) $ownerPlacement->first()->unit_id !== $effectiveUnitId
            ) {
                throw new LogicException(
                    'Pemilik risiko harus memiliki penempatan aktif pada subbidang Staff.'
                );
            }

            $duplicateCode = Risiko::query()
                ->where('asesmen_id', $lockedAssessment->id)
                ->where('kode', trim($data['kode']))
                ->exists();

            if ($duplicateCode) {
                throw new LogicException(
                    'Kode risiko sudah digunakan pada asesmen yang sama.'
                );
            }

            $risk = Risiko::query()->create([
                'asesmen_id' => $lockedAssessment->id,
                'ancaman_id' => (int) $data['ancaman_id'],
                'sumber_ancaman_id' => $resolvedSumberIds[0],
                'kerentanan_id' => (int) $data['kerentanan_id'],
                'pemilik_risiko_id' => (int) $data['pemilik_risiko_id'],
                'dibuat_oleh' => $user->id,
                'kode' => trim($data['kode']),
                'skenario' => $data['skenario'],
                'uraian_kerentanan' => $data['uraian_kerentanan'],
                'uraian_dampak' => $data['uraian_dampak'],
                'arah_dampak' => (bool) $data['arah_dampak'],
                'dibuat_pada' => now(),
            ]);

            $risk->sumberAncamanList()->sync($resolvedSumberIds);

            $assetRelation = RisikoAset::query()->create([
                'risiko_id' => $risk->id,
                'aset_idx' => $asset->idx,
                'kode_aset_snapshot' => $asset->kode_aset,
                'nama_aset_snapshot' => $asset->nama,
                'kategori_snapshot' => $asset->kategori?->nama,
                'klasifikasi_snapshot' => $asset->klasifikasiInformasi?->nama,
                'unit_pemilik_snapshot' => $asset->unitPemilik?->nama,
                'lokasi_snapshot' => $asset->lokasi,
                'kondisi_snapshot' => $asset->kondisi,
                'direkam_pada' => now(),
            ]);

            $this->auditService->record(
                'IDENTIFIKASI_RISIKO_DIBUAT',
                'risiko',
                (int) $risk->id,
                null,
                [
                    'asesmen_id' => $lockedAssessment->id,
                    'kode' => $risk->kode,
                    'aset_idx' => $asset->idx,
                    'snapshot_aset' => [
                        'kode_aset_snapshot' => $assetRelation->kode_aset_snapshot,
                        'nama_aset_snapshot' => $assetRelation->nama_aset_snapshot,
                        'kategori_snapshot' => $assetRelation->kategori_snapshot,
                        'klasifikasi_snapshot' => $assetRelation->klasifikasi_snapshot,
                        'unit_pemilik_snapshot' => $assetRelation->unit_pemilik_snapshot,
                        'lokasi_snapshot' => $assetRelation->lokasi_snapshot,
                        'kondisi_snapshot' => $assetRelation->kondisi_snapshot,
                    ],
                ],
                'Identifikasi risiko dan snapshot aset disimpan.'
            );

            return $risk->load([
                'sumberAncaman',
                'sumberAncamanList:id,kode,nama',
                'risikoAset',
                'buktiKondisiAset',
            ]);
        });
    }

    /**
     * Resolve threat source IDs from explicit list, single ID, or threat mapping.
     *
     * @return list<int>
     */
    private function resolveSumberAncamanIds(Ancaman $ancaman, array $data): array
    {
        if (! empty($data['sumber_ancaman_ids']) && is_array($data['sumber_ancaman_ids'])) {
            $ids = array_values(array_unique(array_map('intval', $data['sumber_ancaman_ids'])));
        } elseif (! empty($data['sumber_ancaman_id'])) {
            $ids = [(int) $data['sumber_ancaman_id']];
        } else {
            $ids = $ancaman->sumberAncaman()
                ->pluck('sumber_ancaman.id')
                ->map(fn ($id) => (int) $id)
                ->unique()
                ->values()
                ->all();
        }

        if ($ids === []) {
            throw new LogicException(
                'Sumber ancaman wajib dipilih atau dipetakan pada ancaman terkait.'
            );
        }

        $existingCount = SumberAncaman::query()->whereIn('id', $ids)->count();
        if ($existingCount !== count($ids)) {
            throw new LogicException(
                'Sebagian sumber ancaman tidak ditemukan.'
            );
        }

        return $ids;
    }
}
