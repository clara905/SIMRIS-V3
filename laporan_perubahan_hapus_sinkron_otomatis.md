# Laporan Penghapusan Badge Sinkron Otomatis

## Ringkasan Perubahan
Menghapus elemen UI kapsul/badge **Sinkron Otomatis** (`LiveSyncBadge`) dari header seluruh portal agar tampilan topbar lebih bersih, tanpa mengubah mekanisme sinkronisasi data latar belakang (`LIVE_POLL_FAST`, `LIVE_POLL_NORMAL`, invalidasi domain).

## File yang Diubah
- [StaffLayout.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/layouts/StaffLayout.tsx): menghapus import `LiveSyncBadge` beserta kontainer kapsul `Sinkron Otomatis` di header Portal Staff.
- [ExecutiveLayout.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/layouts/ExecutiveLayout.tsx): menghapus import `LiveSyncBadge` beserta kontainer kapsul `Sinkron Otomatis` di header Portal Kasub, Kabid, Kasatker, Admin Satker, dan Super Admin.

## Verifikasi
- `cd SIMRIS-Frontend; .\node_modules\.bin\tsc -p tsconfig.app.json --noEmit`: tidak ada error pada `StaffLayout.tsx` maupun `ExecutiveLayout.tsx` (hanya error bawaan pre-existing pada 3 file lain yang tidak terkait: `src/lib/unitSort.ts`, `src/pages/asesmen/AsesmenDetailPage.tsx`, `src/pages/staff/StaffBerandaPage.tsx`).
