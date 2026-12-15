# Laporan Perbaikan: Pengajuan Mutasi untuk Role `KASUB` (dan Pimpinan Satker)

Dokumen ini mencatat akar masalah serta perbaikan yang dilakukan ketika role **`KASUB`** tidak dapat mengajukan mutasi internal Satker di **SIMRIS-Frontend** dan **SIMRIS-Backend**.

---

## 1. Akar Masalah yang Ditemukan

1. **Menu & Rute Mutasi Terkunci Hanya untuk `ADMIN_SATKER` di Frontend**
   - Pada [ExecutiveLayout.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/layouts/ExecutiveLayout.tsx#L334-L356), tautan **Pengajuan Mutasi** (`/mutasi`) sebelumnya berada di dalam blok `permissions.canManagePegawai && role === 'ADMIN_SATKER'`, sehingga `KASUB`, `KABID`, dan `KASATKER` tidak memiliki menu mutasi sama sekali di sidebar.
   - Pada [AppRoutes.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/routes/AppRoutes.tsx#L281-L300), rute `/mutasi` dan `/pengajuan-pemindahan` mengarahkan role selain `ADMIN_SATKER` kembali ke `/dashboard`, meskipun [MutasiPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/mutasi/MutasiPage.tsx) sendiri sudah memisahkan mode pengguna biasa (**Pengajuan Saya / Keluar**) dan mode admin (`isAdminSatker`).
2. **Aktivasi Pengajuan Mutasi yang Sudah Memasuki Tanggal Efektif (`aktif_key` Belum Dilepas)**
   - Pemeriksaan database menunjukkan mutasi promosi menjadi `KASUB` (`ukhti123`, `pegawai_id = 14`) bertanggal efektif `2026-12-14` sudah berstatus `DISETUJUI`, namun `diaktifkan_pada` masih `null` dan `aktif_key` masih terisi `'pegawai:14'` karena command scheduler `ActivateDuePengajuanPemindahan` belum berjalan otomatis.
   - Akibatnya, pengajuan mutasi berikutnya terblokir pesan `"Pegawai masih memiliki pengajuan pemindahan aktif."` meskipun tanggal efektif mutasi sebelumnya sudah berlaku.
3. **Pemilihan Unit Scope Saat `ADMIN_SATKER` Menyetujui Mutasi `KASUB`/`KABID`/`KASATKER`**
   - Pada modal persetujuan di [MutasiPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/mutasi/MutasiPage.tsx#L644-L674), daftar unit scope sebelumnya memakai `/pengajuan-pemindahan/unit-options` dan belum disaring berdasarkan jenis unit wajib untuk role tujuan (`KASATKER -> SATKER`, `KABID -> BIDANG`, `KASUB/STAFF -> SUBBIDANG`).

---

## 2. Daftar Perubahan per Berkas

### A. SIMRIS-Frontend
1. **[ExecutiveLayout.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/layouts/ExecutiveLayout.tsx#L334-L356)**
   - Memindahkan menu `/mutasi` keluar dari blok `permissions.canManagePegawai` dan menampilkannya untuk `ADMIN_SATKER` (**Pengajuan Mutasi**) serta role eksekutif yang terhubung pegawai (`KASUB`, `KABID`, `KASATKER` sebagai **Mutasi Saya**).
2. **[AppRoutes.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/routes/AppRoutes.tsx#L281-L300)**
   - Membuka akses rute `/mutasi` dan `/pengajuan-pemindahan` bagi seluruh role eksekutif selain `SUPER_ADMIN` (`ADMIN_SATKER`, `KASUB`, `KABID`, `KASATKER`).
3. **[MutasiPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/mutasi/MutasiPage.tsx#L105-L185)** & **[L690-L715](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/mutasi/MutasiPage.tsx#L690-L715)**
   - Menambahkan query `/unit-organisasi` untuk `ADMIN_SATKER` dan menyaring dropdown **Cakupan Wilayah / Unit Penugasan** secara otomatis sesuai jenis unit role tujuan (`SATKER`, `BIDANG`, atau `SUBBIDANG`) agar tidak gagal validasi scope saat menyetujui mutasi `KASUB` maupun role lain.
   - Menghapus header `Content-Type: multipart/form-data` manual pada `ajukanMutation` agar `FormData` memakai boundary otomatis dari browser/Axios.

### B. SIMRIS-Backend
1. **[PengajuanPemindahanService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/PengajuanPemindahanService.php#L152-L176)**
   - Pada `create()`, bila pegawai memiliki pengajuan `DISETUJUI` yang belum diaktifkan (`diaktifkan_pada IS NULL`) dan `tanggal_efektif <= today()`, sistem otomatis memanggil `PengajuanPemindahanActivationService::activateDue()` terlebih dahulu sehingga `aktif_key` terlepas bersih sebelum pengecekan duplikasi pengajuan aktif.
2. **[PengajuanPemindahanController.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Http/Controllers/PengajuanPemindahanController.php#L28-L45)**
   - Pada `index()`, ikut mengaktifkan pengajuan `DISETUJUI` yang sudah jatuh tempo milik pegawai yang sedang login agar status riwayat mutasi di UI langsung sinkron.
3. **[PengajuanPemindahanApiTest.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/tests/Feature/PengajuanPemindahanApiTest.php#L538-L632)**
   - Menambahkan `test_kasub_can_submit_mutation_and_due_approved_transfer_auto_activates` untuk memverifikasi pengajuan mutasi oleh user `KASUB` setelah promosi/mutasi sebelumnya jatuh tempo.

---

## 3. Verifikasi Setelah Perbaikan

- **TypeScript (`.\node_modules\.bin\tsc --noEmit`)**: Lulus (`exit code 0`).
- **Vite Production Build (`npm run build`)**: Lulus (`3196` modul tertransformasi, selesai `32.19s`).
- **PHPUnit ([PengajuanPemindahanApiTest.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/tests/Feature/PengajuanPemindahanApiTest.php), [PengajuanPemindahanActivationServiceTest.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/tests/Feature/PengajuanPemindahanActivationServiceTest.php), [PengajuanPemindahanDecisionApiTest.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/tests/Feature/PengajuanPemindahanDecisionApiTest.php))**: **28/28 lulus** (`187 assertions`, `22433ms`).
