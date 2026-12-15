<?php

namespace App\Services;

use App\Exceptions\ActivePicConflictException;
use App\Models\Dokumen;
use App\Models\Pegawai;
use App\Models\PenempatanPegawai;
use App\Models\PengajuanPemindahan;
use App\Models\RencanaPenanganan;
use App\Models\Role;
use App\Models\UnitOrganisasi;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Database\QueryException;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use LogicException;
use Throwable;

class PengajuanPemindahanService
{
    public function __construct(
        private readonly DokumenService $dokumenService,
        private readonly AuditService $auditService,
        private readonly PenempatanPegawaiService $penempatanService,
        private readonly RoleScopeService $roleScopeService,
        private readonly UnitAccessService $unitAccessService,
    ) {}

    public function create(
        User $actor,
        int $unitTujuanId,
        string $tanggalEfektif,
        UploadedFile $dokumen,
        ?string $catatan = null,
        ?int $targetPegawaiId = null,
    ): PengajuanPemindahan {
        return DB::transaction(function () use (
            $actor,
            $unitTujuanId,
            $tanggalEfektif,
            $dokumen,
            $catatan,
            $targetPegawaiId,
        ): PengajuanPemindahan {
            $lockedActor = User::query()
                ->with('pegawai')
                ->lockForUpdate()
                ->findOrFail($actor->id);

            if (! $lockedActor->aktif) {
                throw new LogicException(
                    'Pegawai pemohon harus aktif dan terhubung dengan akun.'
                );
            }

            $isAdminSatkerSubmission = $targetPegawaiId !== null
                && $this->isAdminSatker($lockedActor);

            if ($isAdminSatkerSubmission) {
                $pegawai = Pegawai::query()
                    ->lockForUpdate()
                    ->find($targetPegawaiId);

                if (! $pegawai || ! $pegawai->aktif) {
                    throw new LogicException(
                        'Pegawai yang dipilih tidak ditemukan atau tidak aktif.'
                    );
                }
            } else {
                if (
                    ! $lockedActor->pegawai_id
                    || ! $lockedActor->pegawai
                    || ! $lockedActor->pegawai->aktif
                ) {
                    throw new LogicException(
                        'Pegawai pemohon harus aktif dan terhubung dengan akun.'
                    );
                }

                $pegawai = $lockedActor->pegawai;
            }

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

            if ($isAdminSatkerSubmission) {
                $accessibleUnitIds = $this->unitAccessService
                    ->getAccessibleUnitIds($lockedActor);

                if (
                    $accessibleUnitIds !== null
                    && ! in_array((int) $unitAsal->id, $accessibleUnitIds, true)
                ) {
                    throw new LogicException(
                        'Pegawai yang dipilih berada di luar cakupan Satuan Kerja Anda.'
                    );
                }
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

            $rootAsal = $this->resolveRootSatker($unitAsal);
            $rootTujuan = $this->resolveRootSatker($unitTujuan);

            if (
                ! $rootAsal
                || ! $rootTujuan
                || (int) $rootAsal->id !== (int) $rootTujuan->id
            ) {
                throw new LogicException(
                    'Pengajuan mutasi hanya diperbolehkan ke unit kerja dalam Satuan Kerja yang sama.'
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

            $hasDueApprovedSubmission = PengajuanPemindahan::query()
                ->where('aktif_key', $activeKey)
                ->where('status', PengajuanPemindahan::STATUS_DISETUJUI)
                ->whereNull('diaktifkan_pada')
                ->whereDate('tanggal_efektif', '<=', today()->toDateString())
                ->exists();

            if ($hasDueApprovedSubmission) {
                app(PengajuanPemindahanActivationService::class)->activateDue();
            }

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

            $activePlans = RencanaPenanganan::query()
                ->where('pic_id', $pegawai->id)
                ->where('status', 'SEDANG_DILAKSANAKAN')
                ->get(['id', 'kode', 'asesmen_id']);

            if ($activePlans->isNotEmpty()) {
                throw new ActivePicConflictException(
                    'Pengajuan pemindahan tidak dapat dibuat karena pegawai masih menjadi PIC pada rencana penanganan aktif.',
                    $activePlans->map(fn ($plan) => [
                        'id' => (int) $plan->id,
                        'kode' => $plan->kode,
                        'asesmen_id' => (int) $plan->asesmen_id,
                    ])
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

    public function approve(
        PengajuanPemindahan $pengajuan,
        User $actor,
        string $roleCode,
        int $unitScopeId,
        ?string $catatan = null,
        ?string $tanggalEfektif = null,
    ): PengajuanPemindahan {
        return DB::transaction(function () use (
            $pengajuan,
            $actor,
            $roleCode,
            $unitScopeId,
            $catatan,
            $tanggalEfektif,
        ): PengajuanPemindahan {
            $locked = PengajuanPemindahan::query()
                ->with([
                    'pegawai',
                    'unitAsal',
                    'unitTujuan',
                    'dokumen',
                    'pengaju',
                ])
                ->lockForUpdate()
                ->findOrFail($pengajuan->id);

            if ($locked->status !== PengajuanPemindahan::STATUS_MENUNGGU) {
                throw new LogicException(
                    'Pengajuan yang sudah diproses tidak dapat disetujui ulang.'
                );
            }

            $admin = User::query()
                ->lockForUpdate()
                ->findOrFail($actor->id);

            if (
                $this->roleScopeService->getActiveRoleCode($admin)
                !== 'ADMIN_SATKER'
            ) {
                throw new LogicException(
                    'Hanya ADMIN_SATKER yang dapat memproses pengajuan pemindahan.'
                );
            }

            if (
                $admin->pegawai_id !== null
                && (int) $locked->pegawai_id === (int) $admin->pegawai_id
            ) {
                throw new LogicException(
                    'Admin Satker tidak diperbolehkan menyetujui pengajuan pemindahan milik sendiri.'
                );
            }

            $accessibleUnitIds = $this->unitAccessService
                ->getAccessibleUnitIds($admin);

            if (
                $accessibleUnitIds === null
                || $accessibleUnitIds === []
                || ! in_array(
                    (int) $locked->unit_tujuan_id,
                    $accessibleUnitIds,
                    true
                )
            ) {
                throw new LogicException(
                    'Pengajuan berada di luar kewenangan ADMIN_SATKER tujuan.'
                );
            }

            if (! in_array(
                $roleCode,
                ['KASATKER', 'KABID', 'KASUB', 'STAFF'],
                true
            )) {
                throw new LogicException(
                    'Role baru harus merupakan KASATKER, KABID, KASUB, atau STAFF.'
                );
            }

            $role = Role::query()
                ->where('kode', $roleCode)
                ->first();

            if (! $role) {
                throw new LogicException(
                    'Role baru tidak ditemukan.'
                );
            }

            $scopeUnit = UnitOrganisasi::query()
                ->whereKey($unitScopeId)
                ->where('aktif', true)
                ->lockForUpdate()
                ->first();

            $expectedTypes = [
                'KASATKER' => 'SATKER',
                'KABID' => 'BIDANG',
                'KASUB' => 'SUBBIDANG',
                'STAFF' => 'SUBBIDANG',
            ];

            if (
                ! $scopeUnit
                || $scopeUnit->jenis !== $expectedTypes[$roleCode]
                || ! in_array(
                    (int) $scopeUnit->id,
                    $accessibleUnitIds,
                    true
                )
                || ! $this->unitBelongsToDestinationSatker(
                    $scopeUnit,
                    $locked->unitTujuan
                )
            ) {
                throw new LogicException(
                    'Role dan scope baru tidak sesuai dengan satker tujuan.'
                );
            }

            $effectiveDate = CarbonImmutable::parse(
                $tanggalEfektif ?: $locked->tanggal_efektif
            )->startOfDay();

            if ($effectiveDate->lessThan(today()->startOfDay())) {
                throw new LogicException(
                    'Tanggal efektif pengajuan sudah lewat dan tidak dapat diproses.'
                );
            }

            $pegawai = Pegawai::query()
                ->whereKey($locked->pegawai_id)
                ->lockForUpdate()
                ->firstOrFail();

            $activePlans = RencanaPenanganan::query()
                ->where('pic_id', $pegawai->id)
                ->where('status', 'SEDANG_DILAKSANAKAN')
                ->get(['id', 'kode', 'asesmen_id']);

            if ($activePlans->isNotEmpty()) {
                throw new ActivePicConflictException(
                    'Pengajuan pemindahan tidak dapat disetujui karena pegawai masih menjadi PIC pada rencana penanganan aktif.',
                    $activePlans->map(fn ($plan) => [
                        'id' => (int) $plan->id,
                        'kode' => $plan->kode,
                        'asesmen_id' => (int) $plan->asesmen_id,
                    ])
                );
            }

            $this->penempatanService->transfer(
                $pegawai,
                (int) $locked->unit_tujuan_id,
                $effectiveDate,
                $roleCode,
                $scopeUnit->id,
            );

            $locked->update([
                'diproses_oleh' => $admin->id,
                'role_baru_id' => $role->id,
                'unit_scope_baru_id' => $scopeUnit->id,
                'tanggal_efektif' => $effectiveDate->toDateString(),
                'status' => PengajuanPemindahan::STATUS_DISETUJUI,
                'catatan' => $catatan !== null
                    ? trim($catatan)
                    : $locked->catatan,
                'diproses_pada' => now(),
            ]);

            if ($locked->dokumen_id) {
                Dokumen::query()
                    ->whereKey($locked->dokumen_id)
                    ->update(['status_pemeriksaan' => 'DITERIMA']);
            }

            $this->auditService->record(
                aksi: 'SETUJUI_PENGAJUAN_PEMINDAHAN',
                entitas: 'pengajuan_pemindahan',
                entitasId: $locked->id,
                dataLama: [
                    'status' => PengajuanPemindahan::STATUS_MENUNGGU,
                ],
                dataBaru: [
                    'status' => PengajuanPemindahan::STATUS_DISETUJUI,
                    'diproses_oleh' => $admin->id,
                    'role_baru_id' => $role->id,
                    'role_baru_kode' => $role->kode,
                    'unit_scope_baru_id' => $scopeUnit->id,
                    'tanggal_efektif' => $effectiveDate->toDateString(),
                ],
                catatan: $locked->catatan,
            );

            return $locked->fresh([
                'pegawai',
                'unitAsal',
                'unitTujuan',
                'dokumen',
                'pengaju',
                'pemroses',
                'roleBaru',
                'unitScopeBaru',
            ]);
        });
    }

    public function reject(
        PengajuanPemindahan $pengajuan,
        User $actor,
        string $catatan,
    ): PengajuanPemindahan {
        return DB::transaction(function () use (
            $pengajuan,
            $actor,
            $catatan,
        ): PengajuanPemindahan {
            $locked = PengajuanPemindahan::query()
                ->with([
                    'pegawai',
                    'unitAsal',
                    'unitTujuan',
                    'dokumen',
                ])
                ->lockForUpdate()
                ->findOrFail($pengajuan->id);

            if ($locked->status !== PengajuanPemindahan::STATUS_MENUNGGU) {
                throw new LogicException(
                    'Pengajuan yang sudah diproses tidak dapat ditolak ulang.'
                );
            }

            $admin = User::query()
                ->lockForUpdate()
                ->findOrFail($actor->id);

            if (
                $this->roleScopeService->getActiveRoleCode($admin)
                !== 'ADMIN_SATKER'
            ) {
                throw new LogicException(
                    'Hanya ADMIN_SATKER yang dapat memproses pengajuan pemindahan.'
                );
            }

            if (
                $admin->pegawai_id !== null
                && (int) $locked->pegawai_id === (int) $admin->pegawai_id
            ) {
                throw new LogicException(
                    'Admin Satker tidak diperbolehkan menolak pengajuan pemindahan milik sendiri.'
                );
            }

            $accessibleUnitIds = $this->unitAccessService
                ->getAccessibleUnitIds($admin);

            if (
                $accessibleUnitIds === null
                || $accessibleUnitIds === []
                || ! in_array(
                    (int) $locked->unit_tujuan_id,
                    $accessibleUnitIds,
                    true
                )
            ) {
                throw new LogicException(
                    'Pengajuan berada di luar kewenangan ADMIN_SATKER tujuan.'
                );
            }

            $oldStatus = $locked->status;
            $locked->update([
                'status' => PengajuanPemindahan::STATUS_DITOLAK,
                'diproses_oleh' => $admin->id,
                'diproses_pada' => now(),
                'aktif_key' => null,
                'catatan' => trim($catatan),
            ]);

            if ($locked->dokumen_id) {
                Dokumen::query()
                    ->whereKey($locked->dokumen_id)
                    ->update(['status_pemeriksaan' => 'DITOLAK']);
            }

            $this->auditService->record(
                aksi: 'TOLAK_PENGAJUAN_PEMINDAHAN',
                entitas: 'pengajuan_pemindahan',
                entitasId: $locked->id,
                dataLama: [
                    'status' => $oldStatus,
                ],
                dataBaru: [
                    'status' => PengajuanPemindahan::STATUS_DITOLAK,
                    'diproses_oleh' => $admin->id,
                    'aktif_key' => null,
                ],
                catatan: $locked->catatan,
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

    private function unitBelongsToDestinationSatker(
        UnitOrganisasi $scopeUnit,
        ?UnitOrganisasi $destinationUnit,
    ): bool {
        if (! $destinationUnit) {
            return false;
        }

        $scopeRoot = $this->rootSatkerOf($scopeUnit);
        $destinationRoot = $this->rootSatkerOf($destinationUnit);

        return $scopeRoot !== null
            && $destinationRoot !== null
            && $scopeRoot->id === $destinationRoot->id;
    }

    private function rootSatkerOf(UnitOrganisasi $unit): ?UnitOrganisasi
    {
        $current = $unit;
        $visited = [];

        while (true) {
            if (isset($visited[$current->id])) {
                return null;
            }

            $visited[$current->id] = true;

            if (! $current->parent_id) {
                return $current->jenis === 'SATKER'
                    ? $current
                    : null;
            }

            $current = UnitOrganisasi::query()
                ->whereKey($current->parent_id)
                ->first();

            if (! $current) {
                return null;
            }
        }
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

    public function downloadDocumentForAdmin(
        PengajuanPemindahan $pengajuan,
        User $actor,
    ) {
        $locked = PengajuanPemindahan::query()
            ->with(['unitTujuan', 'dokumen'])
            ->findOrFail($pengajuan->id);

        if (
            $this->roleScopeService->getActiveRoleCode($actor)
            !== 'ADMIN_SATKER'
        ) {
            throw new LogicException(
                'Hanya ADMIN_SATKER yang dapat mengakses dokumen pengajuan pemindahan.'
            );
        }

        $accessible = $this->unitAccessService
            ->getAccessibleUnitIds($actor);

        if (
            $accessible === null
            || ! in_array(
                (int) $locked->unit_tujuan_id,
                $accessible,
                true
            )
        ) {
            throw new LogicException(
                'Dokumen berada di luar kewenangan ADMIN_SATKER.'
            );
        }

        return $this->dokumenService->download($locked->dokumen);
    }

    /**
     * Daftar unit tujuan aktif (SATKER/BIDANG/SUBBIDANG) di dalam Satker yang sama
     * selain unit penempatan aktif pegawai saat ini, diurutkan secara hierarkis.
     *
     * @return Collection<int, UnitOrganisasi>
     */
    public function getInternalUnitOptions(User $actor, ?int $targetPegawaiId = null): Collection
    {
        $isAdminSatkerTarget = $targetPegawaiId !== null && $this->isAdminSatker($actor);
        $pegawaiId = $isAdminSatkerTarget ? $targetPegawaiId : $actor->pegawai_id;

        if (! $pegawaiId) {
            return collect();
        }

        $activePlacement = PenempatanPegawai::query()
            ->with('unit')
            ->where('pegawai_id', $pegawaiId)
            ->whereDate('mulai', '<=', today())
            ->where(function ($query): void {
                $query
                    ->whereNull('selesai')
                    ->orWhereDate('selesai', '>=', today());
            })
            ->first();

        $activeUnit = $activePlacement?->unit;

        if (! $activeUnit || ! $activeUnit->aktif) {
            return collect();
        }

        if ($isAdminSatkerTarget) {
            $accessibleUnitIds = $this->unitAccessService->getAccessibleUnitIds($actor);

            if (
                $accessibleUnitIds !== null
                && ! in_array((int) $activeUnit->id, $accessibleUnitIds, true)
            ) {
                return collect();
            }
        }

        $rootSatker = $this->resolveRootSatker($activeUnit);

        if (! $rootSatker || ! $rootSatker->aktif) {
            return collect();
        }

        $allActiveUnits = UnitOrganisasi::query()
            ->where('aktif', true)
            ->orderBy('kode')
            ->orderBy('nama')
            ->get();

        $childrenByParent = $allActiveUnits->groupBy(fn (UnitOrganisasi $u) => $u->parent_id ?? 0);
        $ordered = collect();
        $visited = [];

        $walk = function (UnitOrganisasi $node) use (&$walk, $childrenByParent, &$ordered, &$visited, $activeUnit): void {
            if (isset($visited[$node->id])) {
                return;
            }
            $visited[$node->id] = true;

            if ((int) $node->id !== (int) $activeUnit->id) {
                $ordered->push($node);
            }

            foreach ($childrenByParent->get($node->id, collect()) as $child) {
                $walk($child);
            }
        };

        $walk($rootSatker);

        return $ordered;
    }

    private function isAdminSatker(User $actor): bool
    {
        try {
            return $this->roleScopeService->getActiveRoleCode($actor) === 'ADMIN_SATKER';
        } catch (LogicException) {
            return false;
        }
    }

    private function resolveRootSatker(UnitOrganisasi $unit): ?UnitOrganisasi
    {
        $current = $unit;
        $visited = [];

        while ($current !== null) {
            if (isset($visited[$current->id])) {
                return null;
            }
            $visited[$current->id] = true;

            if ($current->jenis === 'SATKER' || $current->parent_id === null) {
                return $current->jenis === 'SATKER' ? $current : null;
            }

            $current = UnitOrganisasi::query()->find($current->parent_id);
        }

        return null;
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
