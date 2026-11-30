<?php

namespace App\Services;

use App\Models\KontrolKeamanan;
use App\Models\Risiko;
use App\Models\SopVersi;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use LogicException;

class ControlMappingService
{
    public function __construct(
        private readonly RoleScopeService $roleScopeService,
        private readonly UnitAccessService $unitAccessService,
        private readonly AuditService $auditService,
    ) {}

    private function assertStaffScope(User $actor, int $assessmentUnitId): void
    {
        if ($this->roleScopeService->getActiveRoleCode($actor) !== 'STAFF') {
            throw new LogicException('Hanya STAFF yang dapat mengelola pemetaan.');
        }

        $accessible = $this->unitAccessService->getAccessibleUnitIds($actor);

        if (
            $accessible === null
            || ! in_array($assessmentUnitId, $accessible, true)
        ) {
            throw new LogicException('Anda tidak memiliki akses ke unit asesmen ini.');
        }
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
            $this->assertStaffScope($actor, $assessmentUnitId);

            $control = KontrolKeamanan::query()
                ->lockForUpdate()
                ->findOrFail($controlId);

            if (! $control->aktif) {
                throw new LogicException('Kontrol keamanan harus aktif.');
            }

            if ((int) $control->unit_pemilik_id !== $assessmentUnitId) {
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
            $this->assertStaffScope($actor, $unitId);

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
                ) {
                    throw new LogicException('Anda tidak memiliki akses ke SOA risiko ini.');
                }
            }
        }

        $rows = DB::table('risiko_kontrol as rk')
            ->join('kontrol_keamanan as k', 'k.id', '=', 'rk.kontrol_id')
            ->join('standar_kontrol as skm', 'skm.id', '=', 'k.standar_kontrol_id')
            ->leftJoin('sop_kontrol as sk', function ($join): void {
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
                            ->whereColumn(
                                'active_sop.unit_pemilik_id',
                                'k.unit_pemilik_id'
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
            ->leftJoin('sop as s', function ($join): void {
                $join->on('s.id', '=', 'sv.sop_id')
                    ->whereColumn('s.unit_pemilik_id', 'k.unit_pemilik_id');
            })
            ->where('rk.risiko_id', $risiko->id)
            ->where('k.aktif', true)
            ->where('k.unit_pemilik_id', $risiko->asesmen->unit_id)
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
