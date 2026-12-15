# Laporan Alur Kerja Sistem SIMRIS-V3

Dokumen ini memetakan seluruh alur kerja operasional, bisnis, dan teknis pada **SIMRIS-V3 (Sistem Informasi Manajemen Risiko — Pusdatin Kemhan RI)** berdasarkan inspeksi langsung terhadap kode sumber **SIMRIS-Backend** (Laravel 13, PHP 8.3+, Sanctum, Firebase Auth, DomPDF, PhpSpreadsheet) dan **SIMRIS-Frontend** (React 19, TypeScript, Vite, TanStack Query).

---

## 1. Arsitektur Peran, Hierarki Unit, & Cakupan Akses (RBAC)

SIMRIS memisahkan antarmuka dan kewenangan berdasarkan **peran aktif** (`UserRoleScope`) dan **hierarki unit organisasi** (`UnitOrganisasi`).

### 1.1 Hierarki Unit Organisasi
Ditegakkan oleh [UnitOrganisasiController.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Http/Controllers/UnitOrganisasiController.php) pada 3 tingkat baku:
1. **`SATKER`** (Satuan Kerja) — level akar (`parent_id = null`).
2. **`BIDANG`** — berada di bawah `SATKER` (`parent.jenis = SATKER`).
3. **`SUBBIDANG`** — berada di bawah `BIDANG` (`parent.jenis = BIDANG`).

### 1.2 Matriks Peran, Unit Scope, & Antarmuka
Didefinisikan pada [RoleSeeder.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/database/seeders/RoleSeeder.php), [UnitAccessService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/UnitAccessService.php), [RoleScopeService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/RoleScopeService.php), dan [permissions.ts](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/lib/permissions.ts):

| Kode Peran | Nama Peran | Syarat Unit Scope | Cakupan Akses Data (`UnitAccessService`) | Layout UI | Tanggung Jawab Utama |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `SUPER_ADMIN` | Super Admin | `unit_id = null` (Global) | Seluruh unit (global) | [ExecutiveLayout.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/layouts/ExecutiveLayout.tsx) | Kelola struktur organisasi, metode & master risiko global, bootstrap `Pegawai` & `ADMIN_SATKER` pertama per Satker, dan Log Audit. |
| `ADMIN_SATKER` | Admin Satker | Unit `SATKER` | `SATKER` + seluruh `BIDANG` & `SUBBIDANG` di bawahnya | [ExecutiveLayout.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/layouts/ExecutiveLayout.tsx) | Kelola pegawai, penempatan, persetujuan pengajuan akun internal Satker, penunjukan peran operasional, status akun, dan persetujuan mutasi masuk. |
| `KASATKER` | Kepala Satuan Kerja | Unit `SATKER` | `SATKER` + seluruh turunan aktifnya | [ExecutiveLayout.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/layouts/ExecutiveLayout.tsx) | Kelola `PeriodePenilaian`, peninjau & pengesah akhir (`DISAHKAN`) asesmen risiko, serta penetapan keputusan risiko. |
| `KABID` | Kepala Bidang | Unit `BIDANG` | `BIDANG` + seluruh `SUBBIDANG` di bawahnya | [ExecutiveLayout.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/layouts/ExecutiveLayout.tsx) | Peninjau tingkat 2 (`DIREVIU`) untuk asesmen Subbidang maupun pengajuan langsung Kasubid, serta penetapan keputusan risiko. |
| `KASUB` | Kepala Subbidang | Unit `SUBBIDANG` | `SUBBIDANG` sendiri (plus `BIDANG` induk untuk baca Kontrol/SOP/Dokumen) | [ExecutiveLayout.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/layouts/ExecutiveLayout.tsx) | Kelola Master Aset, Inventaris Aset, Penugasan Aset, Dokumen, Kontrol & SOP; peninjau tingkat 1 (`KASUB`) untuk asesmen Staff; dapat membuat & mengajukan asesmen Kasubid sendiri. |
| `STAFF` | Staff | Mengikuti `PenempatanPegawai` aktif | Hanya `SUBBIDANG` penempatan aktifnya (plus `BIDANG` induk untuk baca Kontrol/SOP/Dokumen) | [StaffLayout.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/layouts/StaffLayout.tsx) | Pelaksana operasional: membuat asesmen risiko, identifikasi & penilaian risiko (inheren/residual), usulan keputusan, membuat & melaporkan progres mitigasi, serta mengajukan mutasi mandiri. |

> [!IMPORTANT]
> Middleware keamanan di [api.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/routes/api.php) mewajibkan token Sanctum (`auth:sanctum`) dan status pengguna serta pegawai aktif (`simris.active` melalui [EnsureActiveUser.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Http/Middleware/EnsureActiveUser.php)) pada seluruh endpoint terproteksi.

---

## 2. Alur Autentikasi, Registrasi Mandiri, & Persetujuan Akun

Dikelola oleh [AuthController.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Http/Controllers/AuthController.php), [PengajuanAkunService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/PengajuanAkunService.php), [RoleScopeAssignmentService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/RoleScopeAssignmentService.php), dan [UserAdministrationService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/UserAdministrationService.php).

```mermaid
sequenceDiagram
    actor User as Pegawai / Calon Pengguna
    participant FE as LoginPage (Frontend)
    participant FB as Firebase Auth
    participant API as AuthController & PengajuanAkunService
    actor Admin as ADMIN_SATKER / SUPER_ADMIN

    User->>FE: 1. Input NIP (Tab Register)
    FE->>API: GET /api/v1/auth/check-nip
    API-->>FE: Data Pegawai & Penempatan Aktif (jika belum punya akun)
    User->>FE: 2. Isi username, email, password
    FE->>API: POST /api/v1/auth/prepare-email-verification
    API->>FB: Buat/update user Firebase
    FE->>FB: signIn + sendEmailVerification (polling 3 detik)
    User->>FB: Klik tautan verifikasi di email
    FE->>API: 3. POST /api/v1/auth/register (id_token, nip, username)
    API->>API: Buat User (aktif=false) & PengajuanAkun (MENUNGGU)
    API-->>FE: Akun menunggu persetujuan
    Admin->>API: POST /administrasi/pengajuan-akun/{id}/setujui atau /tolak
    alt Disetujui
        API->>API: Set User aktif=true, assign UserRoleScope awal, status=DISETUJUI
        API->>FB: Kirim password reset link (non-blocking)
    else Ditolak
        API->>API: User tetap aktif=false, status=DITOLAK + catatan
    end
```

### Detail Aturan Bisnis Akun
1. **Validasi Kelayakan Registrasi (`resolveEligiblePlacementForRegistration`)**:
   - NIP harus terdaftar pada tabel `pegawai`, berstatus `aktif = true`, belum memiliki akun pada `users`, dan memiliki tepat 1 `PenempatanPegawai` aktif pada `UnitOrganisasi` aktif.
2. **Alur Login (`POST /api/v1/auth/firebase`)**:
   - Memverifikasi Google reCAPTCHA v2 (`RecaptchaService`) dan `id_token` Firebase (atau endpoint `POST /api/v1/auth/dev-login` khusus lingkungan `local`/`testing` bila diaktifkan).
   - Validasi berurutan: `NIP_NOT_REGISTERED` → `EMPLOYEE_INACTIVE` → `ACCOUNT_INACTIVE` (membawa `status_pengajuan`: `MENUNGGU` / `DITOLAK` untuk diarahkan ke [MenungguPersetujuanPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/auth/MenungguPersetujuanPage.tsx)) → `NO_ACTIVE_ROLE` / `ROLE_CONFLICT` → terbit token Sanctum `simris-auth-token`.
3. **Pemisahan Kewenangan Persetujuan & Penunjukan Peran**:
   - **`SUPER_ADMIN`**: Hanya dapat menyetujui pengajuan akun dengan peran `ADMIN_SATKER` (dan hanya dapat menolak pengajuan dari Satker yang belum memiliki `ADMIN_SATKER` aktif). Tidak dapat mengubah atau menonaktifkan peran operasional internal Satker.
   - **`ADMIN_SATKER`**: Menyetujui/menolak pengajuan akun untuk pegawai di Satker-nya dan menetapkan peran `KASATKER`, `KABID`, `KASUB`, atau `STAFF`.
   - **Proteksi Khusus**: Pengguna tidak dapat mengubah peran atau menonaktifkan dirinya sendiri; akun `SUPER_ADMIN` tidak dapat diubah perannya atau dinonaktifkan oleh siapa pun; penonaktifan akun (`PATCH /administrasi/pengguna/{user}/nonaktifkan`) otomatis mencabut seluruh token Sanctum.

---

## 3. Alur Tata Kelola Organisasi, Kepegawaian, & Mutasi

Dikelola oleh [PegawaiController.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Http/Controllers/PegawaiController.php), [PenempatanPegawaiService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/PenempatanPegawaiService.php), [PengajuanPemindahanService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/PengajuanPemindahanService.php), dan [PengajuanPemindahanActivationService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/PengajuanPemindahanActivationService.php).

### 3.1 Siklus Unit Organisasi & Pegawai
- **Unit Organisasi**: Hanya `SUPER_ADMIN` (sesuai [UnitOrganisasiPolicy.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Policies/UnitOrganisasiPolicy.php)) yang dapat membuat, mengubah, menonaktifkan, atau mengaktifkan kembali unit. Penonaktifan ditolak (`409`) apabila masih ada unit anak aktif atau penempatan pegawai aktif.
- **Pegawai & Penempatan Awal**: `ADMIN_SATKER` membuat pegawai baru beserta tanggal mulai penempatan awal (`PenempatanPegawaiService::assignInitial`). `SUPER_ADMIN` hanya diperbolehkan membuat pegawai untuk keperluan *bootstrap* Satker yang belum memiliki `ADMIN_SATKER` aktif.
- **Penghalang Mutasi / Nonaktif (`ActivePicConflictException`)**: Pegawai **tidak dapat** dinonaktifkan, ditransfer langsung, maupun mengajukan mutasi apabila masih tercatat sebagai `pic_id` pada `RencanaPenanganan` yang berstatus `SEDANG_DILAKSANAKAN`.

### 3.2 Dua Jalur Mutasi (Pemindahan Unit Kerja)

```mermaid
flowchart TD
    subgraph J1["Jalur 1: Transfer Langsung oleh Admin Satker"]
        A1["ADMIN_SATKER panggil PATCH /pegawai/id/transfer"] --> A2{"PIC mitigasi aktif?"}
        A2 -- Ya --> A_ERR["Tolak HTTP 409 ActivePicConflictException"]
        A2 -- Tidak --> A3["Tutup PenugasanAset lama (selesai = efektif - 1 hari)"]
        A3 --> A4["Tutup PenempatanPegawai lama & buat penempatan baru"]
        A4 --> A5["Sinkronisasi UserRoleScope (STAFF ikut unit baru)"]
        A5 --> A6{"Tanggal efektif > hari ini?"}
        A6 -- Ya --> A7["Terjadwal (bisa dibatalkan via DELETE /transfer)"]
        A6 -- Tidak --> A8["Langsung aktif di unit tujuan"]
    end

    subgraph J2["Jalur 2: Pengajuan Pemindahan Mandiri Pegawai"]
        B1["Pegawai upload dokumen & pilih unit tujuan se-Satker"] --> B2["Status: MENUNGGU (aktif_key unik per pegawai)"]
        B2 --> B3{"Tindakan"}
        B3 -- "Pegawai batal" --> B4["Status: DIBATALKAN"]
        B3 -- "Admin Satker tolak" --> B5["Status: DITOLAK"]
        B3 -- "Admin Satker setujui + pilih role & unit scope baru" --> B6["Status: DISETUJUI + panggil transfer()"]
        B6 --> B7["Scheduler pemindahan:activate-due (tiap 1 menit)"]
        B7 --> B8{"tanggal_efektif <= hari ini?"}
        B8 -- Ya --> B9["Verifikasi konsistensi penempatan & role scope -> isi diaktifkan_pada & lepas aktif_key"]
    end
```

---

## 4. Alur Fondasi Risiko: Metode, Master Risiko, Aset, Dokumen, & Kontrol/SOP

Sebelum asesmen risiko dijalankan, beberapa data master dan tata kelola unit harus tersedia:

1. **Master Metode Risiko ([MetodeRisikoService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/MetodeRisikoService.php))**:
   - Dikelola oleh `SUPER_ADMIN` ([MetodeRisikoPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/metode/MetodeRisikoPage.tsx)).
   - Alur status: **Buat Draft** (`dibekukan = false`) → **Konfigurasi** (wajib tepat 5 `SkalaKemungkinan` bernilai 1–5, 5 `SkalaDampak` bernilai 1–5, minimal 1 `TingkatRisiko`, dan tepat 25 sel `MatriksRisiko` 5×5 beserta `skor` dan `rekomendasi_keputusan`) → **Bekukan (`POST /metode-risiko/{versi}/bekukan`)**.
   - Versi metode yang sudah dibekukan bersifat **immutable** dan menjadi syarat wajib saat membuat `AsesmenRisiko`.
2. **Katalog Master Risiko ([MasterRiskController.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Http/Controllers/MasterRiskController.php))**:
   - Dikelola oleh `SUPER_ADMIN` (tanpa hard-delete di API): `SumberAncaman` (`S` Sengaja, `TS` Tidak Sengaja, `L` Lingkungan), `JenisAncaman` & `Ancaman` (relasi M:N ke `SumberAncaman`, mendukung input massal `/batch`), `JenisKerentanan` & `Kerentanan` (mendukung `/batch`), serta `StandarKontrol` (dapat melampirkan file referensi standar).
3. **Master Aset, Inventaris Aset, & Penugasan Aset ([AsetController.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Http/Controllers/AsetController.php), [PenugasanAsetService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/PenugasanAsetService.php))**:
   - **Master Aset** (`SumberAset`, `KategoriAset` maksimal 2 level, `KlasifikasiInformasi`): dikelola eksklusif oleh `KASUB`. Tidak ada skor numerik C/I/A terpisah; sensitivitas aset direpresentasikan oleh `KlasifikasiInformasi`.
   - **Inventaris Aset (`aset`)**: Dimiliki pada level `SUBBIDANG` dan dikelola oleh `KASUB` unit bersangkutan. Jika aset berasal dari sinkronisasi eksternal (`external_id != null`), atribut inti terkunci (`409`) dan hanya `kategori_id`, `klasifikasi_informasi_id`, `status`, serta `bukti_kondisi` yang boleh diubah. Aset tidak dapat dihapus jika memiliki `external_id`, riwayat `PenugasanAset`, atau sudah direferensikan oleh `RisikoAset`.
   - **Penugasan Aset (`PenugasanAset`)**: `KASUB` menugaskan pegawai aktif sebagai pengelola/pemegang/pengguna aset. Periode penugasan wajib berada di dalam rentang `PenempatanPegawai` aktif pada `SUBBIDANG` pemilik aset dan tidak boleh tumpang tindih untuk `jenis_tanggung_jawab` yang sama.
4. **Dokumen, Kontrol Keamanan, & SOP ([DokumenService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/DokumenService.php), [KontrolKeamananController.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Http/Controllers/KontrolKeamananController.php), [SopController.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Http/Controllers/SopController.php), [ControlMappingService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/ControlMappingService.php))**:
   - `KASUB` mengunggah dokumen privat (`local` disk dengan `checksum_sha256`), mengelola `KontrolKeamanan` (`PREVENTIF`/`DETEKTIF`/`KOREKTIF`) yang tertaut ke `StandarKontrol`, serta mengelola `Sop` dan `SopVersi` (`DRAFT` → `AKTIF` → `DIARSIPKAN`).
   - `KASUB` dapat memetakan kontrol ke versi SOP yang sudah efektif (`POST /sop-versi/{versi}/kontrol` dengan `tanggal_berlaku <= hari ini`).
   - Berdasarkan `UnitAccessService::getGovernanceReadableUnitIds()`, baik `KASUB` maupun `STAFF` dapat membaca Kontrol, SOP, dan Dokumen milik `SUBBIDANG`-nya maupun `BIDANG` induknya.

---

## 5. Alur Inti Siklus Asesmen & Mitigasi Risiko (End-to-End)

Ini adalah alur kerja utama SIMRIS yang melibatkan `KASATKER`, `STAFF`, `KASUB`, dan `KABID`.

### 5.1 Diagram Mesin Status (State Machine) `AsesmenRisiko`

```mermaid
stateDiagram-v2
    [*] --> DRAFT: STAFF / KASUB buat asesmen atau revisi baru
    DRAFT --> DIAJUKAN: STAFF submit (minimal 1 risiko + penilaian INHEREN)
    DRAFT --> DIREVIU: KASUB buat & submit sendiri (skip tahap KASUB)
    DRAFT --> DIREVIU: KASUB review post-mitigasi (INHEREN + RESIDUAL + RencanaPenanganan lengkap)
    DRAFT --> DIKEMBALIKAN: KASUB usul keputusan MODIFIKASI dgn kembalikan_ke_staff

    DIAJUKAN --> DIREVIU: KASUB review DISETUJUI
    DIAJUKAN --> DIKEMBALIKAN: KASUB review DIKEMBALIKAN / DIPENOLAKAN atau usul MODIFIKASI

    DIKEMBALIKAN --> DIAJUKAN: STAFF perbaiki & submit ulang
    DIKEMBALIKAN --> DIREVIU: KASUB review post-mitigasi atau KASUB submit ulang (jika pembuat = KASUB)

    DIREVIU --> DIREVIU: KABID review DISETUJUI (menunggu KASATKER)
    DIREVIU --> DIKEMBALIKAN: KABID atau KASATKER review DIKEMBALIKAN / DIPENOLAKAN
    DIREVIU --> DISAHKAN: KASATKER review DISETUJUI (dibekukan_pada = now)

    DISAHKAN --> [*]: Terkunci permanen (hanya bisa dibuat versi baru via /revisi -> DRAFT v+1)
```

### 5.2 Tahapan Operasional Lengkap

```mermaid
flowchart TD
    T1["1. Periode & Seri\nKASATKER aktifkan PeriodePenilaian (DRAFT -> AKTIF)\nSTAFF/KASUB buat SeriAsesmen"] --> T2["2. Inisiasi Asesmen (DRAFT)\nPilih Periode AKTIF + VersiMetodeRisiko DIBEKUKAN\nIsi Tujuan & Ruang Lingkup"]
    T2 --> T3["3. Identifikasi Risiko & SoA\nTambah Risiko + Snapshot RisikoAset\nAncaman, Kerentanan, Pemilik Risiko\nUpload Bukti Kondisi Aset & Petakan Kontrol Eksisting (SoA)"]
    T3 --> T4["4. Penilaian Risiko INHEREN\nPilih Kemungkinan (1-5) & Dampak (1-5)\nSkor & Tingkat Risiko otomatis dari MatriksRisiko"]
    T4 --> T5{"Siapa Pembuat?"}

    T5 -- "STAFF" --> S1["Submit -> Status DIAJUKAN"]
    S1 --> S2{"Review KASUB / Usulan"}
    S2 -- "DIKEMBALIKAN / Usul MODIFIKASI" --> M1["Status DIKEMBALIKAN ke STAFF"]
    M1 --> M2["5. Mitigasi Risiko\nSTAFF buat RencanaPenanganan (HINDARI/MITIGASI/ALIH_BAGI/TERIMA) + PIC\nSTAFF catat ProgresPenanganan + Bukti hingga SELESAI"]
    M2 --> M3["6. Penilaian Risiko RESIDUAL\nHitung ulang skor risiko pasca-mitigasi"]
    M3 --> S3["KASUB review (antrean normal atau post-mitigasi)"]
    S2 -- "DISETUJUI langsung" --> K1["Status DIREVIU"]
    S3 -- "DISETUJUI" --> K1

    T5 -- "KASUB (Pengajuan Kasubid)" --> K1

    K1 --> K2["Review KABID -> DISETUJUI (tetap DIREVIU)"]
    K2 --> K3["Review KASATKER -> DISETUJUI (Status DISAHKAN)"]
    K3 --> K4["KeputusanRisiko Final (TERIMA/MODIFIKASI) & Ekspor PDF / XLSX"]
```

### 5.3 Aturan Penting per Tahapan
1. **Periode Penilaian ([PeriodePenilaianController.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Http/Controllers/PeriodePenilaianController.php))**:
   - Siklus status ketat satu arah: `DRAFT` → `AKTIF` → `SELESAI` → `DITUTUP`. Hanya `KASATKER` yang boleh membuat/mengubah periode; pengeditan diblokir (`409`) jika sudah `SELESAI`/`DITUTUP`.
2. **Identifikasi Risiko & Bukti ([RiskIdentificationService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/RiskIdentificationService.php), [BuktiKondisiAsetService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/BuktiKondisiAsetService.php))**:
   - Hanya dapat dilakukan saat asesmen berstatus `DRAFT` atau `DIKEMBALIKAN` oleh `STAFF` atau `KASUB` pembuat asesmen.
   - Aset wajib dimiliki oleh `SUBBIDANG` unit aktif pengguna; sistem merekam *snapshot* kode, nama, kategori, klasifikasi, unit, lokasi, dan kondisi aset ke `risiko_aset`.
   - Kontrol keamanan dari unit sendiri atau `BIDANG` induknya dapat dipetakan ke risiko (`POST /risiko/{risiko}/kontrol`) sebagai *snapshot* `risiko_kontrol`, yang bersama `sop_kontrol` membentuk data **Statement of Applicability (`GET /risiko/{risiko}/soa`)**.
3. **Penilaian Risiko ([PenilaianRisikoService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/PenilaianRisikoService.php))**:
   - Setiap risiko maksimal memiliki 1 penilaian `INHEREN` dan 1 penilaian `RESIDUAL`. Nilai diambil dari `MatriksRisiko` milik `VersiMetodeRisiko` yang terikat pada asesmen.
   - Di frontend ([RisikoPenilaianPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/asesmen/RisikoPenilaianPage.tsx)), jika hasil `INHEREN` merekomendasikan mitigasi (`MODIFIKASI`, `TRANSFER`, `HINDARI`, `PERLU_MITIGASI`), `STAFF` diwajibkan membuat `RencanaPenanganan` sebelum mengisi nilai `RESIDUAL`.
4. **Evaluasi & Keputusan Risiko ([DecisionWorkflowService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/DecisionWorkflowService.php))**:
   - Nilai keputusan: `TERIMA` atau `MODIFIKASI`.
   - **Mode Usulan (`usulkan = true`)**: Bisa diisi oleh `STAFF`/`KASUB`/`KABID`/`KASATKER` cukup dengan nilai `INHEREN`. Khusus `KASUB` (yang bukan pembuat asesmen), jika ia mengusulkan `MODIFIKASI` saat `RESIDUAL` belum ada (atau menyetel `kembalikan_ke_staff = true`), status asesmen otomatis dikembalikan menjadi `DIKEMBALIKAN` disertai catatan review `KASUB`.
   - **Mode Keputusan Final (`usulkan = false`)**: Hanya `KASUB`, `KABID`, atau `KASATKER` (bukan pembuat asesmen), wajib sudah memiliki nilai `INHEREN` **dan** `RESIDUAL`, dan hanya 1 keputusan final per risiko (`KeputusanRisiko`).
5. **Tinjauan Berjenjang & Antrean Review ([AssessmentWorkflowService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/AssessmentWorkflowService.php), [AsesmenReviewQueueService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/AsesmenReviewQueueService.php))**:
   - **Anti Self-Review**: Pembuat asesmen (`dibuat_oleh`) dilarang meninjau asesmennya sendiri pada semua jenjang.
   - **Jalur Standar Staff**: `STAFF` (`submit` → `DIAJUKAN`) → `KASUB` (`DIREVIU`) → `KABID` (`DIREVIU`) → `KASATKER` (`DISAHKAN`).
   - **Jalur Khusus Post-Mitigasi Kasub**: Asesmen `STAFF` yang berstatus `DRAFT`/`DIKEMBALIKAN` otomatis masuk ke antrean `KASUB` jika seluruh risiko sudah memiliki `INHEREN` + `RESIDUAL` dan terdapat `RencanaPenanganan` (serta nilai `RESIDUAL` lebih baru dari review `KASUB` sebelumnya).
   - **Jalur Khusus Pengajuan Kasubid**: Jika `KASUB` membuat dan men-*submit* asesmen sendiri ([KasubPengajuanListPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/kasub/KasubPengajuanListPage.tsx)), status langsung menjadi `DIREVIU` dan masuk ke antrean `KABID` → `KASATKER` (melewati tahap `KASUB`).
6. **Rencana Penanganan & Progres ([RencanaPenangananService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/RencanaPenangananService.php), [ProgresPenangananService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/ProgresPenangananService.php))**:
   - Dibuat oleh `STAFF` (`HINDARI`, `MITIGASI`, `ALIH_BAGI`, `TERIMA`) dengan PIC pegawai aktif di unit asesmen. `STAFF` dan `KASUB` dapat mengganti PIC selama status masih `SEDANG_DILAKSANAKAN`.
   - Pencatatan progres oleh `STAFF` dapat melampirkan bukti dokumen (`bukti_penanganan`). Bila progres dikirim dengan status `SELESAI`, status `RencanaPenanganan` otomatis berubah menjadi `SELESAI` dan terkunci.
7. **Revisi Versi & Ekspor ([AsesmenRisikoController.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Http/Controllers/AsesmenRisikoController.php), [AsesmenExportController.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Http/Controllers/AsesmenExportController.php))**:
   - Asesmen berstatus `DISAHKAN` dapat direvisi satu rantai linier (`POST /asesmen/{id}/revisi`) menjadi `DRAFT` dengan `nomor_versi + 1`.
   - Setiap pihak yang berhak melihat asesmen dapat mengekspor laporan **PDF** (A4 lanskap: identifikasi/analisis/kontrol, rencana penanganan, riwayat review) dan **XLSX** (3 *sheet*: `Penilaian Risiko`, `SOA & Kontrol`, `Riwayat Review`).

---

## 6. Pemantauan, Notifikasi, Log Audit Immutable, & Sinkronisasi

### 6.1 Dashboard & Heatmap ([DashboardService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/DashboardService.php))
- **`GET /api/v1/dashboard/summary`**: Mengembalikan ringkasan aset aktif per klasifikasi informasi, jumlah asesmen per status (`DRAFT`, `DIAJUKAN`, `DIREVIU`, `DIKEMBALIKAN`, `DISAHKAN`), sebaran tingkat risiko inheren & residual, statistik mitigasi (berjalan, selesai, *overdue*, persentase selesai), serta `antrean_tindakan` spesifik peran (`pengajuan_akun_menunggu`, `pengajuan_pemindahan_menunggu`, `asesmen_menunggu_review`).
- **`GET /api/v1/dashboard/heatmap`**: Menghitung sebaran jumlah risiko pada sel matriks 5×5 untuk `VersiMetodeRisiko` tertentu (atau versi beku terbaru) berdasarkan jenis penilaian (`RESIDUAL` atau `INHEREN`).
- Pada frontend ([ExecutiveDashboardPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/dashboard/ExecutiveDashboardPage.tsx)), `SUPER_ADMIN` dan `KASATKER` menampilkan diagram aktivitas 7 hari pada panel utama tab eksekutif, sedangkan `ADMIN_SATKER`, `KABID`, `KASUB`, dan `STAFF` ([StaffBerandaPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/staff/StaffBerandaPage.tsx)) menampilkan heatmap matriks risiko.

### 6.2 Notifikasi Terpadu ([NotifikasiController.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Http/Controllers/NotifikasiController.php))
- **Agregasi Dinamis (`GET /api/v1/notifikasi`)**: Sistem tidak menyimpan tabel notifikasi terpisah, melainkan mengagregasi kondisi transaksi aktif secara langsung:
  - `KASUB` / `KABID` / `KASATKER`: Antrean review asesmen (`TINGGI`) + mitigasi unit *overdue* (`TINGGI`).
  - `ADMIN_SATKER` / `SUPER_ADMIN`: Pengajuan akun menunggu (`TINGGI`) + pengajuan mutasi masuk (`SEDANG`, khusus `ADMIN_SATKER`) + mitigasi *overdue* (`ADMIN_SATKER`).
  - `STAFF`: Asesmen dikembalikan / ada usulan keputusan baru (`TINGGI`), mitigasi *overdue* (`TINGGI`), mitigasi mendekati tenggat H-3 (`SEDANG`), mitigasi berjalan (`SEDANG`), dan asesmen disahkan 7 hari terakhir (`RENDAH`).
- Frontend ([NotificationBell.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/components/shared/NotificationBell.tsx)) melakukan *polling* setiap 15 detik (`LIVE_POLL_FAST`), memunculkan toast untuk item baru, dan menyimpan status "sudah dibaca" per `userId` pada `localStorage`.

### 6.3 Log Audit Immutable ([LogAudit.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Models/LogAudit.php), [AuditService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/AuditService.php))
- Setiap mutasi data dan ekspor laporan mencatat baris baru ke `log_audit` lengkap dengan *snapshot* pelaku (`pelaku_nama`, `pelaku_username`), `aksi`, `entitas`, `data_lama`, `data_baru`, `ip_address`, dan `waktu`.
- **Immutability**: Model `LogAudit` memblokir operasi `updating` dan `deleting` secara mutlak dengan `LogicException`.
- **Koreksi Audit (`POST /api/v1/log-audit/{logAudit}/koreksi`)**: Hanya dapat diakses oleh `SUPER_ADMIN` ([LogAuditPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/audit/LogAuditPage.tsx)). Koreksi tidak mengubah baris lama, melainkan membuat baris baru dengan `aksi = 'KOREKSI_AUDIT'` dan `koreksi_dari_id` menunjuk ke log asli (koreksi berantai atas baris koreksi ditolak).

### 6.4 Sinkronisasi Realtime Antar-Tab ([realtime.ts](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/lib/realtime.ts))
- Aplikasi tidak menggunakan WebSocket/FCM; pembaruan langsung dicapai melalui kombinasi *polling* TanStack Query (`15 detik` / `60 detik`) dan `BroadcastChannel('simris-sync')` untuk menginvalidasi cache kueri secara instan di seluruh tab browser yang terbuka setelah terjadi mutasi.

---

## 7. Catatan Temuan Teknis (Inkonsistensi Kode yang Teridentifikasi)

Selama penelusuran alur kerja, ditemukan beberapa ketidakcocokan kecil antara Backend, Frontend, dan Template Ekspor yang perlu diperhatikan tim pengembang:

1. **Kontrak Payload Dashboard ([DashboardService.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Services/DashboardService.php) vs [simris.ts](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/types/simris.ts))**:
   - Backend `/dashboard/heatmap` mengembalikan array sel pada kunci `grid` dan info metode pada `versi_metode`, sedangkan Frontend membaca `heatmapData?.matriks` dan tipe `HeatmapData` mendefinisikan `matriks` / `metode_versi`.
   - Backend `/dashboard/summary` mengembalikan `ringkasan_aset.total_aktif`, sedangkan [ExecutiveDashboardPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/dashboard/ExecutiveDashboardPage.tsx) baris 428 membaca `summaryData?.ringkasan_aset?.total`.
2. **Opsi Jenis Unit Organisasi ([UnitOrganisasiController.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/app/Http/Controllers/UnitOrganisasiController.php) vs [UnitOrganisasiPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/organisasi/UnitOrganisasiPage.tsx))**:
   - Frontend menampilkan pilihan jenis `BAGIAN` dan `SUBBAGIAN`, namun validasi backend hanya mengizinkan `SATKER`, `BIDANG`, dan `SUBBIDANG`.
3. **Nama Kolom pada Template Ekspor PDF ([asesmen_penilaian_pdf.blade.php](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Backend/resources/views/exports/asesmen_penilaian_pdf.blade.php))**:
   - Baris 310 merujuk `$rtp->deskripsi_tindakan` (kolom model `RencanaPenanganan` adalah `uraian`) dan baris 350 merujuk `$rev->ditelaah_pada` (kolom model `ReviewAsesmen` adalah `waktu`).
4. **Deteksi Badge Koreksi Audit ([LogAuditPage.tsx](file:///d:/SIMRIS/SIMRIS-V3/SIMRIS-Frontend/src/pages/audit/LogAuditPage.tsx))**:
   - Backend mencatat `aksi = 'KOREKSI_AUDIT'`, sedangkan UI di baris 312 memeriksa `l.aksi === 'KOREKSI'` untuk menampilkan badge amber (meski penanda `isKoreksi` sudah memeriksa `koreksi_dari_id`). Selain itu, teks modal menyebut tautan kriptografis, padahal implementasi backend menggunakan relasi *foreign key* `koreksi_dari_id`.
