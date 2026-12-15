<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (in_array(DB::getDriverName(), ['mysql', 'mariadb'], true)) {
            $constraint = DB::selectOne(
                "SELECT CONSTRAINT_NAME
                 FROM information_schema.TABLE_CONSTRAINTS
                 WHERE TABLE_SCHEMA = DATABASE()
                   AND TABLE_NAME = 'sumber_ancaman'
                   AND CONSTRAINT_NAME = 'chk_sumber_ancaman_kode'
                   AND CONSTRAINT_TYPE = 'CHECK'"
            );

            if ($constraint) {
                DB::statement('ALTER TABLE sumber_ancaman DROP CHECK chk_sumber_ancaman_kode');
            }
        }

        Schema::table('sumber_ancaman', function (Blueprint $table) {
            $table->string('kode', 50)->change();
            $table->string('nama', 150)->change();
        });
    }

    public function down(): void
    {
        Schema::table('sumber_ancaman', function (Blueprint $table) {
            $table->string('kode', 10)->change();
            $table->string('nama', 100)->change();
        });
    }
};
