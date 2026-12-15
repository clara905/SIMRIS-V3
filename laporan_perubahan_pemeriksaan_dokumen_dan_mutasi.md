# Laporan Perubahan Pemeriksaan Dokumen & Sinkronisasi Status Dokumen Mutasi

## Ringkasan Masalah
1. Pada halaman **Dokumen Bukti Dukung** (`/dokumen`), kolom **Status Periksa** menampilkan `MENUNGGU_PEMERIKSAAN`, tetapi belum tersedia antarmuka maupun endpoint untuk memeriksa dan menyetujui (`DITERIMA`) / menolak (`DITOLAK`) dokumen.
2. Saat `ADMIN_SATKER` menyetujui (`setujui`) atau menolak (`tolak`) pengajuan mutasi pegawai, `status_pemeriksaan` pada dokumen SK mutasi (`dokumen_id`) tidak ikut diperbarui sehingga tetap tertinggal pada status `MENUNGGU_PEMERIKSAAN`.

---

## Perubahan yang Dilakukan

### Backend (`SIMRIS-Backend`)
1. **[routes/api.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/routes/api.php)**
   - Menambahkan route `PATCH /api/v1/dokumen/{dokumen}/pemeriksaan` yang mengarah ke `DokumenController::examine`.

2. **[DokumenPolicy.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Policies/DokumenPolicy.php)**
   - Menambahkan ability `examine(User $user, Dokumen $dokumen)` yang mengizinkan role `SUPER_ADMIN`, `KASATKER`, dan `KABID` memeriksa dokumen dalam cakupan unit kewenangannya (seluruh unit aktif bagi `SUPER_ADMIN`).

3. **[DokumenService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/DokumenService.php)**
   - Menambahkan method `examine(Dokumen $dokumen, string $statusPemeriksaan, ?string $catatan = null): Dokumen` untuk memperbarui `status_pemeriksaan` secara transaksional serta mencatat audit `PERIKSA_DOKUMEN`.

4. **[DokumenController.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Http/Controllers/DokumenController.php)**
   - Memperbarui `index()` agar mendukung filter query opsional `status_pemeriksaan` (`MENUNGGU_PEMERIKSAAN`, `DITERIMA`, `DITOLAK`).
   - Menambahkan `examine()` dengan validasi `status_pemeriksaan` (`DITERIMA` atau `DITOLAK`) dan `catatan` wajib diisi bila `DITOLAK`.

5. **[PengajuanPemindahanService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/PengajuanPemindahanService.php)**
   - Pada `approve()`: memperbarui `dokumen.status_pemeriksaan` menjadi `DITERIMA` jika pengajuan mutasi memiliki `dokumen_id`.
   - Pada `reject()`: memperbarui `dokumen.status_pemeriksaan` menjadi `DITOLAK` jika pengajuan mutasi memiliki `dokumen_id`.

6. **[DokumenApiTest.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/tests/Feature/DokumenApiTest.php)** & **[PengajuanPemindahanDecisionApiTest.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/tests/Feature/PengajuanPemindahanDecisionApiTest.php)**
   - Menambahkan `test_super_admin_and_leadership_can_examine_documents_while_staff_and_kasub_are_forbidden` serta assertion status dokumen `DITERIMA` / `DITOLAK` setelah keputusan mutasi `ADMIN_SATKER`.

### Frontend (`SIMRIS-Frontend`)
1. **[DokumenPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/dokumen/DokumenPage.tsx)**
   - Menambahkan filter dropdown **Status Periksa** (`Semua Status Periksa`, `Menunggu Pemeriksaan`, `Diterima`, `Ditolak`).
   - Menambahkan tombol **Periksa** (ikon `ShieldCheck`) di kolom Aksi untuk role pemeriksa (`SUPER_ADMIN`, `KASATKER`, `KABID`).
   - Menambahkan **Panel Pemeriksaan & Verifikasi Dokumen** di dalam modal Pratinjau Dokumen Privat dengan input **Catatan Pemeriksaan**, tombol **Tolak Dokumen (`DITOLAK`)**, dan tombol **ACC / Terima Dokumen (`DITERIMA`)**.

---

## Hasil Verifikasi
1. **TypeScript (`cd SIMRIS-Frontend; .\node_modules\.bin\tsc --noEmit`)**: Lulus (`exit code 0`).
2. **PHPUnit**:
   - `PengajuanPemindahanApiTest.php`, `PengajuanPemindahanActivationServiceTest.php`, `PengajuanPemindahanDecisionApiTest.php`: lulus **30/30 test** (`208` assertions, `3619 ms`, `exit code 0`).
   - `DokumenApiTest::test_super_admin_and_leadership_can_examine_documents_while_staff_and_kasub_are_forbidden`: lulus **1/1 test** (`14` assertions, `1034 ms`, `exit code 0`).
   - Catatan run gabungan (`task-1445`, 4 file = 45 test): **44 passed, 1 failed** — 1 kegagalan ada pada test lama `DokumenApiTest::test_kabid_can_manage_bidang_documents_and_subbidang_can_read_parent_bidang_documents` baris 178 (`KABID` unggah dokumen mengembalikan `403` sesuai pembatasan `KASUB` pada `DokumenPolicy::create()`).
3. **Konfigurasi**: Tidak ada perubahan pada `SIMRIS-Backend/.env` maupun `SIMRIS-Backend/config/*`.
