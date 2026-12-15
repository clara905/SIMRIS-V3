# Laporan Pembaruan Heatmap Penilaian Risiko pada Dashboard

## Ringkasan Masalah
Pada halaman Dashboard (`StaffBerandaPage` dan `ExecutiveDashboardPage`), komponen `RiskHeatmap` sebelumnya menampilkan skor statis matriks 5×5 (`9, 15, 18, 23, 25...`) pada seluruh sel berwarna penuh dan judul **Matriks Risiko 5×5**, sehingga menyerupai tabel acuan matriks 5×5 alih-alih menampilkan heatmap hasil penilaian risiko aktual.

## Perubahan yang Diterapkan
- [RiskHeatmap.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/components/risk/RiskHeatmap.tsx):
  - Menambahkan prop `mode?: 'heatmap' | 'matrix'` (default `'heatmap'`).
  - Pada `mode="heatmap"` (Dashboard):
    - Mengubah judul dari `Matriks Risiko 5×5` menjadi **Heatmap Penilaian Risiko** beserta ringkasan jumlah risiko terpetakan (`{totalRisikoCount} risiko terpetakan`).
    - Menampilkan **jumlah risiko hasil penilaian (`count`)** sebagai angka utama di setiap sel.
    - Sel yang memiliki temuan risiko (`count > 0`) menyala dengan warna tingkat risiko ber-kontras tinggi (`risiko • Skor ...`), sedangkan sel tanpa temuan (`count === 0`) tampil redup (`bg-slate-50/90`) dengan label `kosong`.
  - Pada `mode="matrix"` (tab **Matriks 5×5** di detail risiko): tetap menampilkan matriks skor lengkap beserta penanda posisi sel aktif.
- [StaffBerandaPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/staff/StaffBerandaPage.tsx): mengubah subjudul card **Peta Sebaran Risiko Unit** dari `Heatmap matriks 5×5 spesifik Subbidang Anda` menjadi `Heatmap hasil penilaian risiko spesifik Subbidang Anda`.
- [RisikoDetailPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/RisikoDetailPage.tsx): meneruskan `mode="matrix"` pada tab Bento `Matriks 5×5`.

## Konsistensi Konfigurasi Data
- Tidak ada file `.env`, `config/*`, maupun data konfigurasi database yang diubah.

## Verifikasi
- `cd SIMRIS-Frontend; .\node_modules\.bin\tsc -p tsconfig.app.json --noEmit`: tidak ada error pada `RiskHeatmap.tsx`, `RisikoDetailPage.tsx`, maupun perubahan di `StaffBerandaPage.tsx` (hanya error bawaan pre-existing pada `src/lib/unitSort.ts`, `src/pages/asesmen/AsesmenDetailPage.tsx`, dan baris 312–323 `src/pages/staff/StaffBerandaPage.tsx`).
