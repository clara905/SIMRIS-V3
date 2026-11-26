<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class PengajuanPemindahanResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'pegawai' => $this->whenLoaded(
                'pegawai',
                fn () => [
                    'id' => $this->pegawai->id,
                    'nip' => $this->pegawai->nip,
                    'nama' => $this->pegawai->nama,
                ]
            ),
            'unit_asal' => $this->whenLoaded(
                'unitAsal',
                fn () => [
                    'id' => $this->unitAsal->id,
                    'kode' => $this->unitAsal->kode,
                    'nama' => $this->unitAsal->nama,
                    'jenis' => $this->unitAsal->jenis,
                ]
            ),
            'unit_tujuan' => $this->whenLoaded(
                'unitTujuan',
                fn () => [
                    'id' => $this->unitTujuan->id,
                    'kode' => $this->unitTujuan->kode,
                    'nama' => $this->unitTujuan->nama,
                    'jenis' => $this->unitTujuan->jenis,
                ]
            ),
            'dokumen' => $this->whenLoaded(
                'dokumen',
                fn () => [
                    'id' => $this->dokumen->id,
                    'kode' => $this->dokumen->kode,
                    'judul' => $this->dokumen->judul,
                    'jenis' => $this->dokumen->jenis,
                    'nama_file_asli' => $this->dokumen->nama_file_asli,
                    'ukuran_byte' => $this->dokumen->ukuran_byte,
                    'status_pemeriksaan' => $this->dokumen->status_pemeriksaan,
                ]
            ),
            'tanggal_efektif' => $this->tanggal_efektif?->toDateString(),
            'status' => $this->status,
            'catatan' => $this->catatan,
            'diajukan_pada' => $this->diajukan_pada?->toISOString(),
            'diproses_pada' => $this->diproses_pada?->toISOString(),
            'dibatalkan_pada' => $this->dibatalkan_pada?->toISOString(),
            'diaktifkan_pada' => $this->diaktifkan_pada?->toISOString(),
        ];
    }
}
