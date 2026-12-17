<?php

namespace App\Policies;

use App\Models\PeriodePenilaian;
use App\Models\User;
use App\Services\RoleScopeService;
use App\Services\UnitAccessService;
use LogicException;

class PeriodePenilaianPolicy
{
    public function __construct(
        private readonly RoleScopeService $roleScopeService,
        private readonly UnitAccessService $unitAccessService,
    ) {}

    public function viewAny(User $user): bool
    {
        return true;
    }

    public function view(User $user, PeriodePenilaian $periode): bool
    {
        try {
            $unitIds = $this->unitAccessService->getAccessibleUnitIds($user);
            if ($unitIds === null) {
                return true;
            }

            if (in_array((int) $periode->unit_id, $unitIds, true)) {
                return true;
            }

            // Izinkan jika periode milik ancestor dari salah satu unit akses user (misal Periode Satker untuk Subbidang)
            foreach ($unitIds as $accessibleId) {
                $ancestorIds = $this->unitAccessService->getAncestorUnitIds($accessibleId, true);
                if (in_array((int) $periode->unit_id, $ancestorIds, true)) {
                    return true;
                }
            }

            return false;
        } catch (LogicException) {
            return false;
        }
    }

    public function create(User $user): bool
    {
        try {
            return $this->roleScopeService->getActiveRoleCode($user) !== null;
        } catch (LogicException) {
            return false;
        }
    }

    public function update(User $user, PeriodePenilaian $periode): bool
    {
        try {
            if ((int) $periode->dibuat_oleh === (int) $user->id) {
                return true;
            }

            $role = $this->roleScopeService->getActiveRoleCode($user);
            if (! in_array($role, ['SUPER_ADMIN', 'ADMIN_SATKER', 'KASATKER'], true)) {
                return false;
            }

            $unitIds = $this->unitAccessService->getAccessibleUnitIds($user);
            if ($unitIds === null) {
                return true;
            }

            return in_array((int) $periode->unit_id, $unitIds, true);
        } catch (LogicException) {
            return false;
        }
    }

    public function delete(User $user, PeriodePenilaian $periode): bool
    {
        // Sesuai Probis Opsi 1 (Hal. 12): periode_penilaian dikelola tanpa hard-delete.
        return false;
    }
}
