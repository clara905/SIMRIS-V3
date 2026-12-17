<?php

namespace App\Services;

use App\Models\Aset;
use App\Models\KategoriAset;
use App\Models\KlasifikasiInformasi;
use App\Models\SumberAset;
use App\Models\UnitOrganisasi;
use Illuminate\Support\Facades\DB;
use LogicException;

class InventarisSyncService
{
    public function __construct(
        private readonly AuditService $auditService
    ) {}

    /**
     * Sinkronisasi data barang dari database `inventaris` tabel `sstock_brg` ke tabel `aset`.
     *
     * @return array{total_sumber: int, created: int, updated: int, unit_pemilik_id: int}
     */
    public function syncFromSstockBrg(int $unitPemilikId, bool $fresh = false): array
    {
        $unit = UnitOrganisasi::query()
            ->whereKey($unitPemilikId)
            ->where('jenis', 'SUBBIDANG')
            ->where('aktif', true)
            ->first();

        if (! $unit) {
            throw new LogicException('Unit pemilik aset harus berupa SUBBIDANG yang aktif.');
        }

        if ($fresh) {
            DB::statement('SET FOREIGN_KEY_CHECKS = 0');
            try {
                DB::table('aset')->truncate();
            } finally {
                DB::statement('SET FOREIGN_KEY_CHECKS = 1');
            }
        }

        $sumberId = (int) (SumberAset::query()->where('kode', 'SRC-001')->value('id')
            ?? SumberAset::query()->orderBy('id')->value('id'));
        if (! $sumberId) {
            throw new LogicException('Referensi sumber aset belum tersedia.');
        }

        $klasifikasiId = (int) (KlasifikasiInformasi::query()->where('kode', 'SRV-02')->value('id')
            ?? KlasifikasiInformasi::query()->orderBy('id')->value('id'));
        if (! $klasifikasiId) {
            throw new LogicException('Referensi klasifikasi informasi belum tersedia.');
        }

        $kategoriMap = KategoriAset::query()->pluck('id', 'kode')->all();
        $defaultKategoriId = (int) ($kategoriMap['KAT-2'] ?? reset($kategoriMap));
        if (! $defaultKategoriId) {
            throw new LogicException('Referensi kategori aset belum tersedia.');
        }

        $rows = DB::connection('inventaris')
            ->table('sstock_brg')
            ->orderBy('idx')
            ->get();

        $createdCount = 0;
        $updatedCount = 0;
        $now = now();

        DB::transaction(function () use (
            $rows,
            $unit,
            $sumberId,
            $klasifikasiId,
            $kategoriMap,
            $defaultKategoriId,
            $now,
            &$createdCount,
            &$updatedCount
        ): void {
            foreach ($rows as $row) {
                $externalId = 'sstock_brg:' . (int) $row->idx;
                $nama = trim((string) $row->nama) ?: "Barang Inventaris #{$row->idx}";
                $rawNoInven = trim((string) ($row->noinven ?? ''));
                $baseKode = ($rawNoInven !== '' && $rawNoInven !== '-') ? $rawNoInven : "INV-{$row->idx}";

                $existing = Aset::query()
                    ->where('sumber_id', $sumberId)
                    ->where('external_id', $externalId)
                    ->first();

                // Pastikan kode_aset unik (beberapa data inventaris memiliki noinven kembar atau '-')
                $kodeAset = $baseKode;
                $kodeConflict = Aset::query()
                    ->where('kode_aset', $kodeAset)
                    ->when($existing, fn ($q) => $q->where('idx', '!=', $existing->idx))
                    ->exists();
                if ($kodeConflict) {
                    $kodeAset = "{$baseKode}-{$row->idx}";
                }

                $pengadaan = trim((string) ($row->pengadaan ?? ''));
                $ket = trim((string) ($row->keterangan ?? ''));
                $lokasiCol = trim((string) ($row->lokasi ?? ''));

                $deskripsiParts = array_filter([
                    $pengadaan !== '' ? "Pengadaan: {$pengadaan}" : null,
                    ($ket !== '' && $ket !== '-') ? "Keterangan: {$ket}" : null,
                ]);
                $deskripsi = $deskripsiParts !== [] ? implode(' | ', $deskripsiParts) : 'Sinkronisasi dari inventaris.sstock_brg';

                $lokasi = ($ket !== '' && $ket !== '-')
                    ? $ket
                    : ($lokasiCol !== '' ? "Tahun {$lokasiCol} — Pusdatin Kemhan" : 'Pusdatin Kemhan');

                $tanggalPengadaan = preg_match('/^\d{4}$/', $lokasiCol)
                    ? "{$lokasiCol}-01-01"
                    : today()->toDateString();

                $payload = [
                    'unit_pemilik_id' => $existing ? $existing->unit_pemilik_id : $unit->id,
                    'kategori_id' => $this->resolveKategoriId($nama, $kategoriMap, $defaultKategoriId),
                    'klasifikasi_informasi_id' => $existing ? $existing->klasifikasi_informasi_id : $klasifikasiId,
                    'kode_aset' => $kodeAset,
                    'nama' => $nama,
                    'deskripsi' => $deskripsi,
                    'merk' => trim((string) ($row->merk ?? '')) ?: '-',
                    'nomor_seri' => ($sn = trim((string) ($row->snumber ?? ''))) !== '' && $sn !== '-' ? $sn : null,
                    'jumlah' => max(1, (int) ($row->stock ?? 1)),
                    'kondisi' => $this->normalizeKondisi((string) ($row->kondisi ?? '')),
                    'lokasi' => $lokasi,
                    'tanggal_pengadaan' => $tanggalPengadaan,
                    'status' => 'AKTIF',
                    'last_synced_at' => $now,
                    'diperbarui_pada' => $now,
                ];

                if ($existing) {
                    $existing->update($payload);
                    $updatedCount++;
                } else {
                    Aset::query()->create(array_merge($payload, [
                        'sumber_id' => $sumberId,
                        'external_id' => $externalId,
                        'dibuat_pada' => $now,
                    ]));
                    $createdCount++;
                }
            }

            if (auth()->check()) {
                $this->auditService->record(
                    'SYNC_INVENTARIS_ASET',
                    'aset',
                    $unit->id,
                    null,
                    [
                        'sumber_database' => 'inventaris.sstock_brg',
                        'total_sumber' => $rows->count(),
                        'created' => $createdCount,
                        'updated' => $updatedCount,
                        'unit_pemilik_id' => $unit->id,
                    ],
                    "Sinkronisasi {$rows->count()} data aset dari inventaris.sstock_brg."
                );
            }
        });

        return [
            'total_sumber' => $rows->count(),
            'created' => $createdCount,
            'updated' => $updatedCount,
            'unit_pemilik_id' => $unit->id,
        ];
    }

    private function normalizeKondisi(string $raw): string
    {
        $val = strtoupper(trim($raw));
        if ($val === '' || str_contains($val, 'BAIK')) {
            return 'BAIK';
        }
        if (str_contains($val, 'BERAT')) {
            return 'RUSAK_BERAT';
        }
        if (str_contains($val, 'BIASA') || str_contains($val, 'RINGAN')) {
            return 'RUSAK_RINGAN';
        }

        return 'BAIK';
    }

    /**
     * @param  array<string, int>  $kategoriMap
     */
    private function resolveKategoriId(string $nama, array $kategoriMap, int $fallback): int
    {
        $upper = strtoupper($nama);
        if (str_contains($upper, 'SERVER') || str_contains($upper, 'SWITCH') || str_contains($upper, 'ROUTER')) {
            return (int) ($kategoriMap['KAT-2.1'] ?? $fallback);
        }
        if (str_contains($upper, 'LAPTOP') || str_contains($upper, 'NOTE BOOK') || str_contains($upper, 'KOMPUTER') || str_contains($upper, 'PC') || str_contains($upper, 'WORKSTATION')) {
            return (int) ($kategoriMap['KAT-2.2'] ?? $fallback);
        }
        if (str_contains($upper, 'STORAGE') || str_contains($upper, 'HDD') || str_contains($upper, 'NAS')) {
            return (int) ($kategoriMap['KAT-2.3'] ?? $fallback);
        }
        if (str_contains($upper, 'PRINTER') || str_contains($upper, 'SCANNER')) {
            return (int) ($kategoriMap['KAT-2.4'] ?? $fallback);
        }

        return $fallback;
    }
}
