<?php

namespace App\Services;

use App\Models\BuktiKondisiAset;
use App\Models\Dokumen;
use App\Models\Risiko;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use LogicException;
use Throwable;

class BuktiKondisiAsetService
{
    public function __construct(
        private readonly RoleScopeService $roleScopeService,
        private readonly UnitAccessService $unitAccessService,
        private readonly AuditService $auditService,
    ) {}

    /**
     * @param  array<int, array{file: UploadedFile, keterangan: string}>  $items
     */
    public function create(
        Risiko $risk,
        User $user,
        array $items,
    ): array {
        return DB::transaction(function () use ($risk, $user, $items): array {
            $lockedRisk = Risiko::query()
                ->with(['asesmen', 'risikoAset.aset.unitPemilik'])
                ->lockForUpdate()
                ->findOrFail($risk->id);

            $role = $this->roleScopeService->getActiveRoleCode($user);

            if (! in_array($role, ['STAFF', 'KASUB'], true)) {
                throw new LogicException(
                    'Hanya STAFF atau KASUB pembuat asesmen yang dapat menambahkan bukti kondisi aset.'
                );
            }

            if (in_array($role, ['STAFF', 'KASUB'], true) && (int) $lockedRisk->asesmen->dibuat_oleh !== (int) $user->id) {
                throw new LogicException(
                    'Anda hanya dapat melampirkan bukti kondisi aset pada asesmen yang dibuat sendiri.'
                );
            }

            if (! in_array($lockedRisk->asesmen->status, ['DRAFT', 'DIKEMBALIKAN'], true)) {
                throw new LogicException(
                    'Bukti kondisi aset hanya dapat ditambahkan saat asesmen berstatus DRAFT atau DIKEMBALIKAN.'
                );
            }

            $accessibleUnitIds = $this->unitAccessService
                ->getAccessibleUnitIds($user);
            $effectiveUnitId = $this->roleScopeService
                ->getEffectiveUnitId($user);

            if (
                $effectiveUnitId === null
                || $accessibleUnitIds === null
                || ! in_array(
                    (int) $lockedRisk->asesmen->unit_id,
                    $accessibleUnitIds,
                    true
                )
            ) {
                throw new LogicException(
                    'Anda tidak memiliki akses ke risiko ini.'
                );
            }

            $assetRelation = $lockedRisk->risikoAset->first();

            if (
                ! $assetRelation
                || (int) $assetRelation->aset->unit_pemilik_id !== $effectiveUnitId
            ) {
                throw new LogicException(
                    'Bukti hanya dapat dilampirkan pada aset subbidang Staff aktif.'
                );
            }

            $storedPaths = [];
            $documents = [];

            try {
                foreach ($items as $item) {
                    /** @var UploadedFile $file */
                    $file = $item['file'];
                    $extension = $file->extension();
                    $disk = Storage::disk('local');
                    $uuid = (string) Str::uuid();
                    $storageKey = sprintf(
                        'dokumen/%d/%s.%s',
                        $effectiveUnitId,
                        $uuid,
                        $extension
                    );

                    $storedPath = $disk->putFileAs(
                        'dokumen/'.$effectiveUnitId,
                        $file,
                        $uuid.'.'.$extension
                    );

                    if (! $storedPath || ! $disk->exists($storageKey)) {
                        throw new LogicException(
                            'File bukti gagal disimpan.'
                        );
                    }

                    $storedPaths[] = $storageKey;

                    $document = Dokumen::query()->create([
                        'unit_pemilik_id' => $effectiveUnitId,
                        'dibuat_oleh' => $user->id,
                        'kode' => 'DOC-'.Str::upper($uuid),
                        'judul' => 'Bukti kondisi aset - '.$lockedRisk->kode,
                        'jenis' => 'BUKTI_KONDISI_ASET',
                        'nama_file_asli' => $file->getClientOriginalName(),
                        'storage_key' => $storageKey,
                        'ekstensi' => $extension,
                        'mime_type' => $file->getMimeType(),
                        'ukuran_byte' => $file->getSize(),
                        'checksum_sha256' => hash_file(
                            'sha256',
                            $file->getRealPath()
                        ),
                        'status_pemeriksaan' => 'MENUNGGU_PEMERIKSAAN',
                        'dibuat_pada' => now(),
                    ]);

                    $evidence = BuktiKondisiAset::query()->create([
                        'risiko_id' => $lockedRisk->id,
                        'dokumen_id' => $document->id,
                        'keterangan' => $item['keterangan'],
                        'dibuat_pada' => now(),
                    ]);

                    $this->auditService->record(
                        'BUKTI_KONDISI_ASET_DITAMBAH',
                        'bukti_kondisi_aset',
                        (int) $evidence->id,
                        null,
                        [
                            'risiko_id' => $lockedRisk->id,
                            'dokumen_id' => $document->id,
                            'aset_idx' => $assetRelation->aset_idx,
                            'checksum_sha256' => $document->checksum_sha256,
                        ],
                        'Bukti kondisi aset ditambahkan.'
                    );

                    $documents[] = $evidence->load('dokumen');
                }
            } catch (Throwable $exception) {
                foreach ($storedPaths as $storedPath) {
                    Storage::disk('local')->delete($storedPath);
                }

                throw $exception;
            }

            return $documents;
        });
    }
}
