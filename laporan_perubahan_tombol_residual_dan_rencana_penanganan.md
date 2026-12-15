# Laporan Perubahan Tombol Input Penilaian Residual & Visibilitas Tombol Buat Penanganan

## Ringkasan Perubahan
1. Mengubah label tombol pada card **Catatan & Pertimbangan Review Kasub** ketika risiko memerlukan mitigasi dari `Input / Perbarui Penilaian Residual` menjadi **Input Penilaian Residual**.
2. Memperketat aturan tampil tombol **+ Buat Penanganan** (`Buat Rencana Penanganan`) agar **hanya muncul setelah Kasub melakukan review dan mengembalikan asesmen ke Staff dengan kebutuhan mitigasi** (`DIKEMBALIKAN` oleh Kasub dengan arahan mitigasi / bukan `DRAFT` awal sebelum review, bukan `DIPENOLAKAN`, dan bukan keputusan `TERIMA` tanpa mitigasi).
3. Tidak mengubah file konfigurasi (`.env`, `config/*`) maupun data database yang sudah ada sebelumnya.

---

## Detail File yang Diubah

1. **[reviewCycle.ts](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/lib/reviewCycle.ts#L156-L231)**
   - Memperbarui fungsi `canStaffCreateMitigationPlan()` agar:
     - Mengembalikan `false` pada status awal `DRAFT` sebelum direview/dikembalikan oleh Kasub (tidak lagi otomatis aktif hanya karena rekomendasi matriks Inheren).
     - Mengembalikan `false` bila review terakhir berstatus `DIPENOLAKAN` atau bila keputusan risiko / usulan keputusan terbaru adalah `TERIMA` (tidak memerlukan mitigasi).
     - Mengembalikan `true` hanya ketika asesmen sudah direview dan dikembalikan ke Staff (`DIKEMBALIKAN` oleh Kasub / `kembalikan_ke_staff`) dengan kebutuhan mitigasi (`MODIFIKASI`, `TRANSFER`, `HINDARI`, `PERLU_MITIGASI`, atau pengembalian `KASUB` `DIKEMBALIKAN` tanpa keputusan `TERIMA`).

2. **[RisikoDetailPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/RisikoDetailPage.tsx#L835-L839)**
   - Mengubah `ctaLabel` pada card **Catatan & Pertimbangan Review Kasub** menjadi `Input Penilaian Residual` saat dikembalikan untuk mitigasi (`!isRejectedDataRevision`).
   - Memperbarui keterangan pada tab **Rencana Penanganan** saat `!canCreateRencanaPenanganan` agar tombol `+ Buat Penanganan` tidak tampil sebelum direview Kasub dan dinyatakan perlu mitigasi.

3. **[AsesmenDetailPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/AsesmenDetailPage.tsx#L1160-L1166)**
   - Menyelaraskan keterangan saat `!canCreateMitigasi` pada bagian **Rencana Penanganan & Mitigasi Risiko** sesuai kondisi `canStaffCreateMitigationPlan()`.

---

## Hasil Verifikasi
- **TypeScript (`cd SIMRIS-Frontend; .\node_modules\.bin\tsc --noEmit`)**: Lulus (`exit code 0`).
- **Konfigurasi & Data**: Tidak ada perubahan pada `SIMRIS-Backend/.env`, `SIMRIS-Backend/config/*`, maupun data database.
