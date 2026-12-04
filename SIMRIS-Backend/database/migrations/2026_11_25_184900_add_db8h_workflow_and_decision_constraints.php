<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        if (DB::getDriverName() === 'mysql') {
            DB::statement("
                ALTER TABLE review_asesmen
                ADD CONSTRAINT chk_review_asesmen_tahap
                CHECK (tahap IN ('KASUB', 'KABID', 'KASATKER'))
            ");

            DB::statement("
                ALTER TABLE review_asesmen
                ADD CONSTRAINT chk_review_asesmen_keputusan
                CHECK (keputusan IN ('DISETUJUI', 'DIKEMBALIKAN', 'DIPENOLAKAN'))
            ");

            DB::statement("
                ALTER TABLE usulan_keputusan
                ADD CONSTRAINT chk_usulan_keputusan
                CHECK (keputusan IN ('TERIMA', 'MODIFIKASI'))
            ");

            DB::statement("
                ALTER TABLE keputusan_risiko
                ADD CONSTRAINT chk_keputusan_risiko
                CHECK (keputusan IN ('TERIMA', 'MODIFIKASI'))
            ");
        }
    }

    public function down(): void
    {
        if (DB::getDriverName() === 'mysql') {
            DB::statement('ALTER TABLE review_asesmen DROP CHECK chk_review_asesmen_tahap');
            DB::statement('ALTER TABLE review_asesmen DROP CHECK chk_review_asesmen_keputusan');
            DB::statement('ALTER TABLE usulan_keputusan DROP CHECK chk_usulan_keputusan');
            DB::statement('ALTER TABLE keputusan_risiko DROP CHECK chk_keputusan_risiko');
        }
    }
};
