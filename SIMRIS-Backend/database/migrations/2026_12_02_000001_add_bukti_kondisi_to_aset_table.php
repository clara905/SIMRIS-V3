<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('aset', function (Blueprint $table) {
            $table->string('bukti_kondisi_path', 255)->nullable()->after('kondisi');
            $table->string('bukti_kondisi_nama', 255)->nullable()->after('bukti_kondisi_path');
            $table->string('bukti_kondisi_mime', 100)->nullable()->after('bukti_kondisi_nama');
        });
    }

    public function down(): void
    {
        Schema::table('aset', function (Blueprint $table) {
            $table->dropColumn([
                'bukti_kondisi_path',
                'bukti_kondisi_nama',
                'bukti_kondisi_mime',
            ]);
        });
    }
};
