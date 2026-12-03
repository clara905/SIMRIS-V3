<?php

namespace App\Services;

use App\Models\UnitOrganisasi;
use App\Models\User;
use LogicException;

class UnitAccessService
{
    public function __construct(
        private readonly RoleScopeService $roleScopeService
    ) {}

    /**
     * Mengecek apakah user memiliki akses ke unit tertentu.
     */
    public function canAccessUnit(User $user, int $unitId): bool
    {
        $accessible = $this->getAccessibleUnitIds($user);
        if ($accessible === null) {
            return true;
        }

        return in_array($unitId, $accessible, true);
    }

    /**
     * Mengambil ID unit yang dapat dibaca untuk Kontrol Keamanan, SOP, dan Dokumen:
     * selain $accessibleUnitIds, menyertakan parent BIDANG untuk role KASUB dan STAFF.
     *
     * @return int[]|null
     */
    public function getGovernanceReadableUnitIds(User $user): ?array
    {
        $accessible = $this->getAccessibleUnitIds($user);
        if ($accessible === null) {
            return null;
        }

        $role = $this->roleScopeService->getActiveRoleCode($user);
        if (! in_array($role, ['KASUB', 'STAFF'], true)) {
            return $accessible;
        }

        $unitIds = $accessible;
        foreach ($accessible as $unitId) {
            $unit = UnitOrganisasi::query()->find($unitId);
            if ($unit && $unit->parent_id !== null) {
                $parent = UnitOrganisasi::query()
                    ->whereKey($unit->parent_id)
                    ->where('aktif', true)
                    ->where('jenis', 'BIDANG')
                    ->first();

                if ($parent) {
                    $unitIds[] = (int) $parent->id;
                }
            }
        }

        return array_values(array_unique(array_map('intval', $unitIds)));
    }

    /**
     * Mengambil seluruh ID unit ancestor (induk, kakek, dst) dari unit yang diberikan.
     * Termasuk ID unit asal itu sendiri jika $includeSelf = true.
     *
     * @return int[]
     */
    public function getAncestorUnitIds(int $unitId, bool $includeSelf = true): array
    {
        $result = $includeSelf ? [$unitId] : [];
        $visited = [$unitId => true];

        $current = UnitOrganisasi::find($unitId);
        while ($current !== null && $current->parent_id !== null) {
            $parentId = (int) $current->parent_id;
            if (isset($visited[$parentId])) {
                break; // Hindari siklus
            }
            $visited[$parentId] = true;
            $result[] = $parentId;
            $current = UnitOrganisasi::find($parentId);
        }

        return $result;
    }

    /**
     * Mengambil ID unit induk bertipe SATKER untuk unit tertentu.
     */
    public function getRootSatkerId(int $unitId): ?int
    {
        $visited = [];
        $currentId = $unitId;

        while ($currentId !== 0) {
            if (isset($visited[$currentId])) {
                return null;
            }

            $visited[$currentId] = true;

            $unit = UnitOrganisasi::query()
                ->select(['id', 'parent_id', 'jenis'])
                ->find($currentId);

            if (! $unit) {
                return null;
            }

            if ($unit->jenis === 'SATKER') {
                return (int) $unit->id;
            }

            $currentId = (int) ($unit->parent_id ?? 0);
        }

        return null;
    }

    /**
     * Mengecek apakah dua unit berada di bawah hierarki SATKER induk yang sama.
     */
    public function isInSameSatkerHierarchy(int $unitAId, int $unitBId): bool
    {
        $satkerA = $this->getRootSatkerId($unitAId);
        $satkerB = $this->getRootSatkerId($unitBId);

        return $satkerA !== null && $satkerA === $satkerB;
    }

    /**
     * Mengambil seluruh ID unit yang dapat diakses user.
     *
     * NULL = akses global SUPER_ADMIN.
     * Array kosong = tidak memiliki akses unit.
     */
    public function getAccessibleUnitIds(User $user): ?array
    {
        if ($this->roleScopeService->hasGlobalAccess($user)) {
            return null;
        }

        $scope = $this->roleScopeService->getActiveScope($user);

        if (! $scope) {
            return [];
        }

        $roleCode = $scope->role?->kode;

        $rootUnitId = $this->roleScopeService
            ->getEffectiveUnitId($user);

        if ($rootUnitId === null) {
            return [];
        }

        // STAFF hanya dapat mengakses unit penempatannya.
        if ($roleCode === 'STAFF') {
            return [$rootUnitId];
        }

        $expectedTypes = [
            'ADMIN_SATKER' => 'SATKER',
            'KASATKER' => 'SATKER',
            'KABID' => 'BIDANG',
            'KASUB' => 'SUBBIDANG',
        ];

        if (! isset($expectedTypes[$roleCode])) {
            return [];
        }

        return $this->getActiveDescendantUnitIds(
            $rootUnitId,
            $expectedTypes[$roleCode]
        );
    }

    /**
     * Mengambil unit induk beserta seluruh unit turunannya yang aktif.
     *
     * @return int[]
     */
    public function getActiveSubtreeUnitIds(int $rootUnitId): array
    {
        $root = UnitOrganisasi::query()
            ->whereKey($rootUnitId)
            ->where('aktif', true)
            ->first();

        if (! $root) {
            return [];
        }

        return $this->collectActiveDescendants($root);
    }

    /**
     * Mengambil unit induk beserta seluruh turunannya yang aktif.
     */
    private function getActiveDescendantUnitIds(
        int $rootUnitId,
        string $expectedType
    ): array {
        $root = UnitOrganisasi::query()
            ->whereKey($rootUnitId)
            ->where('aktif', true)
            ->first();

        if (! $root) {
            return [];
        }

        if ($root->jenis !== $expectedType) {
            throw new LogicException(
                'Jenis unit tidak sesuai dengan role pengguna.'
            );
        }

        return $this->collectActiveDescendants($root);
    }

    /**
     * @return int[]
     */
    private function collectActiveDescendants(UnitOrganisasi $root): array
    {
        $result = [$root->id];
        $visited = [$root->id => true];
        $frontier = [$root->id];

        while ($frontier !== []) {
            $children = UnitOrganisasi::query()
                ->whereIn('parent_id', $frontier)
                ->where('aktif', true)
                ->pluck('id')
                ->all();

            $frontier = [];

            foreach ($children as $childId) {
                if (isset($visited[$childId])) {
                    continue;
                }

                $visited[$childId] = true;
                $result[] = (int) $childId;
                $frontier[] = (int) $childId;
            }
        }

        return $result;
    }
}
