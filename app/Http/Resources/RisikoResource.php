<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class RisikoResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'asesmen_id' => $this->asesmen_id,
            'kode' => $this->kode,
            'skenario' => $this->skenario,
            'uraian_kerentanan' => $this->uraian_kerentanan,
            'uraian_dampak' => $this->uraian_dampak,
            'arah_dampak' => $this->arah_dampak,
            'aset' => $this->whenLoaded(
                'risikoAset',
                fn () => $this->risikoAset->map(fn ($relasi) => [
                    'aset_idx' => $relasi->aset_idx,
                    'kode_aset_snapshot' => $relasi->kode_aset_snapshot,
                    'nama_aset_snapshot' => $relasi->nama_aset_snapshot,
                    'kategori_snapshot' => $relasi->kategori_snapshot,
                    'klasifikasi_snapshot' => $relasi->klasifikasi_snapshot,
                    'unit_pemilik_snapshot' => $relasi->unit_pemilik_snapshot,
                    'lokasi_snapshot' => $relasi->lokasi_snapshot,
                    'kondisi_snapshot' => $relasi->kondisi_snapshot,
                ])
            ),
            'bukti_kondisi_aset' => $this->whenLoaded(
                'buktiKondisiAset',
                fn () => $this->buktiKondisiAset->map(fn ($bukti) => [
                    'id' => $bukti->id,
                    'dokumen_id' => $bukti->dokumen_id,
                    'keterangan' => $bukti->keterangan,
                    'dibuat_pada' => $bukti->dibuat_pada?->toISOString(),
                ])
            ),
        ];
    }
}
