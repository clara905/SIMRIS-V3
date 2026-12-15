# Laporan Perbaikan: Whitescreen Halaman `/metode-risiko` & Penambahan `ErrorBoundary` Global

Dokumen ini mencatat analisis penyebab terjadinya layar putih (*whitescreen*) pada halaman `/metode-risiko` (`SUPER_ADMIN`) serta penambahan komponen pemulihan error global di **SIMRIS-Frontend**.

---

## 1. Penyebab Whitescreen pada `/metode-risiko`

1. **Kegagalan Muat Modul Lazy-Load Saat Server Vite Berhenti (`task-644` Terhenti)**
   - Saat berpindah ke rute `/metode-risiko`, React mencoba mengambil modul `MetodeRisikoPage.tsx` secara *lazy-load* dari `http://localhost:5173`.
   - Karena proses daemon Vite sementara sebelumnya sempat berhenti, permintaan modul gagal (*dynamic import error*), dan belum adanya `ErrorBoundary` di level root aplikasi menyebabkan React melepaskan seluruh pohon UI sehingga layar menjadi putih polos (*whitescreen*).
2. **Validasi Halaman `/metode-risiko`**
   - Setelah server Vite aktif kembali (`http://localhost:5173`), pengujian langsung terhadap `/metode-risiko`, tab **Master Risiko Global**, dan sub-tab **Standar Kontrol Keamanan** berjalan normal tanpa error JavaScript (`ERRORS: []`).

---

## 2. Daftar Perubahan per Berkas

1. **[ErrorBoundary.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/components/shared/ErrorBoundary.tsx)** *(Baru)*
   - Menambahkan React `ErrorBoundary` (`getDerivedStateFromError` + `componentDidCatch`) yang menampilkan kartu pemulihan yang bersih dan umum (**Halaman Tidak Dapat Ditampilkan**, tanpa membocorkan detail error teknis ke UI) disertai tombol **Muat Ulang Halaman** dan **Kembali ke Beranda**.
2. **[App.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/App.tsx#L1-L20)**
   - Membungkus `<AppRoutes />` dengan `<ErrorBoundary>` agar seluruh rute (*Executive*, *Staff*, *Auth*, maupun *lazy-loaded chunks*) terlindungi secara global.

---

## 3. Verifikasi

- **TypeScript (`.\node_modules\.bin\tsc --noEmit`)**: Lulus (`exit code 0`).
- **Frontend Production Build (`npm run build`)**: Lulus (`3196` modul tertransformasi, selesai `3.06s`).
- **Uji Live Browser (Chrome Headless sebagai `SUPER_ADMIN` `superadmin` di `http://localhost:5173/metode-risiko`)**:
  - Halaman utama `/metode-risiko` (tab **Versi & Matriks Risiko 5×5**) tampil normal (`ERRORS: []`).
  - Tab **Master Risiko Global** → **Standar Kontrol Keamanan** tampil normal dengan tombol **Tambah Standar** (`ERRORS: []`).

> **Catatan**: Server Vite sementara yang dijalankan dari sesi asisten dapat otomatis berhenti jika sesi menganggur. Agar `http://localhost:5173` tetap aktif permanen saat Anda menguji di browser, disarankan menjalankan `npm run dev` secara langsung di terminal pada folder `D:\SIMRIS\SIMRIS-V3\SIMRIS-Frontend`.
