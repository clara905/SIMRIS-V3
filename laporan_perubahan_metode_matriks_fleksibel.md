# Laporan Perubahan Metode Risiko & Matriks Fleksibel (3×3, 4×4, 5×5, dll.)

## Ringkasan Masalah
Sebelumnya, baik backend maupun frontend mengunci dimensi matriks metode risiko pada ukuran tetap **5×5 (`1–5` / 25 sel)**:
- Backend memvalidasi `kemungkinan` & `dampak` tepat berjumlah 5 (`size:5`, `between:1,5`) dan `matriks` tepat 25 kombinasi.
- Request penilaian risiko membatasi `nilai_kemungkinan` dan `nilai_dampak` pada `between:1,5`.
- Frontend menampilkan tombol pilihan `[1, 2, 3, 4, 5]`, grid `grid-cols-5`, header `1–5` / `5×5`, serta belum menyediakan editor dimensi matriks kustom untuk Super Admin pada versi draft.

## Perubahan yang Diterapkan

### 1. Backend (`SIMRIS-Backend`)
- [MetodeRisikoService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/MetodeRisikoService.php):
  - Mengubah `validateConfiguration()` dan `assertConfigurationComplete()` agar mendukung dimensi fleksibel dari **2×2 hingga 10×10** (termasuk matriks persegi `3×3`, `4×4`, `5×5`, `6×6` maupun persegi panjang seperti `3×4`).
  - Memastikan skala kemungkinan (`1..K`) dan skala dampak (`1..D`) berurutan lengkap tanpa celah serta seluruh `K × D` kombinasi matriks terisi unik.
- [StorePenilaianRisikoRequest.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Http/Requests/StorePenilaianRisikoRequest.php):
  - Memperluas aturan validasi input `nilai_kemungkinan` dan `nilai_dampak` menjadi `between:1,10`, sementara kecocokan sel terhadap versi metode asesmen tetap diverifikasi secara ketat oleh `PenilaianRisikoService::resolveMatriksRisiko()`.
- Pengujian Backend:
  - Memperbarui [MetodeRisikoApiTest.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/tests/Feature/MetodeRisikoApiTest.php) (menambah `test_super_admin_can_configure_and_freeze_flexible_matrix_dimensions` untuk `3×3` dan `4×4`) serta [MetodeRisikoServiceTest.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/tests/Feature/MetodeRisikoServiceTest.php).

### 2. Frontend (`SIMRIS-Frontend`)
- **Helper Dimensi & Preset Matriks** ([spbeMatrix.ts](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/lib/spbeMatrix.ts)):
  - Menambahkan `extractMatrixAxes`, `buildMatrixLegend`, dan `buildFlexibleMatrixPreset` agar dimensi, sumbu K/D, rentang skor, pewarnaan tingkat risiko, dan preset (`3×3`, `4×4`, `5×5 SPBE`, `5×5 Linear`, kustom `2..10 × 2..10`) bekerja dinamis tanpa merusak kurva skor `5×5 SPBE`.
  - Memperbarui `getSpbeScoreLevel()` agar memeriksa kode/nama `tingkat_risiko` terlebih dahulu sebelum fallback rasio skor, sehingga skor kecil seperti `9` pada matriks `3×3` tetap terklasifikasi akurat sesuai tingkat risikonya.
- **Konfigurator Metode Fleksibel Super Admin**:
  - Membuat [MethodConfiguratorDialog.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/components/risk/MethodConfiguratorDialog.tsx) berisi pilihan preset cepat (`3×3 Standar`, `4×4 Standar`, `5×5 SPBE`, `5×5 Linear`), input dimensi kustom (`2–10 × 2–10`), editor skala kemungkinan/dampak, editor tingkat risiko, dan editor sel grid interaktif (skor, tingkat risiko, rekomendasi).
  - Mengintegrasikan dialog tersebut serta tampilan grid dinamis (`K × D`) di [MetodeRisikoPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/metode/MetodeRisikoPage.tsx).
- **Komponen Matriks, Heatmap, & Halaman Penilaian**:
  - [SpbeMatrixGrid.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/components/risk/SpbeMatrixGrid.tsx) & [RiskHeatmap.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/components/risk/RiskHeatmap.tsx): merender jumlah baris, kolom, label skala, skor sel, dan legenda tingkat risiko secara dinamis sesuai konfigurasi metode aktif.
  - [RisikoPenilaianPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/RisikoPenilaianPage.tsx), [RisikoKeputusanPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/RisikoKeputusanPage.tsx), [RisikoDetailPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/RisikoDetailPage.tsx), dan [RisikoDetailDrawer.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/RisikoDetailDrawer.tsx): mengganti selector hardcoded `1–5` menjadi dinamis (`axes.kValuesAsc` dan `axes.dValuesAsc`).

## Konsistensi Konfigurasi Data
- Tidak ada file `.env`, `config/*`, migrasi database, maupun data konfigurasi versi metode `5×5 SPBE` (`SIMRIS-MR-001`) yang diubah.

## Verifikasi
- `cd SIMRIS-Backend; C:\Users\User\.config\herd\bin\php.bat artisan test tests/Feature/MetodeRisikoApiTest.php tests/Feature/MetodeRisikoServiceTest.php tests/Feature/DashboardApiTest.php`: **30/30 passed (150 assertions)**.
- `cd SIMRIS-Frontend; .\node_modules\.bin\tsc -p tsconfig.app.json --noEmit`: tidak ada error pada seluruh file yang dibuat atau diubah; terdapat error TypeScript bawaan (pre-existing) pada 3 file lain yang tidak terkait (`src/lib/unitSort.ts`, `src/pages/asesmen/AsesmenDetailPage.tsx`, `src/pages/staff/StaffBerandaPage.tsx`).
