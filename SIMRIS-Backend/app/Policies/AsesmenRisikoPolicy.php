<?php

namespace App\Policies;

use App\Models\AsesmenRisiko;
use App\Models\User;
use App\Services\RoleScopeService;
use App\Services\UnitAccessService;
use LogicException;

class AsesmenRisikoPolicy
{
    public function __construct(
        private readonly RoleScopeService $roleScopeService,
        private readonly UnitAccessService $unitAccessService,
    ) {}

    public function viewAny(User $user): bool
    {
        return true;
    }

    public function view(User $user, AsesmenRisiko $asesmen): bool
    {
        try {
            $unitIds = $this->unitAccessService->getAccessibleUnitIds($user);
            if ($unitIds === null) {
                return true;
            }

            return in_array((int) $asesmen->unit_id, $unitIds, true);
        } catch (LogicException) {
            return false;
        }
    }

    public function create(User $user): bool
    {
        try {
            return in_array(
                $this->roleScopeService->getActiveRoleCode($user),
                ['STAFF', 'KASUB'],
                true
            );
        } catch (LogicException) {
            return false;
        }
    }

    public function update(User $user, AsesmenRisiko $asesmen): bool
    {
        try {
            if (
                ! in_array(
                    $this->roleScopeService->getActiveRoleCode($user),
                    ['STAFF', 'KASUB'],
                    true
                )
            ) {
                return false;
            }

            $unitIds = $this->unitAccessService->getAccessibleUnitIds($user);
            if ($unitIds === null) {
                return true;
            }

            return in_array((int) $asesmen->unit_id, $unitIds, true);
        } catch (LogicException) {
            return false;
        }
    }

    public function revise(User $user, AsesmenRisiko $asesmen): bool
    {
        return $this->update($user, $asesmen);
    }
}
