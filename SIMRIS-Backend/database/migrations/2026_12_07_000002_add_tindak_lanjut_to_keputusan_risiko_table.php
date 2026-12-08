<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasColumn('keputusan_risiko', 'tindak_lanjut')) {
            Schema::table('keputusan_risiko', function (Blueprint $table): void {
                $table->text('tindak_lanjut')->nullable()->after('alasan');
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasColumn('keputusan_risiko', 'tindak_lanjut')) {
            Schema::table('keputusan_risiko', function (Blueprint $table): void {
                $table->dropColumn('tindak_lanjut');
            });
        }
    }
};
