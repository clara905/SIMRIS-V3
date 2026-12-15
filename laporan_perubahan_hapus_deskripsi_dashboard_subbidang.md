# Laporan Perubahan Penghapusan Deskripsi Dashboard Subbidang

## Ringkasan Perubahan
Menghapus teks deskripsi di bawah judul **Dashboard Subbidang** untuk role `KASUB`, tanpa mengubah konfigurasi maupun data database yang sudah ada sebelumnya.

## Detail File yang Diubah
- **[ExecutiveDashboardPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/dashboard/ExecutiveDashboardPage.tsx#L546-L550)**: Menampilkan teks deskripsi hanya saat `!isKasub`, sehingga pada `Dashboard Subbidang` tidak lagi tampil paragraf deskripsi *"Ringkasan profil risiko Subbidang, antrean review asesmen, progres mitigasi, dan distribusi Low / Middle / High"*.

## Verifikasi
- **TypeScript (`cd SIMRIS-Frontend; .\node_modules\.bin\tsc --noEmit`)**: Lulus (`exit code 0`).
- **Konfigurasi & Data**: Tidak ada perubahan pada `SIMRIS-Backend/.env`, `SIMRIS-Backend/config/*`, maupun data database.
