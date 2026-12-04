<?php

namespace App\Policies;

use App\Models\Dokumen;
use App\Models\User;
use App\Services\AsetAccessService;
use App\Services\RoleScopeService;
use App\Services\UnitAccessService;
use LogicException;

class DokumenPolicy
{
    public function __construct(
        private readonly AsetAccessService $asetAccessService,
        private readonly RoleScopeService $roleScopeService,
        private readonly UnitAccessService $unitAccessService,
    ) {}

    public function viewAny(User $user): bool
    {
        try {
            return in_array(
                $this->roleScopeService->getActiveRoleCode($user),
                ['SUPER_ADMIN', 'STAFF', 'KASUB', 'KABID', 'KASATKER'],
                true
            );
        } catch (LogicException) {
            return false;
        }
    }

    public function view(User $user, Dokumen $dokumen): bool
    {
        try {
            $unit = $dokumen->unitPemilik;

            if (
                ! $unit
                || ! $unit->aktif
                || ! in_array($unit->jenis, ['BIDANG', 'SUBBIDANG'], true)
            ) {
                return false;
            }

            $visibleIds = $this->unitAccessService
                ->getGovernanceReadableUnitIds($user);

            return $visibleIds === null
                || in_array(
                    (int) $dokumen->unit_pemilik_id,
                    $visibleIds,
                    true
                );
        } catch (LogicException) {
            return false;
        }
    }

    public function create(User $user): bool
    {
        try {
            return in_array(
                $this->roleScopeService->getActiveRoleCode($user),
                ['KASUB', 'KABID'],
                true
            );
        } catch (LogicException) {
            return false;
        }
    }

    public function update(User $user, Dokumen $dokumen): bool
    {
        return $this->canManageDocument($user, $dokumen);
    }

    public function delete(User $user, Dokumen $dokumen): bool
    {
        return $this->canManageDocument($user, $dokumen);
    }

    private function canManageDocument(User $user, Dokumen $dokumen): bool
    {
        try {
            $role = $this->roleScopeService->getActiveRoleCode($user);
            $effectiveUnitId = $this->roleScopeService->getEffectiveUnitId($user);
            $unit = $dokumen->unitPemilik;

            if (! $unit || ! $unit->aktif || $effectiveUnitId === null) {
                return false;
            }

            if ($role === 'KABID') {
                return $unit->jenis === 'BIDANG'
                    && (int) $dokumen->unit_pemilik_id === $effectiveUnitId;
            }

            if ($role === 'KASUB') {
                return $this->asetAccessService->canManageUnit(
                    $user,
                    (int) $dokumen->unit_pemilik_id
                );
            }

            return false;
        } catch (LogicException) {
            return false;
        }
    }
}
