# Laporan Perubahan Matriks 5×5 Penilaian Risiko (Kurva Skor SPBE)

## Ringkasan Masalah
Sebelumnya, tampilan matriks 5×5 pada halaman penilaian risiko Staff (`RisikoPenilaianPage.tsx`), review keputusan (`RisikoKeputusanPage.tsx`), detail risiko (`RisikoDetailPage.tsx`, `RisikoDetailDrawer.tsx`), serta heatmap (`RiskHeatmap.tsx`) masih menghitung skor sel dengan perkalian linear `K × D` (`1..25`) dan menggunakan 3 tingkat warna (`Low`, `Middle`, `High`), meskipun konfigurasi metode risiko SPBE di database sudah menggunakan kurva skor non-linear 5 tingkat.

## Perubahan yang Diterapkan

1. **Helper Terpusat Matriks SPBE 5×5** ([spbeMatrix.ts](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/lib/spbeMatrix.ts))
   - Menambahkan pemetaan skor resmi SPBE 5×5 (`SPBE_MATRIX_SCORES`):
     - **K=5 (`Hampir Pasti Terjadi`)**: D1=`9`, D2=`15`, D3=`18`, D4=`23`, D5=`25`
     - **K=4 (`Sering Terjadi`)**: D1=`6`, D2=`12`, D3=`16`, D4=`19`, D5=`24`
     - **K=3 (`Kadang Terjadi`)**: D1=`4`, D2=`10`, D3=`14`, D4=`17`, D5=`22`
     - **K=2 (`Jarang Terjadi`)**: D1=`2`, D2=`7`, D3=`11`, D4=`13`, D5=`21`
     - **K=1 (`Hampir Tidak Terjadi`)**: D1=`1`, D2=`3`, D3=`5`, D4=`8`, D5=`20`
   - Menambahkan label default sumbu **Level Kemungkinan** (`5..1`) dan **Level Dampak** (`1..5`: `Tidak Signifikan` s.d. `Sangat Signifikan`), serta 5 tingkat warna SPBE (`SPBE_LEVEL_STYLES` & `SPBE_FIVE_TIER_LEGEND`):
     - `1–5`: **Sangat Rendah** (biru muda)
     - `6–10`: **Rendah** (hijau)
     - `11–15`: **Sedang** (kuning)
     - `16–20`: **Tinggi** (oranye/peach)
     - `21–25`: **Sangat Tinggi** (merah)

2. **Komponen Tabel Matriks 5×5 SPBE** ([SpbeMatrixGrid.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/components/risk/SpbeMatrixGrid.tsx))
   - Menampilkan struktur tabel lengkap dengan header **Level Kemungkinan** (`5..1` + nama skala), header **Level Dampak** (`1..5` + nama skala), warna sel 5 tingkat SPBE, penanda posisi `I` (Inheren), `R` (Residual), `I/R`, dan legenda 5 tingkatan risiko.
   - Mendukung mode interaktif (`interactive`) sehingga Staff dapat mengklik sel langsung pada matriks untuk memilih pasangan Kemungkinan & Dampak saat input penilaian.

3. **Halaman Penilaian Staff, Keputusan, Detail Risiko, & Heatmap**
   - [RisikoPenilaianPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/RisikoPenilaianPage.tsx): Mengganti grid `row * col` menjadi `SpbeMatrixGrid` interaktif, mengambil skor via `getSpbeMatrixScore`, dan memperbarui badge serta ringkasan skor (`Skor Matriks 5×5 (K=..., D=...) = ...`) sesuai 5 tingkat SPBE.
   - [RisikoKeputusanPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/RisikoKeputusanPage.tsx): Mengganti mini matriks `row * col` menjadi `SpbeMatrixGrid`, serta memperbarui kalkulasi skor & badge dengan `getSpbeMatrixScore` dan `getSpbeScoreLevel`.
   - [RiskHeatmap.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/components/risk/RiskHeatmap.tsx): Memperbarui fallback skor sel (`getSpbeRawScore`), label sumbu Kemungkinan/Dampak, warna sel 5 tingkat SPBE (`getSpbeScoreLevel`), dan legenda 5 tingkat saat mode tampilan tanpa filter 3-tier.
   - [risikoNormalize.ts](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/lib/risikoNormalize.ts), [RisikoDetailPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/RisikoDetailPage.tsx), [RisikoDetailDrawer.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/RisikoDetailDrawer.tsx), dan [MetodeRisikoPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/metode/MetodeRisikoPage.tsx): Memperbarui fallback skor `K × D` menjadi `getSpbeRawScore` dan styling badge 5 tingkat (`getSpbeScoreLevel`) tanpa mengubah data konfigurasi backend maupun database yang sudah ada.

## Konsistensi Konfigurasi Data
- Tidak ada file `.env`, `config/*`, migrasi, atau data konfigurasi database sebelumnya yang diubah.

## Verifikasi
- `cd SIMRIS-Frontend; .\node_modules\.bin\tsc -p tsconfig.app.json --noEmit`:
  - Seluruh file baru dan file yang diubah bebas dari error TypeScript.
  - Terdapat error TypeScript bawaan (pre-existing) pada 3 file lain yang tidak terkait (`src/lib/unitSort.ts`, `src/pages/asesmen/AsesmenDetailPage.tsx`, `src/pages/staff/StaffBerandaPage.tsx`).
- `cd SIMRIS-Frontend; .\node_modules\.bin\vite build` (dalam sandbox): gagal memuat native binding `.node` (`@tailwindcss/oxide-win32-x64-msvc` / `EPERM` pada `vite/dist/node/module-runner.js`), sehingga apabila menjalankan build produksi/`vite preview` di luar sesi ini, jalankan `npm run build` pada `SIMRIS-Frontend` dan lakukan hard reload browser (`Ctrl+Shift+R`).
