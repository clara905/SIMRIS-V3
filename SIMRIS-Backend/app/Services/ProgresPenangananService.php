<?php

namespace App\Services;

use App\Models\Dokumen;
use App\Models\ProgresPenanganan;
use App\Models\RencanaPenanganan;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use LogicException;

class ProgresPenangananService
{
    public function __construct(
        private readonly RoleScopeService $roleScopeService,
        private readonly UnitAccessService $unitAccessService,
        private readonly AuditService $auditService,
    ) {}

    public function create(
        RencanaPenanganan $rencana,
        User $actor,
        array $data,
    ): ProgresPenanganan {
        return DB::transaction(function () use ($rencana, $actor, $data): ProgresPenanganan {
            $locked = RencanaPenanganan::query()
                ->with('asesmen')
                ->lockForUpdate()
                ->findOrFail($rencana->id);

            $role = $this->roleScopeService->getActiveRoleCode($actor);
            $accessible = $this->unitAccessService->getAccessibleUnitIds($actor);

            $canRecordProgress = ($role === 'STAFF' && (
                (int) $locked->asesmen->dibuat_oleh === (int) $actor->id
                || ($actor->pegawai_id !== null && (int) $locked->pic_id === (int) $actor->pegawai_id)
            ))
                || ($role === 'KASUB' && (int) $locked->asesmen->dibuat_oleh === (int) $actor->id);

            if (
                ! $canRecordProgress
                || $accessible === null
                || ! in_array((int) $locked->asesmen->unit_id, $accessible, true)
            ) {
                throw new LogicException('Anda tidak berwenang mencatat progres rencana ini.');
            }

            if ($locked->status === 'SELESAI') {
                throw new LogicException('Rencana selesai tidak dapat menerima progres baru.');
            }

            $evidenceItems = $data['bukti'] ?? [];
            $documentIds = collect($evidenceItems)
                ->pluck('dokumen_id')
                ->map(fn ($documentId): int => (int) $documentId)
                ->all();
            $documents = Dokumen::query()
                ->whereIn('id', $documentIds)
                ->where('unit_pemilik_id', $locked->asesmen->unit_id)
                ->lockForUpdate()
                ->get();

            if ($documents->count() !== count($documentIds)) {
                throw new LogicException(
                    'Dokumen bukti progres harus berasal dari unit asesmen.'
                );
            }

            $storedPaths = [];
            $uploadedFiles = [];

            if (($data['file'] ?? null) instanceof UploadedFile) {
                $uploadedFiles[] = [
                    'file' => $data['file'],
                    'keterangan' => trim((string) ($data['keterangan_bukti'] ?? '')) ?: $data['file']->getClientOriginalName(),
                ];
            }

            foreach ($data['bukti_files'] ?? [] as $item) {
                if (($item['file'] ?? null) instanceof UploadedFile) {
                    $uploadedFiles[] = [
                        'file' => $item['file'],
                        'keterangan' => trim((string) ($item['keterangan'] ?? '')) ?: $item['file']->getClientOriginalName(),
                    ];
                }
            }

            try {
                $progress = ProgresPenanganan::create([
                    'rencana_penanganan_id' => $locked->id,
                    'dilaporkan_oleh' => $actor->id,
                    'uraian' => trim($data['uraian']),
                    'hasil' => trim($data['hasil']),
                    'kendala' => trim($data['kendala']),
                    'status' => $data['status'],
                    'dilaporkan_pada' => now(),
                ]);

                foreach ($evidenceItems as $evidenceItem) {
                    DB::table('bukti_penanganan')->insert([
                        'progres_penanganan_id' => $progress->id,
                        'dokumen_id' => $evidenceItem['dokumen_id'],
                        'keterangan' => trim($evidenceItem['keterangan']),
                    ]);
                }

                $unitId = (int) $locked->asesmen->unit_id;
                $disk = Storage::disk('local');

                foreach ($uploadedFiles as $uploadItem) {
                    /** @var UploadedFile $file */
                    $file = $uploadItem['file'];
                    $extension = $file->extension() ?: $file->getClientOriginalExtension() ?: 'bin';
                    $uuid = (string) Str::uuid();
                    $storageKey = sprintf('dokumen/%d/%s.%s', $unitId, $uuid, $extension);

                    $storedPath = $disk->putFileAs('dokumen/'.$unitId, $file, $uuid.'.'.$extension);
                    if (! $storedPath || ! $disk->exists($storageKey)) {
                        throw new LogicException('File bukti progres gagal disimpan.');
                    }

                    $storedPaths[] = $storageKey;

                    $uploadedDoc = Dokumen::query()->create([
                        'unit_pemilik_id' => $unitId,
                        'dibuat_oleh' => $actor->id,
                        'kode' => 'DOK-MIT-'.Str::upper(Str::random(6)),
                        'judul' => 'Bukti progres mitigasi - '.$locked->kode,
                        'jenis' => 'BUKTI_PENANGANAN',
                        'nama_file_asli' => $file->getClientOriginalName(),
                        'storage_key' => $storageKey,
                        'ekstensi' => $extension,
                        'mime_type' => $file->getMimeType(),
                        'ukuran_byte' => $file->getSize(),
                        'checksum_sha256' => hash_file('sha256', $file->getRealPath()),
                        'status_pemeriksaan' => 'MENUNGGU_PEMERIKSAAN',
                        'dibuat_pada' => now(),
                    ]);

                    DB::table('bukti_penanganan')->insert([
                        'progres_penanganan_id' => $progress->id,
                        'dokumen_id' => $uploadedDoc->id,
                        'keterangan' => $uploadItem['keterangan'],
                    ]);

                    $documentIds[] = $uploadedDoc->id;
                }

                if ($data['status'] === 'SELESAI') {
                    $locked->status = 'SELESAI';
                    $locked->save();
                }

                $this->auditService->record(
                    'PROGRES_PENANGANAN_DICATAT',
                    'progres_penanganan',
                    (int) $progress->id,
                    null,
                    [
                        'rencana_penanganan_id' => $locked->id,
                        'status' => $progress->status,
                        'hasil' => $progress->hasil,
                        'dokumen_bukti_ids' => $documentIds,
                    ]
                );

                return $progress->load('bukti');
            } catch (\Throwable $e) {
                foreach ($storedPaths as $path) {
                    Storage::disk('local')->delete($path);
                }
                throw $e;
            }
        });
    }
}
