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

            return in_array((int) $periode->unit_id, $unitIds, true);
        } catch (LogicException) {
            return false;
        }
    }

    public function create(User $user): bool
    {
        try {
            return $this->roleScopeService->getActiveRoleCode($user) === 'KASATKER';
        } catch (LogicException) {
            return false;
        }
    }

    public function update(User $user, PeriodePenilaian $periode): bool
    {
        try {
            if ($this->roleScopeService->getActiveRoleCode($user) !== 'KASATKER') {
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
}
