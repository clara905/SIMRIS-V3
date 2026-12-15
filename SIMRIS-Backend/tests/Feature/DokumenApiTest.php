<?php

namespace Tests\Feature;

use App\Models\Dokumen;
use App\Models\Role;
use App\Models\UnitOrganisasi;
use App\Models\User;
use App\Models\UserRoleScope;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class DokumenApiTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        Storage::fake('local');

        foreach ([
            'SUPER_ADMIN',
            'KASUB',
            'KABID',
            'KASATKER',
            'STAFF',
        ] as $code) {
            Role::create([
                'kode' => $code,
                'nama' => $code,
            ]);
        }
    }

    public function test_unauthenticated_user_cannot_access_document_api(): void
    {
        $this->getJson('/api/v1/dokumen')
            ->assertUnauthorized();

        $this->postJson('/api/v1/dokumen', [])
            ->assertUnauthorized();
    }

    public function test_kasub_can_upload_and_download_private_document(): void
    {
        $unit = $this->createUnit('SUBBIDANG');
        $user = $this->createUserWithRole('KASUB', $unit);

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/v1/dokumen', [
            'unit_pemilik_id' => $unit->id,
            'judul' => 'Dokumentasi Perangkat',
            'jenis' => 'FOTO_KONDISI',
            'file' => UploadedFile::fake()->create(
                'kondisi.pdf',
                100,
                'application/pdf'
            ),
        ]);

        $response->assertCreated()
            ->assertJsonPath('data.judul', 'Dokumentasi Perangkat')
            ->assertJsonPath('data.jenis', 'FOTO_KONDISI')
            ->assertJsonPath(
                'data.status_pemeriksaan',
                'MENUNGGU_PEMERIKSAAN'
            );

        $dokumen = Dokumen::query()->firstOrFail();

        $this->assertSame($unit->id, $dokumen->unit_pemilik_id);
        $this->assertSame($user->id, $dokumen->dibuat_oleh);
        $this->assertSame(64, strlen($dokumen->checksum_sha256));

        Storage::disk('local')->assertExists(
            $dokumen->storage_key
        );

        $this->assertDatabaseHas('log_audit', [
            'aksi' => 'UPLOAD_DOKUMEN',
            'entitas' => 'dokumen',
            'entitas_id' => $dokumen->id,
        ]);

        $this->getJson("/api/v1/dokumen/{$dokumen->id}")
            ->assertOk()
            ->assertJsonPath('data.id', $dokumen->id);

        $this->get("/api/v1/dokumen/{$dokumen->id}/download")
            ->assertOk();
    }

    public function test_kasub_cannot_upload_document_for_another_subbidang(): void
    {
        $ownUnit = $this->createUnit('SUBBIDANG');
        $otherUnit = $this->createUnit('SUBBIDANG');

        $user = $this->createUserWithRole('KASUB', $ownUnit);

        Sanctum::actingAs($user);

        $this->postJson('/api/v1/dokumen', [
            'unit_pemilik_id' => $otherUnit->id,
            'judul' => 'Dokumen Unit Lain',
            'jenis' => 'FOTO_KONDISI',
            'file' => UploadedFile::fake()->create(
                'dokumen.pdf',
                100,
                'application/pdf'
            ),
        ])->assertForbidden();

        $this->assertDatabaseCount('dokumen', 0);
    }

    public function test_kasub_cannot_view_or_download_document_from_another_subbidang(): void
    {
        $ownUnit = $this->createUnit('SUBBIDANG');
        $otherUnit = $this->createUnit('SUBBIDANG');

        $user = $this->createUserWithRole('KASUB', $ownUnit);
        $dokumen = $this->createDocument($otherUnit);

        Sanctum::actingAs($user);

        $this->getJson("/api/v1/dokumen/{$dokumen->id}")
            ->assertForbidden();

        $this->get("/api/v1/dokumen/{$dokumen->id}/download")
            ->assertForbidden();
    }

    public function test_kabid_can_manage_bidang_documents_and_subbidang_can_read_parent_bidang_documents(): void
    {
        $bidang = $this->createUnit('BIDANG');
        $subbidang = $this->createUnit('SUBBIDANG', $bidang->id);

        $otherBidang = $this->createUnit('BIDANG');
        $otherSubbidang = $this->createUnit(
            'SUBBIDANG',
            $otherBidang->id
        );

        $kabid = $this->createUserWithRole('KABID', $bidang);
        $kasub = $this->createUserWithRole('KASUB', $subbidang);
        $visibleSubDoc = $this->createDocument($subbidang);
        $hiddenDoc = $this->createDocument($otherSubbidang);

        Sanctum::actingAs($kabid);

        $this->getJson('/api/v1/dokumen')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $visibleSubDoc->id);

        $this->getJson("/api/v1/dokumen/{$visibleSubDoc->id}")
            ->assertOk();

        $this->getJson("/api/v1/dokumen/{$hiddenDoc->id}")
            ->assertForbidden();

        // KABID dapat mengunggah, mengedit, dan menghapus dokumen di BIDANG-nya sendiri
        $uploadRes = $this->postJson('/api/v1/dokumen', [
            'unit_pemilik_id' => $bidang->id,
            'judul' => 'SOP Bidang TI',
            'jenis' => 'SOP',
            'file' => UploadedFile::fake()->create(
                'sop-bidang.pdf',
                100,
                'application/pdf'
            ),
        ])->assertCreated();

        $bidangDocId = (int) $uploadRes->json('data.id');

        // KABID ditolak mengunggah ke BIDANG lain (403)
        $this->postJson('/api/v1/dokumen', [
            'unit_pemilik_id' => $otherBidang->id,
            'judul' => 'Upload Bidang Lain',
            'jenis' => 'SOP',
            'file' => UploadedFile::fake()->create(
                'dokumen.pdf',
                100,
                'application/pdf'
            ),
        ])->assertForbidden();

        // KASUB di subbidang bawahan dapat membaca, preview, dan mengunduh dokumen BIDANG induknya
        Sanctum::actingAs($kasub);

        $this->getJson('/api/v1/dokumen')
            ->assertOk()
            ->assertJsonFragment(['id' => $bidangDocId]);

        $this->get("/api/v1/dokumen/{$bidangDocId}/preview")
            ->assertOk();

        // KASUB ditolak mengedit atau menghapus dokumen milik BIDANG (403)
        $this->putJson("/api/v1/dokumen/{$bidangDocId}", [
            'judul' => 'Coba Ubah SOP Bidang',
            'jenis' => 'SOP',
        ])->assertForbidden();

        $this->deleteJson("/api/v1/dokumen/{$bidangDocId}")
            ->assertForbidden();
    }

    public function test_kasatker_can_read_documents_in_its_descendants(): void
    {
        $satker = $this->createUnit('SATKER');
        $bidang = $this->createUnit('BIDANG', $satker->id);
        $subbidang = $this->createUnit('SUBBIDANG', $bidang->id);

        $otherSatker = $this->createUnit('SATKER');
        $otherBidang = $this->createUnit(
            'BIDANG',
            $otherSatker->id
        );
        $otherSubbidang = $this->createUnit(
            'SUBBIDANG',
            $otherBidang->id
        );

        $user = $this->createUserWithRole('KASATKER', $satker);
        $visible = $this->createDocument($subbidang);
        $hidden = $this->createDocument($otherSubbidang);

        Sanctum::actingAs($user);

        $this->getJson('/api/v1/dokumen')
            ->assertOk()
            ->assertJsonFragment(['id' => $visible->id])
            ->assertJsonMissing(['id' => $hidden->id]);

        $this->getJson("/api/v1/dokumen/{$hidden->id}")
            ->assertForbidden();
    }

    public function test_super_admin_can_read_all_documents_but_cannot_upload(): void
    {
        $unitA = $this->createUnit('SUBBIDANG');
        $unitB = $this->createUnit('SUBBIDANG');

        $user = $this->createUserWithRole('SUPER_ADMIN');
        $documentA = $this->createDocument($unitA);
        $documentB = $this->createDocument($unitB);

        Sanctum::actingAs($user);

        $this->getJson('/api/v1/dokumen')
            ->assertOk()
            ->assertJsonFragment(['id' => $documentA->id])
            ->assertJsonFragment(['id' => $documentB->id]);

        $this->postJson('/api/v1/dokumen', [
            'unit_pemilik_id' => $unitA->id,
            'judul' => 'Upload oleh Super Admin',
            'jenis' => 'FOTO_KONDISI',
            'file' => UploadedFile::fake()->create(
                'dokumen.pdf',
                100,
                'application/pdf'
            ),
        ])->assertForbidden();
    }

    public function test_staff_without_active_placement_sees_no_documents(): void
    {
        $unit = $this->createUnit('SUBBIDANG');
        $user = $this->createUserWithRole('STAFF', $unit);

        Sanctum::actingAs($user);

        $this->getJson('/api/v1/dokumen')
            ->assertOk()
            ->assertJsonCount(0, 'data');
    }

    public function test_upload_rejects_unsupported_file_type(): void
    {
        $unit = $this->createUnit('SUBBIDANG');
        $user = $this->createUserWithRole('KASUB', $unit);

        Sanctum::actingAs($user);

        $this->postJson('/api/v1/dokumen', [
            'unit_pemilik_id' => $unit->id,
            'judul' => 'File Tidak Valid',
            'jenis' => 'FOTO_KONDISI',
            'file' => UploadedFile::fake()->create(
                'malware.exe',
                100,
                'application/octet-stream'
            ),
        ])->assertUnprocessable()
            ->assertJsonValidationErrors('file');

        $this->assertDatabaseCount('dokumen', 0);
    }

    public function test_kasub_can_upload_two_pdf_documents_consecutively_in_same_unit_without_conflict(): void
    {
        $unit = $this->createUnit('SUBBIDANG');
        $user = $this->createUserWithRole('KASUB', $unit);

        Sanctum::actingAs($user);

        $firstResponse = $this->postJson('/api/v1/dokumen', [
            'unit_pemilik_id' => $unit->id,
            'judul' => 'Dokumen SOP Pertama',
            'jenis' => 'SOP',
            'file' => UploadedFile::fake()->create(
                'sop-pertama.pdf',
                120,
                'application/pdf'
            ),
        ]);

        $secondResponse = $this->postJson('/api/v1/dokumen', [
            'unit_pemilik_id' => $unit->id,
            'judul' => 'Dokumen SOP Kedua',
            'jenis' => 'SOP',
            'file' => UploadedFile::fake()->create(
                'sop-kedua.pdf',
                150,
                'application/pdf'
            ),
        ]);

        $firstResponse->assertCreated();
        $secondResponse->assertCreated();

        $firstKode = $firstResponse->json('data.kode');
        $secondKode = $secondResponse->json('data.kode');

        $this->assertNotEmpty($firstKode);
        $this->assertNotEmpty($secondKode);
        $this->assertNotSame($firstKode, $secondKode);
        $this->assertMatchesRegularExpression('/^DOK-\d{14}-[A-Z0-9]{4}$/', $firstKode);
        $this->assertMatchesRegularExpression('/^DOK-\d{14}-[A-Z0-9]{4}$/', $secondKode);

        $this->assertDatabaseCount('dokumen', 2);

        $documents = Dokumen::query()->orderBy('id')->get();
        $this->assertNotSame($documents[0]->storage_key, $documents[1]->storage_key);
        Storage::disk('local')->assertExists($documents[0]->storage_key);
        Storage::disk('local')->assertExists($documents[1]->storage_key);
    }

    public function test_duplicate_explicit_kode_returns_specific_error_message(): void
    {
        $unit = $this->createUnit('SUBBIDANG');
        $user = $this->createUserWithRole('KASUB', $unit);

        Sanctum::actingAs($user);

        $this->postJson('/api/v1/dokumen', [
            'unit_pemilik_id' => $unit->id,
            'kode' => 'DOK-KHUSUS-001',
            'judul' => 'Dokumen Manual 1',
            'jenis' => 'SOP',
            'file' => UploadedFile::fake()->create('a.pdf', 50, 'application/pdf'),
        ])->assertCreated();

        $duplicateResponse = $this->postJson('/api/v1/dokumen', [
            'unit_pemilik_id' => $unit->id,
            'kode' => 'DOK-KHUSUS-001',
            'judul' => 'Dokumen Manual 2',
            'jenis' => 'SOP',
            'file' => UploadedFile::fake()->create('b.pdf', 50, 'application/pdf'),
        ]);

        $duplicateResponse->assertUnprocessable()
            ->assertJsonValidationErrors('kode');
        $this->assertStringNotContainsString(
            'Terjadi konflik data.',
            (string) $duplicateResponse->json('message')
        );
    }

    public function test_kasub_can_preview_update_and_delete_own_document(): void
    {
        $unit = $this->createUnit('SUBBIDANG');
        $user = $this->createUserWithRole('KASUB', $unit);

        Sanctum::actingAs($user);

        $createRes = $this->postJson('/api/v1/dokumen', [
            'unit_pemilik_id' => $unit->id,
            'judul' => 'SOP Awal',
            'jenis' => 'SOP',
            'file' => UploadedFile::fake()->create('sop-awal.pdf', 100, 'application/pdf'),
        ])->assertCreated();

        $dokumenId = (int) $createRes->json('data.id');
        $oldKey = Dokumen::query()->findOrFail($dokumenId)->storage_key;

        // Preview inline
        $previewRes = $this->get("/api/v1/dokumen/{$dokumenId}/preview");
        $previewRes->assertOk();
        $this->assertStringContainsString(
            'inline',
            (string) $previewRes->headers->get('Content-Disposition')
        );

        // Download ?inline=1
        $inlineDownloadRes = $this->get("/api/v1/dokumen/{$dokumenId}/download?inline=1");
        $inlineDownloadRes->assertOk();
        $this->assertStringContainsString(
            'inline',
            (string) $inlineDownloadRes->headers->get('Content-Disposition')
        );

        // Update via POST + _method=PUT dengan file baru
        $updateRes = $this->post("/api/v1/dokumen/{$dokumenId}", [
            '_method' => 'PUT',
            'judul' => 'SOP Revisi Gambar',
            'jenis' => 'BUKTI_DUKUNG',
            'file' => UploadedFile::fake()->image('bukti-baru.png'),
        ], [
            'Accept' => 'application/json',
        ]);

        $updateRes->assertOk()
            ->assertJsonPath('data.judul', 'SOP Revisi Gambar')
            ->assertJsonPath('data.jenis', 'BUKTI_DUKUNG')
            ->assertJsonPath('data.ekstensi', 'png');

        $updatedDoc = Dokumen::query()->findOrFail($dokumenId);
        $this->assertNotSame($oldKey, $updatedDoc->storage_key);
        Storage::disk('local')->assertMissing($oldKey);
        Storage::disk('local')->assertExists($updatedDoc->storage_key);

        // Delete
        $this->deleteJson("/api/v1/dokumen/{$dokumenId}")
            ->assertOk();

        $this->assertDatabaseMissing('dokumen', ['id' => $dokumenId]);
        Storage::disk('local')->assertMissing($updatedDoc->storage_key);
        $this->assertDatabaseHas('log_audit', [
            'aksi' => 'DELETE_DOKUMEN',
            'entitas' => 'dokumen',
            'entitas_id' => $dokumenId,
        ]);
    }

    public function test_delete_document_in_use_returns_conflict_409(): void
    {
        $unit = $this->createUnit('SUBBIDANG');
        $user = $this->createUserWithRole('KASUB', $unit);

        Sanctum::actingAs($user);

        $dokumen = $this->createDocument($unit);

        $sop = \App\Models\Sop::create([
            'unit_pemilik_id' => $unit->id,
            'kode' => 'SOP-UJI-DEL',
            'judul' => 'SOP Uji Hapus',
            'deskripsi' => 'Deskripsi SOP uji hapus.',
            'aktif' => true,
        ]);

        \App\Models\SopVersi::create([
            'sop_id' => $sop->id,
            'dokumen_id' => $dokumen->id,
            'dibuat_oleh' => $user->id,
            'nomor_versi' => '1.0',
            'tanggal_berlaku' => today()->toDateString(),
            'status' => 'DRAFT',
            'dibuat_pada' => now(),
        ]);

        $this->deleteJson("/api/v1/dokumen/{$dokumen->id}")
            ->assertStatus(409)
            ->assertSee('Dokumen tidak dapat dihapus');

        $this->assertDatabaseHas('dokumen', ['id' => $dokumen->id]);
    }

    private function createUnit(
        string $jenis,
        ?int $parentId = null
    ): UnitOrganisasi {
        return UnitOrganisasi::create([
            'parent_id' => $parentId,
            'kode' => fake()->unique()->bothify('UNIT-####'),
            'nama' => 'Unit Pengujian',
            'jenis' => $jenis,
            'aktif' => true,
        ]);
    }

    private function createUserWithRole(
        string $roleCode,
        ?UnitOrganisasi $unit = null
    ): User {
        $user = User::create([
            'pegawai_id' => null,
            'username' => fake()->unique()->userName(),
            'email' => fake()->unique()->safeEmail(),
            'firebase_uid' => fake()->unique()->uuid(),
            'aktif' => true,
        ]);

        $role = Role::query()
            ->where('kode', $roleCode)
            ->firstOrFail();

        UserRoleScope::create([
            'user_id' => $user->id,
            'role_id' => $role->id,
            'unit_id' => $unit?->id,
            'mulai' => now()->subDay(),
            'selesai' => null,
        ]);

        return $user;
    }

    private function createDocument(UnitOrganisasi $unit): Dokumen
    {
        $storageKey = 'dokumen/'.$unit->id.'/'.fake()->uuid().'.pdf';

        Storage::disk('local')->put(
            $storageKey,
            '%PDF-1.4 test document'
        );

        return Dokumen::query()->create([
            'unit_pemilik_id' => $unit->id,
            'dibuat_oleh' => User::query()->firstOrFail()->id,
            'kode' => 'DOC-'.fake()->unique()->uuid(),
            'judul' => 'Dokumen Pengujian',
            'jenis' => 'FOTO_KONDISI',
            'nama_file_asli' => 'dokumen.pdf',
            'storage_key' => $storageKey,
            'ekstensi' => 'pdf',
            'mime_type' => 'application/pdf',
            'ukuran_byte' => 100,
            'checksum_sha256' => hash(
                'sha256',
                '%PDF-1.4 test document'
            ),
            'status_pemeriksaan' => 'MENUNGGU_PEMERIKSAAN',
            'dibuat_pada' => now(),
        ]);
    }

    public function test_index_supports_search_by_judul_case_insensitive_jenis_filter_and_jenis_options(): void
    {
        $unit = $this->createUnit('SUBBIDANG');
        $otherUnit = $this->createUnit('SUBBIDANG');
        $kasub = $this->createUserWithRole('KASUB', $unit);
        Sanctum::actingAs($kasub);

        Dokumen::query()->create([
            'unit_pemilik_id' => $unit->id,
            'dibuat_oleh' => $kasub->id,
            'kode' => 'DOC-SOP-001',
            'judul' => 'Standar Operasional Cadangan Data',
            'jenis' => 'SOP',
            'nama_file_asli' => 'sop-cadangan.pdf',
            'storage_key' => 'dokumen/'.$unit->id.'/sop.pdf',
            'ekstensi' => 'pdf',
            'mime_type' => 'application/pdf',
            'ukuran_byte' => 100,
            'checksum_sha256' => hash('sha256', 'sop'),
            'status_pemeriksaan' => 'MENUNGGU_PEMERIKSAAN',
            'dibuat_pada' => now(),
        ]);

        Dokumen::query()->create([
            'unit_pemilik_id' => $unit->id,
            'dibuat_oleh' => $kasub->id,
            'kode' => 'DOC-MUT-001',
            'judul' => 'Surat Keputusan Pemindahan Pegawai',
            'jenis' => 'PEMINDAHAN_PEGAWAI',
            'nama_file_asli' => 'sk-mutasi.pdf',
            'storage_key' => 'dokumen/'.$unit->id.'/mutasi.pdf',
            'ekstensi' => 'pdf',
            'mime_type' => 'application/pdf',
            'ukuran_byte' => 100,
            'checksum_sha256' => hash('sha256', 'mutasi'),
            'status_pemeriksaan' => 'MENUNGGU_PEMERIKSAAN',
            'dibuat_pada' => now(),
        ]);

        // Dokumen unit lain tidak boleh masuk jenis_options milik $kasub
        Dokumen::query()->create([
            'unit_pemilik_id' => $otherUnit->id,
            'dibuat_oleh' => $kasub->id,
            'kode' => 'DOC-OTHER-001',
            'judul' => 'Dokumen Unit Lain',
            'jenis' => 'RAHASIA_LAIN',
            'nama_file_asli' => 'lain.pdf',
            'storage_key' => 'dokumen/'.$otherUnit->id.'/lain.pdf',
            'ekstensi' => 'pdf',
            'mime_type' => 'application/pdf',
            'ukuran_byte' => 100,
            'checksum_sha256' => hash('sha256', 'lain'),
            'status_pemeriksaan' => 'MENUNGGU_PEMERIKSAAN',
            'dibuat_pada' => now(),
        ]);

        // 1. Pencarian q berdasarkan judul (case-insensitive) + jenis_options
        $searchRes = $this->getJson('/api/v1/dokumen?q=cadangan')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.kode', 'DOC-SOP-001');

        $jenisOptions = $searchRes->json('jenis_options');
        $this->assertSame(['PEMINDAHAN_PEGAWAI', 'SOP'], $jenisOptions);

        // 2. Filter jenis case-insensitive
        $this->getJson('/api/v1/dokumen?jenis=pemindahan_pegawai')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.kode', 'DOC-MUT-001');

        // 3. Filter jenis=ALL mengembalikan semua dokumen dalam scope
        $this->getJson('/api/v1/dokumen?jenis=ALL')
            ->assertOk()
            ->assertJsonCount(2, 'data');
    }

    public function test_super_admin_and_leadership_can_examine_documents_while_staff_and_kasub_are_forbidden(): void
    {
        $satker = $this->createUnit('SATKER');
        $bidang = $this->createUnit('BIDANG', $satker->id);
        $subbidang = $this->createUnit('SUBBIDANG', $bidang->id);
        $otherSatker = $this->createUnit('SATKER');
        $otherSub = $this->createUnit('SUBBIDANG', $otherSatker->id);

        $superAdmin = $this->createUserWithRole('SUPER_ADMIN', null);
        $kabid = $this->createUserWithRole('KABID', $bidang);
        $kasub = $this->createUserWithRole('KASUB', $subbidang);
        $staff = $this->createUserWithRole('STAFF', $subbidang);

        $docSub = $this->createDocument($subbidang, $kasub);
        $docOther = $this->createDocument($otherSub, $kasub);

        // STAFF dan KASUB dilarang memeriksa/ACC dokumen
        Sanctum::actingAs($staff);
        $this->patchJson("/api/v1/dokumen/{$docSub->id}/pemeriksaan", [
            'status_pemeriksaan' => 'DITERIMA',
        ])->assertForbidden();

        Sanctum::actingAs($kasub);
        $this->patchJson("/api/v1/dokumen/{$docSub->id}/pemeriksaan", [
            'status_pemeriksaan' => 'DITERIMA',
        ])->assertForbidden();

        // KABID ditolak saat menolak tanpa catatan, dan dilarang memeriksa dokumen unit lain
        Sanctum::actingAs($kabid);
        $this->patchJson("/api/v1/dokumen/{$docSub->id}/pemeriksaan", [
            'status_pemeriksaan' => 'DITOLAK',
        ])->assertUnprocessable()
            ->assertJsonValidationErrors('catatan');

        $this->patchJson("/api/v1/dokumen/{$docOther->id}/pemeriksaan", [
            'status_pemeriksaan' => 'DITERIMA',
        ])->assertForbidden();

        // KABID bisa menolak dengan catatan
        $this->patchJson("/api/v1/dokumen/{$docSub->id}/pemeriksaan", [
            'status_pemeriksaan' => 'DITOLAK',
            'catatan' => 'Scan dokumen tidak terbaca.',
        ])->assertOk()
            ->assertJsonPath('data.status_pemeriksaan', 'DITOLAK');

        // SUPER_ADMIN dapat menerima dokumen unit mana pun dan filter status_pemeriksaan bekerja
        Sanctum::actingAs($superAdmin);
        $this->patchJson("/api/v1/dokumen/{$docOther->id}/pemeriksaan", [
            'status_pemeriksaan' => 'DITERIMA',
            'catatan' => 'Dokumen valid.',
        ])->assertOk()
            ->assertJsonPath('data.status_pemeriksaan', 'DITERIMA');

        $this->getJson('/api/v1/dokumen?status_pemeriksaan=DITERIMA')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $docOther->id);

        $this->assertDatabaseHas('log_audit', [
            'aksi' => 'PERIKSA_DOKUMEN',
            'entitas' => 'dokumen',
            'entitas_id' => $docOther->id,
        ]);
    }
}
