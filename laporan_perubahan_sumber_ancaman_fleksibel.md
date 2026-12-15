# Laporan Perubahan Sumber Ancaman Fleksibel (Super Admin)

## Ringkasan Masalah
Sebelumnya, data **Sumber Ancaman** (`sumber_ancaman`) terkunci read-only pada acuan awal (`S`, `TS`, `L`):
- Skema database membatasi `kode` pada `varchar(10)` (serta check constraint `chk_sumber_ancaman_kode` pada definisi migrasi awal).
- `routes/api.php` hanya membuka `GET /sumber-ancaman`, belum mendaftarkan endpoint `POST`, `PUT`, maupun `DELETE`.
- Frontend `MetodeRisikoPage.tsx` hanya menampilkan tabel read-only tanpa tombol Tambah/Edit/Hapus untuk Super Admin, dan modal input/edit Ancaman masih meng-hardcode pilihan `['S', 'TS', 'L']`.

## Perubahan yang Diterapkan

### 1. Database & Backend (`SIMRIS-Backend`)
- **Migrasi Skema Non-Destruktif** ([2026_12_15_000001_make_sumber_ancaman_flexible.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/database/migrations/2026_12_15_000001_make_sumber_ancaman_flexible.php)):
  - Melepas check constraint `chk_sumber_ancaman_kode` secara aman (bila ada pada MySQL/MariaDB) dan memperluas panjang kolom `kode` menjadi `varchar(50)` serta `nama` menjadi `varchar(150)` tanpa mengubah baris `S`, `TS`, `L` yang sudah ada.
- **Route & Controller** ([api.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/routes/api.php), [MasterRiskController.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Http/Controllers/MasterRiskController.php)):
  - Menambahkan endpoint `POST /api/v1/sumber-ancaman` (`sumberAncamanStore`), `PUT /api/v1/sumber-ancaman/{sumberAncaman}` (`sumberAncamanUpdate`), dan `DELETE /api/v1/sumber-ancaman/{sumberAncaman}` (`sumberAncamanDestroy`), khusus `SUPER_ADMIN`.
  - Normalisasi kode (trim & uppercase), validasi keunikan `kode`, pencatatan audit (`CREATE_SUMBER_ANCAMAN`, `UPDATE_SUMBER_ANCAMAN`, `DELETE_SUMBER_ANCAMAN`), serta proteksi `409 Conflict` saat sumber ancaman masih terikat pada `ancaman` atau `risiko`.
- **Pengujian Backend** ([Phase3bApiTest.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/tests/Feature/Phase3bApiTest.php)):
  - Menambahkan `test_super_admin_can_create_update_and_delete_custom_sumber_ancaman` yang menguji hak akses `SUPER_ADMIN` vs non-Super Admin (`403`), pembuatan kode kustom (`EKSTERNAL`), penolakan duplikat (`422`), pembaruan (`MITRA_LUAR`), guard `409` saat terikat ke ancaman, dan penghapusan bersih.

### 2. Frontend (`SIMRIS-Frontend`)
- [simris.ts](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/types/simris.ts): Memperluas tipe `SumberAncamanKode` menjadi `string`.
- [MetodeRisikoPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/metode/MetodeRisikoPage.tsx):
  - Pada tab **Sumber Ancaman (Acuan)**, menambahkan tombol **Tambah Sumber Ancaman** serta kolom aksi **Edit** dan **Hapus** khusus `SUPER_ADMIN`.
  - Memperbarui modal Sumber Ancaman agar mendukung pembuatan baru maupun pengeditan `kode`, `nama`, dan `deskripsi`.
  - Memperbarui modal **Input Multi-Baris Katalog Ancaman** (`AncamanBatchModal`) dan modal **Edit Katalog Ancaman** agar pilihan Sumber Ancaman diambil dinamis dari `sumberList` backend (tidak lagi terbatas pada `['S', 'TS', 'L']`).

## Konsistensi Konfigurasi Data
- Tidak ada file `.env` maupun `config/*` yang diubah, dan data sumber ancaman eksisting (`S`, `TS`, `L`) tetap dipertahankan.
- Catatan migrasi: saat menjalankan `php artisan migrate --force`, migrasi tertunda bawaan repo `2026_12_07_000001_simplify_tingkat_risiko_to_three_tiers` sempat ikut tereksekusi pada DB MySQL lokal; konfigurasi 5 tingkatan SPBE (`SANGAT_RENDAH` 1–5 s.d. `SANGAT_TINGGI` 21–25) pada versi metode `SIMRIS-MR-001` langsung dipulihkan kembali agar konfigurasi sebelumnya tetap utuh.

## Verifikasi
- `cd SIMRIS-Backend; C:\Users\User\.config\herd\bin\php.bat artisan test tests/Feature/Phase3bApiTest.php --filter="sumber_ancaman"`: **3/3 passed (27 assertions)**.
- `cd SIMRIS-Backend; C:\Users\User\.config\herd\bin\php.bat artisan test tests/Feature/Phase3bApiTest.php tests/Feature/RiskIdentificationApiTest.php` (dijalankan sebelumnya): **29/33 passed**, dengan 4 kegagalan pre-existing pada `Phase3bApiTest.php` yang tidak terkait `sumber_ancaman` (baris 445 `kontrol-keamanan` menerima 201 bukan 403, serta baris 952, 1098, 1287 pada endpoint DELETE yang mengembalikan 405). Seluruh test `RiskIdentificationApiTest` dan `sumber_ancaman` lulus.
- `cd SIMRIS-Frontend; .\node_modules\.bin\tsc -p tsconfig.app.json --noEmit`: tidak ada error pada file yang dibuat atau diubah; hanya error bawaan pre-existing pada 3 file lain yang tidak terkait (`src/lib/unitSort.ts`, `src/pages/asesmen/AsesmenDetailPage.tsx`, `src/pages/staff/StaffBerandaPage.tsx`).
