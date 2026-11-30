<?php

namespace App\Services;

use App\Exceptions\ActivePicConflictException;
use App\Models\Pegawai;
use App\Models\PenempatanPegawai;
use App\Models\PengajuanPemindahan;
use App\Models\RencanaPenanganan;
use App\Models\User;
use App\Models\UserRoleScope;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Facades\DB;
use LogicException;

class PengajuanPemindahanActivationService
{
    public function __construct(
        private readonly AuditService $auditService
    ) {}

    public function activateDue(): int
    {
        $activatedCount = 0;

        PengajuanPemindahan::query()
            ->where('status', PengajuanPemindahan::STATUS_DISETUJUI)
            ->whereNull('diaktifkan_pada')
            ->whereDate('tanggal_efektif', '<=', today()->toDateString())
            ->select('id')
            ->chunkById(100, function (Collection $submissions) use (&$activatedCount): void {
                foreach ($submissions as $submission) {
                    if ($this->activate((int) $submission->id)) {
                        $activatedCount++;
                    }
                }
            });

        return $activatedCount;
    }

    private function activate(int $submissionId): bool
    {
        return DB::transaction(function () use ($submissionId): bool {
            $submission = PengajuanPemindahan::query()
                ->lockForUpdate()
                ->find($submissionId);

            if (
                ! $submission
                || $submission->status !== PengajuanPemindahan::STATUS_DISETUJUI
                || $submission->diaktifkan_pada !== null
            ) {
                return false;
            }

            $effectiveAt = CarbonImmutable::parse(
                $submission->tanggal_efektif
            )->startOfDay();

            if ($effectiveAt->isAfter(today()->startOfDay())) {
                return false;
            }

            if (
                $submission->role_baru_id === null
                || $submission->unit_scope_baru_id === null
            ) {
                throw new LogicException(
                    'Pengajuan disetujui tidak memiliki role dan scope tujuan.'
                );
            }

            $pegawai = Pegawai::query()
                ->lockForUpdate()
                ->findOrFail($submission->pegawai_id);

            $activePlans = RencanaPenanganan::query()
                ->where('pic_id', $pegawai->id)
                ->where('status', 'SEDANG_DILAKSANAKAN')
                ->get(['id', 'kode', 'asesmen_id']);

            if ($activePlans->isNotEmpty()) {
                throw new ActivePicConflictException(
                    'Aktivasi pemindahan gagal karena pegawai masih menjadi PIC pada rencana penanganan aktif.',
                    $activePlans->map(fn ($plan) => [
                        'id' => (int) $plan->id,
                        'kode' => $plan->kode,
                        'asesmen_id' => (int) $plan->asesmen_id,
                    ])
                );
            }

            $this->assertPlacementIsEffective($submission, $effectiveAt);

            $user = User::query()
                ->where('pegawai_id', $pegawai->id)
                ->lockForUpdate()
                ->first();

            if (! $user) {
                throw new LogicException(
                    'Akun pegawai tidak ditemukan saat aktivasi pemindahan.'
                );
            }

            $this->assertRoleScopeIsEffective(
                $submission,
                $user,
                $effectiveAt
            );

            $activatedAt = now();
            $activeKey = $submission->aktif_key;

            $submission->update([
                'diaktifkan_pada' => $activatedAt,
                'aktif_key' => null,
            ]);

            $this->auditService->record(
                aksi: 'AKTIFKAN_PENGAJUAN_PEMINDAHAN',
                entitas: 'pengajuan_pemindahan',
                entitasId: $submission->id,
                dataLama: [
                    'status' => $submission->status,
                    'aktif_key' => $activeKey,
                    'diaktifkan_pada' => null,
                ],
                dataBaru: [
                    'status' => $submission->status,
                    'pegawai_id' => $pegawai->id,
                    'unit_asal_id' => $submission->unit_asal_id,
                    'unit_tujuan_id' => $submission->unit_tujuan_id,
                    'role_baru_id' => $submission->role_baru_id,
                    'unit_scope_baru_id' => $submission->unit_scope_baru_id,
                    'tanggal_efektif' => $effectiveAt->toDateString(),
                    'aktif_key' => null,
                    'diaktifkan_pada' => $activatedAt->toISOString(),
                ],
                catatan: 'Placement dan scope bertanggal efektif telah berlaku.',
            );

            return true;
        }, attempts: 5);
    }

    private function assertPlacementIsEffective(
        PengajuanPemindahan $submission,
        CarbonImmutable $effectiveAt
    ): void {
        $effectivePlacements = PenempatanPegawai::query()
            ->where('pegawai_id', $submission->pegawai_id)
            ->whereDate('mulai', '<=', $effectiveAt->toDateString())
            ->where(function ($query) use ($effectiveAt): void {
                $query->whereNull('selesai')
                    ->orWhereDate('selesai', '>=', $effectiveAt->toDateString());
            })
            ->lockForUpdate()
            ->get();

        if (
            $effectivePlacements->count() !== 1
            || (int) $effectivePlacements->first()->unit_id
                !== (int) $submission->unit_tujuan_id
            || $effectivePlacements->first()->mulai?->toDateString()
                !== $effectiveAt->toDateString()
        ) {
            throw new LogicException(
                'Placement tujuan pemindahan tidak konsisten dengan tanggal efektif yang disetujui.'
            );
        }

        $previousPlacements = PenempatanPegawai::query()
            ->where('pegawai_id', $submission->pegawai_id)
            ->where('unit_id', $submission->unit_asal_id)
            ->whereDate('selesai', $effectiveAt->subDay()->toDateString())
            ->lockForUpdate()
            ->get();

        if ($previousPlacements->count() !== 1) {
            throw new LogicException(
                'Placement asal tidak berakhir tepat sebelum tanggal efektif pemindahan.'
            );
        }
    }

    private function assertRoleScopeIsEffective(
        PengajuanPemindahan $submission,
        User $user,
        CarbonImmutable $effectiveAt
    ): void {
        $effectiveScope = UserRoleScope::query()
            ->where('user_id', $user->id)
            ->where('role_id', $submission->role_baru_id)
            ->where('unit_id', $submission->unit_scope_baru_id)
            ->where('mulai', $effectiveAt->format('Y-m-d H:i:s'))
            ->whereNull('selesai')
            ->lockForUpdate()
            ->first();

        if (! $effectiveScope) {
            throw new LogicException(
                'Role scope tujuan tidak konsisten dengan keputusan pemindahan.'
            );
        }

        $activeScopes = UserRoleScope::query()
            ->where('user_id', $user->id)
            ->where('mulai', '<=', $effectiveAt->format('Y-m-d H:i:s'))
            ->where(function ($query) use ($effectiveAt): void {
                $query->whereNull('selesai')
                    ->orWhere('selesai', '>', $effectiveAt->format('Y-m-d H:i:s'));
            })
            ->lockForUpdate()
            ->get();

        if (
            $activeScopes->count() !== 1
            || (int) $activeScopes->first()->id !== (int) $effectiveScope->id
        ) {
            throw new LogicException(
                'Role scope aktif tidak konsisten pada tanggal efektif pemindahan.'
            );
        }
    }
}
