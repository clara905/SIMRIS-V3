# Laporan Perubahan Label Master Risiko & Penghapusan Keterangan Tabel

## Ringkasan Perubahan
Membersihkan label `(Tabel 4.18)` dan `(Tabel 4.20)` pada tab, judul kartu, dan dialog katalog, serta mengubah nama tab **Master Risiko Global** menjadi **Master Risiko**.

## File yang Diubah
- [MetodeRisikoPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/metode/MetodeRisikoPage.tsx):
  - Mengubah teks tab **Master Risiko Global** menjadi **Master Risiko**.
  - Menghapus `(Tabel 4.18)` dari tab **Katalog Ancaman**, modal **Input Multi-Baris Katalog Ancaman**, dan deskripsi **Detail Ancaman**.
  - Menghapus `(Tabel 4.20)` dari tab **Katalog Kerentanan**, judul **Katalog Kerentanan Sistem**, modal **Input Multi-Baris Katalog Kerentanan**, dan deskripsi **Detail Kerentanan**.

## Verifikasi
- `rg -n "Tabel 4\.|Master Risiko Global" SIMRIS-Frontend/src`: tidak ada sisa kecocokan (exit code 1 / kosong).
- `cd SIMRIS-Frontend; .\node_modules\.bin\tsc -p tsconfig.app.json --noEmit`: tidak ada error pada `MetodeRisikoPage.tsx` (hanya error bawaan pre-existing pada 3 file lain yang tidak terkait: `src/lib/unitSort.ts`, `src/pages/asesmen/AsesmenDetailPage.tsx`, `src/pages/staff/StaffBerandaPage.tsx`).
