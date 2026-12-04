<?php

namespace App\Services;

use App\Models\User;

class UserSessionPayloadService
{
    public function __construct(
        private readonly RoleScopeService $roleScopeService,
        private readonly UnitAccessService $unitAccessService,
    ) {}

    /**
     * Membangun payload standar data user, pegawai, role aktif, dan cakupan unit.
     */
    public function build(User $user): array
    {
        $user->loadMissing(['pegawai.penempatan.unit']);

        $activeScope = $this->roleScopeService->getActiveScope($user);
        $activeRole = $activeScope?->role?->kode;
        $accessibleUnitIds = $this->unitAccessService->getAccessibleUnitIds($user);

        return [
            'user' => [
                'id' => $user->id,
                'username' => $user->username,
                'email' => $user->email,
                'aktif' => (bool) $user->aktif,
                'foto_profil_url' => $user->foto_profil_url,
            ],
            'pegawai' => $user->pegawai ? [
                'id' => $user->pegawai->id,
                'nip' => $user->pegawai->nip,
                'nama' => $user->pegawai->nama,
                'email_kontak' => $user->pegawai->email_kontak,
                'jenis_kepegawaian' => $user->pegawai->jenis_kepegawaian,
                'aktif' => (bool) $user->pegawai->aktif,
            ] : null,
            'active_role' => $activeRole,
            'role_scope' => $activeScope ? [
                'role_id' => $activeScope->role_id,
                'kode' => $activeRole,
                'nama' => $activeScope->role?->nama,
                'unit_id' => $activeScope->unit_id,
                'unit_nama' => $activeScope->unit?->nama,
            ] : null,
            'accessible_unit_ids' => $accessibleUnitIds,
        ];
    }
}
