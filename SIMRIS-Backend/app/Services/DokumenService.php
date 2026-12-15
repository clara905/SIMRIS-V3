<?php

namespace App\Services;

use App\Models\Dokumen;
use App\Models\UnitOrganisasi;
use App\Models\User;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use RuntimeException;
use Throwable;

class DokumenService
{
    /**
     * Alias terstruktur untuk menyimpan dokumen privat dari payload tervalidasi.
     *
     * @param  array<string, mixed>  $data
     */
    public function store(User $user, array $data, UploadedFile $file): Dokumen
    {
        $unit = UnitOrganisasi::query()->findOrFail((int) $data['unit_pemilik_id']);

        return $this->upload(
            $user,
            $unit,
            $file,
            (string) $data['judul'],
            (string) $data['jenis'],
            isset($data['kode']) ? (string) $data['kode'] : null
        );
    }

    public function upload(
        User $user,
        UnitOrganisasi $unit,
        UploadedFile $file,
        string $judul,
        string $jenis,
        ?string $kode = null
    ): Dokumen {
        $disk = Storage::disk('local');
        $extension = $this->resolveExtension($file);
        $mimeType = $this->resolveMimeType($file, $extension);

        $realPath = $file->getRealPath();
        $checksum = $realPath && is_file($realPath)
            ? hash_file('sha256', $realPath)
            : null;
        $fileSize = $file->getSize();

        $directory = 'dokumen/'.$unit->id;

        do {
            $uuid = (string) Str::uuid();
            $filename = $uuid.'.'.$extension;
            $storageKey = $directory.'/'.$filename;
        } while ($disk->exists($storageKey) || Dokumen::query()->where('storage_key', $storageKey)->exists());

        $storedPath = $disk->putFileAs(
            $directory,
            $file,
            $filename
        );

        if (! $storedPath || ! $disk->exists($storageKey)) {
            throw new RuntimeException(
                'File gagal disimpan ke penyimpanan privat.'
            );
        }

        if ($checksum === null) {
            $checksum = hash_file('sha256', $disk->path($storageKey));
        }

        if ($fileSize === false || $fileSize === null) {
            $fileSize = $disk->size($storageKey);
        }

        $isCustomKode = is_string($kode) && trim($kode) !== '';
        $resolvedKode = $isCustomKode
            ? trim($kode)
            : $this->generateUniqueKode();

        if ($isCustomKode && Dokumen::query()->where('kode', $resolvedKode)->exists()) {
            $disk->delete($storageKey);

            throw ValidationException::withMessages([
                'kode' => "Kode dokumen \"{$resolvedKode}\" sudah digunakan. Gunakan kode lain.",
            ]);
        }

        $attempts = 0;

        while (true) {
            try {
                return DB::transaction(function () use (
                    $user,
                    $unit,
                    $file,
                    $judul,
                    $jenis,
                    $resolvedKode,
                    $extension,
                    $mimeType,
                    $fileSize,
                    $checksum,
                    $storageKey
                ): Dokumen {
                    $dokumen = Dokumen::query()->create([
                        'unit_pemilik_id' => $unit->id,
                        'dibuat_oleh' => $user->id,
                        'kode' => $resolvedKode,
                        'judul' => $judul,
                        'jenis' => $jenis,
                        'nama_file_asli' => Str::limit(
                            $file->getClientOriginalName() ?: ('dokumen.'.$extension),
                            255,
                            ''
                        ),
                        'storage_key' => $storageKey,
                        'ekstensi' => Str::limit($extension, 20, ''),
                        'mime_type' => Str::limit($mimeType, 150, ''),
                        'ukuran_byte' => (int) $fileSize,
                        'checksum_sha256' => $checksum,
                        'status_pemeriksaan' => 'MENUNGGU_PEMERIKSAAN',
                        'dibuat_pada' => now(),
                    ]);

                    app(AuditService::class)->record(
                        'UPLOAD_DOKUMEN',
                        'dokumen',
                        (int) $dokumen->id,
                        null,
                        [
                            'kode' => $dokumen->kode,
                            'unit_pemilik_id' => $unit->id,
                            'nama_file_asli' => $dokumen->nama_file_asli,
                            'checksum_sha256' => $dokumen->checksum_sha256,
                        ],
                        'Dokumen diunggah ke penyimpanan privat.'
                    );

                    return $dokumen->load([
                        'unitPemilik',
                        'pembuat',
                    ]);
                });
            } catch (UniqueConstraintViolationException $exception) {
                if (! $isCustomKode && $attempts < 2) {
                    $attempts++;
                    $resolvedKode = $this->generateUniqueKode();

                    continue;
                }

                $disk->delete($storageKey);

                throw $exception;
            } catch (Throwable $exception) {
                $disk->delete($storageKey);

                throw $exception;
            }
        }
    }

    public function preview(Dokumen $dokumen)
    {
        $disk = Storage::disk('local');

        if (! $disk->exists($dokumen->storage_key)) {
            abort(404, 'File dokumen tidak ditemukan.');
        }

        $safeFilename = str_replace(['"', '\\', '/'], '_', $dokumen->nama_file_asli ?: ('dokumen.'.$dokumen->ekstensi));

        return $disk->response(
            $dokumen->storage_key,
            $safeFilename,
            [
                'Content-Type' => $dokumen->mime_type,
                'Content-Disposition' => 'inline; filename="'.$safeFilename.'"',
                'X-Content-Type-Options' => 'nosniff',
                'Cache-Control' => 'private, no-store',
            ]
        );
    }

    public function download(Dokumen $dokumen)
    {
        $disk = Storage::disk('local');

        if (! $disk->exists($dokumen->storage_key)) {
            abort(404, 'File dokumen tidak ditemukan.');
        }

        return $disk->download(
            $dokumen->storage_key,
            $dokumen->nama_file_asli,
            [
                'Content-Type' => $dokumen->mime_type,
                'X-Content-Type-Options' => 'nosniff',
                'Cache-Control' => 'private, no-store',
            ]
        );
    }

    public function update(
        Dokumen $dokumen,
        string $judul,
        string $jenis,
        ?UploadedFile $file = null
    ): Dokumen {
        $disk = Storage::disk('local');
        $oldStorageKey = $dokumen->storage_key;
        $newStorageKey = null;
        $fileAttributes = [];

        if ($file !== null) {
            $extension = $this->resolveExtension($file);
            $mimeType = $this->resolveMimeType($file, $extension);
            $realPath = $file->getRealPath();
            $checksum = $realPath && is_file($realPath)
                ? hash_file('sha256', $realPath)
                : null;
            $fileSize = $file->getSize();
            $directory = 'dokumen/'.$dokumen->unit_pemilik_id;

            do {
                $uuid = (string) Str::uuid();
                $filename = $uuid.'.'.$extension;
                $newStorageKey = $directory.'/'.$filename;
            } while ($disk->exists($newStorageKey) || Dokumen::query()->where('storage_key', $newStorageKey)->exists());

            $storedPath = $disk->putFileAs($directory, $file, $filename);

            if (! $storedPath || ! $disk->exists($newStorageKey)) {
                throw new RuntimeException('File baru gagal disimpan ke penyimpanan privat.');
            }

            if ($checksum === null) {
                $checksum = hash_file('sha256', $disk->path($newStorageKey));
            }

            if ($fileSize === false || $fileSize === null) {
                $fileSize = $disk->size($newStorageKey);
            }

            $fileAttributes = [
                'nama_file_asli' => Str::limit(
                    $file->getClientOriginalName() ?: ('dokumen.'.$extension),
                    255,
                    ''
                ),
                'storage_key' => $newStorageKey,
                'ekstensi' => Str::limit($extension, 20, ''),
                'mime_type' => Str::limit($mimeType, 150, ''),
                'ukuran_byte' => (int) $fileSize,
                'checksum_sha256' => $checksum,
            ];
        }

        try {
            $updated = DB::transaction(function () use ($dokumen, $judul, $jenis, $fileAttributes): Dokumen {
                $locked = Dokumen::query()->lockForUpdate()->findOrFail($dokumen->id);

                $dataLama = [
                    'judul' => $locked->judul,
                    'jenis' => $locked->jenis,
                    'nama_file_asli' => $locked->nama_file_asli,
                    'checksum_sha256' => $locked->checksum_sha256,
                ];

                $locked->update(array_merge([
                    'judul' => $judul,
                    'jenis' => $jenis,
                ], $fileAttributes));

                $fresh = $locked->fresh(['unitPemilik', 'pembuat']);

                app(AuditService::class)->record(
                    'UPDATE_DOKUMEN',
                    'dokumen',
                    (int) $fresh->id,
                    $dataLama,
                    [
                        'judul' => $fresh->judul,
                        'jenis' => $fresh->jenis,
                        'nama_file_asli' => $fresh->nama_file_asli,
                        'checksum_sha256' => $fresh->checksum_sha256,
                    ],
                    'Metadata/berkas dokumen diperbarui.'
                );

                return $fresh;
            });
        } catch (Throwable $exception) {
            if ($newStorageKey !== null) {
                $disk->delete($newStorageKey);
            }

            throw $exception;
        }

        if ($newStorageKey !== null && $oldStorageKey && $oldStorageKey !== $newStorageKey) {
            $disk->delete($oldStorageKey);
        }

        return $updated;
    }

    public function examine(Dokumen $dokumen, string $statusPemeriksaan, ?string $catatan = null): Dokumen
    {
        return DB::transaction(function () use ($dokumen, $statusPemeriksaan, $catatan): Dokumen {
            $locked = Dokumen::query()->lockForUpdate()->findOrFail($dokumen->id);
            $oldStatus = $locked->status_pemeriksaan;

            $locked->update([
                'status_pemeriksaan' => $statusPemeriksaan,
            ]);

            $fresh = $locked->fresh(['unitPemilik', 'pembuat']);

            app(AuditService::class)->record(
                'PERIKSA_DOKUMEN',
                'dokumen',
                (int) $fresh->id,
                ['status_pemeriksaan' => $oldStatus],
                ['status_pemeriksaan' => $statusPemeriksaan],
                $catatan ? trim($catatan) : "Pemeriksaan dokumen: {$statusPemeriksaan}."
            );

            return $fresh;
        });
    }

    public function delete(Dokumen $dokumen): void
    {
        $inUse = DB::table('sop_versi')->where('dokumen_id', $dokumen->id)->exists()
            || DB::table('bukti_kondisi_aset')->where('dokumen_id', $dokumen->id)->exists()
            || DB::table('bukti_penanganan')->where('dokumen_id', $dokumen->id)->exists()
            || DB::table('bukti_penilaian')->where('dokumen_id', $dokumen->id)->exists()
            || DB::table('pengajuan_pemindahan')->where('dokumen_id', $dokumen->id)->exists();

        if ($inUse) {
            abort(
                409,
                'Dokumen tidak dapat dihapus karena masih digunakan pada versi SOP, bukti asesmen/penanganan, atau pengajuan pemindahan.'
            );
        }

        $storageKey = $dokumen->storage_key;

        DB::transaction(function () use ($dokumen): void {
            $locked = Dokumen::query()->lockForUpdate()->findOrFail($dokumen->id);

            $snapshot = [
                'kode' => $locked->kode,
                'judul' => $locked->judul,
                'jenis' => $locked->jenis,
                'nama_file_asli' => $locked->nama_file_asli,
                'checksum_sha256' => $locked->checksum_sha256,
            ];

            app(AuditService::class)->record(
                'DELETE_DOKUMEN',
                'dokumen',
                (int) $locked->id,
                $snapshot,
                null,
                'Dokumen privat dihapus.'
            );

            $locked->delete();
        });

        if ($storageKey) {
            Storage::disk('local')->delete($storageKey);
        }
    }

    private function generateUniqueKode(): string
    {
        do {
            $kode = 'DOK-'.now()->format('YmdHis').'-'.strtoupper(Str::random(4));
        } while (Dokumen::query()->where('kode', $kode)->exists());

        return $kode;
    }

    private function resolveExtension(UploadedFile $file): string
    {
        $clientExt = strtolower(trim((string) $file->getClientOriginalExtension()));
        if ($clientExt !== '') {
            return $clientExt;
        }

        try {
            $guessedExt = strtolower(trim((string) ($file->extension() ?? '')));
            if ($guessedExt !== '') {
                return $guessedExt;
            }
        } catch (Throwable) {
            // Abaikan error tebak ekstensi saat php_fileinfo nonaktif
        }

        throw new RuntimeException('Ekstensi file tidak dapat ditentukan.');
    }

    private function resolveMimeType(UploadedFile $file, string $extension): string
    {
        $clientMime = $file->getClientMimeType();
        if (is_string($clientMime) && trim($clientMime) !== '') {
            return trim($clientMime);
        }

        return match ($extension) {
            'pdf' => 'application/pdf',
            'jpg', 'jpeg' => 'image/jpeg',
            'png' => 'image/png',
            'webp' => 'image/webp',
            default => 'application/octet-stream',
        };
    }
}
