# Laporan Perubahan: Pembatasan Usulan Keputusan Khusus Role KASUB

Dokumen ini mencatat perubahan aturan bisnis pada fitur **Usulan Keputusan Perlakuan Risiko** (`usulan_keputusan` / `POST /api/v1/risiko/{risiko}/keputusan` dengan `usulkan: true`) agar **hanya dapat dilakukan oleh role `KASUB`**, dan ditolak untuk seluruh role lainnya (`STAFF`, `KABID`, `KASATKER`, `ADMIN_SATKER`, dan `SUPER_ADMIN`).

---

## 1. Ringkasan Aturan Baru

| Tindakan | `STAFF` | `KASUB` (Non-Pembuat) | `KABID` | `KASATKER` | `ADMIN_SATKER` | `SUPER_ADMIN` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Usulan Keputusan (`usulkan: true`)** | Ditolak (`409`) & disembunyikan | **Diizinkan** | Ditolak (`409`) & disembunyikan | Ditolak (`409`) & disembunyikan | Ditolak (`409`) | Ditolak (`409`) |
| **Keputusan Final (`usulkan: false`)** | Ditolak (`409`) | **Diizinkan** (setelah Inheren & Residual lengkap) | **Diizinkan** (jika belum ada final 1:1) | **Diizinkan** (jika belum ada final 1:1) | Ditolak (`409`) | Ditolak (`409`) |

---

## 2. Daftar Berkas yang Diubah

### A. SIMRIS-Backend
1. [DecisionWorkflowService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/DecisionWorkflowService.php)
   - Memperketat daftar role yang diperbolehkan pada `store()` menjadi `['KASUB', 'KABID', 'KASATKER']`.
   - Pada cabang `$proposal === true` (`usulkan: true`):
     - Hanya mengizinkan `$role === 'KASUB'`; seluruh role lain (`STAFF`, `KABID`, `KASATKER`, `ADMIN_SATKER`, `SUPER_ADMIN`) ditolak dengan `LogicException('Usulan keputusan hanya dapat diajukan oleh role KASUB.')` (HTTP `409`).
     - Mencegah pembuat asesmen (`dibuat_oleh === $actor->id`) mengajukan usulan keputusan atas asesmennya sendiri.
2. [Db8HWorkflowApiTest.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/tests/Feature/Db8HWorkflowApiTest.php)
   - Memperbarui `test_proposal_and_final_decision_remain_distinct_and_final_decision_is_single` untuk memverifikasi bahwa `STAFF`, `KABID`, `KASATKER`, `ADMIN_SATKER`, dan `SUPER_ADMIN` seluruhnya ditolak (`409`) saat mengirim `usulkan: true`, sedangkan `KASUB` berhasil (`201 Created`) dan `KABID` tetap dapat menetapkan keputusan final (`usulkan: false`).

### B. SIMRIS-Frontend
1. [RisikoKeputusanPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/RisikoKeputusanPage.tsx)
   - Menghapus akses `STAFF` dari `canShowDecisionSection` dan `isStaffProposalStage`, serta menampilkan kartu informasi akses apabila user non-reviewer membuka halaman ini.
   - Membatasi `canChooseDecisionMode` (`USULAN` vs `FINAL`) **hanya untuk `KASUB`**; `KABID` dan `KASATKER` dikunci pada mode `FINAL` saja (`isFinalOnlyReviewer`).
   - Memastikan `isProposal` hanya bernilai `true` ketika `isKasub && payload.mode === 'USULAN'`.
2. [RisikoDetailPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/RisikoDetailPage.tsx)
   - Menghapus tombol **Usulan Keputusan** untuk `STAFF` yang sebelumnya mengarahkan ke `/staff/asesmen/:id/risiko/:risikoId/keputusan`.
3. [RisikoDetailDrawer.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/RisikoDetailDrawer.tsx)
   - Menggunakan `useAuth()` untuk membatasi tombol keputusan di tab **Evaluasi** hanya bagi `['KASUB', 'KABID', 'KASATKER']` (saat mode review / non-editable), menyetel default `usulkan: false`, dan menampilkan kotak centang *"Hanya simpan sebagai usulan Kasub (bukan penetapan final)"* khusus bagi role `KASUB`.
4. [AppRoutes.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/routes/AppRoutes.tsx)
   - Mengalihkan rute `/staff/asesmen/:id/risiko/:risikoId/keputusan` ke `/staff/asesmen` agar `STAFF` tidak dapat mengakses form usulan keputusan secara langsung lewat URL.

---

## 3. Hasil Verifikasi

Semua pemeriksaan dijalankan setelah perubahan terakhir:
- **Backend PHPUnit (`Db8HWorkflowApiTest.php`)**: **25/25 lulus** (`154 assertions`, `2.79s`) melalui `php vendor/bin/phpunit tests/Feature/Db8HWorkflowApiTest.php`.
- **Frontend TypeScript (`.\node_modules\.bin\tsc --noEmit`)**: **Lulus** (kode keluar `0`).
- **Frontend Production Build (`npm run build`)**: **Lulus** (`vite build`, `3.194` modul terkompilasi dalam `2.96s`).
