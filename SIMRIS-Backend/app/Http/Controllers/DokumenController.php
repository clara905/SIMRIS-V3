<?php

namespace App\Http\Controllers;

use App\Http\Requests\StoreDokumenRequest;
use App\Http\Resources\DokumenResource;
use App\Models\Dokumen;
use App\Models\UnitOrganisasi;
use App\Services\AsetAccessService;
use App\Services\DokumenService;
use App\Services\RoleScopeService;
use App\Services\UnitAccessService;
use Closure;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;
use RuntimeException;

class DokumenController extends Controller
{
    public function __construct(
        private readonly AsetAccessService $asetAccessService,
        private readonly DokumenService $dokumenService,
        private readonly RoleScopeService $roleScopeService,
        private readonly UnitAccessService $unitAccessService,
    ) {}

    public function index(Request $request)
    {
        Gate::authorize('viewAny', Dokumen::class);

        $validated = $request->validate([
            'unit_id' => ['sometimes', 'integer'],
            'jenis' => ['sometimes', 'nullable', 'string', 'max:100'],
            'status_pemeriksaan' => ['sometimes', 'nullable', 'string', 'in:MENUNGGU_PEMERIKSAAN,DITERIMA,DITOLAK'],
            'q' => ['sometimes', 'nullable', 'string', 'max:255'],
            'search' => ['sometimes', 'nullable', 'string', 'max:255'],
        ]);

        $visibleIds = $this->unitAccessService
            ->getGovernanceReadableUnitIds($request->user());

        $baseQuery = Dokumen::query()
            ->whereHas('unitPemilik', function ($unitQuery) {
                $unitQuery
                    ->where('aktif', true)
                    ->whereIn('jenis', ['BIDANG', 'SUBBIDANG']);
            });

        if ($visibleIds !== null) {
            $baseQuery->whereIn('unit_pemilik_id', $visibleIds);
        }

        $jenisOptions = (clone $baseQuery)
            ->select('jenis')
            ->whereNotNull('jenis')
            ->where('jenis', '!=', '')
            ->distinct()
            ->orderBy('jenis')
            ->pluck('jenis')
            ->values()
            ->all();

        $query = (clone $baseQuery)
            ->with(['unitPemilik', 'pembuat']);

        if (isset($validated['unit_id'])) {
            $query->where(
                'unit_pemilik_id',
                $validated['unit_id']
            );
        }

        $jenisFilter = trim((string) ($validated['jenis'] ?? ''));
        if ($jenisFilter !== '' && strtoupper($jenisFilter) !== 'ALL') {
            $query->whereRaw('UPPER(jenis) = ?', [strtoupper($jenisFilter)]);
        }

        $statusFilter = trim((string) ($validated['status_pemeriksaan'] ?? ''));
        if ($statusFilter !== '' && strtoupper($statusFilter) !== 'ALL') {
            $query->where('status_pemeriksaan', strtoupper($statusFilter));
        }

        $searchKeyword = trim((string) ($validated['q'] ?? $validated['search'] ?? ''));
        if ($searchKeyword !== '') {
            $like = '%'.mb_strtolower($searchKeyword).'%';
            $query->where(function ($sub) use ($like): void {
                $sub->whereRaw('LOWER(judul) LIKE ?', [$like])
                    ->orWhereRaw('LOWER(kode) LIKE ?', [$like])
                    ->orWhereRaw('LOWER(nama_file_asli) LIKE ?', [$like]);
            });
        }

        return DokumenResource::collection(
            $query->orderByDesc('dibuat_pada')
                ->paginate(15)
        )->additional([
            'jenis_options' => $jenisOptions,
        ]);
    }

    public function show(Dokumen $dokumen)
    {
        Gate::authorize('view', $dokumen);

        return new DokumenResource(
            $dokumen->load(['unitPemilik', 'pembuat'])
        );
    }

    public function store(StoreDokumenRequest $request)
    {
        Gate::authorize('create', Dokumen::class);

        $validated = $request->validated();

        $unit = UnitOrganisasi::query()
            ->whereKey($validated['unit_pemilik_id'])
            ->where('aktif', true)
            ->first();

        if (! $unit || ! in_array($unit->jenis, ['SUBBIDANG', 'SUBBAGIAN'], true)) {
            if ($unit && (int) $unit->id !== (int) $this->roleScopeService->getEffectiveUnitId($request->user())) {
                abort(403, 'Anda tidak berwenang mengunggah dokumen untuk unit ini.');
            }

            throw ValidationException::withMessages([
                'unit_pemilik_id' => 'Unit pemilik harus merupakan SUBBIDANG atau SUBBAGIAN aktif.',
            ]);
        }

        if ((int) $unit->id !== (int) $this->roleScopeService->getEffectiveUnitId($request->user())) {
            abort(403, 'Anda tidak berwenang mengunggah dokumen untuk unit ini.');
        }

        try {
            $dokumen = $this->dokumenService->upload(
                $request->user(),
                $unit,
                $validated['file'],
                $validated['judul'],
                $validated['jenis'],
                $validated['kode'] ?? null
            );
        } catch (UniqueConstraintViolationException) {
            return response()->json([
                'message' => 'Kode dokumen sudah terdaftar atau terjadi duplikasi kunci penyimpanan dokumen. Silakan coba lagi.',
            ], 409);
        } catch (RuntimeException $exception) {
            return response()->json([
                'message' => $exception->getMessage() ?: 'Berkas dokumen gagal disimpan ke penyimpanan privat.',
            ], 422);
        }

        return (new DokumenResource($dokumen))
            ->response()
            ->setStatusCode(201);
    }

    public function preview(Dokumen $dokumen)
    {
        Gate::authorize('view', $dokumen);

        return $this->dokumenService->preview($dokumen);
    }

    public function download(Request $request, Dokumen $dokumen)
    {
        Gate::authorize('view', $dokumen);

        if ($request->boolean('inline')) {
            return $this->dokumenService->preview($dokumen);
        }

        return $this->dokumenService->download($dokumen);
    }

    public function update(Request $request, Dokumen $dokumen)
    {
        Gate::authorize('update', $dokumen);

        $validated = $request->validate([
            'judul' => ['required', 'string', 'max:255'],
            'jenis' => ['required', 'string', 'max:100'],
            'file' => [
                'nullable',
                'file',
                'max:10240',
                function (string $attribute, mixed $value, Closure $fail): void {
                    if (! $value instanceof UploadedFile) {
                        $fail('Berkas yang diunggah tidak valid.');

                        return;
                    }

                    $ext = strtolower(trim((string) $value->getClientOriginalExtension()));
                    if (! in_array($ext, ['pdf', 'jpg', 'jpeg', 'png', 'webp'], true)) {
                        $fail('Format berkas tidak didukung. Hanya file PDF, JPG, JPEG, PNG, atau WEBP yang diperbolehkan.');
                    }
                },
            ],
        ]);

        try {
            $updated = $this->dokumenService->update(
                $dokumen,
                $validated['judul'],
                $validated['jenis'],
                $request->file('file')
            );
        } catch (RuntimeException $exception) {
            return response()->json([
                'message' => $exception->getMessage() ?: 'Berkas dokumen gagal diperbarui.',
            ], 422);
        }

        return new DokumenResource($updated);
    }

    public function examine(Request $request, Dokumen $dokumen)
    {
        Gate::authorize('examine', $dokumen);

        $validated = $request->validate([
            'status_pemeriksaan' => ['required', 'string', 'in:DITERIMA,DITOLAK'],
            'catatan' => ['nullable', 'string', 'max:1000', 'required_if:status_pemeriksaan,DITOLAK'],
        ], [
            'catatan.required_if' => 'Catatan alasan wajib diisi jika dokumen ditolak.',
        ]);

        $updated = $this->dokumenService->examine(
            $dokumen,
            $validated['status_pemeriksaan'],
            $validated['catatan'] ?? null
        );

        return response()->json([
            'message' => $validated['status_pemeriksaan'] === 'DITERIMA'
                ? 'Dokumen berhasil diperiksa dan dinyatakan DITERIMA.'
                : 'Dokumen dinyatakan DITOLAK.',
            'data' => new DokumenResource($updated),
        ]);
    }

    public function destroy(Dokumen $dokumen)
    {
        Gate::authorize('delete', $dokumen);

        $this->dokumenService->delete($dokumen);

        return response()->json([
            'message' => 'Dokumen berhasil dihapus.',
        ]);
    }
}
