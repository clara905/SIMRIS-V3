<?php

namespace App\Services;

use App\Models\PenempatanPegawai;
use App\Models\PengajuanPemindahan;
use App\Models\UnitOrganisasi;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Database\QueryException;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use LogicException;
use Throwable;

class PengajuanPemindahanService
{
    public function __construct(
        private readonly DokumenService $dokumenService,
        private readonly AuditService $auditService,
    ) {}

    public function create(
        User $actor,
        int $unitTujuanId,
        string $tanggalEfektif,
        UploadedFile $dokumen,
        ?string $catatan = null,
    ): PengajuanPemindahan {
        return DB::transaction(function () use (
            $actor,
            $unitTujuanId,
            $tanggalEfektif,
            $dokumen,
            $catatan,
        ): PengajuanPemindahan {
            $lockedActor = User::query()
                ->with('pegawai')
                ->lockForUpdate()
                ->findOrFail($actor->id);

            if (
                ! $lockedActor->aktif
                || ! $lockedActor->pegawai_id
                || ! $lockedActor->pegawai
                || ! $lockedActor->pegawai->aktif
            ) {
                throw new LogicException(
                    'Pegawai pemohon harus aktif dan terhubung dengan akun.'
                );
            }

            $pegawai = $lockedActor->pegawai;

            $placements = PenempatanPegawai::query()
                ->with('unit')
                ->where('pegawai_id', $pegawai->id)
                ->whereDate('mulai', '<=', today())
                ->where(function ($query): void {
                    $query
                        ->whereNull('selesai')
                        ->orWhereDate('selesai', '>=', today());
                })
                ->lockForUpdate()
                ->get();

            if ($placements->count() !== 1) {
                throw new LogicException(
                    'Pegawai harus memiliki tepat satu penempatan aktif.'
                );
            }

            $unitAsal = $placements->first()->unit;

            if (
                ! $unitAsal
                || ! $unitAsal->aktif
            ) {
                throw new LogicException(
                    'Unit asal penempatan pegawai tidak valid.'
                );
            }

            $unitTujuan = UnitOrganisasi::query()
                ->lockForUpdate()
                ->whereKey($unitTujuanId)
                ->where('aktif', true)
                ->first();

            if (! $unitTujuan) {
                throw new LogicException(
                    'Unit tujuan tidak ditemukan atau tidak aktif.'
                );
            }

            if ((int) $unitTujuan->id === (int) $unitAsal->id) {
                throw new LogicException(
                    'Unit tujuan harus berbeda dengan unit asal.'
                );
            }

            $tanggal = CarbonImmutable::createFromFormat(
                'Y-m-d',
                $tanggalEfektif
            )?->startOfDay();

            if (
                ! $tanggal
                || $tanggal->toDateString() !== $tanggalEfektif
                || $tanggal->lessThan(today()->startOfDay())
            ) {
                throw new LogicException(
                    'Tanggal efektif tidak boleh berada di masa lalu.'
                );
            }

            $placementStart = $placements->first()->mulai;

            if (
                $placementStart
                && $tanggal->lessThanOrEqualTo(
                    CarbonImmutable::parse($placementStart)
                )
            ) {
                throw new LogicException(
                    'Tanggal efektif harus setelah tanggal mulai penempatan aktif.'
                );
            }

            $activeKey = 'pegawai:'.$pegawai->id;

            $activeSubmission = PengajuanPemindahan::query()
                ->where('aktif_key', $activeKey)
                ->whereIn('status', [
                    PengajuanPemindahan::STATUS_MENUNGGU,
                    PengajuanPemindahan::STATUS_DISETUJUI,
                ])
                ->lockForUpdate()
                ->exists();

            if ($activeSubmission) {
                throw new LogicException(
                    'Pegawai masih memiliki pengajuan pemindahan aktif.'
                );
            }

            $storedDocument = null;

            try {
                $storedDocument = $this->dokumenService->upload(
                    $lockedActor,
                    $unitAsal,
                    $dokumen,
                    'Dokumen pemindahan pegawai '.$pegawai->nama,
                    'PEMINDAHAN_PEGAWAI'
                );

                $submission = PengajuanPemindahan::create([
                    'pegawai_id' => $pegawai->id,
                    'unit_asal_id' => $unitAsal->id,
                    'unit_tujuan_id' => $unitTujuan->id,
                    'dokumen_id' => $storedDocument->id,
                    'diajukan_oleh' => $lockedActor->id,
                    'diproses_oleh' => null,
                    'role_baru_id' => null,
                    'unit_scope_baru_id' => null,
                    'tanggal_efektif' => $tanggal->toDateString(),
                    'status' => PengajuanPemindahan::STATUS_MENUNGGU,
                    'catatan' => $catatan ? trim($catatan) : null,
                    'diajukan_pada' => now(),
                    'diproses_pada' => null,
                    'dibatalkan_pada' => null,
                    'diaktifkan_pada' => null,
                    'aktif_key' => $activeKey,
                ]);

                $this->auditService->record(
                    aksi: 'AJUKAN_PENGAJUAN_PEMINDAHAN',
                    entitas: 'pengajuan_pemindahan',
                    entitasId: $submission->id,
                    dataLama: null,
                    dataBaru: [
                        'pegawai_id' => $pegawai->id,
                        'unit_asal_id' => $unitAsal->id,
                        'unit_tujuan_id' => $unitTujuan->id,
                        'dokumen_id' => $storedDocument->id,
                        'tanggal_efektif' => $submission->tanggal_efektif?->toDateString(),
                        'status' => $submission->status,
                    ],
                    catatan: $submission->catatan,
                );

                return $submission->load([
                    'pegawai',
                    'unitAsal',
                    'unitTujuan',
                    'dokumen',
                    'pengaju',
                ]);
            } catch (QueryException $exception) {
                if ($storedDocument) {
                    Storage::disk('local')->delete($storedDocument->storage_key);
                }

                if ($this->isDuplicateActiveSubmission($exception)) {
                    throw new LogicException(
                        'Pegawai masih memiliki pengajuan pemindahan aktif.'
                    );
                }

                throw $exception;
            } catch (Throwable $exception) {
                if ($storedDocument) {
                    Storage::disk('local')->delete($storedDocument->storage_key);
                }

                throw $exception;
            }
        });
    }

    public function cancel(
        PengajuanPemindahan $pengajuan,
        User $actor,
    ): PengajuanPemindahan {
        return DB::transaction(function () use (
            $pengajuan,
            $actor,
        ): PengajuanPemindahan {
            $locked = PengajuanPemindahan::query()
                ->with(['pegawai', 'unitAsal', 'unitTujuan', 'dokumen'])
                ->lockForUpdate()
                ->findOrFail($pengajuan->id);

            $user = User::query()
                ->lockForUpdate()
                ->findOrFail($actor->id);

            if (
                ! $user->pegawai_id
                || (int) $locked->pegawai_id !== (int) $user->pegawai_id
            ) {
                throw new LogicException(
                    'Anda tidak berwenang membatalkan pengajuan ini.'
                );
            }

            if (
                $locked->status !== PengajuanPemindahan::STATUS_MENUNGGU
                || $locked->diproses_oleh !== null
                || $locked->diproses_pada !== null
            ) {
                throw new LogicException(
                    'Pengajuan yang sudah diproses tidak dapat dibatalkan.'
                );
            }

            $oldStatus = $locked->status;
            $locked->update([
                'status' => PengajuanPemindahan::STATUS_DIBATALKAN,
                'aktif_key' => null,
                'dibatalkan_pada' => now(),
            ]);

            $this->auditService->record(
                aksi: 'BATALKAN_PENGAJUAN_PEMINDAHAN',
                entitas: 'pengajuan_pemindahan',
                entitasId: $locked->id,
                dataLama: [
                    'status' => $oldStatus,
                    'aktif_key' => 'pegawai:'.$locked->pegawai_id,
                ],
                dataBaru: [
                    'status' => PengajuanPemindahan::STATUS_DIBATALKAN,
                    'aktif_key' => null,
                    'dibatalkan_pada' => $locked->dibatalkan_pada?->toISOString(),
                ],
                catatan: 'Pengajuan pemindahan dibatalkan oleh pegawai pemohon.',
            );

            return $locked->fresh([
                'pegawai',
                'unitAsal',
                'unitTujuan',
                'dokumen',
                'pengaju',
                'pemroses',
            ]);
        });
    }

    public function downloadDocument(
        PengajuanPemindahan $pengajuan,
        User $actor,
    ) {
        $locked = PengajuanPemindahan::query()
            ->with(['pegawai', 'dokumen'])
            ->findOrFail($pengajuan->id);

        if (
            ! $actor->pegawai_id
            || (int) $locked->pegawai_id !== (int) $actor->pegawai_id
        ) {
            throw new LogicException(
                'Anda tidak berwenang mengakses dokumen pengajuan ini.'
            );
        }

        return $this->dokumenService->download($locked->dokumen);
    }

    private function isDuplicateActiveSubmission(QueryException $exception): bool
    {
        $sqlState = $exception->errorInfo[0] ?? null;
        $driverCode = (int) ($exception->errorInfo[1] ?? 0);
        $message = strtolower(
            (string) ($exception->errorInfo[2] ?? $exception->getMessage())
        );

        if (! str_contains($message, 'uq_pengajuan_pemindahan_aktif')
            && ! str_contains($message, 'pengajuan_pemindahan.aktif_key')) {
            return false;
        }

        return (
            $sqlState === '23000'
            && ($driverCode === 1062 || $driverCode === 19)
        ) || $sqlState === '23505';
    }
}
