# Laporan Perubahan Isolasi Pengajuan Asesmen Per User Staff

## Ringkasan Masalah
Sebelumnya, seluruh query daftar asesmen, detail asesmen, dan metrik dashboard `STAFF` hanya memfilter berdasarkan `unit_id` penempatan unit/bidang. Akibatnya, jika terdapat lebih dari satu akun `STAFF` pada bidang/subbidang yang sama (termasuk akun `STAFF` baru), pengajuan asesmen milik Staff sebelumnya langsung muncul dan dapat diakses oleh Staff lain di unit tersebut.

Perubahan di bawah ini mengisolasi pengajuan asesmen per akun `STAFF` (`dibuat_oleh === user_id`), tanpa mengubah konfigurasi `.env`, skema database, maupun akses pemantauan/review oleh `KASUB`, `KABID`, `KASATKER`, `ADMIN_SATKER`, dan `SUPER_ADMIN`.

---

## Perubahan yang Dilakukan

### Backend (`SIMRIS-Backend`)
1. **[AsesmenRisikoController.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Http/Controllers/AsesmenRisikoController.php)**
   - Menambahkan helper `isActiveRoleStaff(User $user)`.
   - Pada `index()`: ketika role aktif adalah `STAFF`, query difilter `where('dibuat_oleh', $request->user()->id)` sehingga Staff baru pada unit yang sama memulai dengan daftar pengajuan asesmen kosong.
   - Pada `store()`: menambahkan pengecekan awal sebelum insert ke `asesmen_risiko` untuk menolak `seri_asesmen_id` yang sudah dipakai pada `nomor_versi = 1` dengan HTTP `422` dan pesan agar membuat seri baru (`uq_asesmen_seri_nomor_versi`).

2. **[SeriAsesmenController.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Http/Controllers/SeriAsesmenController.php)**
   - Pada `index()`: mendukung parameter opsional `?available_for_create=1` untuk hanya menampilkan seri asesmen yang belum pernah dipakai pada `asesmen_risiko` (tanpa mengubah respons default `GET /api/v1/seri-asesmen`).

3. **[AsesmenRisikoPolicy.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Policies/AsesmenRisikoPolicy.php)**
   - Memperbarui `view()` dan `update()` (serta `revise()` yang mendelegasikan ke `update()`) agar ketika role aktif adalah `STAFF`, akses hanya diberikan jika `dibuat_oleh === $user->id`.

4. **[RisikoPolicy.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Policies/RisikoPolicy.php)**
   - Memperbarui `viewPenilaian()`, `createPenilaian()`, `createRisk()` (dan `createBukti()`) agar role `STAFF` hanya dapat melihat/mengelola risiko, penilaian, dan bukti pada asesmen yang dibuatnya sendiri (`dibuat_oleh === $user->id`).

5. **[RiskIdentificationController.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Http/Controllers/RiskIdentificationController.php)** & **[RencanaPenangananController.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Http/Controllers/RencanaPenangananController.php)**
   - Memperketat endpoint `index()` dan `show()` agar `STAFF` hanya dapat melihat daftar/detail risiko dan rencana penanganan pada asesmen miliknya sendiri (`dibuat_oleh === $user->id`, serta pengecualian `pic_id === $user->pegawai_id` pada detail rencana).

6. **Service Layer ([RiskIdentificationService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/RiskIdentificationService.php), [PenilaianRisikoService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/PenilaianRisikoService.php), [BuktiKondisiAsetService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/BuktiKondisiAsetService.php), [ControlMappingService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/ControlMappingService.php), [RencanaPenangananService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/RencanaPenangananService.php), [ProgresPenangananService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/ProgresPenangananService.php))**
   - Menyamakan guard kepemilikan asesmen (`dibuat_oleh === $actor->id`) untuk `STAFF` (selain `KASUB`), termasuk akses `soa()` untuk `STAFF` dan batas pelaporan progres oleh `STAFF` pembuat asesmen atau PIC yang ditugaskan.

7. **[DashboardService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/DashboardService.php)**
   - Pada `getSummary()` dan `getHeatmap()`: ketika role aktif adalah `STAFF`, metrik **ringkasan asesmen**, **ringkasan risiko**, **ringkasan mitigasi**, dan **heatmap risiko** difilter ke asesmen dengan `dibuat_oleh === $actor->id` sehingga Beranda akun Staff baru tampil kosong (`0`).

8. **[Phase3bApiTest.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/tests/Feature/Phase3bApiTest.php)**
   - Menambahkan pengujian `test_two_staff_in_same_unit_have_isolated_assessments_and_dashboard`.

### Frontend (`SIMRIS-Frontend`)
1. **[AsesmenListPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/AsesmenListPage.tsx)**
   - Mengambil seri asesmen dengan parameter `available_for_create: 1` pada form pembuatan asesmen baru, meng-invalidate query `seri-asesmen-list` setelah seri atau asesmen dibuat, mereset form tujuan/ruang lingkup/seri setelah submit berhasil, serta menampilkan pesan kosong yang jelas bila belum ada seri baru tersedia.

---

## Hasil Verifikasi
1. **TypeScript (`cd SIMRIS-Frontend; .\node_modules\.bin\tsc --noEmit`)**: Lulus (`exit code 0`).
2. **PHPUnit (pengujian terfokus sesuai cakupan perubahan)**:
   - `DashboardApiTest.php`, `Db8HWorkflowApiTest.php`, `RiskIdentificationApiTest.php`, `AsesmenExportApiTest.php`: lulus **44/44 test** (`279` assertions, `4718 ms`, `exit code 0`).
   - `Phase3bApiTest::test_two_staff_in_same_unit_have_isolated_assessments_and_dashboard`: lulus **1/1 test** (`25` assertions, `715 ms`, `exit code 0`).
3. **Catatan Run Gabungan Sebelumnya (`task-1178`)**:
   - Pada run 9 file sekaligus (`92` test, `79` passed, `13` failed), `13` kegagalan berasal dari test prasyarat/alur lama di `Phase3bApiTest`, `PenilaianRisikoApiTest`, `ControlMappingApiTest`, `RencanaPenangananWorkflowApiTest`, dan `NotifikasiApiTest` (bukan disebabkan isolasi `STAFF`), sedangkan seluruh test di `DashboardApiTest`, `Db8HWorkflowApiTest`, `RiskIdentificationApiTest`, `AsesmenExportApiTest`, serta test baru isolasi 2 Staff lulus.
4. **Konfigurasi**: Tidak ada perubahan pada `SIMRIS-Backend/.env`, `SIMRIS-Backend/config/*`, maupun tabel konfigurasi/database.
