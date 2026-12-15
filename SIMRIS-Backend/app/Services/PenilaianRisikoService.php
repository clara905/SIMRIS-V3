<?php

namespace App\Services;

use App\Models\MatriksRisiko;
use App\Models\PenilaianRisiko;
use App\Models\Risiko;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use LogicException;

class PenilaianRisikoService
{
    public function __construct(
        private readonly RoleScopeService $roleScopeService,
        private readonly UnitAccessService $unitAccessService,
        private readonly AuditService $auditService,
    ) {}

    public function create(
        Risiko $risiko,
        User $user,
        array $data,
    ): PenilaianRisiko {
        return DB::transaction(function () use (
            $risiko,
            $user,
            $data,
        ): PenilaianRisiko {
            $lockedRisiko = Risiko::query()
                ->lockForUpdate()
                ->findOrFail($risiko->id);

            $asesmen = $lockedRisiko->asesmen()
                ->lockForUpdate()
                ->firstOrFail();

            // Pastikan hanya STAFF atau KASUB pembuat asesmen yang melakukan penilaian.
            $role = $this->roleScopeService->getActiveRoleCode($user);

            if (! in_array($role, ['STAFF', 'KASUB'], true)) {
                throw new LogicException(
                    'Hanya STAFF atau KASUB yang dapat membuat penilaian risiko.'
                );
            }

            if (in_array($role, ['STAFF', 'KASUB'], true) && (int) $asesmen->dibuat_oleh !== (int) $user->id) {
                throw new LogicException(
                    'Anda hanya dapat mengisi penilaian pada asesmen yang dibuat sendiri.'
                );
            }

            // Pastikan asesmen berada dalam cakupan unit pengguna.
            $accessibleUnitIds = $this->unitAccessService
                ->getAccessibleUnitIds($user);

            if (
                $accessibleUnitIds === null
                || ! in_array(
                    (int) $asesmen->unit_id,
                    $accessibleUnitIds,
                    true
                )
            ) {
                throw new LogicException(
                    'Anda tidak memiliki akses ke unit asesmen ini.'
                );
            }

            // Penilaian hanya dapat dilakukan pada asesmen yang masih
            // dikerjakan atau telah dikembalikan untuk diperbaiki.
            if (! in_array($asesmen->status, [
                'DRAFT',
                'DIKEMBALIKAN',
            ], true)) {
                throw new LogicException(
                    'Penilaian tidak dapat ditambahkan karena asesmen '
                    .'sudah diajukan atau diproses.'
                );
            }

            if ($asesmen->versi_metode_id === null) {
                throw new LogicException(
                    'Asesmen belum memiliki versi metode risiko.'
                );
            }

            $versiMetode = $asesmen->versiMetode()
                ->lockForUpdate()
                ->first();

            if (! $versiMetode || ! $versiMetode->dibekukan) {
                throw new LogicException(
                    'Metode risiko harus dibekukan sebelum penilaian.'
                );
            }

            $matriks = $this->resolveMatriksRisiko($asesmen->versi_metode_id, $data);

            if (
                (int) $matriks->versi_metode_id
                !== (int) $asesmen->versi_metode_id
            ) {
                throw new LogicException(
                    'Matriks risiko tidak berasal dari versi metode '
                    .'yang digunakan asesmen.'
                );
            }

            if (
                (int) $matriks->kemungkinan->versi_metode_id
                !== (int) $asesmen->versi_metode_id
                || (int) $matriks->dampak->versi_metode_id
                !== (int) $asesmen->versi_metode_id
                || (int) $matriks->tingkatRisiko->versi_metode_id
                !== (int) $asesmen->versi_metode_id
            ) {
                throw new LogicException(
                    'Komponen matriks tidak konsisten dengan versi metode.'
                );
            }

            $alasanK = filled($data['alasan_kemungkinan'] ?? null) ? $data['alasan_kemungkinan'] : '-';
            $alasanD = filled($data['alasan_dampak'] ?? null) ? $data['alasan_dampak'] : '-';
            $kesimpulan = filled($data['kesimpulan'] ?? null) ? $data['kesimpulan'] : '-';

            $existing = PenilaianRisiko::query()
                ->where('risiko_id', $lockedRisiko->id)
                ->where('jenis_penilaian', $data['jenis_penilaian'])
                ->lockForUpdate()
                ->first();

            if ($existing) {
                $existing->update([
                    'matriks_id' => $matriks->id,
                    'dinilai_oleh' => $user->id,
                    'alasan_kemungkinan' => $alasanK,
                    'alasan_dampak' => $alasanD,
                    'kesimpulan' => $kesimpulan,
                    'dinilai_pada' => now(),
                ]);

                $penilaian = $existing->fresh();

                $this->auditService->record(
                    'PENILAIAN_RISIKO_DIPERBARUI',
                    'PENILAIAN_RISIKO',
                    $penilaian->id,
                    null,
                    [
                        'risiko_id' => $lockedRisiko->id,
                        'asesmen_id' => $asesmen->id,
                        'matriks_id' => $matriks->id,
                        'jenis_penilaian' => $penilaian->jenis_penilaian,
                    ],
                );
            } else {
                $penilaian = PenilaianRisiko::create([
                    'risiko_id' => $lockedRisiko->id,
                    'matriks_id' => $matriks->id,
                    'dinilai_oleh' => $user->id,
                    'jenis_penilaian' => $data['jenis_penilaian'],
                    'alasan_kemungkinan' => $alasanK,
                    'alasan_dampak' => $alasanD,
                    'kesimpulan' => $kesimpulan,
                    'dinilai_pada' => now(),
                ]);

                $this->auditService->record(
                    'PENILAIAN_RISIKO_DIBUAT',
                    'PENILAIAN_RISIKO',
                    $penilaian->id,
                    null,
                    [
                        'risiko_id' => $lockedRisiko->id,
                        'asesmen_id' => $asesmen->id,
                        'matriks_id' => $matriks->id,
                        'jenis_penilaian' => $penilaian->jenis_penilaian,
                    ],
                );
            }

            return $penilaian->load([
                'matriks.kemungkinan',
                'matriks.dampak',
                'matriks.tingkatRisiko',
                'penilai.pegawai',
            ]);
        });
    }

    private function resolveMatriksRisiko(int $versiMetodeId, array $data): MatriksRisiko
    {
        if (! empty($data['matriks_id'])) {
            return MatriksRisiko::query()
                ->with(['kemungkinan', 'dampak', 'tingkatRisiko'])
                ->lockForUpdate()
                ->findOrFail((int) $data['matriks_id']);
        }

        $nilaiK = (int) ($data['nilai_kemungkinan'] ?? 0);
        $nilaiD = (int) ($data['nilai_dampak'] ?? 0);

        $matriks = MatriksRisiko::query()
            ->with(['kemungkinan', 'dampak', 'tingkatRisiko'])
            ->where('versi_metode_id', $versiMetodeId)
            ->whereHas('kemungkinan', fn ($q) => $q->where('nilai', $nilaiK))
            ->whereHas('dampak', fn ($q) => $q->where('nilai', $nilaiD))
            ->lockForUpdate()
            ->first();

        if (! $matriks) {
            throw new LogicException(
                "Sel matriks risiko untuk K{$nilaiK} x D{$nilaiD} tidak ditemukan pada versi metode asesmen ini."
            );
        }

        return $matriks;
    }
}
