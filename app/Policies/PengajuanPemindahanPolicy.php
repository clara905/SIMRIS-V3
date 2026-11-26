<?php

namespace App\Policies;

use App\Models\PengajuanPemindahan;
use App\Models\User;

class PengajuanPemindahanPolicy
{
    public function viewAny(User $user): bool
    {
        return $user->aktif
            && $user->pegawai_id !== null;
    }

    public function view(User $user, PengajuanPemindahan $pengajuan): bool
    {
        return $user->aktif
            && $user->pegawai_id !== null
            && (int) $user->pegawai_id === (int) $pengajuan->pegawai_id;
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
}
