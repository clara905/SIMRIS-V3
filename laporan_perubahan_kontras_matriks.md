# Laporan Peningkatan Kontras Warna Matriks Risiko 5×5

## Ringkasan Perubahan
Memperbarui palet warna 5 tingkatan risiko pada helper terpusat [spbeMatrix.ts](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/lib/spbeMatrix.ts) dari warna pastel menjadi palet ber-kontras tinggi agar setiap zona matriks terlihat tegas pada halaman Penilaian Staff, Keputusan Review, Detail Risiko, Heatmap Dashboard, maupun Konfigurasi Metode.

## Detail Palet Warna
- **Sangat Rendah (`1–5`)**: Biru tegas `#2563EB` dengan teks putih (`border-[#1D4ED8]`)
- **Rendah (`6–10`)**: Hijau tegas `#16A34A` dengan teks putih (`border-[#15803D]`)
- **Sedang (`11–15`)**: Kuning cerah tegas `#FACC15` dengan teks gelap `text-slate-950` (`border-[#CA8A04]`)
- **Tinggi (`16–20`)**: Oranye tegas `#EA580C` dengan teks putih (`border-[#C2410C]`)
- **Sangat Tinggi (`21–25`)**: Merah pekat `#B91C1C` dengan teks putih (`border-[#7F1D1D]`)

## Verifikasi
- `cd SIMRIS-Frontend; .\node_modules\.bin\tsc -p tsconfig.app.json --noEmit`: tidak ada error pada `src/lib/spbeMatrix.ts` maupun komponen pemanggilnya (hanya error bawaan pre-existing pada 3 file lain yang tidak terkait: `src/lib/unitSort.ts`, `src/pages/asesmen/AsesmenDetailPage.tsx`, `src/pages/staff/StaffBerandaPage.tsx`).
