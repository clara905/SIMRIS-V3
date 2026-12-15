# Laporan Tindak Lanjut & Perbaikan Keamanan SIMRIS-V3

Dokumen ini mencatat seluruh perbaikan (*hardening*) keamanan yang diterapkan pada **SIMRIS-Backend** sebagai tindak lanjut atas [laporan_keamanan_simris.md](file:///d:/SIMRIS/SIMRIS-V3/laporan_keamanan_simris.md).

---

## 1. Perbaikan Keamanan yang Diterapkan

### 1. [Tinggi] Fail-Closed `enable_dev_login` & Masa Berlaku Token Sanctum
- **[config/app.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/config/app.php#L126)**:
  - Mengubah nilai default `'enable_dev_login'` dari `true` menjadi `false` (`(bool) env('APP_ENABLE_DEV_LOGIN', false)`), sehingga endpoint `/auth/dev-login` otomatis nonaktif jika tidak diaktifkan secara eksplisit pada environment lokal/pengujian.
- **[config/sanctum.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/config/sanctum.php#L53-L55)**:
  - Mengubah `'expiration'` dari `null` (token berlaku selamanya) menjadi terukur (`env('SANCTUM_TOKEN_EXPIRATION', 480)`, default `480` menit / 8 jam).
- **[SIMRIS-Backend/.env](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/.env#L66-L67)** *(Khusus lingkungan dev lokal)*:
  - Menetapkan `APP_ENABLE_DEV_LOGIN=true` dan `SANCTUM_TOKEN_EXPIRATION=480` agar alur *quick dev-login* pada pengujian lokal tetap berjalan tanpa membuka celah default di environment produksi.

### 2. [Sedang] Penutupan Kebocoran Detail Exception Firebase di JSON Response
- **[AuthController.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Http/Controllers/AuthController.php#L103-L147)** & **[L411-L433](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Http/Controllers/AuthController.php#L411-L433)**:
  - Menghapus penyertaan `$e->getMessage()` mentah (seperti path file credential atau detail internal Firebase SDK) dari respons JSON pada `prepareEmailVerification` dan `verifyFirebaseTokenOrAbort`.
  - Detail error tetap dicatat di server log melalui `Log::warning(...)`, sementara klien hanya menerima pesan umum yang aman (`"Autentikasi Firebase gagal. Silakan periksa sesi atau coba masuk kembali."` / `"Layanan autentikasi belum dikonfigurasi pada server."`).
- **[AuthApiTest.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/tests/Feature/AuthApiTest.php#L530-L532)** & **[L687-L760](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/tests/Feature/AuthApiTest.php#L687-L760)**:
  - Memperbarui asersi pesan error Firebase agar memverifikasi tidak ada kebocoran path internal (`non-existent-firebase.json`), serta menambahkan pengujian untuk header keamanan dan konfigurasi `sanctum.expiration`.

### 3. [Sedang] Middleware HTTP Security Headers Global
- **[SecurityHeaders.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Http/Middleware/SecurityHeaders.php)** *(Baru)* & **[bootstrap/app.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/bootstrap/app.php#L19-L20)**:
  - Menambahkan middleware global yang menyisipkan header keamanan pada setiap respons HTTP:
    - `X-Frame-Options: DENY`
    - `X-Content-Type-Options: nosniff`
    - `Referrer-Policy: strict-origin-when-cross-origin`
    - `Permissions-Policy: camera=(), microphone=(), geolocation=()`
    - `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'` pada rute `/api/*` (selain endpoint pratinjau dokumen `/preview`)
    - `Strict-Transport-Security: max-age=31536000; includeSubDomains` otomatis saat koneksi HTTPS.

### 4. [Rendah–Sedang] Rate Limiting Login & Pembatasan CORS
- **[routes/api.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/routes/api.php#L45-L48)**:
  - Menambahkan `throttle:15,1` pada `POST /api/v1/auth/firebase` dan `throttle:60,1` pada `POST /api/v1/auth/dev-login`.
- **[config/cors.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/config/cors.php#L20-L26)**:
  - Mempersempit `'allowed_methods'` menjadi `['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']` dan `'allowed_headers'` menjadi `['Authorization', 'Content-Type', 'Accept', 'X-Requested-With', 'Origin']` (menggantikan wildcard `'*'`).

---

## 2. Verifikasi Setelah Perbaikan

- **PHPUnit ([AuthApiTest.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/tests/Feature/AuthApiTest.php) & [Db8HWorkflowApiTest.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/tests/Feature/Db8HWorkflowApiTest.php))**: **53/53 lulus** (`328 assertions`, `20880ms`).
- **Uji Live API (`POST http://127.0.0.1:8000/api/v1/auth/dev-login`)**: HTTP `200`, merespons dengan header `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, dan `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`.
- **Middleware & Profil (`EnsureActiveUserTest`, `EnsureRoleTest`, `EnsureUnitAccessTest`, `ProfileApiTest`)**: **18/18 lulus** (`59 assertions`, `1207ms`).
- *(Catatan: `DokumenApiTest` mencatat `31/32` lulus — 1 kegagalan `test_kabid_can_manage_bidang_documents_and_subbidang_can_read_parent_bidang_documents` adalah test lama yang bertentangan dengan kebijakan akses `Opsi 1` di mana `KABID` bersifat baca-saja untuk dokumen unit).*
