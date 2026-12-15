# Laporan Audit Bug per Role & Rekomendasi Arsitektur Modul Asesmen SIMRIS-V3

Laporan ini disusun berdasarkan pemeriksaan langsung terhadap kode sumber **SIMRIS-Backend** dan **SIMRIS-Frontend** untuk menjawab dua pertanyaan utama:
1. Apakah *bug* pada `STAFF`, `KASUB`, `KABID`, dan `KASATKER` (khususnya di bagian *review* asesmen dan pengajuan risiko) disebabkan oleh satu *layout* yang sama?
2. Apakah solusi yang tepat adalah memecah halaman ke dalam folder terpisah `staff/`, `kasub/`, `kabid/`, dan `kasatker/`?

---

## 1. Ringkasan Eksekutif

> [!IMPORTANT]
> **Kesimpulan Utama:** Masalah **bukan** berasal dari satu *layout* yang sama. `STAFF` dan jajaran pimpinan (`KASUB`, `KABID`, `KASATKER`) sudah dipisahkan oleh [ProtectedRoute.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/routes/ProtectedRoute.tsx#L35-L46) ke dalam [StaffLayout.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/layouts/StaffLayout.tsx) dan [ExecutiveLayout.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/layouts/ExecutiveLayout.tsx).

Akar masalah sebenarnya terbagi menjadi **3 sumber utama**:

1. **Halaman Raksasa Monolitik yang Dipakai Bersama (*Giant Shared Pages*)**:
   Halaman [AsesmenDetailPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/AsesmenDetailPage.tsx) (1.908 baris), [RisikoDetailPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/RisikoDetailPage.tsx) (2.139 baris), [RisikoKeputusanPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/RisikoKeputusanPage.tsx) (1.091 baris), [AsesmenListPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/AsesmenListPage.tsx) (779 baris), dan [RisikoPenilaianPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/RisikoPenilaianPage.tsx) (761 baris) melayani 4 peran sekaligus melalui puluhan percabangan kondisional inline (`isStaffWorkspace`, `role === 'KASUB'`, `isCreator`, dll.).
2. **Tiga Pohon Rute Paralel yang Tidak Konsisten**:
   Di [AppRoutes.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/routes/AppRoutes.tsx#L90-L149) dan [AppRoutes.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/routes/AppRoutes.tsx#L304-L314), terdapat rute `/staff/asesmen/*`, `/asesmen/*`, dan `/kasub/pengajuan-risiko/*` yang saling tumpang tindih (khususnya untuk `KASUB`) serta memiliki rute putus/tidak terjangkau.
3. **Ketidaksinkronan Kontrak API & *State Machine* Backend ↔ Frontend**:
   Terdapat sejumlah *bug* logika murni di backend maupun frontend—seperti *deadlock* siklus review saat pengajuan mandiri `KASUB` dikembalikan oleh `KASATKER`, penguncian `KASUB` di tengah penilaian multi-risiko, validasi wajib `catatan` yang tidak sinkron, hingga perbedaan kunci *cache* React Query.

---

## 2. Perbandingan Arsitektur Saat Ini vs Rekomendasi

### 2.1 Kondisi Saat Ini (Monolitik & Tumpang Tindih)

```mermaid
flowchart TD
    subgraph Routes["3 Pohon Rute di AppRoutes.tsx"]
        R1["/staff/asesmen/* (STAFF)"]
        R2["/asesmen/* (KASUB, KABID, KASATKER)"]
        R3["/kasub/pengajuan-risiko/* (KASUB)"]
    end

    subgraph GiantPages["Halaman Monolitik Penuh Percabangan Role"]
        P1["AsesmenDetailPage (1.908 baris)\nCampur: Edit Staff + Mitigasi + Review Kasub/Kabid/Kasatker"]
        P2["RisikoDetailPage (2.139 baris)\nCampur: Input Risiko + Bukti + Nilai + Usulan + Review"]
        P3["RisikoKeputusanPage (1.091 baris)\nCampur: Usulan Staff + Return Kasub + Final Kabid/Kasatker"]
        P4["KasubPengajuanDetailPage (566 baris)\nDuplikat parsial tanpa SOA, Mitigasi, & Revisi"]
    end

    R1 --> P1
    R1 --> P2
    R2 --> P1
    R2 --> P2
    R2 --> P3
    R3 --> P4
```

### 2.2 Arsitektur Target yang Direkomendasikan

**Tidak disarankan** memecah mentah-mentah menjadi 4 folder *copy-paste* (`staff/`, `kasub/`, `kabid/`, `kasatker/`), karena:
- Duplikasi 4× untuk tabel risiko, matriks 5×5, SOA, dan riwayat review akan membuat perbaikan UI sangat rawan tidak sinkron.
- Kebutuhan tampilan dan alur **`KABID` dan `KASATKER` hampir identik** (keduanya menelaah berkas `DIREVIU`, membaca riwayat tinjauan sebelumnya, dan mengirim keputusan `ReviewAsesmen` / `KeputusanRisiko`).

```mermaid
flowchart LR
    subgraph Shared["components/asesmen/ (Pure UI, Tanpa if role)"]
        C1["AsesmenHeaderCard"]
        C2["RisikoTable"]
        C3["MatriksHeatmap / PenilaianMatrix"]
        C4["ReviewTimeline"]
        C5["SoaTable"]
    end

    subgraph Workspaces["Workflow Workspace Containers (Tipis & Terfokus)"]
        W1["pages/staff/\nSusun Asesmen, Risiko, Inheren/Residual, Mitigasi"]
        W2["pages/kasub/\nMode 1: Review Tahap 1\nMode 2: Pengajuan Mandiri Kasubid (1 jalur tunggal)"]
        W3["pages/review/ (KABID & KASATKER)\nAntrean & Telaah Berjenjang berparameter tahap"]
    end

    W1 --> Shared
    W2 --> Shared
    W3 --> Shared
```

---

## 3. Inventaris Bug Terverifikasi per Peran & Alur

### Ringkasan Prioritas

| ID | Keparahan | Role Terdampak | Lokasi Utama | Ringkasan Masalah |
| :--- | :--- | :--- | :--- | :--- |
| **B1** | Kritis | `KABID`, `KASATKER` | [AsesmenReviewQueueService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/AsesmenReviewQueueService.php#L121-L186), [AssessmentWorkflowService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/AssessmentWorkflowService.php#L219-L248) | *Deadlock* permanen saat pengajuan mandiri `KASUB` dikembalikan `KASATKER` lalu disubmit ulang. |
| **B2** | Kritis | `KASUB`, `KABID`, `KASATKER` | [ReviewAsesmenRequest.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Http/Requests/ReviewAsesmenRequest.php#L17-L18), [AntreanReviewPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/AntreanReviewPage.tsx#L322-L347), [AsesmenDetailPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/AsesmenDetailPage.tsx#L1878-L1896) | Modal review menganggap catatan opsional saat `DISETUJUI`, namun backend menolak HTTP `422` jika catatan kosong. |
| **B3** | Tinggi | `KASUB` | [DecisionWorkflowService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/DecisionWorkflowService.php#L187-L222), [RisikoKeputusanPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/RisikoKeputusanPage.tsx#L351-L365) | Memilih `MODIFIKASI` pada risiko ke-1 langsung mengubah status asesmen ke `DIKEMBALIKAN`, mengunci `KASUB` dari risiko ke-2 dst. |
| **B4** | Tinggi | `KASATKER` (`KABID`) | [DecisionWorkflowService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/DecisionWorkflowService.php#L144-L150), [RisikoKeputusanPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/RisikoKeputusanPage.tsx#L909-L919) | `keputusan_risiko` bersifat 1:1; jika `KABID` atau `KASUB` sudah mengisi mode final, `KASATKER` kehilangan form keputusan. |
| **B5** | Tinggi | `KASUB` | [AsesmenListPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/AsesmenListPage.tsx#L70), [KasubPengajuanDetailPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/kasub/KasubPengajuanDetailPage.tsx#L204-L361), [RisikoDetailPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/RisikoDetailPage.tsx#L780) | Jalur ganda `/asesmen` vs `/kasub/pengajuan-risiko` pincang fitur; `nomor_versi` salah baca; `KASUB` pembuat tak bisa submit dari `RisikoDetailPage` maupun membuat mitigasi. |
| **B6** | Tinggi | `STAFF` | [RisikoPenilaianPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/RisikoPenilaianPage.tsx#L308-L320), [RisikoDetailPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/RisikoDetailPage.tsx#L459-L471) | Simpan nilai `RESIDUAL` diam-diam menembak `POST /asesmen/{id}/submit`, langsung mengunci asesmen ke `DIAJUKAN` sebelum Staff selesai. |
| **B7** | Tinggi | `KASUB`, `KABID`, `KASATKER`, `ADMIN_SATKER` | [NotifikasiController.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Http/Controllers/NotifikasiController.php#L355-L395), [AppRoutes.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/routes/AppRoutes.tsx#L149) | Notifikasi `MITIGASI_OVERDUE` mengarah ke `/penanganan/{id}` yang menghasilkan 404. |
| **B8** | Sedang | `STAFF`, `KABID`, `KASUB` | [reviewCycle.ts](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/lib/reviewCycle.ts#L59-L62), [RisikoDetailPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/RisikoDetailPage.tsx#L817-L873) | Penanda giliran `KABID` tidak memeriksa apakah creator = `KASUB` dan banner peringatan `KASUB` dari siklus lama tampil di status `DIAJUKAN`/`DISAHKAN`. |
| **B9** | Sedang | Semua Role Asesmen | [RisikoDetailPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/RisikoDetailPage.tsx#L208), [KasubPengajuanDetailPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/kasub/KasubPengajuanDetailPage.tsx#L71), [realtime.ts](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/lib/realtime.ts#L30-L32) | *Query key* React Query tidak konsisten sehingga data mitigasi/risiko basi tidak ter-invalidasi otomatis. |
| **B10** | Sedang | `STAFF`, `KASUB` | [AsesmenListPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/AsesmenListPage.tsx#L186-L247), [RisikoDetailPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/RisikoDetailPage.tsx#L570-L580), [ExecutiveDashboardPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/dashboard/ExecutiveDashboardPage.tsx#L1154-L1284) | Filter `TINDAK_LANJUT` hanya memfilter halaman aktif (merusak paginasi); field bukti aset `aset_id`/`kondisi` tidak pernah disimpan backend; field dashboard salah nama properti. |

---

### Rincian Teknis Temuan Bug

#### B1. *Deadlock* Pengajuan Mandiri `KASUB` Saat Dikembalikan `KASATKER`
- **Skenario**: `KASUB` membuat asesmen → submit (`DIREVIU`) → `KABID` review `DISETUJUI` → `KASATKER` review `DIKEMBALIKAN` → `KASUB` memperbaiki & submit ulang (`DIREVIU`).
- **Masalah di Backend**:
  - Di [AsesmenReviewQueueService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/AsesmenReviewQueueService.php#L129-L135), antrean `KABID` untuk `creatorIsKasub` menolak asesmen jika ada `review_asesmen` `KABID` berkeputusan `DISETUJUI` di riwayat mana pun (tidak membatasi pada siklus setelah `DIKEMBALIKAN` terakhir).
  - Di [AssessmentWorkflowService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/AssessmentWorkflowService.php#L221-L228), pengecekan `$creatorIsKasub && $latestKabidReview->keputusan === 'DISETUJUI'` tetap melempar `409: 'Review KABID pada siklus ini sudah dicatat.'`.
  - Di [AsesmenReviewQueueService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/AsesmenReviewQueueService.php#L178-L184), antrean `KASATKER` juga tersingkir karena sudah ada `r_kasatker.id > r_kabid.id`.
- **Akibat**: Asesmen macet permanen di `DIREVIU`—tidak tampil di antrean `KABID` maupun `KASATKER`, sementara frontend [reviewCycle.ts](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/lib/reviewCycle.ts#L38-L63) menganggap giliran `KABID`.

#### B2. Ketidakcocokan Validasi `catatan` pada Modal Review
- Backend [ReviewAsesmenRequest.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Http/Requests/ReviewAsesmenRequest.php#L18) mewajibkan `catatan` (`required|string|min:1|max:5000`) untuk semua keputusan (`DISETUJUI`, `DIKEMBALIKAN`, `DIPENOLAKAN`).
- Frontend [AntreanReviewPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/AntreanReviewPage.tsx#L322-L347) dan [AsesmenDetailPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/AsesmenDetailPage.tsx#L1878-L1896) menampilkan teks `(opsional)` saat `DISETUJUI` dan tidak menonaktifkan tombol kirim saat `catatan` kosong. Akibatnya persetujuan tanpa catatan selalu gagal `422`.

#### B3. `KASUB` Terkunci di Tengah Review Multi-Risiko
- Saat `KASUB` menekan simpan pada form Usulan Keputusan ([RisikoKeputusanPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/RisikoKeputusanPage.tsx#L1017-L1037)) dengan `keputusan = 'MODIFIKASI'` sementara `RESIDUAL` belum ada, [DecisionWorkflowService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/DecisionWorkflowService.php#L187-L222) memaksa `$kembalikanKeStaff = true` secara sepihak, langsung mengubah `asesmen.status = 'DIKEMBALIKAN'` dan mencatat `ReviewAsesmen(KASUB, DIKEMBALIKAN)`.
- Untuk asesmen berisi lebih dari 1 risiko, setelah risiko pertama diberi keputusan `MODIFIKASI`, `isKasubReviewReady()` menjadi `false`, sehingga `KASUB` langsung kehilangan akses meninjau risiko ke-2 dst. serta tidak bisa mengirim catatan agregat dari halaman detail asesmen.

#### B4. Konflik `keputusan_risiko` 1:1 Memblokir `KASATKER`
- [DecisionWorkflowService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/DecisionWorkflowService.php#L144-L150) hanya mengizinkan satu baris `KeputusanRisiko` per `risiko_id`.
- Ketika `KABID` (atau `KASUB` pada mode `FINAL`) sudah menetapkan `KeputusanRisiko`, baris tersebut dianggap final. Saat `KASATKER` membuka halaman keputusan risiko dari [AsesmenDetailPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/AsesmenDetailPage.tsx#L1022), [RisikoKeputusanPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/RisikoKeputusanPage.tsx#L909-L919) menyembunyikan form karena `isFinalOnlyReviewer && hasFinalDecision`.

#### B5. Jalur Ganda & Fitur Timpang untuk `KASUB`
- `KASUB` dapat mengakses pembuatan asesmen lewat `/asesmen` ([AsesmenListPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/AsesmenListPage.tsx#L70)) maupun `/kasub/pengajuan-risiko` ([KasubPengajuanListPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/kasub/KasubPengajuanListPage.tsx)).
- Pada [KasubPengajuanDetailPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/kasub/KasubPengajuanDetailPage.tsx):
  - Baris 204 membaca `asesmen.versi ?? 1` (seharusnya `nomor_versi`), sehingga versi revisi selalu tampil `v1`.
  - Baris 344–361 mengirim field `uraian_pelaksanaan_rencana_kerja` dan `uraian_penerapan_sop_kontrol` yang diabaikan [StoreRisikoRequest.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Http/Requests/StoreRisikoRequest.php), mematok `uraian_kerentanan`/`uraian_dampak` ke `'-'`, dan hanya menampilkan error untuk field `kode`.
  - Tidak mendukung SOA, Bukti Kondisi Aset, Rencana Penanganan, Revisi, maupun Riwayat Review.
- Jika `KASUB` memakai `/asesmen/:id`, tombol Submit di [RisikoDetailPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/RisikoDetailPage.tsx#L780) tersembunyi karena kondisi `{isStaff && skorInheren > 0}`, dan [RencanaPenangananService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/RencanaPenangananService.php#L35) memblokir `KASUB` membuat rencana penanganan untuk asesmennya sendiri.

#### B6. *Auto-Submit* Diam-Diam pada `STAFF` & Kontradiksi Prasyarat Submit
- Di [RisikoPenilaianPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/RisikoPenilaianPage.tsx#L308-L320) dan [RisikoDetailPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/RisikoDetailPage.tsx#L459-L471), menyimpan penilaian `RESIDUAL` sebagai `STAFF` langsung memanggil `POST /asesmen/{id}/submit` secara otomatis. Akibatnya status asesmen langsung berubah ke `DIAJUKAN` dan mengunci `STAFF` dari mengunggah bukti kondisi aset, memetakan kontrol SOA, atau mengedit risiko lain, sekaligus bertentangan dengan instruksi manual di [RisikoDetailPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/RisikoDetailPage.tsx#L1071).
- Selain itu, [AsesmenDetailPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/AsesmenDetailPage.tsx#L1311) mengklaim `INHEREN` dan `RESIDUAL` wajib diisi sebelum submit awal, padahal [AssessmentWorkflowService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/AssessmentWorkflowService.php#L68-L130) hanya mewajibkan `INHEREN` pada submit awal; serta modal Tambah Risiko ([AsesmenDetailPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/AsesmenDetailPage.tsx#L1553-L1562)) tidak mewajibkan `uraian_kerentanan` dan `uraian_dampak` pada status `disabled` tombol simpan.

#### B7 – B10. Bug Navigasi, *Cache Key*, dan Payload Lainnya
- **Rute Notifikasi Mati**: [NotifikasiController.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Http/Controllers/NotifikasiController.php#L355) & [L395](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Http/Controllers/NotifikasiController.php#L395) menghasilkan `url_executive = "/penanganan/{$plan->id}"` yang tidak terdaftar di [AppRoutes.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/routes/AppRoutes.tsx).
- **Rute Keputusan Staff Terputus**: `/staff/asesmen/:id/risiko/:risikoId/keputusan` ([AppRoutes.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/routes/AppRoutes.tsx#L309)) tidak terhubung dari tombol navigasi di `AsesmenDetailPage`/`RisikoDetailPage`.
- **Siklus Review & Banner Basi**: [reviewCycle.ts](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/lib/reviewCycle.ts#L59-L62) mengizinkan `isKabidTurn` saat `currentCycleReviews.length === 0` tanpa memverifikasi `creatorIsKasub`; serta [RisikoDetailPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/RisikoDetailPage.tsx#L817-L873) menampilkan banner pengembalian Kasub di semua status (termasuk `DIAJUKAN` & `DISAHKAN`).
- **Cache Key Drift**: [RisikoDetailPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/RisikoDetailPage.tsx#L208) memakai `['asesmen-rencana-penanganan', asesmenId]` dan [KasubPengajuanDetailPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/kasub/KasubPengajuanDetailPage.tsx#L71) memakai `['asesmen-risiko', id]`, berbeda dengan kunci invalidasi di [realtime.ts](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/lib/realtime.ts#L30-L32) (`'asesmen-rencana-list'` dan `'asesmen-risiko-list'`).
- **Request Prematur & Filter**: [RisikoKeputusanPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/RisikoKeputusanPage.tsx#L177-L188) memanggil `/evaluasi` sebelum `RESIDUAL` ada (memicu `409`), dan [AsesmenListPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/AsesmenListPage.tsx#L186-L247) memfilter `TINDAK_LANJUT` secara client-side hanya pada 10 item halaman berjalan.

---

## 4. Rencana Perbaikan Bertahap (Roadmap)

### Fase 1: Perbaikan *State Machine* & Kontrak Backend–Frontend (Prioritas Tertinggi)
1. **Perbaiki *Deadlock* Siklus `KASUB` Self-Submission**: Perbarui [AsesmenReviewQueueService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/AsesmenReviewQueueService.php#L121-L186) dan [AssessmentWorkflowService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/AssessmentWorkflowService.php#L219-L248) agar pengecekan review `KABID` selalu diukur **setelah** `DIKEMBALIKAN`/`DIPENOLAKAN` terakhir (konsisten dengan alur Staff). Tambahkan flag `creator_is_kasub` pada respons JSON asesmen agar [reviewCycle.ts](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/lib/reviewCycle.ts) tidak salah menebak giliran `KABID`.
2. **Tegaskan Aturan `catatan` Review & Perilaku `MODIFIKASI`**:
   - Wajibkan `catatan` di UI modal review (`AntreanReviewPage`, `AsesmenDetailPage`) untuk semua keputusan agar selaras dengan [ReviewAsesmenRequest.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Http/Requests/ReviewAsesmenRequest.php#L18).
   - Hilangkan pengubahan paksa `asesmen.status = 'DIKEMBALIKAN'` per-risiko di [DecisionWorkflowService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/DecisionWorkflowService.php#L187-L222) saat `KASUB` memberi usulan `MODIFIKASI` pada asesmen multi-risiko; biarkan `KASUB` menilai semua risiko lalu menekan **Kembalikan ke Staff** secara eksplisit.
3. **Klarifikasi Kewenangan `KeputusanRisiko` Final (`KABID` vs `KASATKER`)**: Tetapkan secara tegas apakah keputusan final dibuat di tingkat `KASATKER` (saat pengesahan) atau boleh oleh `KABID` dan masih dapat diubah/dikonfirmasi `KASATKER` sebelum `DISAHKAN`.
4. **Matikan *Auto-Submit* Diam-Diam pada `STAFF`**: Simpan nilai `RESIDUAL` hanya menyimpan penilaian, lalu biarkan `STAFF` menekan tombol **Ajukan Review** secara sadar setelah seluruh risiko, SOA, dan bukti lengkap.

### Fase 2: Perbaikan Rute, Validasi UI, & Sinkronisasi Cache
1. Arahkan `url_executive` pada [NotifikasiController.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Http/Controllers/NotifikasiController.php#L355-L395) ke `/rencana-penanganan` (atau tambahkan dukungan query/detail di rute tersebut) agar tidak 404.
2. Seragamkan seluruh *query key* React Query (`asesmen-rencana-list`, `asesmen-risiko-list`) dengan [realtime.ts](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/lib/realtime.ts).
3. Batasi panggilan `/evaluasi` hanya ketika penilaian `INHEREN` dan `RESIDUAL` sudah tersedia, perbaiki filter `TINDAK_LANJUT` agar ditangani di backend dengan paginasi yang benar, dan perbaiki *banner* siklus review di `RisikoDetailPage` agar hanya muncul di status `DRAFT`/`DIKEMBALIKAN`.

### Fase 3: Refaktor Modular Halaman Asesmen (Pecah Berdasarkan *Workflow Role*)
1. Ekstrak komponen *presentational* murni ke `src/components/asesmen/` (tabel risiko, matriks penilaian 5×5, SOA, bukti kondisi, timeline review).
2. Satukan jalur pengajuan mandiri `KASUB` menjadi satu alur yang lengkap (hapus duplikasi timpang antara `AsesmenDetailPage` dan `KasubPengajuanDetailPage`).
3. Pisahkan *container* halaman menjadi 3 ruang kerja yang ringkas:
   - `src/pages/staff/` (penyusunan, penilaian, usulan, mitigasi),
   - `src/pages/kasub/` (review tahap 1 & pengajuan mandiri Kasubid),
   - `src/pages/review/` (telaah berjenjang & keputusan untuk `KABID` dan `KASATKER` berparameter tahap).
