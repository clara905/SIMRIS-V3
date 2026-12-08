<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        DB::transaction(function (): void {
            $versiIds = DB::table('versi_metode_risiko')->pluck('id');

            foreach ($versiIds as $versiId) {
                $existingCodes = DB::table('tingkat_risiko')
                    ->where('versi_metode_id', $versiId)
                    ->pluck('id', 'kode');

                // Jika versi ini sudah tepat 3 tingkat (LOW, MIDDLE, HIGH), cukup pastikan mapping matriks sesuai
                if (
                    $existingCodes->count() === 3
                    && $existingCodes->has('LOW')
                    && $existingCodes->has('MIDDLE')
                    && $existingCodes->has('HIGH')
                ) {
                    continue;
                }

                // Geser urutan lama sementara agar tidak bentrok dengan unique (versi_metode_id, urutan)
                DB::table('tingkat_risiko')
                    ->where('versi_metode_id', $versiId)
                    ->whereNotIn('kode', ['LOW', 'MIDDLE', 'HIGH'])
                    ->update(['urutan' => DB::raw('urutan + 100')]);

                $tiers = [
                    'LOW' => ['nama' => 'Low', 'urutan' => 1],
                    'MIDDLE' => ['nama' => 'Middle', 'urutan' => 2],
                    'HIGH' => ['nama' => 'High', 'urutan' => 3],
                ];

                $tierIds = [];
                foreach ($tiers as $kode => $meta) {
                    $row = DB::table('tingkat_risiko')
                        ->where('versi_metode_id', $versiId)
                        ->where('kode', $kode)
                        ->first();

                    if ($row) {
                        DB::table('tingkat_risiko')
                            ->where('id', $row->id)
                            ->update([
                                'nama' => $meta['nama'],
                                'urutan' => $meta['urutan'],
                            ]);
                        $tierIds[$kode] = (int) $row->id;
                    } else {
                        $tierIds[$kode] = (int) DB::table('tingkat_risiko')->insertGetId([
                            'versi_metode_id' => $versiId,
                            'kode' => $kode,
                            'nama' => $meta['nama'],
                            'urutan' => $meta['urutan'],
                        ]);
                    }
                }

                // Remap semua sel matriks_risiko ke LOW (1-4), MIDDLE (5-12), HIGH (13-25)
                DB::table('matriks_risiko')
                    ->where('versi_metode_id', $versiId)
                    ->where('skor', '<=', 4)
                    ->update(['tingkat_risiko_id' => $tierIds['LOW']]);

                DB::table('matriks_risiko')
                    ->where('versi_metode_id', $versiId)
                    ->whereBetween('skor', [5, 12])
                    ->update(['tingkat_risiko_id' => $tierIds['MIDDLE']]);

                DB::table('matriks_risiko')
                    ->where('versi_metode_id', $versiId)
                    ->where('skor', '>=', 13)
                    ->update(['tingkat_risiko_id' => $tierIds['HIGH']]);

                // Hapus tingkat risiko lama yang sudah tidak direferensikan oleh matriks_risiko
                DB::table('tingkat_risiko')
                    ->where('versi_metode_id', $versiId)
                    ->whereNotIn('kode', ['LOW', 'MIDDLE', 'HIGH'])
                    ->delete();
            }
        });
    }

    public function down(): void
    {
        // Tidak di-rollback otomatis karena menyederhanakan skema ke 3 tingkatan (LOW, MIDDLE, HIGH).
    }
};
