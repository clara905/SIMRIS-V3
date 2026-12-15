# Laporan Perubahan Label Dashboard & Placeholder Subbidang (Penghapusan Istilah Seksi)

## Ringkasan Perubahan
Menghapus istilah **Seksi** / **subseksi** pada antarmuka pengguna (UI) agar konsisten menggunakan istilah **Subbidang**, tanpa mengubah data konfigurasi atau pengaturan backend/environment yang sudah ada sebelumnya.

## Detail File yang Diubah
1. **[ExecutiveDashboardPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/dashboard/ExecutiveDashboardPage.tsx#L534-L536)**
   - Mengubah judul dashboard role `KASUB` dari `Dashboard Subbidang / Seksi` menjadi `Dashboard Subbidang`.
2. **[MutasiPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/mutasi/MutasiPage.tsx#L839-L841)**
   - Mengubah placeholder input **Catatan Penerimaan (Opsional)** pada modal persetujuan mutasi dari `Penugasan subseksi atau ruangan kerja` menjadi `Penugasan subbidang atau ruangan kerja`.

## Verifikasi
- Tidak ada file konfigurasi (`SIMRIS-Backend/.env`, `SIMRIS-Backend/config/*`, maupun konfigurasi frontend) atau data database yang diubah.
- **TypeScript (`cd SIMRIS-Frontend; .\node_modules\.bin\tsc --noEmit`)**: Lulus (`exit code 0`).
