<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class AsetResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'idx' => (int) $this->idx,
            'sumber_id' => $this->sumber_id,
            'external_id' => $this->external_id,
            'unit_pemilik_id' => $this->unit_pemilik_id,
            'kategori_id' => $this->kategori_id,
            'klasifikasi_informasi_id' => $this->klasifikasi_informasi_id,
            'kode_aset' => $this->kode_aset,
            'nama' => $this->nama,
            'deskripsi' => $this->deskripsi,
            'merk' => $this->merk,
            'nomor_seri' => $this->nomor_seri,
            'jumlah' => $this->jumlah,
            'kondisi' => $this->kondisi,
            'bukti_kondisi_url' => $this->bukti_kondisi_url,
            'bukti_kondisi_nama' => $this->bukti_kondisi_nama,
            'bukti_kondisi_mime' => $this->bukti_kondisi_mime,
            'bukti_kondisi_tipe' => $this->bukti_kondisi_tipe,
            'lokasi' => $this->lokasi,
            'tanggal_pengadaan' => $this->tanggal_pengadaan?->toDateString(),
            'status' => $this->status,
            'last_synced_at' => $this->last_synced_at?->toISOString(),
            'dibuat_pada' => $this->dibuat_pada?->toISOString(),
            'diperbarui_pada' => $this->diperbarui_pada?->toISOString(),

            'sumber' => new SumberAsetResource(
                $this->whenLoaded('sumberAset')
            ),

            'unit_pemilik' => new UnitOrganisasiResource(
                $this->whenLoaded('unitPemilik')
            ),

            'kategori' => new KategoriAsetResource(
                $this->whenLoaded('kategori')
            ),

            'klasifikasi_informasi' => new KlasifikasiInformasiResource(
                $this->whenLoaded('klasifikasiInformasi')
            ),

            'pic_aktif' => $this->whenLoaded('penugasan', function () {
                $today = today();
                $active = $this->penugasan
                    ->first(function ($p) use ($today) {
                        $started = ! $p->mulai || $p->mulai->lte($today);
                        $notEnded = $p->selesai === null || $p->selesai->gte($today);
                        return $started && $notEnded;
                    });
                if (! $active) {
                    return null;
                }
                return [
                    'id' => (int) $active->id,
                    'pegawai_id' => (int) $active->pegawai_id,
                    'pegawai_nama' => $active->pegawai?->nama,
                    'pegawai_nip' => $active->pegawai?->nip,
                    'jenis_tanggung_jawab' => $active->jenis_tanggung_jawab,
                    'mulai' => $active->mulai?->toDateString(),
                    'selesai' => $active->selesai?->toDateString(),
                ];
            }),

            'terkunci_periode_selesai' => (bool) ($this->terkunci_periode_selesai ?? false),
            'periode_selesai_nama' => $this->periode_selesai_nama ?? null,
        ];
    }
}
