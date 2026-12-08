<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        if (DB::getDriverName() === 'mysql') {
            try {
                DB::statement('ALTER TABLE keputusan_risiko DROP CHECK chk_keputusan_risiko');
            } catch (\Throwable) {
                // Ignore if constraint does not exist
            }

            DB::statement("
                ALTER TABLE keputusan_risiko
                ADD CONSTRAINT chk_keputusan_risiko
                CHECK (keputusan IN ('TERIMA', 'MODIFIKASI', 'TRANSFER', 'HINDARI', 'ACCEPT', 'REJECT'))
            ");
        }
    }

    public function down(): void
    {
        if (DB::getDriverName() === 'mysql') {
            try {
                DB::statement('ALTER TABLE keputusan_risiko DROP CHECK chk_keputusan_risiko');
            } catch (\Throwable) {
                // Ignore if constraint does not exist
            }

            DB::statement("
                ALTER TABLE keputusan_risiko
                ADD CONSTRAINT chk_keputusan_risiko
                CHECK (keputusan IN ('TERIMA', 'MODIFIKASI'))
            ");
        }
    }
};
