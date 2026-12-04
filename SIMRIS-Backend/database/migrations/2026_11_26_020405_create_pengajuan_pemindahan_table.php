<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('pengajuan_pemindahan', function (Blueprint $table) {
            $table->id();

            $table->foreignId('pegawai_id')
                ->constrained('pegawai')
                ->restrictOnDelete();

            $table->foreignId('unit_asal_id')
                ->constrained('unit_organisasi')
                ->restrictOnDelete();

            $table->foreignId('unit_tujuan_id')
                ->constrained('unit_organisasi')
                ->restrictOnDelete();

            $table->foreignId('dokumen_id')
                ->constrained('dokumen')
                ->restrictOnDelete();

            $table->foreignId('diajukan_oleh')
                ->constrained('users')
                ->restrictOnDelete();

            $table->foreignId('diproses_oleh')
                ->nullable()
                ->constrained('users')
                ->restrictOnDelete();

            $table->foreignId('role_baru_id')
                ->nullable()
                ->constrained('roles')
                ->restrictOnDelete();

            $table->foreignId('unit_scope_baru_id')
                ->nullable()
                ->constrained('unit_organisasi')
                ->restrictOnDelete();

            $table->date('tanggal_efektif');
            $table->string('status', 20)->default('MENUNGGU');
            $table->text('catatan')->nullable();
            $table->dateTime('diajukan_pada');
            $table->dateTime('diproses_pada')->nullable();
            $table->dateTime('dibatalkan_pada')->nullable();
            $table->dateTime('diaktifkan_pada')->nullable();

            $table->string('aktif_key', 64)->nullable();
            $table->unique(
                'aktif_key',
                'uq_pengajuan_pemindahan_aktif'
            );

            $table->index(
                ['pegawai_id', 'status'],
                'idx_pengajuan_pemindahan_pegawai_status'
            );
            $table->index(
                ['pegawai_id', 'tanggal_efektif'],
                'idx_pengajuan_pemindahan_pegawai_tanggal'
            );
            $table->index(
                ['unit_tujuan_id', 'status'],
                'idx_pengajuan_pemindahan_tujuan_status'
            );
            $table->index(
                ['status', 'diajukan_pada'],
                'idx_pengajuan_pemindahan_status_diajukan'
            );
        });

        if (in_array(DB::getDriverName(), ['mysql', 'mariadb', 'pgsql'], true)) {
            DB::statement("
                ALTER TABLE pengajuan_pemindahan
                ADD CONSTRAINT chk_pengajuan_pemindahan_status
                CHECK (status IN (
                    'MENUNGGU',
                    'DISETUJUI',
                    'DITOLAK',
                    'DIBATALKAN'
                ))
            ");
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('pengajuan_pemindahan');
    }
};
