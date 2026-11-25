<?php

namespace App\Services;

use App\Models\Dokumen;
use App\Models\ProgresPenanganan;
use App\Models\RencanaPenanganan;
use App\Models\User;
use Illuminate\Support\Facades\DB;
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

            if (
                $role !== 'STAFF'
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
        });
    }
}
