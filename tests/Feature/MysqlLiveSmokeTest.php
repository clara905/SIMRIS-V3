<?php

namespace Tests\Feature;

use App\Models\Aset;
use App\Models\Pegawai;
use App\Models\RencanaPenanganan;
use App\Models\Risiko;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class MysqlLiveSmokeTest extends TestCase
{
    // Tanpa RefreshDatabase agar data magang tidak terhapus!
    // Seluruh mutasi dibungkus transaksi atau dibersihkan secara manual.

    public function test_mysql_live_e2e_full_verification(): void
    {
        // Pastikan kita running di database magang (MySQL)
        $conn = DB::connection();
        if ($conn->getDriverName() !== 'mysql') {
            $this->markTestSkipped('Pengujian live HTTP end-to-end ini hanya dijalankan pada database MySQL magang.');
        }

        $currentDb = $conn->selectOne('SELECT DATABASE() as db')?->db;
        if ($currentDb !== 'magang') {
            $this->markTestSkipped("Pengujian live HTTP end-to-end dilewati karena database aktif adalah '{$currentDb}', bukan 'magang'.");
        }

        $results = [];

        $call = function (string $method, string $uri, ?string $token = null, array $data = []) {
            $this->app['auth']->forgetGuards();
            $headers = ['Accept' => 'application/json'];
            if ($token !== null) {
                $headers['Authorization'] = 'Bearer ' . $token;
            }
            return $this->withHeaders($headers)->json($method, $uri, $data);
        };

        // 1. CORS Preflight
        $corsRes = $this->withHeaders([
            'Origin' => 'http://localhost:5173',
            'Access-Control-Request-Method' => 'POST',
            'Access-Control-Request-Headers' => 'Authorization, Content-Type',
        ])->options('/api/v1/auth/dev-login');
        
        $results['CORS Preflight localhost:5173'] = $corsRes->getStatusCode() === 204 || $corsRes->getStatusCode() === 200;

        // 2. Auth Dev-Login Seluruh Role Demo
        $rolesDemo = [
            'db8-super_admin' => 'SUPER_ADMIN',
            'db8-admin_satker' => 'ADMIN_SATKER',
            'db8-kasatker' => 'KASATKER',
            'db8-kabid' => 'KABID',
            'db8-kasub' => 'KASUB',
            'db8-staff-a' => 'STAFF',
            'db8-staff-b' => 'STAFF',
        ];

        $tokens = [];
        foreach ($rolesDemo as $username => $expectedRole) {
            $loginRes = $call('POST', '/api/v1/auth/dev-login', null, ['username' => $username]);
            $isOk = $loginRes->status() === 200 && $loginRes->json('data.active_role') === $expectedRole;
            $results["Auth Dev-Login [{$username} -> {$expectedRole}]"] = $isOk;
            if ($isOk) {
                $tokens[$username] = $loginRes->json('data.token');
            }
        }

        // Test GET /auth/me & Logout token sementara
        $tempLogin = $call('POST', '/api/v1/auth/dev-login', null, ['username' => 'db8-super_admin']);
        $tempToken = $tempLogin->json('data.token');
        $meRes = $call('GET', '/api/v1/auth/me', $tempToken);
        $results['Auth GET /auth/me'] = $meRes->status() === 200 && $meRes->json('data.user.username') === 'db8-super_admin';
        $logoutRes = $call('POST', '/api/v1/auth/logout', $tempToken);
        $results['Auth POST /auth/logout'] = $logoutRes->status() === 200;

        // 3. Dashboard Summary, Heatmap & Antrean Review (Verifikasi ONLY_FULL_GROUP_BY MySQL)
        foreach ($tokens as $username => $token) {
            $sumRes = $call('GET', '/api/v1/dashboard/summary', $token);
            $results["Dashboard Summary [{$username}]"] = $sumRes->status() === 200 && $sumRes->json('data.ringkasan_aset') !== null;

            $heatInh = $call('GET', '/api/v1/dashboard/heatmap?jenis_penilaian=INHEREN', $token);
            $heatRes = $call('GET', '/api/v1/dashboard/heatmap?jenis_penilaian=RESIDUAL', $token);
            $results["Heatmap INHEREN [{$username}]"] = $heatInh->status() === 200 && is_array($heatInh->json('data.grid'));
            $results["Heatmap RESIDUAL [{$username}]"] = $heatRes->status() === 200 && is_array($heatRes->json('data.grid'));

            $queueRes = $call('GET', '/api/v1/asesmen/antrean-review', $token);
            if (in_array($rolesDemo[$username], ['KASUB', 'KABID', 'KASATKER'])) {
                $results["Antrean Review [{$username}]"] = $queueRes->status() === 200;
            } else {
                $results["Antrean Review 403 [{$username}]"] = $queueRes->status() === 403;
            }
        }

        // 4. Fase 3A & 3B Read Endpoints
        $superToken = $tokens['db8-super_admin'];
        $staffAToken = $tokens['db8-staff-a'];

        $results['Read /administrasi/pengguna'] = $call('GET', '/api/v1/administrasi/pengguna', $superToken)->status() === 200;
        $results['Read /unit-organisasi'] = $call('GET', '/api/v1/unit-organisasi', $superToken)->status() === 200;
        $results['Read /log-audit'] = $call('GET', '/api/v1/log-audit', $superToken)->status() === 200;
        $results['Read /periode-penilaian'] = $call('GET', '/api/v1/periode-penilaian', $superToken)->status() === 200;
        $results['Read /seri-asesmen'] = $call('GET', '/api/v1/seri-asesmen', $superToken)->status() === 200;
        $results['Read /asesmen'] = $call('GET', '/api/v1/asesmen', $superToken)->status() === 200;

        // Master dropdowns
        $masters = [
            '/sumber-ancaman', '/jenis-ancaman', '/ancaman', '/jenis-kerentanan',
            '/kerentanan', '/standar-kontrol', '/kontrol-keamanan', '/sop', '/sop-versi'
        ];
        foreach ($masters as $m) {
            $results["Read Master [{$m}]"] = $call('GET', "/api/v1{$m}", $superToken)->status() === 200;
        }

        // 5. Jalur Negatif Kritis
        // a. SUPER_ADMIN coba POST /pegawai di Satker DB-8 A (sudah ada ADMIN_SATKER) -> wajib 403
        $satkerAId = DB::table('unit_organisasi')->where('kode', 'DB8-SATKER-A')->value('id');
        $negPegawai = $call('POST', '/api/v1/pegawai', $superToken, [
            'unit_id' => $satkerAId,
            'nip' => 'NIP_ILLEGAL_SUPER_ADMIN',
            'nama' => 'Pegawai Ilegal',
            'jenis_kepegawaian' => 'PNS',
            'tanggal_mulai' => now()->toDateString(),
        ]);
        $results['Negatif: SUPER_ADMIN POST /pegawai di Satker ber-admin (403)'] = $negPegawai->status() === 403;

        // b. KASATKER / KABID / KASUB coba nonaktifkan user -> wajib 403
        $userStaffA = DB::table('users')->where('username', 'db8-staff-a')->value('id');
        $negKasatkerDeact = $call('PATCH', "/api/v1/administrasi/pengguna/{$userStaffA}/nonaktifkan", $tokens['db8-kasatker']);
        $negKabidDeact = $call('PATCH', "/api/v1/administrasi/pengguna/{$userStaffA}/nonaktifkan", $tokens['db8-kabid']);
        $negKasubDeact = $call('PATCH', "/api/v1/administrasi/pengguna/{$userStaffA}/nonaktifkan", $tokens['db8-kasub']);
        $results['Negatif: KASATKER/KABID/KASUB nonaktifkan user (403)'] = 
            $negKasatkerDeact->status() === 403 && $negKabidDeact->status() === 403 && $negKasubDeact->status() === 403;

        // c. STAFF coba akses /administrasi/pengguna -> wajib 403
        $negStaffUserList = $call('GET', '/api/v1/administrasi/pengguna', $staffAToken);
        $results['Negatif: STAFF akses /administrasi/pengguna (403)'] = $negStaffUserList->status() === 403;

        // d. Isolasi db8-staff-b mengakses data Subbidang A
        $subbidangAId = DB::table('unit_organisasi')->where('kode', 'DB8-SUBBIDANG-A')->value('id');
        $negStaffBasesmen = $call('GET', "/api/v1/asesmen?unit_id={$subbidangAId}", $tokens['db8-staff-b']);
        $results['Negatif: db8-staff-b akses unit Subbidang A (403)'] = $negStaffBasesmen->status() === 403;

        // e. Edit fisik aset external_id != null -> wajib 409
        $extAset = DB::table('aset')->whereNotNull('external_id')->first();
        if ($extAset) {
            $negEditExt = $call('PUT', "/api/v1/aset/{$extAset->idx}", $tokens['db8-kasub'], [
                'nama' => 'Ganti Nama Eksternal Ilegal',
            ]);
            $results['Negatif: Ubah field fisik aset eksternal (409)'] = $negEditExt->status() === 409;
        }

        // f. Nonaktifkan / transfer pegawai PIC aktif rencana penanganan yang belum selesai -> wajib 409 dengan 'rencana_aktif'
        $activePlan = DB::table('rencana_penanganan')->where('status', 'SEDANG_DILAKSANAKAN')->first();
        if ($activePlan) {
            $picPegawaiId = $activePlan->pic_id;
            $negPicDeact = $call('PATCH', "/api/v1/pegawai/{$picPegawaiId}/nonaktifkan", $tokens['db8-admin_satker']);
            $results['Negatif: Nonaktifkan pegawai PIC aktif (409 + rencana_aktif)'] = 
                $negPicDeact->status() === 409 && is_array($negPicDeact->json('rencana_aktif'));
        }

        // 6. Siklus Asesmen Penuh Happy Path (di-rollback di akhir agar magang tetap bersih)
        DB::beginTransaction();
        try {
            // Step 1: Kasatker buat Periode
            $pRes = $call('POST', '/api/v1/periode-penilaian', $tokens['db8-kasatker'], [
                'unit_id' => $satkerAId,
                'nama_periode' => 'Periode E2E Test 2026',
                'tanggal_mulai' => now()->toDateString(),
                'tanggal_selesai' => now()->addMonths(6)->toDateString(),
                'status' => 'DRAFT',
            ]);
            $this->assertEquals(201, $pRes->status(), 'Gagal buat periode!');
            $periodeId = $pRes->json('data.id');

            // Kasatker aktifkan periode
            $actP = $call('PATCH', "/api/v1/periode-penilaian/{$periodeId}/status", $tokens['db8-kasatker'], ['status' => 'AKTIF']);
            $this->assertEquals(200, $actP->status(), 'Gagal aktifkan periode!');

            // Step 2: Staff buat Seri Asesmen & Asesmen
            $sRes = $call('POST', '/api/v1/seri-asesmen', $staffAToken, [
                'kode' => 'SERI-E2E-' . uniqid(),
                'nama' => 'Seri E2E Test',
            ]);
            $this->assertEquals(201, $sRes->status(), 'Gagal buat seri asesmen!');
            $seriId = $sRes->json('data.id');

            $metode = DB::table('versi_metode_risiko')->first();
            $this->assertNotNull($metode, 'Metode risiko harus ada dari Db8DummySeeder!');
            $metodeId = $metode->id;
            if (! $metode->dibekukan) {
                $freezeRes = $call('POST', "/api/v1/metode-risiko/{$metodeId}/bekukan", $superToken);
                $this->assertEquals(200, $freezeRes->status(), 'Gagal membekukan metode risiko!');
            }

            $aRes = $call('POST', '/api/v1/asesmen', $staffAToken, [
                'seri_asesmen_id' => $seriId,
                'periode_id' => $periodeId,
                'versi_metode_id' => $metodeId,
                'unit_id' => $subbidangAId,
                'tujuan' => 'Tujuan Asesmen E2E',
                'ruang_lingkup' => 'Ruang Lingkup E2E',
            ]);
            $this->assertEquals(201, $aRes->status(), 'Gagal buat asesmen!');
            $asesmenId = $aRes->json('data.id');

            // Step 3: Tambah Risiko ke Asesmen
            $ancamanId = DB::table('ancaman')->value('id');
            $sumberAncamanId = DB::table('sumber_ancaman')->value('id');
            $kerentananId = DB::table('kerentanan')->value('id');
            $pegawaiStaffA = DB::table('users')->where('username', 'db8-staff-a')->value('pegawai_id');
            $asetItem = DB::table('aset')->where('unit_pemilik_id', $subbidangAId)->first();

            $rRes = $call('POST', "/api/v1/asesmen/{$asesmenId}/risiko", $staffAToken, [
                'aset_idx' => $asetItem->idx,
                'ancaman_id' => $ancamanId,
                'sumber_ancaman_id' => $sumberAncamanId,
                'kerentanan_id' => $kerentananId,
                'pemilik_risiko_id' => $pegawaiStaffA,
                'kode' => 'RSK-E2E-01',
                'skenario' => 'Skenario risiko kebocoran data E2E',
                'uraian_kerentanan' => 'Kelemahan sistem',
                'uraian_dampak' => 'Dampak finansial dan reputasi',
                'arah_dampak' => true,
            ]);
            $this->assertEquals(201, $rRes->status(), 'Gagal buat risiko!');
            $risikoId = $rRes->json('data.id');

            // Step 4: Beri Penilaian Inheren & Residual
            $matriks = DB::table('matriks_risiko')->where('versi_metode_id', $metodeId)->first();
            $this->assertNotNull($matriks, 'Matriks risiko harus ada!');

            $penilaianInh = $call('POST', "/api/v1/risiko/{$risikoId}/penilaian", $staffAToken, [
                'matriks_id' => $matriks->id,
                'jenis_penilaian' => 'INHEREN',
                'alasan_kemungkinan' => 'Alasan kemungkinan inheren E2E',
                'alasan_dampak' => 'Alasan dampak inheren E2E',
                'kesimpulan' => 'Kesimpulan inheren E2E',
            ]);
            $this->assertEquals(201, $penilaianInh->status(), 'Gagal nilai inheren!');

            $penilaianRes = $call('POST', "/api/v1/risiko/{$risikoId}/penilaian", $staffAToken, [
                'matriks_id' => $matriks->id,
                'jenis_penilaian' => 'RESIDUAL',
                'alasan_kemungkinan' => 'Alasan kemungkinan residual E2E',
                'alasan_dampak' => 'Alasan dampak residual E2E',
                'kesimpulan' => 'Kesimpulan residual E2E',
            ]);
            $this->assertEquals(201, $penilaianRes->status(), 'Gagal nilai residual!');

            // Step 4.5: Buat Rencana Penanganan saat Asesmen masih DRAFT
            $rpRes = $call('POST', "/api/v1/asesmen/{$asesmenId}/rencana-penanganan", $staffAToken, [
                'pic_id' => $pegawaiStaffA,
                'kode' => 'RP-E2E-001',
                'uraian' => 'Mitigasi pengamanan jaringan',
                'target_selesai' => now()->addMonth()->toDateString(),
                'kategori_penanganan' => 'MITIGASI',
                'risiko_ids' => [$risikoId],
            ]);
            $this->assertEquals(201, $rpRes->status(), 'Gagal buat rencana penanganan!');
            $rencanaId = $rpRes->json('data.id');

            // Step 5: Submit Asesmen
            $subRes = $call('POST', "/api/v1/asesmen/{$asesmenId}/submit", $staffAToken);
            $this->assertEquals(200, $subRes->status(), 'Gagal submit asesmen!');

            // Step 6: Review Berjenjang Kasub -> Kabid -> Kasatker (Disahkan)
            $revKasub = $call('POST', "/api/v1/asesmen/{$asesmenId}/review", $tokens['db8-kasub'], [
                'keputusan' => 'DISETUJUI',
                'catatan' => 'Disetujui Kasub',
            ]);
            $this->assertEquals(200, $revKasub->status(), 'Gagal review Kasub!');

            $revKabid = $call('POST', "/api/v1/asesmen/{$asesmenId}/review", $tokens['db8-kabid'], [
                'keputusan' => 'DISETUJUI',
                'catatan' => 'Disetujui Kabid',
            ]);
            $this->assertEquals(200, $revKabid->status(), 'Gagal review Kabid!');

            $revKasatker = $call('POST', "/api/v1/asesmen/{$asesmenId}/review", $tokens['db8-kasatker'], [
                'keputusan' => 'DISETUJUI',
                'catatan' => 'Disahkan Kasatker',
            ]);
            $this->assertEquals(200, $revKasatker->status(), 'Gagal review Kasatker!');

            // Cek status harus DISAHKAN
            $checkAsesmen = $call('GET', "/api/v1/asesmen/{$asesmenId}", $staffAToken);
            $this->assertEquals('DISAHKAN', $checkAsesmen->json('data.status'));

            // Step 7: Usulan & Keputusan Final Risiko
            $usulanRes = $call('POST', "/api/v1/risiko/{$risikoId}/keputusan", $staffAToken, [
                'keputusan' => 'MODIFIKASI',
                'alasan' => 'Diusulkan mitigasi tambahan',
                'usulkan' => true,
            ]);
            $this->assertEquals(201, $usulanRes->status(), 'Gagal usulan keputusan!');

            $finalRes = $call('POST', "/api/v1/risiko/{$risikoId}/keputusan", $tokens['db8-kasatker'], [
                'keputusan' => 'MODIFIKASI',
                'alasan' => 'Disetujui mitigasi modifikasi oleh Kasatker',
                'usulkan' => false,
            ]);
            $this->assertEquals(201, $finalRes->status(), 'Gagal keputusan final!');

            // Step 8: Kasub alihkan PIC & Staff lapor progres hingga SELESAI
            $kasubPegawai = DB::table('users')->where('username', 'db8-kasub')->value('pegawai_id');
            $picRes = $call('PATCH', "/api/v1/rencana-penanganan/{$rencanaId}/pic", $tokens['db8-kasub'], [
                'pic_id' => $kasubPegawai,
                'catatan' => 'Dialihkan ke Kasub untuk supervisi',
            ]);
            $this->assertEquals(200, $picRes->status(), 'Gagal alih PIC!');

            // Laporkan progres hingga SELESAI (Staff yang memiliki akses unit melaporkan)
            $progRes = $call('POST', "/api/v1/rencana-penanganan/{$rencanaId}/progres", $staffAToken, [
                'uraian' => 'Pelaksanaan mitigasi selesai 100%',
                'hasil' => 'Sistem aman',
                'kendala' => '-',
                'status' => 'SELESAI',
            ]);
            $this->assertEquals(201, $progRes->status(), 'Gagal lapor progres!');

            // Step 9: Buat Versi Revisi dari Asesmen DISAHKAN
            $revAsesmen = $call('POST', "/api/v1/asesmen/{$asesmenId}/revisi", $staffAToken, [
                'tujuan' => 'Revisi Asesmen Pasca-Mitigasi',
            ]);
            $this->assertEquals(201, $revAsesmen->status(), 'Gagal buat revisi asesmen!');
            $this->assertEquals(2, $revAsesmen->json('data.nomor_versi'));
            $this->assertEquals('DRAFT', $revAsesmen->json('data.status'));

            $results['Siklus Penuh Asesmen Happy Path'] = true;

        } finally {
            // Rollback seluruh mutasi happy path agar magang 100% bersih kembali
            DB::rollBack();
        }

        // Rekap dan validasi seluruh skenario
        $allPassed = true;
        foreach ($results as $testName => $status) {
            if (! $status) {
                $allPassed = false;
            }
        }

        $this->assertTrue($allPassed, 'Terdapat skenario Live Smoke Test yang FAIL di MySQL!');
    }
}
