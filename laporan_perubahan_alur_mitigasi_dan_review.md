# Laporan Perubahan: Alur Berurutan Inheren → Mitigasi → Residual, Unggah Bukti Progres Staff, & Visibilitas Penelaahan Kabid/Kasatker

Dokumen ini mencatat seluruh perbaikan alur kerja penilaian risiko, pelaporan progres mitigasi, dan penelaahan berjenjang di **SIMRIS-Backend** dan **SIMRIS-Frontend**.

---

## 1. Alur Baru yang Ditegakkan

```text
1. STAFF isi Identifikasi & Penilaian INHEREN (RESIDUAL terkunci) → Ajukan Review ke KASUB (DIAJUKAN)
2. KASUB tinjau INHEREN & beri Usulan/Arahan → Kembalikan untuk Mitigasi (DIKEMBALIKAN - amber, bukan "ditolak")
3. STAFF buat Rencana Penanganan (Rencana Kerja) → Laporkan Progres Mitigasi + Unggah Dokumen Bukti langsung
4. Penilaian RESIDUAL terbuka setelah Rencana + Progres Mitigasi tercatat → STAFF nilai RESIDUAL & Ajukan Review
5. KASUB tinjau → teruskan ke KABID (DIREVIU) → KABID tinjau seluruh hasil kerja Staff & teruskan ke KASATKER → KASATKER sahkan (DISAHKAN)
```

---

## 2. Daftar Perubahan per Berkas

### A. SIMRIS-Backend
1. [StoreProgresPenangananRequest.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Http/Requests/StoreProgresPenangananRequest.php) & [ProgresPenangananController.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Http/Controllers/ProgresPenangananController.php)
   - Menambahkan dukungan unggah dokumen bukti langsung (`file`, `keterangan_bukti`, dan `bukti_files.*`) di samping array `bukti.*.dokumen_id` yang sudah ada.
2. [ProgresPenangananService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/ProgresPenangananService.php)
   - Menyimpan file bukti yang diunggah `STAFF` ke `Storage::disk('local')` (`dokumen/{unit_id}/{uuid}.{ext}`), membuat record `Dokumen` (`jenis = 'BUKTI_PENANGANAN'`, `checksum_sha256`), dan menautkannya ke `bukti_penanganan` dengan *rollback* file otomatis bila transaksi gagal.
3. [RencanaPenangananController.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Http/Controllers/RencanaPenangananController.php)
   - `index()` kini menyertakan `progres_count` serta relasi `progres.pelapor.pegawai` dan `progres.bukti`; `show()` ikut memuat `progres.pelapor.pegawai` agar pimpinan (`KASUB`, `KABID`, `KASATKER`) dapat melihat seluruh laporan progres dan mengunduh dokumen bukti Staff.
4. [AsesmenRisikoController.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Http/Controllers/AsesmenRisikoController.php)
   - `index()` memuat relasi `review` terbaru agar daftar asesmen dapat membedakan `DIKEMBALIKAN` (arahan mitigasi) dari `DIPENOLAKAN` (penolakan/revisi data).
5. [Db8HWorkflowApiTest.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/tests/Feature/Db8HWorkflowApiTest.php)
   - Menambahkan `test_staff_can_upload_evidence_file_directly_when_reporting_progress_and_kabid_can_view_it` untuk memverifikasi unggah file langsung oleh `STAFF` serta keterlihatannya bagi `KABID`.

### B. SIMRIS-Frontend
1. [RencanaProgresModal.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/components/asesmen/RencanaProgresModal.tsx) *(Baru)*
   - Modal baca-saja untuk seluruh role (`STAFF`, `KASUB`, `KABID`, `KASATKER`) guna meninjau riwayat laporan progres mitigasi dan mengunduh dokumen bukti (`b.dokumen_id ?? b.id`).
2. [MitigasiPusatPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/mitigasi/MitigasiPusatPage.tsx)
   - Mengganti dropdown dokumen unit pada modal **Lapor Progres Mitigasi Risiko** menjadi input unggah file dokumen langsung oleh `STAFF` (`.pdf`, `.jpg`, `.jpeg`, `.png`, `.webp`, maks. 10 MB) + keterangan bukti, dikirim via `FormData`.
   - Memperbaiki tombol unduh dokumen bukti pada drawer timeline agar membaca `b.dokumen_id ?? b.id` dan `b.pivot?.keterangan`.
3. [AntreanReviewPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/AntreanReviewPage.tsx)
   - Memperbaiki tombol **Tinjau** agar mengarah ke `/asesmen/${item.id}?from=antrean` (menghindari galat 404 pada `/review/asesmen/26`), sementara tombol kembali di [AsesmenDetailPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/AsesmenDetailPage.tsx) mengembalikan pimpinan ke `/asesmen/antrean-review`.
4. [AsesmenDetailPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/AsesmenDetailPage.tsx) & [RisikoDetailPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/RisikoDetailPage.tsx)
   - Pada Tab Daftar Risiko, penelaah (`KASUB`, `KABID`, `KASATKER`) kini dapat membuka **Lihat & Telaah** untuk memeriksa seluruh hasil kerja `STAFF` (Inheren, Residual, Rencana Penanganan, Progres & Bukti, SOA, Bukti Kondisi) sekaligus tombol cepat **Keputusan**.
   - Pada Tab Rencana Penanganan, menambahkan jumlah laporan progres (`progres_count`) dan tombol **Progres & Bukti** (`<RencanaProgresModal />`) untuk semua role.
5. [RisikoPenilaianPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/RisikoPenilaianPage.tsx)
   - Mengunci form **Penilaian Residual** bagi `STAFF` sampai `INHEREN` terisi, `RencanaPenanganan` dibuat, dan minimal 1 **Laporan Progres Mitigasi** sudah dicatat (disertai panduan tahap demi tahap dan tautan langsung ke `/staff/mitigasi`).
   - Memperbolehkan pengeditan ulang `INHEREN` hanya jika keputusan review terakhir berstatus `DIPENOLAKAN`.
6. [AsesmenListPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/AsesmenListPage.tsx), [StaffBerandaPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/staff/StaffBerandaPage.tsx), & [ReviewAsesmenModal.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/components/asesmen/ReviewAsesmenModal.tsx)
   - Membedakan tampilan `DIKEMBALIKAN` (warna amber: **Menunggu Mitigasi & Residual** / **TINDAK LANJUT**) dari `DIPENOLAKAN` (warna merah: **Ditolak — Perbaikan Data**), serta memperjelas label tombol **Kembalikan (Mitigasi)** vs **Tolak (Revisi)** pada modal review.

---

## 3. Hasil Verifikasi Setelah Perubahan Terakhir

- **PHPUnit (`Db8HWorkflowApiTest.php`)**: **26/26 lulus** (`163 assertions`, `7.67s`).
- **TypeScript (`.\node_modules\.bin\tsc --noEmit`)**: **Lulus** (`exit code 0`).
- **Vite Production Build (`npm run build`)**: **Lulus** (`3.195` modul terkompilasi dalam `47.67s`).
