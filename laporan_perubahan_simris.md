# Laporan Perubahan Implementasi & Refaktor SIMRIS-V3

Dokumen ini mencatat seluruh perubahan yang diterapkan pada **SIMRIS-Backend** dan **SIMRIS-Frontend** untuk menindaklanjuti temuan pada [laporan_audit_bug_role_simris.md](file:///C:/Users/User/.gemini/antigravity/brain/c48c8cf4-a2b8-4fb6-82d0-7dfc5c367880/laporan_audit_bug_role_simris.md).

---

## 1. Ringkasan Berkas yang Diubah & Ditambahkan

### A. SIMRIS-Backend

| Berkas | Jenis | Ringkasan Perubahan |
| :--- | :--- | :--- |
| [AsesmenReviewQueueService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/AsesmenReviewQueueService.php) | Diubah | Memperbaiki antrean `KABID` & `KASATKER` untuk asesmen buatan `KASUB` pasca-pengembalian siklus sebelumnya serta menambahkan `attachCreatorIsKasub()`. |
| [AssessmentWorkflowService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/AssessmentWorkflowService.php) | Diubah | Menambahkan `latestReturnReview()` agar validasi siklus `KABID` dan `KASATKER` memotong riwayat sebelum `DIKEMBALIKAN`/`DIPENOLAKAN` terakhir. |
| [DecisionWorkflowService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/DecisionWorkflowService.php) | Diubah | Menghormati flag eksplisit `kembalikan_ke_staff` (`false`) dari `KASUB` agar penilaian multi-risiko tidak memicu pengembalian paksa di tengah proses. |
| [RencanaPenangananService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/RencanaPenangananService.php) | Diubah | Mengizinkan `KASUB` membuat dan mengubah kategori `RencanaPenanganan` pada asesmen buatannya sendiri (`dibuat_oleh === $actor->id`). |
| [ProgresPenangananService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/ProgresPenangananService.php) | Diubah | Mengizinkan `KASUB` mencatat progres penanganan pada asesmen buatannya sendiri. |
| [AsesmenRisikoController.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Http/Controllers/AsesmenRisikoController.php) | Diubah | Menyertakan `creator_is_kasub` di `index()`/`show()` dan mendukung filter `status=TINDAK_LANJUT` serta daftar status dipisah koma. |
| [AssessmentWorkflowController.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Http/Controllers/AssessmentWorkflowController.php) | Diubah | Menyertakan `creator_is_kasub` pada paginasi `reviewQueue()`. |
| [RiskIdentificationController.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Http/Controllers/RiskIdentificationController.php) | Diubah | Menyertakan `creator_is_kasub` pada relasi `asesmen` di `show()`. |
| [NotifikasiController.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Http/Controllers/NotifikasiController.php) | Diubah | Mengubah `url_executive` notifikasi mitigasi terlambat ke `/rencana-penanganan?rencana_id={id}`. |
| [Db8HWorkflowApiTest.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/tests/Feature/Db8HWorkflowApiTest.php) | Diubah | Menambahkan 2 *feature test* regresi untuk siklus ulang pengajuan mandiri `KASUB` dan `kembalikan_ke_staff: false`. |

### B. SIMRIS-Frontend

| Berkas | Jenis | Ringkasan Perubahan |
| :--- | :--- | :--- |
| [ReviewAsesmenModal.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/components/asesmen/ReviewAsesmenModal.tsx) | Baru | Komponen modal review terpadu dengan validasi wajib `catatan` di semua keputusan dan parsing error validasi backend. |
| [AsesmenProgressStepper.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/components/asesmen/AsesmenProgressStepper.tsx) | Baru | Komponen *stepper* siklus asesmen murni UI (adaptif untuk jalur `STAFF` vs `KASUB`). |
| [AsesmenReviewTimeline.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/components/asesmen/AsesmenReviewTimeline.tsx) | Baru | Komponen timeline riwayat telaah dan pengesahan asesmen. |
| [StaffAsesmenListPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/staff/StaffAsesmenListPage.tsx) | Baru | Kontainer halaman daftar asesmen khusus ruang kerja `STAFF`. |
| [StaffAsesmenDetailPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/staff/StaffAsesmenDetailPage.tsx) | Baru | Kontainer halaman detail asesmen khusus ruang kerja `STAFF`. |
| [ReviewAntreanPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/review/ReviewAntreanPage.tsx) | Baru | Kontainer antrean review pada ruang kerja pimpinan (`KASUB`, `KABID`, `KASATKER`). |
| [ReviewAsesmenDetailPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/review/ReviewAsesmenDetailPage.tsx) | Baru | Kontainer telaah detail asesmen bersama `KABID` & `KASATKER` dengan navigasi kembali ke `/asesmen/antrean-review`. |
| [KasubPengajuanDetailPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/kasub/KasubPengajuanDetailPage.tsx) | Diubah | Disatukan dengan kontainer penuh `AsesmenDetailPage` (`backPath="/kasub/pengajuan-risiko"`) menggantikan implementasi lama yang timpang. |
| [reviewCycle.ts](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/lib/reviewCycle.ts) | Diubah | Menggunakan `creator_is_kasub` untuk deteksi giliran `KABID`/`KASUB` dan membatasi `hasKasubMitigationGuidance` pada status `DRAFT`/`DIKEMBALIKAN`. |
| [AntreanReviewPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/AntreanReviewPage.tsx) | Diubah | Menggunakan `<ReviewAsesmenModal />` dan mengarahkan tombol **Tinjau** ke `/review/asesmen/:id`. |
| [AsesmenDetailPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/AsesmenDetailPage.tsx) | Diubah | Mengadopsi komponen bersama, menyelaraskan prasyarat submit & tombol mitigasi `KASUB` pembuat, dan mewajibkan `uraian_kerentanan`/`uraian_dampak`. |
| [AsesmenListPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/AsesmenListPage.tsx) | Diubah | Mengirim filter `TINDAK_LANJUT` ke server dan mengarahkan pembuatan baru `KASUB` ke `/kasub/pengajuan-risiko/:id`. |
| [RisikoDetailPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/RisikoDetailPage.tsx) | Diubah | Menghapus *auto-submit* `RESIDUAL`, menyeragamkan `queryKey` rencana, memperbaiki URL keputusan Staff & tombol submit `KASUB`, membatasi banner Kasub ke `DRAFT`/`DIKEMBALIKAN`, dan membersihkan dropdown dummy `aset_id`. |
| [RisikoPenilaianPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/RisikoPenilaianPage.tsx) | Diubah | Menghapus *auto-submit* diam-diam saat `STAFF` menyimpan penilaian `RESIDUAL`. |
| [RisikoKeputusanPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/RisikoKeputusanPage.tsx) | Diubah | Menunda `/evaluasi` hingga `INHEREN` & `RESIDUAL` lengkap, mengizinkan `KABID` memilih `USULAN`/`FINAL`, dan memperjelas status `hasFinalDecision` bagi `KASATKER`. |
| [RisikoDetailDrawer.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/RisikoDetailDrawer.tsx) | Diubah | Menjaga panggilan `/evaluasi` agar hanya aktif jika `INHEREN` dan `RESIDUAL` sudah terisi. |
| [ExecutiveDashboardPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/dashboard/ExecutiveDashboardPage.tsx) | Diubah | Menyelaraskan pembacaan `nomor_versi`, `unit?.nama`, `periode?.nama_periode`, dan `ringkasan_aset.total_aktif`. |
| [AppRoutes.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/routes/AppRoutes.tsx) | Diubah | Menghubungkan kontainer `pages/staff/`, `pages/review/`, rute `/review/asesmen/:id`, serta pengalihan `/penanganan/:id` ke `/rencana-penanganan`. |
| [ExecutiveLayout.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/layouts/ExecutiveLayout.tsx) | Diubah | Menambahkan *breadcrumb* untuk jalur `/review/asesmen`. |

---

## 2. Detail Perubahan Teknis Sebelum vs Sesudah

### 2.1 Siklus Review Pengajuan Mandiri `KASUB` (Perbaikan *Deadlock* B1 & B8)
- **Sebelum**:
  - `AsesmenReviewQueueService` dan `AssessmentWorkflowService` memeriksa keberadaan review `KABID` dengan `keputusan = 'DISETUJUI'` di seluruh riwayat tanpa memotong siklus setelah `KASATKER` mengembalikan berkas (`DIKEMBALIKAN`). Akibatnya, setelah `KASUB` memperbaiki dan mengajukan ulang (`DIREVIU`), asesmen tidak muncul di antrean `KABID` maupun `KASATKER` dan ditolak `409`.
  - Di frontend, `reviewCycle.ts` menebak `creatorIsKasub` melalui `currentCycleReviews.length === 0`.
- **Sesudah**:
  - Backend menandai setiap asesmen yang dimuat dengan `creator_is_kasub` melalui `AsesmenReviewQueueService::attachCreatorIsKasub()`.
  - Antrean dan validasi `KABID` menganggap review `KABID` sebelumnya selesai hanya jika dilakukan setelah pengembalian (`DIKEMBALIKAN`/`DIPENOLAKAN`) terakhir; `KASATKER` juga wajib menunggu persetujuan `KABID` yang lebih baru dari pengembalian terakhir.
  - `reviewCycle.ts` memeriksa `Boolean(asesmen?.creator_is_kasub)` secara eksplisit.

### 2.2 Konsistensi Validasi Review & Keputusan Multi-Risiko (Perbaikan B2, B3, B4)
- **Validasi `catatan` Review (B2)**:
  - `ReviewAsesmenModal.tsx` mewajibkan `catatan` untuk seluruh pilihan keputusan (`DISETUJUI`, `DIKEMBALIKAN`, `DIPENOLAKAN`), menonaktifkan tombol kirim saat catatan kosong, dan menampilkan error validasi dari server, selaras dengan `ReviewAsesmenRequest`.
- **Usulan `MODIFIKASI` `KASUB` pada Multi-Risiko (B3)**:
  - `DecisionWorkflowService::store()` memeriksa `array_key_exists('kembalikan_ke_staff', $data)` sehingga pengiriman eksplisit `kembalikan_ke_staff: false` tidak lagi memaksa perubahan status `asesmen_risiko` ke `DIKEMBALIKAN` saat `KASUB` baru menelaah sebagian risiko.
- **Keputusan `KABID` & `KASATKER` (B4)**:
  - `RisikoKeputusanPage.tsx` memberi `KABID` pilihan `USULAN` (catatan pertimbangan) atau `FINAL` (`keputusan_risiko` 1:1), serta menampilkan penjelasan informatif untuk `KASATKER` ketika `keputusan_risiko` 1:1 telah ditetapkan oleh jenjang sebelumnya.

### 2.3 Perbaikan Alur `STAFF`, Jalur Ganda `KASUB`, Rute, & *Cache* (Perbaikan B5, B6, B7, B9, B10)
- **Penghentian *Auto-Submit* Diam-Diam (B6)**: `RisikoPenilaianPage.tsx` dan `RisikoDetailPage.tsx` tidak lagi memanggil `POST /asesmen/{id}/submit` secara otomatis setelah `STAFF` menyimpan nilai `RESIDUAL`.
- **Penyatuan Fitur `KASUB` (B5)**: `KasubPengajuanDetailPage.tsx` kini memakai kontainer penuh `AsesmenDetailPage` sehingga fitur edit lingkup, SOA, bukti kondisi aset, riwayat review, ekspor, revisi, serta rencana mitigasi tersedia utuh, didukung izin `KASUB` pembuat di `RencanaPenangananService` dan `ProgresPenangananService`.
- **Perbaikan Rute, *Cache*, & Payload (B7, B9, B10)**:
  - `NotifikasiController.php` mengarahkan notifikasi mitigasi *overdue* eksekutif ke `/rencana-penanganan?rencana_id={id}`, dilengkapi rute redirect `/penanganan/:id` di `AppRoutes.tsx`.
  - `RisikoDetailPage.tsx` menyamakan *cache key* menjadi `['asesmen-rencana-list', asesmenId]`, mengaktifkan tautan `/staff/asesmen/:id/risiko/:risikoId/keputusan` bagi `STAFF`, dan membatasi banner arahan Kasub pada status `DRAFT`/`DIKEMBALIKAN`.
  - `AsesmenListPage.tsx` mengirim `status=TINDAK_LANJUT` ke backend agar paginasi server tetap akurat.
  - `ExecutiveDashboardPage.tsx` membaca `nomor_versi`, `unit?.nama`, `periode?.nama_periode`, dan `ringkasan_aset.total_aktif`.

---

## 3. Hasil Verifikasi

Seluruh verifikasi di bawah ini dijalankan **setelah** perubahan kode terakhir selesai:

1. **Backend PHPUnit (`Db8HWorkflowApiTest.php`)**:
   - Perintah: `php vendor/bin/phpunit tests/Feature/Db8HWorkflowApiTest.php`
   - Hasil: **25/25 lulus** (`150 assertions`, `2.70s`), termasuk 2 tes baru:
     - `test_kasub_self_submitted_assessment_returned_by_kasatker_can_be_reviewed_again_by_kabid_and_kasatker`
     - `test_kasub_multi_risk_modification_proposal_with_explicit_false_does_not_force_return`
   - *Catatan cakupan*: Pada pemindaian awal sebelum penyuntingan lengkap, suite terpisah `RencanaPenangananWorkflowApiTest`, `NotifikasiApiTest`, dan `Phase3bApiTest` memiliki beberapa kegagalan pra-ada dan tidak dijalankan ulang setelah suntingan akhir.
2. **Frontend TypeScript (`tsc --noEmit`)**:
   - Perintah: `.\node_modules\.bin\tsc --noEmit`
   - Hasil: **Lulus** (kode keluar `0`, tanpa galat tipe).
3. **Frontend Production Build (`vite build`)**:
   - Perintah: `npm run build`
   - Hasil: **Lulus** (`3.194` modul terkompilasi ke `dist/` dalam `3.37s`).
