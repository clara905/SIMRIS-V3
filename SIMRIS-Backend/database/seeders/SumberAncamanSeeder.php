<?php

namespace Database\Seeders;

use App\Models\SumberAncaman;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

class SumberAncamanSeeder extends Seeder
{
    public function run(): void
    {
        DB::transaction(function (): void {
            $sources = [
                'S' => [
                    'nama' => 'Sengaja',
                    'deskripsi' => 'Ancaman yang timbul dari tindakan manusia yang disengaja, seperti serangan siber, spionase, sabotase, pencurian data, dan penyusupan ilegal.',
                ],
                'TS' => [
                    'nama' => 'Tidak Sengaja',
                    'deskripsi' => 'Ancaman yang timbul dari kelalaian manusia, kesalahan operasional, kegagalan konfigurasi, dan kesalahan penanganan perangkat keras/lunak tanpa niat jahat.',
                ],
                'L' => [
                    'nama' => 'Lingkungan',
                    'deskripsi' => 'Ancaman yang bersumber dari faktor alam dan lingkungan fisik, seperti bencana alam, kebakaran, pemadaman listrik, suhu/kelembaban ekstrem, dan gangguan suplai daya.',
                ],
            ];

            foreach ($sources as $kode => $data) {
                SumberAncaman::firstOrCreate(
                    ['kode' => $kode],
                    [
                        'nama' => $data['nama'],
                        'deskripsi' => $data['deskripsi'],
                    ]
                );
            }
        });
    }
}
