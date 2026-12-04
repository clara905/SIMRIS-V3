<?php

namespace Tests\Feature;

use App\Models\Pegawai;
use App\Models\Role;
use App\Models\UnitOrganisasi;
use App\Models\User;
use App\Models\UserRoleScope;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ProfileApiTest extends TestCase
{
    use RefreshDatabase;

    private function createUserWithRole(string $roleCode, ?UnitOrganisasi $unit = null): User
    {
        $pegawai = Pegawai::create([
            'nip' => 'NIP-'.fake()->unique()->numerify('########'),
            'nama' => 'Nama Awal '.$roleCode,
            'email_kontak' => 'awal.'.strtolower($roleCode).'@simris.test',
            'jenis_kepegawaian' => 'PNS',
            'aktif' => true,
        ]);

        $user = User::create([
            'pegawai_id' => $pegawai->id,
            'username' => 'user_'.strtolower($roleCode).'_'.fake()->unique()->lexify('????'),
            'email' => fake()->unique()->safeEmail(),
            'firebase_uid' => 'fb-'.fake()->unique()->uuid(),
            'aktif' => true,
        ]);

        $role = Role::firstOrCreate(['kode' => $roleCode], ['nama' => $roleCode]);

        UserRoleScope::create([
            'user_id' => $user->id,
            'role_id' => $role->id,
            'unit_id' => $unit?->id,
            'mulai' => now()->subDay(),
            'selesai' => null,
        ]);

        return $user;
    }

    public function test_staff_and_super_admin_can_update_own_profile_and_protected_fields_are_ignored(): void
    {
        $satker = UnitOrganisasi::create([
            'kode' => 'SATKER-PROF',
            'nama' => 'Satker Profil',
            'jenis' => 'SATKER',
            'aktif' => true,
        ]);

        $staff = $this->createUserWithRole('STAFF', $satker);
        $superAdmin = $this->createUserWithRole('SUPER_ADMIN', null);

        $originalEmailStaff = $staff->email;
        $originalNipStaff = $staff->pegawai->nip;

        // 1. STAFF update profil sendiri + coba selipkan field terproteksi
        Sanctum::actingAs($staff);
        $resStaff = $this->putJson('/api/v1/auth/profile', [
            'nama' => 'Nama Staff Baru',
            'username' => 'staff_baru_01',
            'email_kontak' => 'kontak.staff@kemhan.go.id',
            'email' => 'hacker@kemhan.go.id',
            'nip' => '999999999',
            'aktif' => false,
            'jenis_kepegawaian' => 'TNI',
        ]);

        $resStaff->assertOk()
            ->assertJsonPath('message', 'Profil berhasil diperbarui.')
            ->assertJsonPath('data.user.username', 'staff_baru_01')
            ->assertJsonPath('data.user.email', $originalEmailStaff)
            ->assertJsonPath('data.user.aktif', true)
            ->assertJsonPath('data.user.foto_profil_url', null)
            ->assertJsonPath('data.pegawai.nama', 'Nama Staff Baru')
            ->assertJsonPath('data.pegawai.email_kontak', 'kontak.staff@kemhan.go.id')
            ->assertJsonPath('data.pegawai.nip', $originalNipStaff);

        $this->assertDatabaseHas('log_audit', [
            'aksi' => 'UPDATE_PROFIL',
            'entitas' => 'users',
            'entitas_id' => $staff->id,
        ]);

        // 2. SUPER_ADMIN update profil sendiri
        Sanctum::actingAs($superAdmin);
        $resAdmin = $this->putJson('/api/v1/auth/profile', [
            'nama' => 'Super Admin Baru',
            'username' => 'superadmin_baru',
            'email_kontak' => 'admin.baru@kemhan.go.id',
        ]);

        $resAdmin->assertOk()
            ->assertJsonPath('data.user.username', 'superadmin_baru')
            ->assertJsonPath('data.pegawai.nama', 'Super Admin Baru')
            ->assertJsonPath('data.pegawai.email_kontak', 'admin.baru@kemhan.go.id');
    }

    public function test_update_profile_rejects_duplicate_username_with_422(): void
    {
        $user1 = $this->createUserWithRole('SUPER_ADMIN');
        $user2 = $this->createUserWithRole('SUPER_ADMIN');

        Sanctum::actingAs($user1);

        $this->putJson('/api/v1/auth/profile', [
            'nama' => 'Test Nama',
            'username' => $user2->username,
            'email_kontak' => 'test@kemhan.go.id',
        ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['username']);
    }

    public function test_upload_and_delete_avatar_updates_storage_database_and_audit(): void
    {
        Storage::fake('public');

        $user = $this->createUserWithRole('SUPER_ADMIN');
        Sanctum::actingAs($user);

        // 1. Upload avatar pertama
        $file1 = UploadedFile::fake()->image('avatar1.jpg', 300, 300);
        $uploadRes = $this->post('/api/v1/auth/profile/avatar', [
            'foto' => $file1,
        ], ['Accept' => 'application/json']);

        $uploadRes->assertOk()
            ->assertJsonPath('message', 'Foto profil berhasil diunggah.');

        $user->refresh();
        $firstPath = $user->foto_profil;
        $this->assertNotNull($firstPath);
        Storage::disk('public')->assertExists($firstPath);
        $uploadRes->assertJsonPath('data.user.foto_profil_url', asset('storage/' . ltrim($firstPath, '/')));

        $this->assertDatabaseHas('log_audit', [
            'aksi' => 'UPLOAD_FOTO_PROFIL',
            'entitas' => 'users',
            'entitas_id' => $user->id,
        ]);

        // 2. Upload avatar kedua menghapus file lama
        $file2 = UploadedFile::fake()->image('avatar2.png', 300, 300);
        $uploadRes2 = $this->post('/api/v1/auth/profile/avatar', [
            'foto' => $file2,
        ], ['Accept' => 'application/json']);

        $uploadRes2->assertOk();
        $user->refresh();
        $secondPath = $user->foto_profil;
        $this->assertNotEquals($firstPath, $secondPath);
        Storage::disk('public')->assertMissing($firstPath);
        Storage::disk('public')->assertExists($secondPath);

        // 3. Delete avatar menghapus file dan mengembalikan foto_profil_url: null
        $deleteRes = $this->deleteJson('/api/v1/auth/profile/avatar');
        $deleteRes->assertOk()
            ->assertJsonPath('message', 'Foto profil berhasil dihapus.')
            ->assertJsonPath('data.user.foto_profil_url', null);

        $user->refresh();
        $this->assertNull($user->foto_profil);
        Storage::disk('public')->assertMissing($secondPath);

        $this->assertDatabaseHas('log_audit', [
            'aksi' => 'DELETE_FOTO_PROFIL',
            'entitas' => 'users',
            'entitas_id' => $user->id,
        ]);
    }

    public function test_upload_avatar_rejects_non_image_or_oversized_file_with_422(): void
    {
        Storage::fake('public');

        $user = $this->createUserWithRole('SUPER_ADMIN');
        Sanctum::actingAs($user);

        // File bukan gambar (PDF)
        $pdfFile = UploadedFile::fake()->create('document.pdf', 100, 'application/pdf');
        $this->post('/api/v1/auth/profile/avatar', [
            'foto' => $pdfFile,
        ], ['Accept' => 'application/json'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['foto'])
            ->assertJsonPath('errors.foto.0', 'Format foto harus JPG, JPEG, PNG, atau WEBP.');

        // Gambar > 2MB (2048 KB)
        $oversizedImage = UploadedFile::fake()->image('huge.jpg')->size(2500);
        $this->post('/api/v1/auth/profile/avatar', [
            'foto' => $oversizedImage,
        ], ['Accept' => 'application/json'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['foto']);
    }
}
