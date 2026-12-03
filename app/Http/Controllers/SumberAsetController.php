<?php

namespace App\Http\Controllers;

use App\Http\Resources\SumberAsetResource;
use App\Models\SumberAset;
use App\Services\AuditService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

class SumberAsetController extends Controller
{
    public function __construct(
        private readonly AuditService $auditService
    ) {}

    public function index()
    {
        Gate::authorize('viewAny', SumberAset::class);

        return SumberAsetResource::collection(
            SumberAset::query()->orderBy('kode')->get()
        );
    }

    public function store(Request $request)
    {
        Gate::authorize('create', SumberAset::class);

        $validated = $request->validate([
            'kode' => ['required', 'string', 'max:100', 'unique:sumber_aset,kode'],
            'nama' => ['required', 'string', 'max:255'],
            'deskripsi' => ['nullable', 'string', 'max:2000'],
        ]);

        $sumber = DB::transaction(function () use ($validated) {
            $sumber = SumberAset::create($validated);

            $this->auditService->record(
                'CREATE_SUMBER_ASET',
                'sumber_aset',
                (int) $sumber->id,
                null,
                [
                    'kode' => $sumber->kode,
                    'nama' => $sumber->nama,
                    'deskripsi' => $sumber->deskripsi,
                ],
                'Master sumber aset ditambahkan.'
            );

            return $sumber;
        });

        return (new SumberAsetResource($sumber))
            ->response()
            ->setStatusCode(201);
    }

    public function show(SumberAset $sumberAset)
    {
        Gate::authorize('view', $sumberAset);

        return new SumberAsetResource($sumberAset);
    }

    public function update(Request $request, SumberAset $sumberAset)
    {
        Gate::authorize('update', $sumberAset);

        $validated = $request->validate([
            'kode' => [
                'required',
                'string',
                'max:100',
                Rule::unique('sumber_aset', 'kode')
                    ->ignore($sumberAset->id),
            ],
            'nama' => ['required', 'string', 'max:255'],
            'deskripsi' => ['nullable', 'string', 'max:2000'],
        ]);

        $updated = DB::transaction(function () use ($sumberAset, $validated) {
            $dataLama = [
                'kode' => $sumberAset->kode,
                'nama' => $sumberAset->nama,
                'deskripsi' => $sumberAset->deskripsi,
            ];

            $sumberAset->update($validated);
            $fresh = $sumberAset->refresh();

            $this->auditService->record(
                'UPDATE_SUMBER_ASET',
                'sumber_aset',
                (int) $fresh->id,
                $dataLama,
                [
                    'kode' => $fresh->kode,
                    'nama' => $fresh->nama,
                    'deskripsi' => $fresh->deskripsi,
                ],
                'Master sumber aset diperbarui.'
            );

            return $fresh;
        });

        return new SumberAsetResource($updated);
    }

    public function destroy(SumberAset $sumberAset)
    {
        Gate::authorize('delete', $sumberAset);

        $used = DB::table('aset')
            ->where('sumber_id', $sumberAset->id)
            ->exists();

        if ($used) {
            return response()->json([
                'message' => 'Sumber aset tidak dapat dihapus karena masih digunakan oleh data aset.',
            ], 409);
        }

        $sumberAset->delete();

        return response()->noContent();
    }
}
