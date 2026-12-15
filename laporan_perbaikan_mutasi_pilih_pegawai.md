# Laporan Perbaikan Fitur Pilih User/Pegawai & Unit Tujuan pada Mutasi Internal Satker

## Ringkasan Masalah
1. Pada halaman **Mutasi Pegawai Internal Satker** (`/mutasi`) modal **Permohonan Mutasi Internal Satker** (terutama untuk `ADMIN_SATKER`), belum tersedia field untuk memilih **user / pegawai yang akan dipindahkan**, karena pengajuan sebelumnya hanya mengambil pegawai dari akun yang sedang login.
2. Pada modal pengajuan mutasi di frontend, dropdown **Unit Kerja Tujuan** tampil kosong karena daftar `<SelectItem>` sempat mengambil `approveScopeUnits` (unit yang terfilter untuk modal persetujuan role `STAFF`/`SUBBIDANG`) alih-alih `units` dari endpoint `/pengajuan-pemindahan/unit-options`.
3. `ADMIN_SATKER` yang mengajukan mutasi untuk pegawai lain sebelumnya juga ikut terblokir saat melakukan persetujuan/penolakan karena pengecekan memakai `diajukan_oleh === admin->id`, serta daftar **Pengajuan Saya / Keluar** hanya memfilter berdasarkan `pegawai_id` milik pengaju saja.

---

## Perubahan yang Dilakukan

### Backend (`SIMRIS-Backend`)
1. **[StorePengajuanPemindahanRequest.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Http/Requests/StorePengajuanPemindahanRequest.php)**
   - Menambahkan validasi opsional `pegawai_id` (`sometimes|nullable|integer|exists:pegawai,id`) **khusus** ketika role aktif user adalah `ADMIN_SATKER`, sehingga role non-admin (`KASUB`, `KABID`, `KASATKER`, `STAFF`) tetap mengabaikan parameter `pegawai_id` dan selalu mengambil `pegawai_id` milik akun sendiri.

2. **[PengajuanPemindahanPolicy.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Policies/PengajuanPemindahanPolicy.php)**
   - Menambahkan helper `isAdminSatker(User $user)`.
   - Memperbarui `viewAny()` agar `ADMIN_SATKER` aktif dapat mengakses daftar/pengajuan mutasi meskipun tidak memiliki `pegawai_id` pribadi.
   - Memperbarui `view()` (yang juga digunakan oleh `cancel()` dan `downloadDocument()`) agar `ADMIN_SATKER` dapat melihat, membatalkan (saat status `MENUNGGU`), dan mengunduh dokumen SK untuk pengajuan yang diajukannya (`diajukan_oleh === $user->id`).

3. **[PengajuanPemindahanController.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Http/Controllers/PengajuanPemindahanController.php)**
   - Memperbarui `index()` agar `ADMIN_SATKER` dapat melihat pengajuan miliknya maupun pengajuan yang dibuatnya untuk pegawai lain (`diajukan_oleh === $user->id`), termasuk aktivasi otomatis pengajuan `DISETUJUI` yang sudah jatuh tempo.
   - Memperbarui `unitOptions()` untuk meneruskan parameter query opsional `?pegawai_id=` ke `PengajuanPemindahanService::getInternalUnitOptions()`.
   - Memperbarui `store()` untuk meneruskan `pegawai_id` tervalidasi (jika ada) ke `PengajuanPemindahanService::create()`.

4. **[PengajuanPemindahanService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/PengajuanPemindahanService.php)**
   - Memperbarui `create(..., ?int $targetPegawaiId = null)` dan `getInternalUnitOptions(User $actor, ?int $targetPegawaiId = null)` agar:
     - Saat `ADMIN_SATKER` memilih `pegawai_id`, sistem memvalidasi bahwa pegawai tersebut aktif, memiliki tepat satu penempatan aktif, dan unit asalnya berada di dalam cakupan Satuan Kerja (`getAccessibleUnitIds()`) milik `ADMIN_SATKER` tersebut.
     - Opsi **Unit Kerja Tujuan** diambil sesuai unit asal pegawai target di dalam Satker yang sama (mengecualikan unit asal pegawai yang bersangkutan).
     - Role non-`ADMIN_SATKER` tetap memakai `pegawai_id` akun sendiri.
   - Memperbarui validasi anti-self-approval pada `approve()` dan `reject()` agar hanya melarang `ADMIN_SATKER` menyetujui/menolak mutasi untuk dirinya sendiri (`$locked->pegawai_id === $admin->pegawai_id`), sehingga `ADMIN_SATKER` tetap bisa menyetujui/menolak pengajuan yang dibuatnya untuk pegawai lain di Satkernya.

5. **[PegawaiController.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Http/Controllers/PegawaiController.php)**
   - Memperbarui `index()` untuk mendukung parameter `per_page` (dibatasi `1`–`100`, default `20`) agar daftar pegawai Satker di dropdown termuat lengkap.

6. **[PengajuanPemindahanApiTest.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/tests/Feature/PengajuanPemindahanApiTest.php)**
   - Menambahkan 2 pengujian baru:
     - `test_admin_satker_can_submit_and_approve_mutation_for_selected_pegawai_in_satker`
     - `test_admin_satker_cannot_submit_mutation_for_cross_satker_pegawai_or_approve_own_transfer`

### Frontend (`SIMRIS-Frontend`)
1. **[MutasiPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/mutasi/MutasiPage.tsx)**
   - Menambahkan query daftar pegawai Satker aktif (`/pegawai?aktif=true&per_page=100`) untuk `ADMIN_SATKER` dan state `formPegawaiId`.
   - Menambahkan field **User / Pegawai yang Dipindahkan \*** pada modal **Permohonan Mutasi Internal Satker**:
     - Untuk `ADMIN_SATKER`: berupa dropdown pilihan pegawai beserta info **Unit saat ini** di bawahnya.
     - Untuk role lain (`KASUB`, `KABID`, `KASATKER`, `STAFF`): menampilkan kotak informasi read-only identitas pegawai yang login beserta unit saat ini.
   - Memperbarui query `/pengajuan-pemindahan/unit-options` agar dinamis mengikuti pegawai yang dipilih (`?pegawai_id=...` untuk `ADMIN_SATKER`) serta melakukan sinkronisasi ulang `formUnitTujuan` saat daftar unit berubah.
   - Memperbaiki bug dropdown **Unit Kerja Tujuan** pada modal pengajuan agar menampilkan `units` (daftar unit internal Satker yang valid), bukan `approveScopeUnits`.
   - Menampilkan nama dan NIP pegawai target pada kolom tabel tab **Pengajuan Saya / Keluar**.

---

## Hasil Verifikasi
1. **TypeScript (`cd SIMRIS-Frontend; .\node_modules\.bin\tsc --noEmit`)**: Lulus (`exit code 0`).
2. **PHPUnit (`tests/Feature/PengajuanPemindahanApiTest.php`, `PengajuanPemindahanActivationServiceTest.php`, `PengajuanPemindahanDecisionApiTest.php`, `PegawaiApiTest.php`)**:
   - Lulus **42/42 test** (`260` assertions, `11078 ms`, `exit code 0`).
3. **Production Build Frontend (`npm run build`)**: Belum dijalankan pada tahap akhir ini karena izin eksekusi `npm run build` di luar sandbox tidak disetujui.
