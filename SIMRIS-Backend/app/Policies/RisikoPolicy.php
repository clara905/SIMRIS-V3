<?php

namespace App\Policies;

use App\Models\AsesmenRisiko;
use App\Models\Risiko;
use App\Models\User;
use App\Services\RoleScopeService;
use App\Services\UnitAccessService;
use LogicException;

class RisikoPolicy
{
    public function __construct(
        private readonly RoleScopeService $roleScopeService,
        private readonly UnitAccessService $unitAccessService,
    ) {}

    public function viewPenilaian(User $user, Risiko $risiko): bool
    {
        try {
            $role = $this->roleScopeService->getActiveRoleCode($user);

            if (! in_array($role, [
                'SUPER_ADMIN',
                'ADMIN_SATKER',
                'KASATKER',
                'KABID',
                'KASUB',
                'STAFF',
            ], true)) {
                return false;
            }

            $unitIds = $this->unitAccessService
                ->getAccessibleUnitIds($user);

            if ($unitIds === null) {
                return true;
            }

            $unitId = $risiko->asesmen?->unit_id;

            if (
                $unitId === null
                || ! in_array((int) $unitId, $unitIds, true)
            ) {
                return false;
            }

            if (
                $role === 'STAFF'
                && (int) $risiko->asesmen?->dibuat_oleh !== (int) $user->id
            ) {
                return false;
            }

            return true;
        } catch (LogicException) {
            return false;
        }
    }

    public function createPenilaian(User $user, Risiko $risiko): bool
    {
        try {
            $role = $this->roleScopeService->getActiveRoleCode($user);

            if (
                ! in_array(
                    $role,
                    ['STAFF', 'KASUB'],
                    true
                )
            ) {
                return false;
            }

            $unitIds = $this->unitAccessService
                ->getAccessibleUnitIds($user);
            $unitId = $risiko->asesmen?->unit_id;

            if (
                $unitIds === null
                || $unitId === null
                || ! in_array((int) $unitId, $unitIds, true)
            ) {
                return false;
            }

            if (
                $role === 'STAFF'
                && (int) $risiko->asesmen?->dibuat_oleh !== (int) $user->id
            ) {
                return false;
            }

            return true;
        } catch (LogicException) {
            return false;
        }
    }

    public function createRisk(
        User $user,
        AsesmenRisiko $asesmen
    ): bool {
        try {
            $role = $this->roleScopeService->getActiveRoleCode($user);

            if (
                ! in_array(
                    $role,
                    ['STAFF', 'KASUB'],
                    true
                )
            ) {
                return false;
            }

            $unitIds = $this->unitAccessService
                ->getAccessibleUnitIds($user);

            if (
                $unitIds === null
                || ! in_array((int) $asesmen->unit_id, $unitIds, true)
            ) {
                return false;
            }

            if (
                $role === 'STAFF'
                && (int) $asesmen->dibuat_oleh !== (int) $user->id
            ) {
                return false;
            }

            return true;
        } catch (LogicException) {
            return false;
        }
    }

    public function createBukti(User $user, Risiko $risiko): bool
    {
        return $this->createPenilaian($user, $risiko);
    }
}
