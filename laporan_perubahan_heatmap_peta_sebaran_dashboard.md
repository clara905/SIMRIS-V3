# Laporan Perbaikan Heatmap Peta Sebaran Risiko Unit pada Dashboard

## Ringkasan Masalah
Ditemukan dua penyebab utama mengapa heatmap **Peta Sebaran Risiko Unit** tidak memetakan hasil penilaian risiko pada Dashboard:
1. Endpoint backend `GET /api/v1/dashboard/heatmap` (`DashboardService::getHeatmap`) mengembalikan array grid sel pada key `data.grid`, sedangkan frontend (`StaffBerandaPage.tsx`, `ExecutiveDashboardPage.tsx`, `RisikoDetailPage.tsx`) membaca `heatmapData?.matriks || []`, sehingga selalu menerima array kosong (`0 risiko terpetakan`).
2. Pada `ExecutiveDashboardPage.tsx`, peran `SUPER_ADMIN` dan `KASATKER` hanya menampilkan Diagram Aktivitas (`!showActivityDiagram`) sehingga panel **Peta Sebaran Risiko Unit** tidak ikut tampil pada dashboard mereka.

## Perubahan yang Diterapkan
- [simris.ts](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/types/simris.ts): memperbarui tipe `HeatmapData` agar menerima `grid?: HeatmapMatriksCell[]`, `matriks?: HeatmapMatriksCell[]`, dan `versi_metode`.
- [StaffBerandaPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/staff/StaffBerandaPage.tsx): membaca `heatmapData?.grid ?? heatmapData?.matriks ?? []` pada `RiskHeatmap` **Peta Sebaran Risiko Unit**.
- [ExecutiveDashboardPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/dashboard/ExecutiveDashboardPage.tsx):
  - Mengaktifkan query `dashboard-heatmap` untuk seluruh peran eksekutif dan membaca `heatmapData?.grid ?? heatmapData?.matriks ?? []`.
  - Menampilkan card **Peta Sebaran Risiko Unit** secara konsisten bagi seluruh peran eksekutif termasuk `SUPER_ADMIN` dan `KASATKER` (di bawah Diagram Aktivitas tanpa duplikasi komponen).
- [RisikoDetailPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/RisikoDetailPage.tsx): meneruskan `versi_metode_id` asesmen pada query `/dashboard/heatmap` dan membaca `heatmapData?.grid ?? heatmapData?.matriks ?? []`.

## Verifikasi
- `cd SIMRIS-Frontend; .\node_modules\.bin\tsc -p tsconfig.app.json --noEmit`: tidak ada error pada `simris.ts`, `ExecutiveDashboardPage.tsx`, `RisikoDetailPage.tsx`, maupun perubahan pada `StaffBerandaPage.tsx` (hanya error bawaan pre-existing pada `src/lib/unitSort.ts`, `src/pages/asesmen/AsesmenDetailPage.tsx`, dan baris 312–323 `src/pages/staff/StaffBerandaPage.tsx`).
