# Laporan Audit Keamanan Aplikasi SIMRIS-V3

Dokumen ini merangkum evaluasi postur keamanan pada **SIMRIS-Backend** (Laravel + Sanctum + Firebase Auth) dan **SIMRIS-Frontend** (React + Vite) berdasarkan pemeriksaan langsung atas kode sumber dan konfigurasi di repositori ini.

---

## 1. Kontrol Keamanan yang Sudah Diterapkan dengan Baik

### A. Autentikasi & Validasi Status Pengguna
1. **Proteksi Endpoint Bisnis**:
   - Seluruh rute operasional `/api/v1/*` dilindungi oleh middleware `auth:sanctum` dan `simris.active` ([routes/api.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/routes/api.php#L48-L65)).
   - [EnsureActiveUser.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Http/Middleware/EnsureActiveUser.php#L10-L39) memastikan akun pengguna (`users.aktif`) maupun pegawai terhubung (`pegawai.aktif`) wajib berstatus aktif, serta mengembalikan `403` jika dinonaktifkan.
2. **Alur Registrasi Terkendali (`NIP` + Email Firebase + Persetujuan Admin Satker)**:
   - Pendaftaran publik membutuhkan NIP/NRP terdaftar yang masih memiliki penempatan unit kerja aktif ([AuthController.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Http/Controllers/AuthController.php#L434-L492)), verifikasi email Firebase (`email_verified`), dan akun baru dibuat dengan `aktif = false` menunggu persetujuan `ADMIN_SATKER`.
   - Endpoint publik registrasi sudah dilindungi rate limiter (`throttle:20,1` pada `/auth/check-nip`, `throttle:10,1` pada `/auth/prepare-email-verification` dan `/auth/register`) di [routes/api.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/routes/api.php#L39-L44).
3. **Verifikasi Google reCAPTCHA v2**:
   - `firebaseLogin` memverifikasi token reCAPTCHA melalui endpoint resmi Google `https://www.google.com/recaptcha/api/siteverify` ([RecaptchaService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/RecaptchaService.php#L18-L64)).

### B. Otorisasi (RBAC), Isolasi Unit, & Pemisahan Wewenang
1. **Isolasi Hierarki Unit Kerja (Anti-IDOR Lintas Unit)**:
   - [EnsureRole.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Http/Middleware/EnsureRole.php#L12-L61) dan [EnsureUnitAccess.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Http/Middleware/EnsureUnitAccess.php) memvalidasi role aktif dan cakupan unit (`SATKER` / `BIDANG` / `SUBBIDANG`) di setiap request.
   - Akses `AsesmenRisiko`, `Risiko`, dan `Dokumen` diperiksa ulang oleh Policy Laravel (`AsesmenRisikoPolicy`, `RisikoPolicy`, `DokumenPolicy`).
2. **Separation of Duties dalam Alur Risiko**:
   - Pembuat asesmen dilarang me-review atau memutuskan asesmennya sendiri ([DecisionWorkflowService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/DecisionWorkflowService.php#L138-L182)).
   - Penetapan usulan maupun keputusan perlakuan risiko (`POST /api/v1/risiko/{risiko}/keputusan`) dikunci hanya untuk `KASUB` (bukan `STAFF`, `KABID`, `KASATKER`, `ADMIN_SATKER`, atau `SUPER_ADMIN`).
   - Review berjenjang ditegakkan berurutan (`KASUB -> KABID -> KASATKER`).

### C. Keamanan Berkas Dokumen & Audit Trail
1. **Penyimpanan Privat & Validasi Upload**:
   - File bukti dukung dan progres mitigasi disimpan di disk `local` privat (bukan `public`), menggunakan nama acak `UUID`, validasi ekstensi (`pdf`, `jpg`, `jpeg`, `png`, `webp`), batas ukuran `10 MB`, dan pencatatan `checksum_sha256` ([DokumenController.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Http/Controllers/DokumenController.php#L181-L197), [DokumenService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/DokumenService.php#L46-L83)).
   - Endpoint unduh dan pratinjau menyertakan header `X-Content-Type-Options: nosniff` dan `Cache-Control: private, no-store` serta sanitasi nama berkas ([DokumenService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/DokumenService.php#L180-L210)).
2. **Audit Log & Sanitasi Error Frontend**:
   - Aksi penting tercatat ke tabel `log_audit` di dalam transaksi DB.
   - Frontend menyaring pola error SQL/stack trace via `sanitizeErrorMessage()` di [api.ts](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/lib/api.ts#L37-L66) dan kini dibungkus oleh [ErrorBoundary.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/components/shared/ErrorBoundary.tsx) agar pesan UI tetap ringkas dan tidak membocorkan detail teknis.

---

## 2. Temuan Risiko & Rekomendasi Perbaikan

### 1. [TINGGI] Konfigurasi Dev-Login Default & Masa Berlaku Token Sanctum (`expiration => null`)
- **Temuan**:
  - Pada [config/app.php:126](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/config/app.php#L126), `'enable_dev_login' => (bool) env('APP_ENABLE_DEV_LOGIN', true)` memiliki nilai default `true` (walau [AuthController.php:347-352](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Http/Controllers/AuthController.php#L347-L352) mengembalikan `404` jika `APP_ENV` bukan `local`/`testing`).
  - Pada [config/sanctum.php:53](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/config/sanctum.php#L53), `'expiration' => null`, sehingga Bearer token Sanctum aktif selamanya sampai user melakukan logout.
  - Pada lingkungan lokal `.env` saat ini tercatat `APP_ENV=local` dan `APP_DEBUG=true`.
- **Rekomendasi**:
  - Ubah default `'enable_dev_login'` di `config/app.php` menjadi `false`.
  - Atur `'expiration'` pada `config/sanctum.php` (misalnya `120` atau `480` menit sesuai kebutuhan operasional) atau gunakan `env('SANCTUM_TOKEN_EXPIRATION', 480)`.
  - Pastikan di deployment produksi/staging: `APP_ENV=production`, `APP_DEBUG=false`, dan `APP_ENABLE_DEV_LOGIN=false`.

### 2. [SEDANG] Kebocoran Detail Exception pada Respons JSON Autentikasi Firebase
- **Temuan**:
  - [AuthController.php:112-118, 140, 420-427](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Http/Controllers/AuthController.php#L111-L119) menempelkan `$e->getMessage()` langsung ke field JSON `'message'` (`'Autentikasi Firebase gagal: '.$e->getMessage()`), yang berpotensi mengekspos detail internal Firebase SDK/konfigurasi ke klien saat gagal.
- **Rekomendasi**:
  - Kembalikan pesan umum kepada klien (mis. `"Autentikasi Firebase gagal. Silakan coba masuk kembali."`) dan catat detail `$e->getMessage()` hanya ke server log (`Log::warning(...)`).

### 3. [SEDANG] Penyimpanan Token di Web Storage & Belum Adanya HTTP Security Headers Global
- **Temuan**:
  - [authStorage.ts](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/lib/authStorage.ts#L24-L72) menyimpan Bearer token (`simris_token`) dan payload sesi (`simris_session`) di `localStorage` dan `sessionStorage`. (Pemeriksaan kode `SIMRIS-Frontend/src` dan `index.html` saat ini tidak menemukan penggunaan `dangerouslySetInnerHTML` maupun `eval(`).
  - Belum terdapat middleware security headers global di [bootstrap/app.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/bootstrap/app.php) maupun `SIMRIS-Backend/app/Http/Middleware` untuk menyuntikkan `X-Frame-Options: DENY`, `Referrer-Policy`, `Strict-Transport-Security` (di HTTPS), dan `Content-Security-Policy`.
- **Rekomendasi**:
  - Untuk deployment produksi jangka panjang, pertimbangkan migrasi ke **HttpOnly Cookie SPA authentication** (Sanctum cookie session) agar token tidak dapat diakses JavaScript jika terjadi XSS.
  - Tambahkan middleware security headers pada response API & web (`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, serta HSTS di HTTPS).

### 4. [RENDAH–SEDANG] Rate Limiting Endpoint Login & Pembatasan Header CORS
- **Temuan**:
  - `/auth/firebase` dan `/auth/dev-login` di [routes/api.php:45-46](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/routes/api.php#L45-L46) belum memiliki middleware `throttle` eksplisit seperti endpoint pendaftaran di baris 39–44.
  - [config/cors.php:20-32](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/config/cors.php#L20-L32) mengizinkan `allowed_methods => ['*']` dan `allowed_headers => ['*']` dengan `supports_credentials => true`.
- **Rekomendasi**:
  - Tambahkan `->middleware('throttle:15,1')` pada `/auth/firebase` (dan `/auth/dev-login`) untuk membatasi percobaan brute-force/token stuffing.
  - Batasi `FRONTEND_URLS` pada produksi hanya ke domain resmi frontend serta persempit `allowed_methods` (`GET, POST, PUT, PATCH, DELETE, OPTIONS`) dan `allowed_headers` (`Authorization, Content-Type, Accept, X-Requested-With`).

---

## 3. Ringkasan Prioritas Tindak Lanjut

| Prioritas | Item | Target File |
| :--- | :--- | :--- |
| **Tinggi** | Nonaktifkan default `enable_dev_login` & tetapkan masa kedaluwarsa token Sanctum + pastikan `APP_DEBUG=false` di server | `config/app.php`, `config/sanctum.php`, `.env` produksi |
| **Sedang** | Jangan kembalikan `$e->getMessage()` mentah ke JSON pada kegagalan autentikasi Firebase | `AuthController.php` |
| **Sedang** | Tambahkan global HTTP security headers & pertimbangkan HttpOnly cookie untuk token | `bootstrap/app.php`, `authStorage.ts` |
| **Rendah–Sedang** | Tambahkan `throttle` di `/auth/firebase` & perketat whitelist CORS produksi | `routes/api.php`, `config/cors.php` |
