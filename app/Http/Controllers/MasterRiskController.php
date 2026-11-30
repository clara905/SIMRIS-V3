<?php

namespace App\Http\Controllers;

use App\Models\Ancaman;
use App\Models\JenisAncaman;
use App\Models\JenisKerentanan;
use App\Models\Kerentanan;
use App\Models\StandarKontrol;
use App\Models\SumberAncaman;
use App\Services\AuditService;
use App\Services\RoleScopeService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class MasterRiskController extends Controller
{
    public function __construct(
        private readonly RoleScopeService $roleScopeService,
        private readonly AuditService $auditService,
    ) {}

    // --- Sumber Ancaman (Read-Only Murni) ---
    public function sumberAncaman(Request $request): JsonResponse
    {
        return response()->json([
            'data' => SumberAncaman::orderBy('kode')->get(),
        ]);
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

    // --- Ancaman (SUPER_ADMIN Write) ---
    public function ancamanIndex(Request $request): JsonResponse
    {
        $query = Ancaman::query()->with('jenisAncaman');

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

        $perPage = min((int) $request->query('per_page', 25), 100);

        return response()->json($query->orderBy('kode')->paginate($perPage));
    }

    public function ancamanStore(Request $request): JsonResponse
    {
        $this->ensureSuperAdmin($request);

        $validated = $request->validate([
            'jenis_ancaman_id' => ['required', 'integer', 'exists:jenis_ancaman,id'],
            'kode' => ['required', 'string', 'max:50', Rule::unique('ancaman', 'kode')],
            'nama' => ['required', 'string', 'max:255'],
            'deskripsi' => ['nullable', 'string'],
        ]);

        $item = Ancaman::create($validated);

        $this->auditService->record('CREATE_ANCAMAN', 'ancaman', (int) $item->id, null, $validated);

        return response()->json(['message' => 'Ancaman berhasil dibuat.', 'data' => $item->load('jenisAncaman')], 201);
    }

    public function ancamanUpdate(Request $request, Ancaman $ancaman): JsonResponse
    {
        $this->ensureSuperAdmin($request);

        $validated = $request->validate([
            'jenis_ancaman_id' => ['sometimes', 'required', 'integer', 'exists:jenis_ancaman,id'],
            'kode' => ['sometimes', 'required', 'string', 'max:50', Rule::unique('ancaman', 'kode')->ignore($ancaman->id)],
            'nama' => ['sometimes', 'required', 'string', 'max:255'],
            'deskripsi' => ['nullable', 'string'],
        ]);

        $oldData = $ancaman->toArray();
        $ancaman->update($validated);

        $this->auditService->record('UPDATE_ANCAMAN', 'ancaman', (int) $ancaman->id, $oldData, $validated);

        return response()->json(['message' => 'Ancaman berhasil diperbarui.', 'data' => $ancaman->fresh('jenisAncaman')]);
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

        $perPage = min((int) $request->query('per_page', 25), 100);

        return response()->json($query->orderBy('kode')->paginate($perPage));
    }

    public function kerentananStore(Request $request): JsonResponse
    {
        $this->ensureSuperAdmin($request);

        $validated = $request->validate([
            'jenis_kerentanan_id' => ['required', 'integer', 'exists:jenis_kerentanan,id'],
            'kode' => ['required', 'string', 'max:50', Rule::unique('kerentanan', 'kode')],
            'nama' => ['required', 'string', 'max:255'],
            'deskripsi' => ['nullable', 'string'],
        ]);

        $item = Kerentanan::create($validated);

        $this->auditService->record('CREATE_KERENTANAN', 'kerentanan', (int) $item->id, null, $validated);

        return response()->json(['message' => 'Kerentanan berhasil dibuat.', 'data' => $item->load('jenisKerentanan')], 201);
    }

    public function kerentananUpdate(Request $request, Kerentanan $kerentanan): JsonResponse
    {
        $this->ensureSuperAdmin($request);

        $validated = $request->validate([
            'jenis_kerentanan_id' => ['sometimes', 'required', 'integer', 'exists:jenis_kerentanan,id'],
            'kode' => ['sometimes', 'required', 'string', 'max:50', Rule::unique('kerentanan', 'kode')->ignore($kerentanan->id)],
            'nama' => ['sometimes', 'required', 'string', 'max:255'],
            'deskripsi' => ['nullable', 'string'],
        ]);

        $oldData = $kerentanan->toArray();
        $kerentanan->update($validated);

        $this->auditService->record('UPDATE_KERENTANAN', 'kerentanan', (int) $kerentanan->id, $oldData, $validated);

        return response()->json(['message' => 'Kerentanan berhasil diperbarui.', 'data' => $kerentanan->fresh('jenisKerentanan')]);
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
        ]);

        $item = StandarKontrol::create($validated);

        $this->auditService->record('CREATE_STANDAR_KONTROL', 'standar_kontrol', (int) $item->id, null, $validated);

        return response()->json(['message' => 'Standar kontrol berhasil dibuat.', 'data' => $item], 201);
    }

    public function standarKontrolUpdate(Request $request, StandarKontrol $standarKontrol): JsonResponse
    {
        $this->ensureSuperAdmin($request);

        $validated = $request->validate([
            'kode' => ['sometimes', 'required', 'string', 'max:50', Rule::unique('standar_kontrol', 'kode')->ignore($standarKontrol->id)],
            'nama' => ['sometimes', 'required', 'string', 'max:255'],
            'versi' => ['nullable', 'string', 'max:50'],
            'referensi' => ['nullable', 'string', 'max:255'],
        ]);

        $oldData = $standarKontrol->toArray();
        $standarKontrol->update($validated);

        $this->auditService->record('UPDATE_STANDAR_KONTROL', 'standar_kontrol', (int) $standarKontrol->id, $oldData, $validated);

        return response()->json(['message' => 'Standar kontrol berhasil diperbarui.', 'data' => $standarKontrol]);
    }

    private function ensureSuperAdmin(Request $request): void
    {
        $role = $this->roleScopeService->getActiveRoleCode($request->user());
        if ($role !== 'SUPER_ADMIN') {
            abort(response()->json(['message' => 'Hanya role SUPER_ADMIN yang memiliki wewenang mengelola master data ini.'], 403));
        }
    }
}
