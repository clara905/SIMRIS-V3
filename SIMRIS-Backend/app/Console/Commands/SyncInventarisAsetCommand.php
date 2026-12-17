<?php

namespace App\Console\Commands;

use App\Models\UnitOrganisasi;
use App\Services\InventarisSyncService;
use Illuminate\Console\Command;

class SyncInventarisAsetCommand extends Command
{
    protected $signature = 'inventaris:sync {--unit_id= : ID SUBBIDANG pemilik aset default} {--fresh : Kosongkan tabel aset terlebih dahulu lalu isi ulang dari inventaris.sstock_brg}';

    protected $description = 'Sinkronisasi data aset dari database inventaris.sstock_brg ke tabel magang.aset';

    public function handle(InventarisSyncService $syncService): int
    {
        $unitId = $this->option('unit_id');
        if ($unitId === null || $unitId === '') {
            $unitId = UnitOrganisasi::query()
                ->where('jenis', 'SUBBIDANG')
                ->where('aktif', true)
                ->orderBy('id')
                ->value('id');
        }

        if (! $unitId) {
            $this->error('Tidak ditemukan SUBBIDANG aktif untuk menampung aset hasil sinkronisasi.');

            return self::FAILURE;
        }

        $result = $syncService->syncFromSstockBrg((int) $unitId, (bool) $this->option('fresh'));
        $this->info(
            "Sinkronisasi selesai: total_sumber={$result['total_sumber']}, created={$result['created']}, updated={$result['updated']}, unit_pemilik_id={$result['unit_pemilik_id']}"
        );

        return self::SUCCESS;
    }
}
