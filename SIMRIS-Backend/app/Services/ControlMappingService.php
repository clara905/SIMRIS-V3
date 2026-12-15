<?php

namespace App\Services;

use App\Models\KontrolKeamanan;
use App\Models\Risiko;
use App\Models\SopVersi;
use App\Models\UnitOrganisasi;
use App\Models\User;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Support\Facades\DB;
use LogicException;

class ControlMappingService
{
    public function __construct(
        private readonly RoleScopeService $roleScopeService,
        private readonly UnitAccessService $unitAccessService,
        private readonly AuditService $auditService,
    ) {}

    private function assertRiskAuthorScope(User $actor, Risiko $risk): void
    {
        $role = $this->roleScopeService->getActiveRoleCode($actor);
        $asesmen = $risk->asesmen;
        $assessmentUnitId = (int) $asesmen->unit_id;

        if (! in_array($role, ['STAFF', 'KASUB'], true)) {
            throw new LogicException('Hanya STAFF atau KASUB pembuat asesmen yang dapat mengelola pemetaan kontrol risiko.');
        }

        if (in_array($role, ['STAFF', 'KASUB'], true) && (int) $asesmen->dibuat_oleh !== (int) $actor->id) {
            throw new LogicException('Anda hanya dapat memetakan kontrol pada asesmen yang dibuat sendiri.');
        }

        if (! in_array($asesmen->status, ['DRAFT', 'DIKEMBALIKAN'], true)) {
            throw new LogicException('Pemetaan kontrol hanya dapat diubah saat asesmen berstatus DRAFT atau DIKEMBALIKAN.');
        }

        $accessible = $this->unitAccessService->getAccessibleUnitIds($actor);

        if (
            $accessible === null
            || ! in_array($assessmentUnitId, $accessible, true)
        ) {
            throw new LogicException('Anda tidak memiliki akses ke unit asesmen ini.');
        }
    }

    private function assertKasubScope(User $actor, int $unitId): void
    {
        if ($this->roleScopeService->getActiveRoleCode($actor) !== 'KASUB') {
            throw new AuthorizationException('Hanya role KASUB yang memiliki wewenang memetakan SOP ke kontrol.');
        }

        $accessible = $this->unitAccessService->getAccessibleUnitIds($actor);

        if (
            $accessible === null
            || ! in_array($unitId, $accessible, true)
        ) {
            throw new AuthorizationException('Unit SOP berada di luar cakupan wewenang KASUB.');
        }
    }

    /**
     * @return int[]
     */
    private function getAllowedControlUnitIds(int $assessmentUnitId): array
    {
        $unitIds = [$assessmentUnitId];
        $unit = UnitOrganisasi::query()->find($assessmentUnitId);

        if ($unit && $unit->parent_id !== null) {
            $parentBidang = UnitOrganisasi::query()
                ->whereKey($unit->parent_id)
                ->where('aktif', true)
                ->where('jenis', 'BIDANG')
                ->first();

            if ($parentBidang) {
                $unitIds[] = (int) $parentBidang->id;
            }
        }

        return array_values(array_unique($unitIds));
    }

    public function mapRiskControl(
        Risiko $risiko,
        User $actor,
        int $controlId,
        string $description,
    ): void {
        DB::transaction(function () use (
            $risiko,
            $actor,
            $controlId,
            $description,
        ): void {
            $lockedRisk = Risiko::query()->with('asesmen')->lockForUpdate()->findOrFail($risiko->id);
            $assessmentUnitId = (int) $lockedRisk->asesmen->unit_id;
            $this->assertRiskAuthorScope($actor, $lockedRisk);

            $control = KontrolKeamanan::query()
                ->lockForUpdate()
                ->findOrFail($controlId);

            if (! $control->aktif) {
                throw new LogicException('Kontrol keamanan harus aktif.');
            }

            $allowedControlUnitIds = $this->getAllowedControlUnitIds($assessmentUnitId);

            if (! in_array((int) $control->unit_pemilik_id, $allowedControlUnitIds, true)) {
                throw new LogicException('Kontrol harus milik unit asesmen yang sama.');
            }

            $exists = DB::table('risiko_kontrol')
                ->where('risiko_id', $lockedRisk->id)
                ->where('kontrol_id', $control->id)
                ->exists();

            if ($exists) {
                throw new LogicException('Kontrol sudah dipetakan ke risiko ini.');
            }

            DB::table('risiko_kontrol')->insert([
                'risiko_id' => $lockedRisk->id,
                'kontrol_id' => $control->id,
                'kode_snapshot' => $control->kode,
                'nama_snapshot' => $control->nama,
                'deskripsi_snapshot' => $control->deskripsi,
                'uraian_penerapan' => trim($description),
            ]);

            $this->auditService->record(
                'RISIKO_KONTROL_DIPETAKAN',
                'risiko_kontrol',
                (int) $lockedRisk->id,
                null,
                [
                    'risiko_id' => $lockedRisk->id,
                    'kontrol_id' => $control->id,
                    'kontrol_kode' => $control->kode,
                ]
            );
        });
    }

    public function mapSopControl(
        SopVersi $sopVersion,
        User $actor,
        int $controlId,
    ): void {
        DB::transaction(function () use ($sopVersion, $actor, $controlId): void {
            $lockedVersion = SopVersi::query()->with('sop')->lockForUpdate()->findOrFail($sopVersion->id);
            $unitId = (int) $lockedVersion->sop->unit_pemilik_id;
            $this->assertKasubScope($actor, $unitId);

            if (
                ! $lockedVersion->sop->aktif
                || $lockedVersion->tanggal_berlaku->isAfter(today())
            ) {
                throw new LogicException('SOP harus aktif dan sudah berlaku.');
            }

            $control = KontrolKeamanan::query()->lockForUpdate()->findOrFail($controlId);

            if (! $control->aktif) {
                throw new LogicException('Kontrol keamanan harus aktif.');
            }

            if ((int) $control->unit_pemilik_id !== $unitId) {
                throw new LogicException('Kontrol harus milik unit SOP yang sama.');
            }

            $exists = DB::table('sop_kontrol')
                ->where('sop_versi_id', $lockedVersion->id)
                ->where('kontrol_id', $control->id)
                ->exists();

            if ($exists) {
                throw new LogicException('Kontrol sudah dipetakan ke versi SOP ini.');
            }

            DB::table('sop_kontrol')->insert([
                'sop_versi_id' => $lockedVersion->id,
                'kontrol_id' => $control->id,
            ]);

            $this->auditService->record(
                'SOP_KONTROL_DIPETAKAN',
                'sop_kontrol',
                (int) $lockedVersion->id,
                null,
                [
                    'sop_versi_id' => $lockedVersion->id,
                    'kontrol_id' => $control->id,
                ]
            );
        });
    }

    public function soa(Risiko $risiko, ?User $actor = null): array
    {
        if ($actor) {
            $unitId = (int) $risiko->asesmen->unit_id;
            $role = $this->roleScopeService->getActiveRoleCode($actor);

            if ($role !== 'SUPER_ADMIN') {
                $accessible = $this->unitAccessService->getAccessibleUnitIds($actor);

                if (
                    $accessible === null
                    || ! in_array($unitId, $accessible, true)
                    || ($role === 'STAFF' && (int) $risiko->asesmen->dibuat_oleh !== (int) $actor->id)
                ) {
                    throw new LogicException('Anda tidak memiliki akses ke SOA risiko ini.');
                }
            }
        }

        $allowedControlUnitIds = $this->getAllowedControlUnitIds((int) $risiko->asesmen->unit_id);

        $rows = DB::table('risiko_kontrol as rk')
            ->join('kontrol_keamanan as k', 'k.id', '=', 'rk.kontrol_id')
            ->join('standar_kontrol as skm', 'skm.id', '=', 'k.standar_kontrol_id')
            ->leftJoin('sop_kontrol as sk', function ($join) use ($allowedControlUnitIds): void {
                $join->on('sk.kontrol_id', '=', 'k.id')
                    ->whereIn(
                        'sk.sop_versi_id',
                        DB::table('sop_versi as effective_version')
                            ->join(
                                'sop as active_sop',
                                'active_sop.id',
                                '=',
                                'effective_version.sop_id'
                            )
                            ->where('active_sop.aktif', true)
                            ->whereIn(
                                'active_sop.unit_pemilik_id',
                                $allowedControlUnitIds
                            )
                            ->whereDate(
                                'effective_version.tanggal_berlaku',
                                '<=',
                                today()->toDateString()
                            )
                            ->select('effective_version.id')
                    );
            })
            ->leftJoin('sop_versi as sv', 'sv.id', '=', 'sk.sop_versi_id')
            ->leftJoin('sop as s', function ($join) use ($allowedControlUnitIds): void {
                $join->on('s.id', '=', 'sv.sop_id')
                    ->whereIn('s.unit_pemilik_id', $allowedControlUnitIds);
            })
            ->where('rk.risiko_id', $risiko->id)
            ->where('k.aktif', true)
            ->whereIn('k.unit_pemilik_id', $allowedControlUnitIds)
            ->select(
                'k.id',
                'rk.kode_snapshot as kode',
                'rk.nama_snapshot as nama',
                'rk.deskripsi_snapshot as deskripsi',
                'rk.uraian_penerapan',
                's.kode as sop_kode',
                's.judul as sop_judul',
                'sv.nomor_versi',
                'k.kode as kontrol_kode_urut',
            )
            ->distinct();

        $rows = DB::query()
            ->fromSub($rows, 'soa_rows')
            ->select(
                'id',
                'kode',
                'nama',
                'deskripsi',
                'uraian_penerapan',
                'sop_kode',
                'sop_judul',
                'nomor_versi',
            )
            ->orderBy('kontrol_kode_urut')
            ->get();

        return [
            'risiko_id' => $risiko->id,
            'kontrol' => $rows,
        ];
    }
}
