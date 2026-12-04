<?php

namespace App\Services;

use App\Models\PenempatanPegawai;
use App\Models\Role;
use App\Models\UnitOrganisasi;
use App\Models\User;
use App\Models\UserRoleScope;
use Illuminate\Support\Facades\DB;
use LogicException;

class RoleScopeAssignmentService
{
    public function __construct(
        private readonly AuditService $auditService
    ) {}

    /**
     * Memberikan role baru atau mengganti role sebelumnya.
     */
    public function assignRole(
        User $user,
        string $roleCode,
        ?int $unitId = null
    ): UserRoleScope {
        return DB::transaction(function () use ($user, $roleCode, $unitId) {
            $lockedUser = User::query()
                ->whereKey($user->id)
                ->lockForUpdate()
                ->firstOrFail();

            if (! $lockedUser->aktif) {
                throw new LogicException(
                    'User tidak aktif dan tidak dapat diberikan role.'
                );
            }

            if ($lockedUser->pegawai_id !== null) {
                $pegawai = $lockedUser->pegawai;

                if (! $pegawai || ! $pegawai->aktif) {
                    throw new LogicException(
                        'Pegawai tidak aktif dan tidak dapat diberikan role.'
                    );
                }

                $this->assertNoPendingTransfer($lockedUser);
            }

            $role = Role::query()
                ->where('kode', $roleCode)
                ->first();

            if (! $role) {
                throw new LogicException(
                    'Role tidak ditemukan.'
                );
            }

            $allowedRoles = [
                'SUPER_ADMIN',
                'ADMIN_SATKER',
                'KASATKER',
                'KABID',
                'KASUB',
                'STAFF',
            ];

            if (! in_array($roleCode, $allowedRoles, true)) {
                throw new LogicException(
                    'Kode role tidak diizinkan.'
                );
            }

            if ($roleCode === 'STAFF' && $unitId === null) {
                $unitId = (int) $this->validateStaffPlacement($lockedUser)->unit_id;
            }

            $this->validateRoleUnit(
                $lockedUser,
                $roleCode,
                $unitId
            );

            $now = now();

            $existingScopes = UserRoleScope::query()
                ->with(['role', 'unit'])
                ->where('user_id', $lockedUser->id)
                ->whereNull('selesai')
                ->lockForUpdate()
                ->get();

            if ($existingScopes->count() > 1) {
                throw new LogicException(
                    'User memiliki lebih dari satu role yang belum berakhir.'
                );
            }

            $existingScope = $existingScopes->first();

            if ($existingScope) {
                if ($existingScope->mulai->gt($now)) {
                    throw new LogicException(
                        'Role sebelumnya memiliki tanggal mulai di masa depan.'
                    );
                }

                if (
                    $existingScope->role_id === $role->id
                    && $existingScope->unit_id === $unitId
                ) {
                    return $existingScope;
                }
            }

            // Ambil snapshot sebelum scope lama diubah.
            $oldSnapshot = $existingScope
                ? $this->scopeSnapshot($existingScope)
                : null;

            if ($existingScope) {
                $existingScope->update([
                    'selesai' => $now,
                ]);
            }

            $newScope = UserRoleScope::create([
                'user_id' => $lockedUser->id,
                'role_id' => $role->id,
                'unit_id' => $unitId,
                'mulai' => $now,
                'selesai' => null,
            ]);

            $newScope->load(['role', 'unit']);

            $this->auditService->record(
                aksi: $existingScope
                    ? 'CHANGE_ROLE'
                    : 'ASSIGN_ROLE',
                entitas: 'user_role_scope',
                entitasId: $newScope->id,
                dataLama: $oldSnapshot,
                dataBaru: $this->scopeSnapshot($newScope),
            );

            return $newScope;
        });
    }

    /**
     * Mengambil snapshot scope untuk kebutuhan audit.
     */
    private function scopeSnapshot(UserRoleScope $scope): array
    {
        return [
            'scope_id' => $scope->id,
            'user_id' => $scope->user_id,
            'role_id' => $scope->role_id,
            'role_kode' => $scope->role?->kode,
            'role_nama' => $scope->role?->nama,
            'unit_id' => $scope->unit_id,
            'unit_kode' => $scope->unit?->kode,
            'unit_nama' => $scope->unit?->nama,
            'mulai' => $scope->mulai?->toISOString(),
            'selesai' => $scope->selesai?->toISOString(),
        ];
    }

    /**
     * Validasi kesesuaian role dan unit organisasi.
     */
    private function validateRoleUnit(
        User $user,
        string $roleCode,
        ?int $unitId
    ): void {
        if ($roleCode === 'SUPER_ADMIN') {
            if ($unitId !== null) {
                throw new LogicException(
                    'SUPER_ADMIN tidak boleh memiliki unit_id.'
                );
            }

            return;
        }

        if ($unitId === null) {
            throw new LogicException('Role selain SUPER_ADMIN wajib memiliki unit organisasi.');
        }

        if ($roleCode === 'STAFF') {
            $placement = $this->validateStaffPlacement($user);

            if ((int) $placement->unit_id !== $unitId) {
                throw new LogicException(
                    'Unit scope STAFF harus sesuai dengan penempatan aktifnya.'
                );
            }

            return;
        }

        $expectedUnitTypes = [
            'ADMIN_SATKER' => 'SATKER',
            'KASATKER' => 'SATKER',
            'KABID' => 'BIDANG',
            'KASUB' => 'SUBBIDANG',
        ];

        $roleLabels = [
            'KASATKER' => 'Kepala Satuan Kerja',
            'KABID' => 'Kepala Bidang',
            'KASUB' => 'Kepala Subbidang',
        ];

        $unit = UnitOrganisasi::query()
            ->whereKey($unitId)
            ->lockForUpdate()
            ->first();

        if (! $unit) {
            throw new LogicException(
                'Unit organisasi tidak ditemukan.'
            );
        }

        if (! $unit->aktif) {
            throw new LogicException(
                'Unit organisasi tidak aktif.'
            );
        }

        $expectedType = $expectedUnitTypes[$roleCode];

        if ($unit->jenis !== $expectedType) {
            if (isset($roleLabels[$roleCode])) {
                throw new LogicException(
                    "Peran {$roleLabels[$roleCode]} harus ditempatkan pada unit bertipe {$expectedType}."
                );
            }

            throw new LogicException(
                'Jenis unit organisasi tidak sesuai dengan role.'
            );
        }
    }

    private function assertNoPendingTransfer(User $user): void
    {
        $hasPendingTransfer = PenempatanPegawai::query()
            ->where('pegawai_id', $user->pegawai_id)
            ->whereDate('mulai', '>', today())
            ->whereNull('selesai')
            ->exists();

        if ($hasPendingTransfer) {
            throw new LogicException(
                'Role tidak dapat diubah selama transfer pegawai masih terjadwal.'
            );
        }
    }

    /**
     * STAFF wajib memiliki tepat satu penempatan aktif.
     */
    private function validateStaffPlacement(User $user): PenempatanPegawai
    {
        if (! $user->pegawai_id) {
            throw new LogicException(
                'STAFF wajib terhubung dengan data pegawai.'
            );
        }

        $placements = PenempatanPegawai::query()
            ->with('unit')
            ->where('pegawai_id', $user->pegawai_id)
            ->whereDate('mulai', '<=', today())
            ->where(function ($query) {
                $query->whereNull('selesai')
                    ->orWhereDate('selesai', '>=', today());
            })
            ->lockForUpdate()
            ->get();

        if ($placements->count() !== 1) {
            throw new LogicException(
                'STAFF wajib memiliki tepat satu penempatan aktif.'
            );
        }

        $placement = $placements->first();

        if (! $placement->unit?->aktif) {
            throw new LogicException(
                'Unit penempatan STAFF tidak aktif.'
            );
        }

        return $placement;
    }
}
