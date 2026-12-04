<?php

namespace App\Http\Controllers;

use App\Models\User;
use App\Services\AuditService;
use App\Services\UserSessionPayloadService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class ProfileController extends Controller
{
    public function __construct(
        private readonly AuditService $auditService,
        private readonly UserSessionPayloadService $sessionPayloadService,
    ) {}

    /**
     * Memperbarui profil mandiri pengguna yang sedang login.
     */
    public function update(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        $validated = $request->validate([
            'nama' => ['required', 'string', 'max:150'],
            'username' => [
                'required',
                'string',
                'min:3',
                'max:60',
                'alpha_dash',
                Rule::unique('users', 'username')->ignore($user->id),
            ],
            'email_kontak' => ['nullable', 'email', 'max:150'],
        ]);

        DB::transaction(function () use ($user, $validated) {
            $lockedUser = User::query()
                ->with('pegawai')
                ->whereKey($user->id)
                ->lockForUpdate()
                ->firstOrFail();

            $oldData = [
                'username' => $lockedUser->username,
                'nama' => $lockedUser->pegawai?->nama,
                'email_kontak' => $lockedUser->pegawai?->email_kontak,
            ];

            $lockedUser->update([
                'username' => $validated['username'],
            ]);

            if ($lockedUser->pegawai !== null) {
                $lockedUser->pegawai->update([
                    'nama' => $validated['nama'],
                    'email_kontak' => $validated['email_kontak'] ?? null,
                ]);
            }

            $lockedUser->refresh()->load('pegawai');

            $newData = [
                'username' => $lockedUser->username,
                'nama' => $lockedUser->pegawai?->nama,
                'email_kontak' => $lockedUser->pegawai?->email_kontak,
            ];

            $this->auditService->record(
                'UPDATE_PROFIL',
                'users',
                (int) $lockedUser->id,
                $oldData,
                $newData,
                'Pengguna memperbarui profil mandiri.'
            );
        });

        $freshUser = $user->fresh(['pegawai.penempatan.unit']);

        return response()->json([
            'message' => 'Profil berhasil diperbarui.',
            'data' => $this->sessionPayloadService->build($freshUser),
        ]);
    }

    /**
     * Mengunggah / memperbarui foto profil pengguna yang sedang login.
     */
    public function uploadAvatar(Request $request): JsonResponse
    {
        $request->validate([
            'foto' => ['required', 'file', 'max:2048'],
        ]);

        $file = $request->file('foto');
        $ext = strtolower($file->getClientOriginalExtension());

        if (! in_array($ext, ['jpg', 'jpeg', 'png', 'webp'], true)) {
            throw ValidationException::withMessages([
                'foto' => 'Format foto harus JPG, JPEG, PNG, atau WEBP.',
            ]);
        }

        /** @var User $user */
        $user = $request->user();

        $disk = Storage::disk('public');
        if (! $disk->exists('avatars')) {
            $disk->makeDirectory('avatars');
        }

        $filename = Str::uuid()->toString().'.'.$ext;
        $newPath = $disk->putFileAs('avatars', $file, $filename);

        if (! $newPath) {
            return response()->json([
                'message' => 'Gagal menyimpan berkas foto profil ke penyimpanan.',
            ], 500);
        }

        $oldPath = null;

        try {
            DB::transaction(function () use ($user, $newPath, &$oldPath) {
                $lockedUser = User::query()
                    ->whereKey($user->id)
                    ->lockForUpdate()
                    ->firstOrFail();

                $oldPath = $lockedUser->foto_profil;

                $lockedUser->update([
                    'foto_profil' => $newPath,
                ]);

                $this->auditService->record(
                    'UPLOAD_FOTO_PROFIL',
                    'users',
                    (int) $lockedUser->id,
                    ['foto_profil' => $oldPath],
                    ['foto_profil' => $newPath],
                    'Pengguna mengunggah foto profil baru.'
                );
            });
        } catch (\Throwable $e) {
            if ($newPath && Storage::disk('public')->exists($newPath)) {
                Storage::disk('public')->delete($newPath);
            }

            throw $e;
        }

        if ($oldPath && $oldPath !== $newPath && Storage::disk('public')->exists($oldPath)) {
            Storage::disk('public')->delete($oldPath);
        }

        $freshUser = $user->fresh(['pegawai.penempatan.unit']);

        return response()->json([
            'message' => 'Foto profil berhasil diunggah.',
            'data' => $this->sessionPayloadService->build($freshUser),
        ]);
    }

    /**
     * Menghapus foto profil pengguna yang sedang login.
     */
    public function deleteAvatar(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        $oldPath = null;

        DB::transaction(function () use ($user, &$oldPath) {
            $lockedUser = User::query()
                ->whereKey($user->id)
                ->lockForUpdate()
                ->firstOrFail();

            $oldPath = $lockedUser->foto_profil;

            $lockedUser->update([
                'foto_profil' => null,
            ]);

            $this->auditService->record(
                'DELETE_FOTO_PROFIL',
                'users',
                (int) $lockedUser->id,
                ['foto_profil' => $oldPath],
                ['foto_profil' => null],
                'Pengguna menghapus foto profil.'
            );
        });

        if ($oldPath && Storage::disk('public')->exists($oldPath)) {
            Storage::disk('public')->delete($oldPath);
        }

        $freshUser = $user->fresh(['pegawai.penempatan.unit']);

        return response()->json([
            'message' => 'Foto profil berhasil dihapus.',
            'data' => $this->sessionPayloadService->build($freshUser),
        ]);
    }
}
