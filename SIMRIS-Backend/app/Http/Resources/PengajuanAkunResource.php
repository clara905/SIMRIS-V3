<?php

namespace App\Http\Resources;

use App\Models\UnitOrganisasi;
use App\Services\RoleScopeService;
use App\Services\UnitAccessService;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class PengajuanAkunResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $user = $this->user;
        $pegawai = $user?->pegawai;

        $today = today();

        $placements = $pegawai?->penempatan ?? collect();
        $actor = $request->user();
        $canViewAllHistory = $actor
            && app(RoleScopeService::class)->hasGlobalAccess($actor);
        $visibleUnitIds = $actor && ! $canViewAllHistory
            ? app(UnitAccessService::class)->getAccessibleUnitIds($actor) ?? []
            : [];
        $visiblePlacements = $placements->filter(
            fn ($placement) => $canViewAllHistory
                || in_array(
                    (int) $placement->unit_id,
                    $visibleUnitIds,
                    true
                )
        );

        $activePlacements = $visiblePlacements->filter(
            fn ($placement) => $placement->mulai
                && $placement->mulai->lte($today)
                && (
                    $placement->selesai === null
                    || $placement->selesai->gte($today)
                )
                && $placement->unit?->aktif
        );

        $activePlacement = $activePlacements->count() === 1
            ? $activePlacements->first()
            : null;

        $userPayload = [
            'id' => $user?->id,
            'username' => $user?->username,
            'email' => $user?->email,
            'aktif' => $user?->aktif,
        ];

        $unitPenempatanPayload = $this->formatUnit($activePlacement?->unit);

        return [
            'id' => $this->id,
            'status' => $this->status,
            'catatan' => $this->catatan,
            'diajukan_pada' => $this->diajukan_pada,
            'tanggal_pengajuan' => $this->dibuat_pada ?? $this->created_at ?? $this->diajukan_pada,
            'ditinjau_pada' => $this->ditinjau_pada,

            'akun' => $userPayload,
            'user' => $userPayload,

            'pegawai' => $pegawai ? [
                'id' => $pegawai->id,
                'nip' => $pegawai->nip,
                'nama' => $pegawai->nama,
                'email_kontak' => $pegawai->email_kontak,
                'jenis_kepegawaian' => $pegawai->jenis_kepegawaian,
                'aktif' => $pegawai->aktif,
            ] : null,

            'unit_penempatan' => $unitPenempatanPayload,

            'penempatan_aktif' => $activePlacement ? [
                'id' => $activePlacement->id,
                'mulai' => $activePlacement->mulai,
                'selesai' => $activePlacement->selesai,
                'unit' => $unitPenempatanPayload,
            ] : null,

            'jumlah_penempatan_aktif' => $activePlacements->count(),

            'riwayat_penempatan' => $visiblePlacements
                ->sortByDesc('mulai')
                ->values()
                ->map(fn ($placement) => [
                    'id' => $placement->id,
                    'mulai' => $placement->mulai,
                    'selesai' => $placement->selesai,
                    'unit' => $this->formatUnit($placement->unit),
                ]),

            'peninjau' => $this->peninjau ? [
                'id' => $this->peninjau->id,
                'username' => $this->peninjau->username,
                'nama' => $this->peninjau->pegawai?->nama,
            ] : null,
        ];
    }

    /**
     * @return array{id: int, kode: string, nama: string, jenis: string}|null
     */
    private function formatUnit(?UnitOrganisasi $unit): ?array
    {
        if (! $unit) {
            return null;
        }

        return [
            'id' => $unit->id,
            'kode' => $unit->kode,
            'nama' => $unit->nama,
            'jenis' => $unit->jenis,
        ];
    }
}
