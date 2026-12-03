<?php

namespace App\Policies;

use App\Models\UnitOrganisasi;
use App\Models\User;
use App\Services\RoleScopeService;
use App\Services\UnitAccessService;
use LogicException;

class UnitOrganisasiPolicy
{
    public function __construct(
        private readonly UnitAccessService $unitAccessService,
        private readonly RoleScopeService $roleScopeService
    ) {}

    /**
     * Menentukan apakah user boleh melihat daftar unit.
     */
    public function viewAny(User $user): bool
    {
        try {
            $accessibleUnitIds = $this->unitAccessService
                ->getAccessibleUnitIds($user);

            // NULL hanya diberikan kepada SUPER_ADMIN yang valid.
            return $accessibleUnitIds === null
                || $accessibleUnitIds !== [];
        } catch (LogicException) {
            return false;
        }
    }

    /**
     * Menentukan apakah user boleh melihat unit tertentu.
     */
    public function view(
        User $user,
        UnitOrganisasi $unit
    ): bool {
        if (! $unit->aktif) {
            return false;
        }

        try {
            $accessibleUnitIds = $this->unitAccessService
                ->getAccessibleUnitIds($user);

            // SUPER_ADMIN memiliki akses global.
            if ($accessibleUnitIds === null) {
                return true;
            }

            return in_array(
                (int) $unit->id,
                $accessibleUnitIds,
                true
            );
        } catch (LogicException) {
            return false;
        }
    }

    public function create(User $user): bool
    {
        if ($this->isSuperAdmin($user)) {
            return true;
        }

        return $this->isAdminSatker($user);
    }

    public function update(User $user, UnitOrganisasi $unit): bool
    {
        if ($this->isSuperAdmin($user)) {
            return true;
        }

        if ($this->isAdminSatker($user)) {
            // ADMIN_SATKER tidak boleh mengedit unit berjenis SATKER
            if ($unit->jenis === 'SATKER') {
                return false;
            }

            return $this->isInAdminSatkerScope($user, $unit);
        }

        return false;
    }

    public function deactivate(User $user, UnitOrganisasi $unit): bool
    {
        if ($this->isSuperAdmin($user)) {
            return true;
        }

        if ($this->isAdminSatker($user)) {
            // ADMIN_SATKER tidak boleh menonaktifkan unit berjenis SATKER
            if ($unit->jenis === 'SATKER') {
                return false;
            }

            return $this->isInAdminSatkerScope($user, $unit);
        }

        return false;
    }

    public function reactivate(User $user, UnitOrganisasi $unit): bool
    {
        if ($this->isSuperAdmin($user)) {
            return true;
        }

        if ($this->isAdminSatker($user)) {
            // ADMIN_SATKER tidak boleh mengaktifkan kembali unit berjenis SATKER
            if ($unit->jenis === 'SATKER') {
                return false;
            }

            return $this->isInAdminSatkerScope($user, $unit);
        }

        return false;
    }

    private function isSuperAdmin(User $user): bool
    {
        try {
            return $this->unitAccessService
                ->getAccessibleUnitIds($user) === null;
        } catch (LogicException) {
            return false;
        }
    }

    private function isAdminSatker(User $user): bool
    {
        try {
            $roleCode = $this->roleScopeService->getActiveRoleCode($user);
            return $roleCode === 'ADMIN_SATKER';
        } catch (LogicException) {
            return false;
        }
    }

    private function isInAdminSatkerScope(User $user, UnitOrganisasi $unit): bool
    {
        try {
            // Ambil Satker ID milik ADMIN_SATKER
            $satkerId = $this->roleScopeService->getEffectiveUnitId($user);
            if ($satkerId === null) {
                return false;
            }

            // Telusuri ancestor unit target sampai root untuk mengecek apakah berada di bawah Satker ini
            $curr = $unit;
            while ($curr !== null) {
                if ((int) $curr->id === (int) $satkerId) {
                    return true;
                }
                $curr = $curr->parent_id ? UnitOrganisasi::find($curr->parent_id) : null;
            }

            return false;
        } catch (LogicException) {
            return false;
        }
    }
}
