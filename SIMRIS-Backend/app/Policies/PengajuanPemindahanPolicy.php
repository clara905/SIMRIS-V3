<?php

namespace App\Policies;

use App\Models\PengajuanPemindahan;
use App\Models\User;
use App\Services\RoleScopeService;
use App\Services\UnitAccessService;
use LogicException;

class PengajuanPemindahanPolicy
{
    public function __construct(
        private readonly RoleScopeService $roleScopeService,
        private readonly UnitAccessService $unitAccessService,
    ) {}

    public function viewAny(User $user): bool
    {
        return $user->aktif
            && ($user->pegawai_id !== null || $this->isAdminSatker($user));
    }

    public function view(User $user, PengajuanPemindahan $pengajuan): bool
    {
        if (! $user->aktif) {
            return false;
        }

        if ($user->pegawai_id !== null && (int) $user->pegawai_id === (int) $pengajuan->pegawai_id) {
            return true;
        }

        return (int) $pengajuan->diajukan_oleh === (int) $user->id
            && $this->isAdminSatker($user);
    }

    public function cancel(
        User $user,
        PengajuanPemindahan $pengajuan
    ): bool {
        return $this->view($user, $pengajuan)
            && $pengajuan->status === PengajuanPemindahan::STATUS_MENUNGGU
            && $pengajuan->diproses_oleh === null
            && $pengajuan->diproses_pada === null;
    }

    public function create(User $user): bool
    {
        return $this->viewAny($user);
    }

    public function downloadDocument(
        User $user,
        PengajuanPemindahan $pengajuan
    ): bool {
        return $this->view($user, $pengajuan);
    }

    public function viewAdminList(User $user): bool
    {
        return $this->isAdminSatker($user);
    }

    private function isAdminSatker(User $user): bool
    {
        try {
            return $this->roleScopeService->getActiveRoleCode($user)
                === 'ADMIN_SATKER';
        } catch (LogicException) {
            return false;
        }
    }

    public function manage(
        User $user,
        PengajuanPemindahan $pengajuan
    ): bool {
        try {
            if (
                $this->roleScopeService->getActiveRoleCode($user)
                !== 'ADMIN_SATKER'
            ) {
                return false;
            }

            $accessible = $this->unitAccessService
                ->getAccessibleUnitIds($user);

            if ($accessible === null || $accessible === []) {
                return false;
            }

            $destination = $pengajuan->unitTujuan;

            return $destination !== null
                && in_array(
                    (int) $destination->id,
                    $accessible,
                    true
                );
        } catch (LogicException) {
            return false;
        }
    }

    public function viewAdminDocument(
        User $user,
        PengajuanPemindahan $pengajuan
    ): bool {
        return $this->manage($user, $pengajuan);
    }
}
