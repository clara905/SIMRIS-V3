<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasColumn('usulan_keputusan', 'kembalikan_ke_staff')) {
            Schema::table('usulan_keputusan', function (Blueprint $table): void {
                $table->boolean('kembalikan_ke_staff')->default(false)->after('alasan');
            });
        }

        if (DB::getDriverName() === 'mysql') {
            try {
                DB::statement('ALTER TABLE usulan_keputusan DROP CHECK chk_usulan_keputusan');
            } catch (\Throwable) {
                // Ignore if constraint does not exist
            }

            DB::statement("
                ALTER TABLE usulan_keputusan
                ADD CONSTRAINT chk_usulan_keputusan
                CHECK (keputusan IN ('TERIMA', 'MODIFIKASI', 'TRANSFER', 'HINDARI'))
            ");
        }
    }

    public function down(): void
    {
        if (DB::getDriverName() === 'mysql') {
            try {
                DB::statement('ALTER TABLE usulan_keputusan DROP CHECK chk_usulan_keputusan');
            } catch (\Throwable) {
                // Ignore if constraint does not exist
            }

            DB::statement("
                ALTER TABLE usulan_keputusan
                ADD CONSTRAINT chk_usulan_keputusan
                CHECK (keputusan IN ('TERIMA', 'MODIFIKASI'))
            ");
        }

        if (Schema::hasColumn('usulan_keputusan', 'kembalikan_ke_staff')) {
            Schema::table('usulan_keputusan', function (Blueprint $table): void {
                $table->dropColumn('kembalikan_ke_staff');
            });
        }
    }
};
