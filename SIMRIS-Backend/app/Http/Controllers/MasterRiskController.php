<?php

namespace App\Http\Controllers;

use App\Models\Ancaman;
use App\Models\JenisAncaman;
use App\Models\JenisKerentanan;
use App\Models\Kerentanan;
use App\Models\Risiko;
use App\Models\StandarKontrol;
use App\Models\SumberAncaman;
use App\Services\AuditService;
use App\Services\RoleScopeService;
use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class MasterRiskController extends Controller
{
    public function __construct(
        private readonly RoleScopeService $roleScopeService,
        private readonly AuditService $auditService,
    ) {}

    // --- Sumber Ancaman (SUPER_ADMIN Write) ---
    public function sumberAncaman(Request $request): JsonResponse
    {
        return response()->json([
            'data' => SumberAncaman::orderBy('kode')->get(),
        ]);
    }

    public function sumberAncamanStore(Request $request): JsonResponse
    {
        $this->ensureSuperAdmin($request);

        $request->merge([
            'kode' => strtoupper(trim((string) $request->input('kode', ''))),
        ]);

        $validated = $request->validate([
            'kode' => ['required', 'string', 'max:50', Rule::unique('sumber_ancaman', 'kode')],
            'nama' => ['required', 'string', 'max:150'],
            'deskripsi' => ['nullable', 'string', 'max:2000'],
        ]);

        $item = DB::transaction(function () use ($validated) {
            $created = SumberAncaman::create($validated);
            $this->auditService->record(
                'CREATE_SUMBER_ANCAMAN',
                'sumber_ancaman',
                (int) $created->id,
                null,
                $validated
            );

            return $created;
        });

        return response()->json([
            'message' => 'Sumber ancaman berhasil ditambahkan.',
            'data' => $item,
        ], 201);
    }

    public function sumberAncamanUpdate(Request $request, SumberAncaman $sumberAncaman): JsonResponse
    {
        $this->ensureSuperAdmin($request);

        if ($request->has('kode')) {
            $request->merge([
                'kode' => strtoupper(trim((string) $request->input('kode', ''))),
            ]);
        }

        $validated = $request->validate([
            'kode' => [
                'sometimes',
                'required',
                'string',
                'max:50',
                Rule::unique('sumber_ancaman', 'kode')->ignore($sumberAncaman->id),
            ],
            'nama' => ['required', 'string', 'max:150'],
            'deskripsi' => ['nullable', 'string', 'max:2000'],
        ]);

        $oldData = $sumberAncaman->toArray();
        DB::transaction(function () use ($sumberAncaman, $validated, $oldData) {
            $sumberAncaman->update($validated);
            $this->auditService->record(
                'UPDATE_SUMBER_ANCAMAN',
                'sumber_ancaman',
                (int) $sumberAncaman->id,
                $oldData,
                $validated
            );
        });

        return response()->json([
            'message' => 'Sumber ancaman berhasil diperbarui.',
            'data' => $sumberAncaman->fresh(),
        ]);
    }

    public function sumberAncamanDestroy(Request $request, SumberAncaman $sumberAncaman): JsonResponse
    {
        $this->ensureSuperAdmin($request);

        $isUsedInRisiko = $sumberAncaman->risiko()->exists()
            || DB::table('risiko_sumber_ancaman')
                ->where('sumber_ancaman_id', $sumberAncaman->id)
                ->exists();
        $isUsedInAncaman = $sumberAncaman->ancaman()->exists();

        if ($isUsedInRisiko || $isUsedInAncaman) {
            return response()->json([
                'message' => 'Sumber ancaman tidak dapat dihapus karena masih digunakan pada data ancaman atau risiko.',
            ], 409);
        }

        $oldData = $sumberAncaman->toArray();
        DB::transaction(function () use ($sumberAncaman, $oldData) {
            $id = (int) $sumberAncaman->id;
            $sumberAncaman->delete();
            $this->auditService->record('DELETE_SUMBER_ANCAMAN', 'sumber_ancaman', $id, $oldData, null);
        });

        return response()->json(['message' => 'Sumber ancaman berhasil dihapus.']);
    }

    // --- Jenis Ancaman (SUPER_ADMIN Write) ---
    public function jenisAncamanIndex(Request $request): JsonResponse
    {
        $query = JenisAncaman::query();
        if ($request->filled('q')) {
            $q = $request->query('q');
            $query->where(function ($sub) use ($q) {
                $sub->where('kode', 'like', "%{$q}%")
                    ->orWhere('nama', 'like', "%{$q}%");
            });
        }

        return response()->json([
            'data' => $query->orderBy('kode')->get(),
        ]);
    }

    public function jenisAncamanStore(Request $request): JsonResponse
    {
        $this->ensureSuperAdmin($request);

        $validated = $request->validate([
            'kode' => ['required', 'string', 'max:50', Rule::unique('jenis_ancaman', 'kode')],
            'nama' => ['required', 'string', 'max:255'],
            'deskripsi' => ['nullable', 'string'],
        ]);

        $item = JenisAncaman::create($validated);

        $this->auditService->record('CREATE_JENIS_ANCAMAN', 'jenis_ancaman', (int) $item->id, null, $validated);

        return response()->json(['message' => 'Jenis ancaman berhasil dibuat.', 'data' => $item], 201);
    }

    public function jenisAncamanUpdate(Request $request, JenisAncaman $jenisAncaman): JsonResponse
    {
        $this->ensureSuperAdmin($request);

        $validated = $request->validate([
            'kode' => ['sometimes', 'required', 'string', 'max:50', Rule::unique('jenis_ancaman', 'kode')->ignore($jenisAncaman->id)],
            'nama' => ['sometimes', 'required', 'string', 'max:255'],
            'deskripsi' => ['nullable', 'string'],
        ]);

        $oldData = $jenisAncaman->toArray();
        $jenisAncaman->update($validated);

        $this->auditService->record('UPDATE_JENIS_ANCAMAN', 'jenis_ancaman', (int) $jenisAncaman->id, $oldData, $validated);

        return response()->json(['message' => 'Jenis ancaman berhasil diperbarui.', 'data' => $jenisAncaman]);
    }

    public function showJenisAncaman(JenisAncaman $jenisAncaman): JsonResponse
    {
        return response()->json(['data' => $jenisAncaman]);
    }

    public function destroyJenisAncaman(Request $request, JenisAncaman $jenisAncaman): JsonResponse
    {
        $this->ensureSuperAdmin($request);

        if ($jenisAncaman->ancaman()->exists()) {
            return response()->json([
                'message' => 'Jenis ancaman tidak dapat dihapus karena masih memiliki daftar ancaman di dalamnya.',
            ], 409);
        }

        $oldData = $jenisAncaman->toArray();
        DB::transaction(function () use ($jenisAncaman, $oldData) {
            $id = (int) $jenisAncaman->id;
            $jenisAncaman->delete();
            $this->auditService->record('DELETE_JENIS_ANCAMAN', 'jenis_ancaman', $id, $oldData, null);
        });

        return response()->json(['message' => 'Jenis ancaman berhasil dihapus.']);
    }

    // --- Ancaman (SUPER_ADMIN Write) ---
    public function ancamanIndex(Request $request): JsonResponse
    {
        $query = Ancaman::query()->with([
            'jenisAncaman',
            'sumberAncaman' => function ($q) {
                $q->select('sumber_ancaman.id', 'sumber_ancaman.kode', 'sumber_ancaman.nama');
            },
        ]);

        if ($request->filled('jenis_ancaman_id')) {
            $query->where('jenis_ancaman_id', (int) $request->query('jenis_ancaman_id'));
        }

        if ($request->filled('q')) {
            $q = $request->query('q');
            $query->where(function ($sub) use ($q) {
                $sub->where('kode', 'like', "%{$q}%")
                    ->orWhere('nama', 'like', "%{$q}%");
            });
        }

        if ($request->boolean('all')) {
            return response()->json([
                'data' => $query->orderBy('kode')->get(),
            ]);
        }

        $perPage = min(max((int) $request->query('per_page', 25), 1), 500);

        return response()->json($query->orderBy('kode')->paginate($perPage));
    }

    public function ancamanStore(Request $request): JsonResponse
    {
        $this->ensureSuperAdmin($request);

        $validated = $request->validate([
            'jenis_ancaman_id' => ['required', 'integer', 'exists:jenis_ancaman,id'],
            'kode' => ['required', 'string', 'max:50', Rule::unique('ancaman', 'kode')],
            'nama' => ['required', 'string', 'max:255'],
            'deskripsi' => ['nullable', 'string', 'max:2000'],
            'sumber_ancaman_ids' => ['nullable', 'array'],
            'sumber_ancaman_ids.*' => ['integer', 'exists:sumber_ancaman,id'],
        ]);

        $item = DB::transaction(function () use ($validated) {
            $ancaman = Ancaman::create([
                'jenis_ancaman_id' => $validated['jenis_ancaman_id'],
                'kode' => $validated['kode'],
                'nama' => $validated['nama'],
                'deskripsi' => $validated['deskripsi'] ?? '',
            ]);

            if (isset($validated['sumber_ancaman_ids'])) {
                $ancaman->sumberAncaman()->sync($validated['sumber_ancaman_ids']);
            }

            $this->auditService->record('CREATE_ANCAMAN', 'ancaman', (int) $ancaman->id, null, $validated);

            return $ancaman->load(['jenisAncaman', 'sumberAncaman']);
        });

        return response()->json(['message' => 'Ancaman berhasil dibuat.', 'data' => $item], 201);
    }

    public function ancamanBatch(Request $request): JsonResponse
    {
        $this->ensureSuperAdmin($request);
        $this->normalizeBatchItems($request);

        $validated = $request->validate([
            'jenis_ancaman_id' => ['required', 'integer', 'exists:jenis_ancaman,id'],
            'items' => ['required', 'array', 'min:1'],
            'items.*.kode' => ['required', 'string', 'max:50'],
            'items.*.nama' => ['required', 'string', 'max:255'],
            'items.*.deskripsi' => ['nullable', 'string', 'max:2000'],
            'items.*.sumber_ancaman_ids' => ['nullable', 'array'],
            'items.*.sumber_ancaman_ids.*' => ['integer', 'exists:sumber_ancaman,id'],
        ]);

        $this->ensureUniqueBatchKodes(
            $validated['items'],
            Ancaman::class,
            'katalog ancaman'
        );

        $created = DB::transaction(function () use ($validated) {
            $createdIds = [];
            $createdKodes = [];

            foreach ($validated['items'] as $it) {
                $item = Ancaman::create([
                    'jenis_ancaman_id' => $validated['jenis_ancaman_id'],
                    'kode' => $it['kode'],
                    'nama' => $it['nama'],
                    'deskripsi' => $it['deskripsi'] ?? '',
                ]);

                if (! empty($it['sumber_ancaman_ids'])) {
                    $item->sumberAncaman()->sync($it['sumber_ancaman_ids']);
                }

                $createdIds[] = (int) $item->id;
                $createdKodes[] = $item->kode;
            }

            $this->auditService->record(
                'CREATE_ANCAMAN_BATCH',
                'ancaman',
                $createdIds[0],
                null,
                [
                    'jenis_ancaman_id' => (int) $validated['jenis_ancaman_id'],
                    'jumlah' => count($createdIds),
                    'ids' => $createdIds,
                    'kodes' => $createdKodes,
                ]
            );

            return Ancaman::query()
                ->with(['jenisAncaman', 'sumberAncaman'])
                ->whereIn('id', $createdIds)
                ->orderBy('id')
                ->get();
        });

        return response()->json([
            'message' => count($created) . ' ancaman berhasil ditambahkan secara batch.',
            'data' => $created,
        ], 201);
    }

    public function ancamanUpdate(Request $request, Ancaman $ancaman): JsonResponse
    {
        $this->ensureSuperAdmin($request);

        $validated = $request->validate([
            'jenis_ancaman_id' => ['sometimes', 'required', 'integer', 'exists:jenis_ancaman,id'],
            'kode' => ['sometimes', 'required', 'string', 'max:50', Rule::unique('ancaman', 'kode')->ignore($ancaman->id)],
            'nama' => ['sometimes', 'required', 'string', 'max:255'],
            'deskripsi' => ['nullable', 'string', 'max:2000'],
            'sumber_ancaman_ids' => ['nullable', 'array'],
            'sumber_ancaman_ids.*' => ['integer', 'exists:sumber_ancaman,id'],
        ]);

        $updateData = collect($validated)->except('sumber_ancaman_ids')->toArray();
        if (array_key_exists('deskripsi', $updateData)) {
            $updateData['deskripsi'] = $updateData['deskripsi'] ?? '';
        }

        $oldData = $ancaman->toArray();
        DB::transaction(function () use ($ancaman, $updateData, $validated, $oldData) {
            $ancaman->update($updateData);

            if (array_key_exists('sumber_ancaman_ids', $validated)) {
                $ancaman->sumberAncaman()->sync($validated['sumber_ancaman_ids'] ?? []);
            }

            $this->auditService->record('UPDATE_ANCAMAN', 'ancaman', (int) $ancaman->id, $oldData, $validated);
        });

        return response()->json([
            'message' => 'Ancaman berhasil diperbarui.',
            'data' => $ancaman->fresh(['jenisAncaman', 'sumberAncaman']),
        ]);
    }

    public function showAncaman(Ancaman $ancaman): JsonResponse
    {
        return response()->json([
            'data' => $ancaman->load(['jenisAncaman', 'sumberAncaman']),
        ]);
    }

    public function destroyAncaman(Request $request, Ancaman $ancaman): JsonResponse
    {
        $this->ensureSuperAdmin($request);

        if (Risiko::where('ancaman_id', $ancaman->id)->exists()) {
            return response()->json([
                'message' => 'Ancaman tidak dapat dihapus karena sudah digunakan pada identifikasi risiko.',
            ], 409);
        }

        $oldData = $ancaman->load('sumberAncaman:id,kode,nama')->toArray();
        DB::transaction(function () use ($ancaman, $oldData) {
            $id = (int) $ancaman->id;
            $ancaman->sumberAncaman()->detach();
            $ancaman->delete();
            $this->auditService->record('DELETE_ANCAMAN', 'ancaman', $id, $oldData, null);
        });

        return response()->json(['message' => 'Ancaman berhasil dihapus.']);
    }

    // --- Jenis Kerentanan (SUPER_ADMIN Write) ---
    public function jenisKerentananIndex(Request $request): JsonResponse
    {
        $query = JenisKerentanan::query();
        if ($request->filled('q')) {
            $q = $request->query('q');
            $query->where(function ($sub) use ($q) {
                $sub->where('kode', 'like', "%{$q}%")
                    ->orWhere('nama', 'like', "%{$q}%");
            });
        }

        return response()->json([
            'data' => $query->orderBy('kode')->get(),
        ]);
    }

    public function jenisKerentananStore(Request $request): JsonResponse
    {
        $this->ensureSuperAdmin($request);

        $validated = $request->validate([
            'kode' => ['required', 'string', 'max:50', Rule::unique('jenis_kerentanan', 'kode')],
            'nama' => ['required', 'string', 'max:255'],
            'deskripsi' => ['nullable', 'string'],
        ]);

        $item = JenisKerentanan::create($validated);

        $this->auditService->record('CREATE_JENIS_KERENTANAN', 'jenis_kerentanan', (int) $item->id, null, $validated);

        return response()->json(['message' => 'Jenis kerentanan berhasil dibuat.', 'data' => $item], 201);
    }

    public function jenisKerentananUpdate(Request $request, JenisKerentanan $jenisKerentanan): JsonResponse
    {
        $this->ensureSuperAdmin($request);

        $validated = $request->validate([
            'kode' => ['sometimes', 'required', 'string', 'max:50', Rule::unique('jenis_kerentanan', 'kode')->ignore($jenisKerentanan->id)],
            'nama' => ['sometimes', 'required', 'string', 'max:255'],
            'deskripsi' => ['nullable', 'string'],
        ]);

        $oldData = $jenisKerentanan->toArray();
        $jenisKerentanan->update($validated);

        $this->auditService->record('UPDATE_JENIS_KERENTANAN', 'jenis_kerentanan', (int) $jenisKerentanan->id, $oldData, $validated);

        return response()->json(['message' => 'Jenis kerentanan berhasil diperbarui.', 'data' => $jenisKerentanan]);
    }

    public function showJenisKerentanan(JenisKerentanan $jenisKerentanan): JsonResponse
    {
        return response()->json(['data' => $jenisKerentanan]);
    }

    public function destroyJenisKerentanan(Request $request, JenisKerentanan $jenisKerentanan): JsonResponse
    {
        $this->ensureSuperAdmin($request);

        if ($jenisKerentanan->kerentanan()->exists()) {
            return response()->json([
                'message' => 'Jenis kerentanan tidak dapat dihapus karena masih memiliki daftar kerentanan di dalamnya.',
            ], 409);
        }

        $oldData = $jenisKerentanan->toArray();
        DB::transaction(function () use ($jenisKerentanan, $oldData) {
            $id = (int) $jenisKerentanan->id;
            $jenisKerentanan->delete();
            $this->auditService->record('DELETE_JENIS_KERENTANAN', 'jenis_kerentanan', $id, $oldData, null);
        });

        return response()->json(['message' => 'Jenis kerentanan berhasil dihapus.']);
    }

    // --- Kerentanan (SUPER_ADMIN Write) ---
    public function kerentananIndex(Request $request): JsonResponse
    {
        $query = Kerentanan::query()->with('jenisKerentanan');

        if ($request->filled('jenis_kerentanan_id')) {
            $query->where('jenis_kerentanan_id', (int) $request->query('jenis_kerentanan_id'));
        }

        if ($request->filled('q')) {
            $q = $request->query('q');
            $query->where(function ($sub) use ($q) {
                $sub->where('kode', 'like', "%{$q}%")
                    ->orWhere('nama', 'like', "%{$q}%");
            });
        }

        if ($request->boolean('all')) {
            return response()->json([
                'data' => $query->orderBy('kode')->get(),
            ]);
        }

        $perPage = min(max((int) $request->query('per_page', 25), 1), 500);

        return response()->json($query->orderBy('kode')->paginate($perPage));
    }

    public function kerentananStore(Request $request): JsonResponse
    {
        $this->ensureSuperAdmin($request);

        $validated = $request->validate([
            'jenis_kerentanan_id' => ['required', 'integer', 'exists:jenis_kerentanan,id'],
            'kode' => ['required', 'string', 'max:50', Rule::unique('kerentanan', 'kode')],
            'nama' => ['required', 'string', 'max:255'],
            'deskripsi' => ['nullable', 'string', 'max:2000'],
        ]);

        $item = Kerentanan::create([
            'jenis_kerentanan_id' => $validated['jenis_kerentanan_id'],
            'kode' => $validated['kode'],
            'nama' => $validated['nama'],
            'deskripsi' => $validated['deskripsi'] ?? '',
        ]);

        $this->auditService->record('CREATE_KERENTANAN', 'kerentanan', (int) $item->id, null, $validated);

        return response()->json(['message' => 'Kerentanan berhasil dibuat.', 'data' => $item->load('jenisKerentanan')], 201);
    }

    public function kerentananBatch(Request $request): JsonResponse
    {
        $this->ensureSuperAdmin($request);
        $this->normalizeBatchItems($request);

        $validated = $request->validate([
            'jenis_kerentanan_id' => ['required', 'integer', 'exists:jenis_kerentanan,id'],
            'items' => ['required', 'array', 'min:1'],
            'items.*.kode' => ['required', 'string', 'max:50'],
            'items.*.nama' => ['required', 'string', 'max:255'],
            'items.*.deskripsi' => ['nullable', 'string', 'max:2000'],
        ]);

        $this->ensureUniqueBatchKodes(
            $validated['items'],
            Kerentanan::class,
            'katalog kerentanan'
        );

        $created = DB::transaction(function () use ($validated) {
            $createdIds = [];
            $createdKodes = [];

            foreach ($validated['items'] as $it) {
                $item = Kerentanan::create([
                    'jenis_kerentanan_id' => $validated['jenis_kerentanan_id'],
                    'kode' => $it['kode'],
                    'nama' => $it['nama'],
                    'deskripsi' => $it['deskripsi'] ?? '',
                ]);
                $createdIds[] = (int) $item->id;
                $createdKodes[] = $item->kode;
            }

            $this->auditService->record(
                'CREATE_KERENTANAN_BATCH',
                'kerentanan',
                $createdIds[0],
                null,
                [
                    'jenis_kerentanan_id' => (int) $validated['jenis_kerentanan_id'],
                    'jumlah' => count($createdIds),
                    'ids' => $createdIds,
                    'kodes' => $createdKodes,
                ]
            );

            return Kerentanan::query()
                ->with('jenisKerentanan')
                ->whereIn('id', $createdIds)
                ->orderBy('id')
                ->get();
        });

        return response()->json([
            'message' => count($created) . ' kerentanan berhasil ditambahkan secara batch.',
            'data' => $created,
        ], 201);
    }

    public function kerentananUpdate(Request $request, Kerentanan $kerentanan): JsonResponse
    {
        $this->ensureSuperAdmin($request);

        $validated = $request->validate([
            'jenis_kerentanan_id' => ['sometimes', 'required', 'integer', 'exists:jenis_kerentanan,id'],
            'kode' => ['sometimes', 'required', 'string', 'max:50', Rule::unique('kerentanan', 'kode')->ignore($kerentanan->id)],
            'nama' => ['sometimes', 'required', 'string', 'max:255'],
            'deskripsi' => ['nullable', 'string', 'max:2000'],
        ]);

        if (array_key_exists('deskripsi', $validated)) {
            $validated['deskripsi'] = $validated['deskripsi'] ?? '';
        }

        $oldData = $kerentanan->toArray();
        $kerentanan->update($validated);

        $this->auditService->record('UPDATE_KERENTANAN', 'kerentanan', (int) $kerentanan->id, $oldData, $validated);

        return response()->json(['message' => 'Kerentanan berhasil diperbarui.', 'data' => $kerentanan->fresh('jenisKerentanan')]);
    }

    public function showKerentanan(Kerentanan $kerentanan): JsonResponse
    {
        return response()->json([
            'data' => $kerentanan->load('jenisKerentanan'),
        ]);
    }

    public function destroyKerentanan(Request $request, Kerentanan $kerentanan): JsonResponse
    {
        $this->ensureSuperAdmin($request);

        if (Risiko::where('kerentanan_id', $kerentanan->id)->exists()) {
            return response()->json([
                'message' => 'Kerentanan tidak dapat dihapus karena sudah digunakan pada identifikasi risiko.',
            ], 409);
        }

        $oldData = $kerentanan->toArray();
        DB::transaction(function () use ($kerentanan, $oldData) {
            $id = (int) $kerentanan->id;
            $kerentanan->delete();
            $this->auditService->record('DELETE_KERENTANAN', 'kerentanan', $id, $oldData, null);
        });

        return response()->json(['message' => 'Kerentanan berhasil dihapus.']);
    }

    // --- Standar Kontrol (SUPER_ADMIN Write) ---
    public function standarKontrolIndex(Request $request): JsonResponse
    {
        $query = StandarKontrol::query();

        if ($request->filled('q')) {
            $q = $request->query('q');
            $query->where(function ($sub) use ($q) {
                $sub->where('kode', 'like', "%{$q}%")
                    ->orWhere('nama', 'like', "%{$q}%");
            });
        }

        return response()->json([
            'data' => $query->orderBy('kode')->get(),
        ]);
    }

    public function standarKontrolStore(Request $request): JsonResponse
    {
        $this->ensureSuperAdmin($request);

        $validated = $request->validate([
            'kode' => ['required', 'string', 'max:50', Rule::unique('standar_kontrol', 'kode')],
            'nama' => ['required', 'string', 'max:255'],
            'versi' => ['nullable', 'string', 'max:50'],
            'referensi' => ['nullable', 'string', 'max:255'],
            'file' => $this->standarKontrolFileRules(),
        ]);

        $data = collect($validated)->except('file')->toArray();
        if ($request->hasFile('file')) {
            $data = array_merge($data, $this->storeStandarKontrolDocument($request->file('file')));
        }

        $item = StandarKontrol::create($data);

        $this->auditService->record('CREATE_STANDAR_KONTROL', 'standar_kontrol', (int) $item->id, null, $data);

        return response()->json(['message' => 'Standar kontrol berhasil dibuat.', 'data' => $item], 201);
    }

    public function showStandarKontrol(StandarKontrol $standarKontrol): JsonResponse
    {
        return response()->json(['data' => $standarKontrol]);
    }

    public function standarKontrolUpdate(Request $request, StandarKontrol $standarKontrol): JsonResponse
    {
        $this->ensureSuperAdmin($request);

        $validated = $request->validate([
            'kode' => ['sometimes', 'required', 'string', 'max:50', Rule::unique('standar_kontrol', 'kode')->ignore($standarKontrol->id)],
            'nama' => ['sometimes', 'required', 'string', 'max:255'],
            'versi' => ['nullable', 'string', 'max:50'],
            'referensi' => ['nullable', 'string', 'max:255'],
            'file' => $this->standarKontrolFileRules(),
            'hapus_dokumen' => ['nullable', 'boolean'],
        ]);

        $updateData = collect($validated)->except(['file', 'hapus_dokumen'])->toArray();
        $oldData = $standarKontrol->toArray();
        $oldPath = $standarKontrol->dokumen_path;

        if ($request->hasFile('file')) {
            $updateData = array_merge($updateData, $this->storeStandarKontrolDocument($request->file('file')));
        } elseif ($request->boolean('hapus_dokumen')) {
            $updateData['dokumen_path'] = null;
            $updateData['dokumen_nama'] = null;
            $updateData['dokumen_mime'] = null;
            $updateData['dokumen_ukuran'] = null;
        }

        DB::transaction(function () use ($standarKontrol, $updateData, $oldData) {
            $standarKontrol->update($updateData);
            $this->auditService->record('UPDATE_STANDAR_KONTROL', 'standar_kontrol', (int) $standarKontrol->id, $oldData, $updateData);
        });

        if (($request->hasFile('file') || $request->boolean('hapus_dokumen')) && $oldPath) {
            Storage::disk('local')->delete($oldPath);
        }

        return response()->json(['message' => 'Standar kontrol berhasil diperbarui.', 'data' => $standarKontrol->fresh()]);
    }

    public function standarKontrolDestroy(Request $request, StandarKontrol $standarKontrol): JsonResponse
    {
        $this->ensureSuperAdmin($request);

        if ($standarKontrol->kontrol()->exists()) {
            return response()->json([
                'message' => 'Standar kontrol tidak dapat dihapus karena masih digunakan oleh kontrol keamanan.',
            ], 409);
        }

        $oldData = $standarKontrol->toArray();
        $dokumenPath = $standarKontrol->dokumen_path;

        DB::transaction(function () use ($standarKontrol, $oldData) {
            $id = (int) $standarKontrol->id;
            $standarKontrol->delete();
            $this->auditService->record('DELETE_STANDAR_KONTROL', 'standar_kontrol', $id, $oldData, null);
        });

        if ($dokumenPath) {
            Storage::disk('local')->delete($dokumenPath);
        }

        return response()->json(['message' => 'Standar kontrol berhasil dihapus.']);
    }

    public function standarKontrolPreview(StandarKontrol $standarKontrol)
    {
        $disk = Storage::disk('local');
        if (! $standarKontrol->dokumen_path || ! $disk->exists($standarKontrol->dokumen_path)) {
            abort(404, 'Dokumen standar kontrol tidak ditemukan.');
        }

        $safeFilename = str_replace(['"', '\\', '/'], '_', $standarKontrol->dokumen_nama ?: basename($standarKontrol->dokumen_path));

        return $disk->response(
            $standarKontrol->dokumen_path,
            $safeFilename,
            [
                'Content-Type' => $standarKontrol->dokumen_mime ?: 'application/octet-stream',
                'Content-Disposition' => 'inline; filename="' . $safeFilename . '"',
                'X-Content-Type-Options' => 'nosniff',
                'Cache-Control' => 'private, no-store',
            ]
        );
    }

    public function standarKontrolDownload(StandarKontrol $standarKontrol)
    {
        $disk = Storage::disk('local');
        if (! $standarKontrol->dokumen_path || ! $disk->exists($standarKontrol->dokumen_path)) {
            abort(404, 'Dokumen standar kontrol tidak ditemukan.');
        }

        return $disk->download(
            $standarKontrol->dokumen_path,
            $standarKontrol->dokumen_nama ?: basename($standarKontrol->dokumen_path),
            [
                'Content-Type' => $standarKontrol->dokumen_mime ?: 'application/octet-stream',
                'X-Content-Type-Options' => 'nosniff',
                'Cache-Control' => 'private, no-store',
            ]
        );
    }

    private function standarKontrolFileRules(): array
    {
        return [
            'nullable',
            'file',
            'max:10240',
            function (string $attribute, mixed $value, Closure $fail): void {
                if (! $value instanceof UploadedFile) {
                    $fail('Berkas dokumen tidak valid.');

                    return;
                }

                $ext = strtolower(trim((string) $value->getClientOriginalExtension()));
                if (! in_array($ext, ['pdf', 'doc', 'docx', 'jpg', 'jpeg', 'png', 'webp'], true)) {
                    $fail('Format berkas tidak didukung. Gunakan PDF, DOC, DOCX, JPG, JPEG, PNG, atau WEBP.');
                }
            },
        ];
    }

    private function storeStandarKontrolDocument(UploadedFile $file): array
    {
        $ext = strtolower(trim((string) $file->getClientOriginalExtension()));
        $path = Storage::disk('local')->putFileAs('standar-kontrol', $file, Str::uuid() . '.' . $ext);

        $clientMime = $file->getClientMimeType();
        $mimeMap = [
            'pdf' => 'application/pdf',
            'doc' => 'application/msword',
            'docx' => 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            'jpg' => 'image/jpeg',
            'jpeg' => 'image/jpeg',
            'png' => 'image/png',
            'webp' => 'image/webp',
        ];
        $mime = (is_string($clientMime) && trim($clientMime) !== '' && $clientMime !== 'application/octet-stream')
            ? trim($clientMime)
            : ($mimeMap[$ext] ?? 'application/octet-stream');

        return [
            'dokumen_path' => $path,
            'dokumen_nama' => Str::limit((string) $file->getClientOriginalName(), 255, ''),
            'dokumen_mime' => Str::limit($mime, 100, ''),
            'dokumen_ukuran' => (int) ($file->getSize() ?: 0),
        ];
    }

    private function normalizeBatchItems(Request $request): void
    {
        $items = $request->input('items');
        if (! is_array($items)) {
            return;
        }

        $normalized = collect($items)
            ->map(function ($item) {
                if (! is_array($item)) {
                    return $item;
                }
                if (array_key_exists('kode', $item) && is_string($item['kode'])) {
                    $item['kode'] = trim($item['kode']);
                }
                if (array_key_exists('nama', $item) && is_string($item['nama'])) {
                    $item['nama'] = trim($item['nama']);
                }

                return $item;
            })
            ->all();

        $request->merge(['items' => $normalized]);
    }

    /**
     * @param  array<int, array<string, mixed>>  $items
     * @param  class-string<Ancaman|Kerentanan>  $modelClass
     */
    private function ensureUniqueBatchKodes(array $items, string $modelClass, string $catalogLabel): void
    {
        $seen = [];
        $errors = [];

        foreach ($items as $idx => $item) {
            $kode = (string) ($item['kode'] ?? '');
            $upper = mb_strtoupper($kode);
            $rowNumber = $idx + 1;

            if (isset($seen[$upper])) {
                $errors["items.{$idx}.kode"][] = "Baris {$rowNumber}: Kode '{$kode}' duplikat dengan baris lain di form ini.";
            } else {
                $seen[$upper] = true;
            }
        }

        $upperList = array_keys($seen);
        if (! empty($upperList)) {
            $placeholders = implode(', ', array_fill(0, count($upperList), '?'));
            $existingUpper = $modelClass::query()
                ->whereRaw("UPPER(kode) IN ({$placeholders})", $upperList)
                ->pluck('kode')
                ->map(fn ($k) => mb_strtoupper((string) $k))
                ->all();

            $existingMap = array_flip($existingUpper);

            foreach ($items as $idx => $item) {
                $kode = (string) ($item['kode'] ?? '');
                $upper = mb_strtoupper($kode);
                $rowNumber = $idx + 1;

                if (isset($existingMap[$upper])) {
                    $errors["items.{$idx}.kode"][] = "Baris {$rowNumber}: Kode '{$kode}' sudah terdaftar di {$catalogLabel}.";
                }
            }
        }

        if (! empty($errors)) {
            throw ValidationException::withMessages($errors);
        }
    }

    private function ensureSuperAdmin(Request $request): void
    {
        $role = $this->roleScopeService->getActiveRoleCode($request->user());
        if ($role !== 'SUPER_ADMIN') {
            abort(response()->json(['message' => 'Hanya role SUPER_ADMIN yang memiliki wewenang mengelola master data ini.'], 403));
        }
    }
}
