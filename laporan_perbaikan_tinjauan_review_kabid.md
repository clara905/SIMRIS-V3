# Laporan Perbaikan: Tinjauan Review Asesmen untuk Role KABID (dan Pimpinan Penelaah)

Dokumen ini mencatat akar masalah dan perbaikan yang dilakukan ketika role **KABID** belum dapat membuka halaman **Tinjauan Review Asesmen** (`/review/asesmen/:id`) maupun halaman telaah risiko terkait.

---

## 1. Akar Masalah yang Ditemukan

1. **Rute `/review/asesmen/:id` dan Rute Turunannya + Stale Cache Vite Dev Server**
   - Sebelumnya `/review/asesmen/:id` belum lengkap dengan sub-rute detail risiko (`/review/asesmen/:id/risiko/:risikoId` dan `/review/asesmen/:id/risiko/:risikoId/keputusan`) pada [AppRoutes.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/routes/AppRoutes.tsx#L113-L148).
   - Selain itu, proses `vite` yang sudah berjalan sebelumnya di `localhost:5173` masih menahan transformasi modul lama di memori (sehingga perubahan terbaru tidak otomatis ter-HMR pada tab browser yang sudah terbuka, menyebabkan halaman tetap memunculkan **Galat 404 • Halaman Tidak Ditemukan**).
2. **Crash React Hooks di Halaman Detail Risiko (`Lihat & Telaah`)**
   - Pada [RisikoDetailPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/RisikoDetailPage.tsx#L412-L426), `hasProgressReport = useMemo(...)` sebelumnya dipanggil di bawah kondisi *early return* (`if (isRisikoLoading)` dan `if (!risiko)`), sehingga memicu pelanggaran *Rules of Hooks* dan membuat halaman blank/crash saat `KABID` membuka detail risiko (`/asesmen/26/risiko/17`).
3. **Navigasi & Panel Tinjauan Pimpinan di Halaman Detail Asesmen**
   - Tombol **Tinjau** pada [AntreanReviewPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/AntreanReviewPage.tsx#L160-L167) sebelumnya mengarah ke `/asesmen/:id?from=antrean`, bukan ke rute khusus telaah `/review/asesmen/:id` yang memanggil [ReviewAsesmenDetailPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/review/ReviewAsesmenDetailPage.tsx).
   - Pada [AsesmenDetailPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/AsesmenDetailPage.tsx#L566-L785), aksi `KABID`/`KASATKER` sebelumnya hanya menampilkan 1 tombol (`Review & Teruskan ke Kasatker`) tanpa tombol cepat **Kembalikan / Tolak** serta belum menampilkan ringkasan kartu **Tinjauan Review Berjenjang**.

---

## 2. Daftar Perubahan per Berkas

1. **[AppRoutes.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/routes/AppRoutes.tsx#L113-L148)**
   - Memastikan rute `/review/asesmen/:id` serta menambahkan sub-rute `/review/asesmen/:id/risiko/:risikoId` dan `/review/asesmen/:id/risiko/:risikoId/keputusan` khusus untuk `KASUB`, `KABID`, dan `KASATKER`.
2. **[AntreanReviewPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/AntreanReviewPage.tsx#L160-L167)**
   - Mengarahkan tombol **Tinjau** langsung ke `/review/asesmen/${item.id}` agar konsisten dengan *breadcrumb* **Antrean Review / Telaah Berkas Asesmen** dan tombol **Kembali ke Antrean Review**.
3. **[AsesmenDetailPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/AsesmenDetailPage.tsx#L566-L785)**
   - Menambahkan tombol **Setujui & Teruskan ke Kasatker** (atau **Setujui & Sahkan Asesmen** untuk `KASATKER`) dan **Kembalikan / Tolak** saat giliran review pimpinan aktif.
   - Menambahkan kartu **Tinjauan Review Berjenjang (`KASUB` / `KABID` / `KASATKER`)** yang langsung menampilkan status tahap review saat ini, catatan review terakhir, serta tombol pintasan **Riwayat Review** dan **Proses Review**.
4. **[RisikoDetailPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/RisikoDetailPage.tsx#L412-L426)**
   - Memindahkan deklarasi `hasProgressReport = useMemo(...)` ke atas *early return* sehingga halaman detail risiko tidak lagi mengalami *React hook mismatch crash* saat dibuka oleh role penelaah maupun `STAFF`.
   - Menghilangkan tombol **Tetapkan Keputusan Risiko** bagi `KABID` dan `KASATKER` serta menggantinya dengan kartu baca-saja yang mengarahkan ke review berjenjang asesmen.
5. **[RisikoKeputusanPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/RisikoKeputusanPage.tsx#L100-L103), [RisikoDetailDrawer.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/RisikoDetailDrawer.tsx#L314-L315), & [AsesmenDetailPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/AsesmenDetailPage.tsx#L1112)**
   - Membatasi tampilan form **Bagian 2 — Keputusan Perlakuan Risiko (Usulan & Keputusan Final)** dan tombol **Keputusan** hanya untuk role `KASUB`. `KABID` dan `KASATKER` hanya melihat data secara baca-saja serta melakukan persetujuan/pengembalian review asesmen melalui [ReviewAsesmenModal.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/components/asesmen/ReviewAsesmenModal.tsx).
6. **[DecisionWorkflowService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/DecisionWorkflowService.php#L116-L136) & [Db8HWorkflowApiTest.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/tests/Feature/Db8HWorkflowApiTest.php#L565-L595)**
   - Menolak permintaan `POST /api/v1/risiko/{risiko}/keputusan` (baik `usulkan: true` maupun keputusan final `usulkan: false`) dari `KABID`, `KASATKER`, `STAFF`, `ADMIN_SATKER`, dan `SUPER_ADMIN` (`409 Conflict`). Hanya `KASUB` (non-pembuat) yang dapat mengajukan usulan atau menetapkan keputusan perlakuan risiko.
7. **Server Vite Lokal (`localhost:5173`)**
   - Membersihkan cache `SIMRIS-Frontend/node_modules/.vite` dan me-restart `vite --force --port 5173` agar seluruh bundel modul terbaru tersaji langsung.

---

## 3. Verifikasi

- **TypeScript (`.\node_modules\.bin\tsc --noEmit`)**: Lulus (`exit code 0`).
- **Frontend Build (`npm run build`)**: Lulus (`3195` modul tertransformasi, selesai `1.97s`).
- **PHPUnit ([Db8HWorkflowApiTest.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/tests/Feature/Db8HWorkflowApiTest.php))**: **26/26 lulus** (`165 assertions`, `1994ms`).
- **Uji Live Browser (Chrome Headless sebagai `KABID` `Giz1210` di `http://localhost:5173`)**:
  - `/asesmen/antrean-review` → tampil `Antrean Review Asesmen Berjenjang`, `Tahap: KABID`, `ASS-002 v2`, `DIREVIU`, tombol `Tinjau` & `Proses Review` (`ERRORS: []`).
  - `/review/asesmen/26` & `/asesmen/26` → tampil tombol **Setujui & Teruskan ke Kasatker**, **Kembalikan / Tolak**, serta kartu **Tinjauan Review Berjenjang (KABID)** dengan status **Menunggu Keputusan KABID** (`ERRORS: []`).
  - `/review/asesmen/26/risiko/17` & `/asesmen/26/risiko/17` → tampil `RK-03: Drone`, `Inheren: 17 Tinggi`, `Residual: 7 Rendah`, tanpa tombol **Tetapkan Keputusan Risiko** (`ERRORS: []`).
  - `/review/asesmen/26/risiko/17/keputusan` & `/asesmen/26/risiko/17/keputusan` → tampil halaman **Tinjauan Penilaian & Keputusan Risiko (Baca Saja)** tanpa form input keputusan (`ERRORS: []`).

> **Catatan untuk Pengguna**: Jika tab browser sebelumnya sudah terbuka sebelum server Vite di-restart, silakan lakukan **hard-refresh (`Ctrl+Shift+R`)** atau tutup tab tersebut lalu buka kembali menu **Antrean Review -> Tinjau** di `http://localhost:5173`.
