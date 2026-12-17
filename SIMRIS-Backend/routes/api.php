<?php

use App\Http\Controllers\AsesmenExportController;
use App\Http\Controllers\AsesmenRisikoController;
use App\Http\Controllers\AsetController;
use App\Http\Controllers\AssessmentWorkflowController;
use App\Http\Controllers\AuthController;
use App\Http\Controllers\ControlMappingController;
use App\Http\Controllers\DashboardController;
use App\Http\Controllers\DecisionWorkflowController;
use App\Http\Controllers\DokumenController;
use App\Http\Controllers\KategoriAsetController;
use App\Http\Controllers\KlasifikasiInformasiController;
use App\Http\Controllers\KontrolKeamananController;
use App\Http\Controllers\LogAuditController;
use App\Http\Controllers\MasterRiskController;
use App\Http\Controllers\MetodeRisikoController;
use App\Http\Controllers\NotifikasiController;
use App\Http\Controllers\PegawaiController;
use App\Http\Controllers\PenempatanPegawaiController;
use App\Http\Controllers\PengajuanAkunController;
use App\Http\Controllers\PengajuanPemindahanController;
use App\Http\Controllers\PenilaianRisikoController;
use App\Http\Controllers\PenugasanAsetController;
use App\Http\Controllers\PeriodePenilaianController;
use App\Http\Controllers\ProfileController;
use App\Http\Controllers\ProgresPenangananController;
use App\Http\Controllers\RencanaPenangananController;
use App\Http\Controllers\ReportPenilaianController;
use App\Http\Controllers\RiskIdentificationController;
use App\Http\Controllers\RoleAssignmentController;
use App\Http\Controllers\SeriAsesmenController;
use App\Http\Controllers\SopController;
use App\Http\Controllers\SumberAsetController;
use App\Http\Controllers\UnitOrganisasiController;
use App\Http\Controllers\UserAdministrationController;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->group(function () {
    Route::get('/auth/check-nip', [AuthController::class, 'checkNip'])
        ->middleware('throttle:20,1');
    Route::post('/auth/prepare-email-verification', [AuthController::class, 'prepareEmailVerification'])
        ->middleware('throttle:10,1');
    Route::post('/auth/register', [AuthController::class, 'register'])
        ->middleware('throttle:10,1');
    Route::post('/auth/firebase', [AuthController::class, 'firebaseLogin'])
        ->middleware('throttle:15,1');
    Route::post('/auth/dev-login', [AuthController::class, 'devLogin'])
        ->middleware('throttle:60,1');

    Route::middleware([
        'auth:sanctum',
        'simris.active',
    ])->group(function () {
        Route::get('/auth/me', [AuthController::class, 'me']);
        Route::post('/auth/logout', [AuthController::class, 'logout']);
        Route::put('/auth/profile', [ProfileController::class, 'update']);
        Route::post('/auth/profile/avatar', [ProfileController::class, 'uploadAvatar']);
        Route::delete('/auth/profile/avatar', [ProfileController::class, 'deleteAvatar']);
    });
});

Route::prefix('v1')
    ->middleware([
        'auth:sanctum',
        'simris.active',
    ])
    ->group(function () {

        // Asesmen Antrean Review
        Route::get(
            '/asesmen/antrean-review',
            [AssessmentWorkflowController::class, 'reviewQueue']
        );

        // Dashboard Ringkasan & Heatmap
        Route::get(
            '/dashboard/summary',
            [DashboardController::class, 'summary']
        );

        Route::get(
            '/dashboard/heatmap',
            [DashboardController::class, 'heatmap']
        );

        // Unit Organisasi
        Route::get(
            '/unit-organisasi',
            [UnitOrganisasiController::class, 'index']
        );

        Route::post(
            '/unit-organisasi',
            [UnitOrganisasiController::class, 'store']
        );

        Route::get(
            '/unit-organisasi/{unit}',
            [UnitOrganisasiController::class, 'show']
        );

        Route::put(
            '/unit-organisasi/{unit}',
            [UnitOrganisasiController::class, 'update']
        );

        Route::patch(
            '/unit-organisasi/{unit}/nonaktifkan',
            [UnitOrganisasiController::class, 'deactivate']
        );

        Route::patch(
            '/unit-organisasi/{unit}/aktifkan-kembali',
            [UnitOrganisasiController::class, 'reactivate']
        );

        // Data Pegawai
        Route::get(
            '/pegawai',
            [PegawaiController::class, 'index']
        );

        Route::get(
            '/pegawai/{pegawai}',
            [PegawaiController::class, 'show']
        );

        Route::post(
            '/pegawai',
            [PegawaiController::class, 'store']
        );

        Route::put(
            '/pegawai/{pegawai}',
            [PegawaiController::class, 'update']
        );

        Route::patch(
            '/pegawai/{pegawai}/nonaktifkan',
            [PegawaiController::class, 'deactivate']
        );

        // Transfer dan Riwayat Penempatan Pegawai
        Route::patch(
            '/pegawai/{pegawai}/transfer',
            [PenempatanPegawaiController::class, 'transfer']
        );

        Route::delete(
            '/pegawai/{pegawai}/transfer',
            [PenempatanPegawaiController::class, 'cancelTransfer']
        );

        Route::get(
            '/pegawai/{pegawai}/riwayat-penempatan',
            [PenempatanPegawaiController::class, 'history']
        );

        Route::get(
            '/pengajuan-pemindahan',
            [PengajuanPemindahanController::class, 'index']
        );

        Route::get(
            '/pengajuan-pemindahan/unit-options',
            [PengajuanPemindahanController::class, 'unitOptions']
        );

        Route::get(
            '/administrasi/pengajuan-pemindahan',
            [PengajuanPemindahanController::class, 'adminIndex']
        );

        Route::get(
            '/administrasi/pengajuan-pemindahan/{pengajuan}',
            [PengajuanPemindahanController::class, 'adminShow']
        );

        Route::get(
            '/administrasi/pengajuan-pemindahan/{pengajuan}/dokumen',
            [PengajuanPemindahanController::class, 'adminDocument']
        );

        Route::post(
            '/administrasi/pengajuan-pemindahan/{pengajuan}/setujui',
            [PengajuanPemindahanController::class, 'approve']
        );

        Route::post(
            '/administrasi/pengajuan-pemindahan/{pengajuan}/tolak',
            [PengajuanPemindahanController::class, 'reject']
        );

        Route::post(
            '/pengajuan-pemindahan',
            [PengajuanPemindahanController::class, 'store']
        );

        Route::get(
            '/pengajuan-pemindahan/{pengajuan}',
            [PengajuanPemindahanController::class, 'show']
        );

        Route::post(
            '/pengajuan-pemindahan/{pengajuan}/batal',
            [PengajuanPemindahanController::class, 'cancel']
        );

        Route::get(
            '/pengajuan-pemindahan/{pengajuan}/dokumen',
            [PengajuanPemindahanController::class, 'downloadDocument']
        );

        Route::post(
            '/administrasi/pengajuan-akun/{pengajuan}/setujui',
            [PengajuanAkunController::class, 'approve']
        );

        Route::post(
            '/administrasi/pengajuan-akun/{pengajuan}/tolak',
            [PengajuanAkunController::class, 'reject']
        );

        // Role dan Penunjukan Admin
        Route::get(
            '/roles',
            [RoleAssignmentController::class, 'roles']
        );

        // Pengajuan Akun
        Route::get(
            '/administrasi/pengajuan-akun',
            [PengajuanAkunController::class, 'index']
        );

        Route::get(
            '/administrasi/pengajuan-akun/{pengajuan}',
            [PengajuanAkunController::class, 'show']
        );

        Route::get(
            '/administrasi/pengguna/{user}/role',
            [RoleAssignmentController::class, 'history']
        );

        Route::get(
            '/risiko/{risiko}/penilaian',
            [PenilaianRisikoController::class, 'index']
        );

        Route::post(
            '/risiko/{risiko}/penilaian',
            [PenilaianRisikoController::class, 'store']
        );

        Route::get(
            '/risiko/{risiko}/evaluasi',
            [DecisionWorkflowController::class, 'evaluation']
        );

        Route::post(
            '/risiko/{risiko}/keputusan',
            [DecisionWorkflowController::class, 'store']
        );

        Route::post(
            '/asesmen/{asesmen}/risiko',
            [RiskIdentificationController::class, 'store']
        );

        Route::post(
            '/asesmen/{asesmen}/submit',
            [AssessmentWorkflowController::class, 'submit']
        );

        Route::post(
            '/asesmen/{asesmen}/review',
            [AssessmentWorkflowController::class, 'review']
        );

        Route::post(
            '/asesmen/{asesmen}/rencana-penanganan',
            [RencanaPenangananController::class, 'store']
        );

        Route::patch(
            '/rencana-penanganan/{rencana}/kategori',
            [RencanaPenangananController::class, 'updateCategory']
        );

        Route::patch(
            '/rencana-penanganan/{rencana}/pic',
            [RencanaPenangananController::class, 'updatePic']
        );

        Route::post(
            '/rencana-penanganan/{rencana}/progres',
            [ProgresPenangananController::class, 'store']
        );

        Route::post(
            '/risiko/{risiko}/kontrol',
            [ControlMappingController::class, 'mapRiskControl']
        );

        Route::get(
            '/risiko/{risiko}/soa',
            [ControlMappingController::class, 'soa']
        );

        Route::post(
            '/sop-versi/{versi}/kontrol',
            [ControlMappingController::class, 'mapSopControl']
        );

        Route::post(
            '/risiko/{risiko}/bukti-kondisi-aset',
            [RiskIdentificationController::class, 'storeEvidence']
        );

        Route::put(
            '/administrasi/pengguna/{user}/role',
            [RoleAssignmentController::class, 'assign']
        );

        // Master Data Aset

        // Sumber Aset
        Route::get('/sumber-aset', [SumberAsetController::class, 'index']);
        Route::post('/sumber-aset', [SumberAsetController::class, 'store']);
        Route::get('/sumber-aset/{sumberAset}', [SumberAsetController::class, 'show']);
        Route::put('/sumber-aset/{sumberAset}', [SumberAsetController::class, 'update']);
        Route::delete('/sumber-aset/{sumberAset}', [SumberAsetController::class, 'destroy']);

        // Kategori Aset
        Route::get('/kategori-aset', [KategoriAsetController::class, 'index']);
        Route::post('/kategori-aset', [KategoriAsetController::class, 'store']);
        Route::get('/kategori-aset/{kategoriAset}', [KategoriAsetController::class, 'show']);
        Route::put('/kategori-aset/{kategoriAset}', [KategoriAsetController::class, 'update']);
        Route::delete('/kategori-aset/{kategoriAset}', [KategoriAsetController::class, 'destroy']);

        // Klasifikasi Informasi
        Route::get('/klasifikasi-informasi', [KlasifikasiInformasiController::class, 'index']);
        Route::post('/klasifikasi-informasi', [KlasifikasiInformasiController::class, 'store']);
        Route::get('/klasifikasi-informasi/{klasifikasiInformasi}', [KlasifikasiInformasiController::class, 'show']);
        Route::put('/klasifikasi-informasi/{klasifikasiInformasi}', [KlasifikasiInformasiController::class, 'update']);
        Route::delete('/klasifikasi-informasi/{klasifikasiInformasi}', [KlasifikasiInformasiController::class, 'destroy']);

        // Inventaris Aset
        Route::get('/aset', [AsetController::class, 'index']);
        Route::post('/aset', [AsetController::class, 'store']);
        Route::post('/aset/sync-inventaris', [AsetController::class, 'syncInventaris']);
        Route::get('/aset/{aset}', [AsetController::class, 'show']);
        Route::put('/aset/{aset}', [AsetController::class, 'update']);
        Route::delete('/aset/{aset}', [AsetController::class, 'destroy']);

        // Penugasan Aset
        Route::get(
            '/aset/{aset}/penugasan',
            [PenugasanAsetController::class, 'index']
        );

        Route::post(
            '/aset/{aset}/penugasan',
            [PenugasanAsetController::class, 'store']
        );

        Route::patch(
            '/penugasan-aset/{penugasan}/akhiri',
            [PenugasanAsetController::class, 'end']
        );

        // Dokumen
        Route::get('/dokumen', [DokumenController::class, 'index']);
        Route::post('/dokumen', [DokumenController::class, 'store']);
        Route::get('/dokumen/{dokumen}', [DokumenController::class, 'show']);
        Route::put('/dokumen/{dokumen}', [DokumenController::class, 'update']);
        Route::patch('/dokumen/{dokumen}/pemeriksaan', [DokumenController::class, 'examine']);
        Route::delete('/dokumen/{dokumen}', [DokumenController::class, 'destroy']);
        Route::get('/dokumen/{dokumen}/preview', [
            DokumenController::class,
            'preview',
        ]);
        Route::get('/dokumen/{dokumen}/download', [
            DokumenController::class,
            'download',
        ]);

        // Master Metode Risiko
        Route::get(
            '/metode-risiko',
            [MetodeRisikoController::class, 'index']
        );

        Route::get(
            '/metode-risiko/{versi}',
            [MetodeRisikoController::class, 'show']
        );

        Route::post(
            '/metode-risiko',
            [MetodeRisikoController::class, 'store']
        );

        Route::put(
            '/metode-risiko/{versi}/konfigurasi',
            [MetodeRisikoController::class, 'configure']
        );

        Route::post(
            '/metode-risiko/{versi}/bekukan',
            [MetodeRisikoController::class, 'freeze']
        );

        // Administrasi Pengguna
        Route::get(
            '/administrasi/pengguna',
            [UserAdministrationController::class, 'index']
        );

        Route::get(
            '/administrasi/pengguna/{user}',
            [UserAdministrationController::class, 'show']
        );

        Route::patch(
            '/administrasi/pengguna/{user}/nonaktifkan',
            [UserAdministrationController::class, 'deactivate']
        );

        Route::patch(
            '/administrasi/pengguna/{user}/aktifkan-kembali',
            [UserAdministrationController::class, 'reactivate']
        );

        // Log Audit
        Route::get(
            '/log-audit',
            [LogAuditController::class, 'index']
        );

        Route::get(
            '/log-audit/{logAudit}',
            [LogAuditController::class, 'show']
        );

        Route::post(
            '/log-audit/{logAudit}/koreksi',
            [LogAuditController::class, 'correct']
        );

        // --- FASE 3B: Siklus Periode Penilaian, Seri Asesmen, & Asesmen Risiko ---
        Route::get('/periode-penilaian', [PeriodePenilaianController::class, 'index']);
        Route::post('/periode-penilaian', [PeriodePenilaianController::class, 'store']);
        Route::get('/periode-penilaian/{periode}', [PeriodePenilaianController::class, 'show']);
        Route::put('/periode-penilaian/{periode}', [PeriodePenilaianController::class, 'update']);
        Route::patch('/periode-penilaian/{periode}/status', [PeriodePenilaianController::class, 'updateStatus']);

        Route::get('/seri-asesmen', [SeriAsesmenController::class, 'index']);
        Route::post('/seri-asesmen', [SeriAsesmenController::class, 'store']);

        Route::get('/asesmen', [AsesmenRisikoController::class, 'index']);
        Route::post('/asesmen', [AsesmenRisikoController::class, 'store']);
        Route::get('/asesmen/{asesmen}', [AsesmenRisikoController::class, 'show']);
        Route::put('/asesmen/{asesmen}', [AsesmenRisikoController::class, 'update']);
        Route::post('/asesmen/{asesmen}/revisi', [AsesmenRisikoController::class, 'revise']);
        Route::get('/asesmen/{asesmen}/export/pdf', [AsesmenExportController::class, 'exportPdf']);
        Route::get('/asesmen/{asesmen}/export/xlsx', [AsesmenExportController::class, 'exportXlsx']);

        // Report Penilaian Terpadu (Read-Only lintas Satker + Export Excel)
        Route::get('/report/penilaian', [ReportPenilaianController::class, 'index']);
        Route::get('/report/penilaian/export/xlsx', [ReportPenilaianController::class, 'exportXlsx']);

        // Notifikasi Terpadu Seluruh Role
        Route::get('/notifikasi', [NotifikasiController::class, 'index']);

        // --- FASE 3B: Endpoint Read/List Data Transaksional ---
        Route::get('/asesmen/{asesmen}/risiko', [RiskIdentificationController::class, 'index']);
        Route::get('/risiko/{risiko}', [RiskIdentificationController::class, 'show']);
        Route::get('/asesmen/{asesmen}/rencana-penanganan', [RencanaPenangananController::class, 'index']);
        Route::get('/rencana-penanganan/{rencana}', [RencanaPenangananController::class, 'show']);

        // --- FASE 3B: Master Risiko (Sumber Ancaman, Jenis Ancaman, Ancaman, Jenis Kerentanan, Kerentanan, Standar Kontrol) ---
        Route::get('/sumber-ancaman', [MasterRiskController::class, 'sumberAncaman']);
        Route::post('/sumber-ancaman', [MasterRiskController::class, 'sumberAncamanStore']);
        Route::put('/sumber-ancaman/{sumberAncaman}', [MasterRiskController::class, 'sumberAncamanUpdate']);
        Route::delete('/sumber-ancaman/{sumberAncaman}', [MasterRiskController::class, 'sumberAncamanDestroy']);

        Route::get('/jenis-ancaman', [MasterRiskController::class, 'jenisAncamanIndex']);
        Route::post('/jenis-ancaman', [MasterRiskController::class, 'jenisAncamanStore']);
        Route::get('/jenis-ancaman/{jenisAncaman}', [MasterRiskController::class, 'showJenisAncaman']);
        Route::put('/jenis-ancaman/{jenisAncaman}', [MasterRiskController::class, 'jenisAncamanUpdate']);

        Route::get('/ancaman', [MasterRiskController::class, 'ancamanIndex']);
        Route::post('/ancaman', [MasterRiskController::class, 'ancamanStore']);
        Route::post('/ancaman/batch', [MasterRiskController::class, 'ancamanBatch']);
        Route::get('/ancaman/{ancaman}', [MasterRiskController::class, 'showAncaman']);
        Route::put('/ancaman/{ancaman}', [MasterRiskController::class, 'ancamanUpdate']);

        Route::get('/jenis-kerentanan', [MasterRiskController::class, 'jenisKerentananIndex']);
        Route::post('/jenis-kerentanan', [MasterRiskController::class, 'jenisKerentananStore']);
        Route::get('/jenis-kerentanan/{jenisKerentanan}', [MasterRiskController::class, 'showJenisKerentanan']);
        Route::put('/jenis-kerentanan/{jenisKerentanan}', [MasterRiskController::class, 'jenisKerentananUpdate']);

        Route::get('/kerentanan', [MasterRiskController::class, 'kerentananIndex']);
        Route::post('/kerentanan', [MasterRiskController::class, 'kerentananStore']);
        Route::post('/kerentanan/batch', [MasterRiskController::class, 'kerentananBatch']);
        Route::get('/kerentanan/{kerentanan}', [MasterRiskController::class, 'showKerentanan']);
        Route::put('/kerentanan/{kerentanan}', [MasterRiskController::class, 'kerentananUpdate']);

        Route::get('/standar-kontrol', [MasterRiskController::class, 'standarKontrolIndex']);
        Route::post('/standar-kontrol', [MasterRiskController::class, 'standarKontrolStore']);
        Route::get('/standar-kontrol/{standarKontrol}', [MasterRiskController::class, 'showStandarKontrol']);
        Route::put('/standar-kontrol/{standarKontrol}', [MasterRiskController::class, 'standarKontrolUpdate']);
        Route::get('/standar-kontrol/{standarKontrol}/preview', [MasterRiskController::class, 'standarKontrolPreview']);
        Route::get('/standar-kontrol/{standarKontrol}/download', [MasterRiskController::class, 'standarKontrolDownload']);

        // --- FASE 3B: Master Kontrol Keamanan & SOP (Unit Operasional) ---
        Route::get('/kontrol-keamanan', [KontrolKeamananController::class, 'index']);
        Route::post('/kontrol-keamanan', [KontrolKeamananController::class, 'store']);
        Route::get('/kontrol-keamanan/{kontrolKeamanan}', [KontrolKeamananController::class, 'show']);
        Route::put('/kontrol-keamanan/{kontrolKeamanan}', [KontrolKeamananController::class, 'update']);

        Route::get('/sop', [SopController::class, 'index']);
        Route::post('/sop', [SopController::class, 'store']);
        Route::get('/sop/{sop}', [SopController::class, 'show']);
        Route::put('/sop/{sop}', [SopController::class, 'update']);
        Route::delete('/sop/{sop}', [SopController::class, 'destroy']);

        Route::get('/sop-versi', [SopController::class, 'versiIndex']);
        Route::post('/sop-versi', [SopController::class, 'versiStore']);
        Route::patch('/sop-versi/{versi}/status', [SopController::class, 'versiUpdateStatus']);
        Route::delete('/sop-versi/{versi}', [SopController::class, 'versiDestroy']);
    });
