<?php

namespace App\Http\Controllers;

use App\Http\Resources\AsetResource;
use App\Models\Aset;
use App\Models\RisikoAset;
use App\Services\AsetAccessService;
use App\Services\AuditService;
use App\Services\InventarisSyncService;
use App\Services\RoleScopeService;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Throwable;

class AsetController extends Controller
{
    public function __construct(
        private readonly AsetAccessService $asetAccessService,
        private readonly AuditService $auditService,
        private readonly InventarisSyncService $inventarisSyncService,
        private readonly RoleScopeService $roleScopeService
    ) {}

    public function syncInventaris(Request $request)
    {
        $user = $request->user();
        $role = $this->roleScopeService->getActiveRoleCode($user);

        if (! in_array($role, ['KASUB', 'SUPER_ADMIN'], true)) {
            return response()->json([
                'message' => 'Hanya KASUB atau SUPER_ADMIN yang dapat menyinkronkan inventaris eksternal.',
            ], 403);
        }

        $unitId = $role === 'KASUB'
            ? $this->roleScopeService->getEffectiveUnitId($user)
            : (int) ($request->input('unit_pemilik_id')
                ?: \App\Models\UnitOrganisasi::query()
                    ->where('jenis', 'SUBBIDANG')
                    ->where('aktif', true)
                    ->orderBy('id')
                    ->value('id'));

        if (! $unitId) {
            return response()->json([
                'message' => 'Unit pemilik aset (SUBBIDANG aktif) tidak ditemukan.',
            ], 422);
        }

        $result = $this->inventarisSyncService->syncFromSstockBrg((int) $unitId);

        return response()->json([
            'message' => "Sinkronisasi inventaris berhasil ({$result['created']} baru, {$result['updated']} diperbarui).",
            'data' => $result,
        ]);
    }

    public function index(Request $request)
    {
        Gate::authorize('viewAny', Aset::class);

        $query = $this->asetAccessService
            ->scopeVisibleAssets(Aset::query(), $request->user());

        if ($request->filled('q')) {
            $keyword = trim($request->string('q')->toString());

            $query->where(function ($builder) use ($keyword) {
                $builder->where('kode_aset', 'like', "%{$keyword}%")
                    ->orWhere('nama', 'like', "%{$keyword}%")
                    ->orWhere('merk', 'like', "%{$keyword}%")
                    ->orWhere('nomor_seri', 'like', "%{$keyword}%");

                if (ctype_digit($keyword)) {
                    $builder->orWhere('idx', (int) $keyword);
                }
            });
        }

        foreach (['kategori_id', 'kondisi', 'status'] as $filter) {
            if ($request->filled($filter)) {
                $query->where($filter, $request->input($filter));
            }
        }

        $assets = $query
            ->with([
                'sumberAset',
                'unitPemilik.parentUnit',
                'kategori',
                'klasifikasiInformasi',
                'penugasan' => fn ($q) => $q->with('pegawai')->orderByDesc('mulai')->orderByDesc('id'),
            ])
            ->orderBy('nama')
            ->paginate((int) min($request->integer('per_page', 20), 100))
            ->withQueryString();

        if ($request->filled('periode_id') && $assets->count() > 0) {
            $currentPeriodeId = (int) $request->input('periode_id');
            $asetIds = $assets->getCollection()->pluck('idx')->all();
            $lockedRows = DB::table('risiko_aset')
                ->join('risiko', 'risiko.id', '=', 'risiko_aset.risiko_id')
                ->join('asesmen_risiko', 'asesmen_risiko.id', '=', 'risiko.asesmen_id')
                ->join('periode_penilaian', 'periode_penilaian.id', '=', 'asesmen_risiko.periode_id')
                ->whereIn('risiko_aset.aset_idx', $asetIds)
                ->where('asesmen_risiko.periode_id', '!=', $currentPeriodeId)
                ->whereIn('periode_penilaian.status', ['SELESAI', 'DITUTUP'])
                ->select('risiko_aset.aset_idx', 'periode_penilaian.nama_periode')
                ->get()
                ->keyBy('aset_idx');

            $assets->getCollection()->transform(function (Aset $aset) use ($lockedRows) {
                $locked = $lockedRows->get($aset->idx);
                $aset->setAttribute('terkunci_periode_selesai', $locked !== null);
                $aset->setAttribute('periode_selesai_nama', $locked?->nama_periode);
                return $aset;
            });
        }

        return AsetResource::collection($assets);
    }

    public function store(Request $request)
    {
        Gate::authorize('create', Aset::class);

        $validated = $request->validate([
            'sumber_id' => ['required', 'integer', 'exists:sumber_aset,id'],
            'external_id' => ['nullable', 'string', 'max:255'],
            'unit_pemilik_id' => ['required', 'integer', 'exists:unit_organisasi,id'],
            'kategori_id' => ['required', 'integer', 'exists:kategori_aset,id'],
            'klasifikasi_informasi_id' => ['required', 'integer', 'exists:klasifikasi_informasi,id'],
            'kode_aset' => ['nullable', 'string', 'max:255', 'unique:aset,kode_aset'],
            'nama' => ['required', 'string', 'max:255'],
            'deskripsi' => ['required', 'string'],
            'merk' => ['required', 'string', 'max:150'],
            'nomor_seri' => ['nullable', 'string', 'max:255'],
            'jumlah' => ['required', 'integer', 'min:1'],
            'kondisi' => ['required', 'string', 'max:50'],
            'lokasi' => ['required', 'string', 'max:255'],
            'tanggal_pengadaan' => ['required', 'date'],
            'status' => ['required', 'string', 'max:50'],
            'bukti_kondisi' => $this->buktiKondisiValidationRules(),
        ], $this->mediaValidationMessages());

        if (! $this->asetAccessService->canManageUnit(
            $request->user(),
            (int) $validated['unit_pemilik_id']
        )) {
            return response()->json([
                'message' => 'Unit pemilik aset bukan SUBBIDANG dalam scope aktif Anda.',
            ], 403);
        }

        $asetData = collect($validated)->except(['bukti_kondisi'])->all();
        $newFilePath = null;

        if ($request->hasFile('bukti_kondisi')) {
            $media = $this->storeBuktiKondisiFile(
                $request->file('bukti_kondisi'),
                (int) $validated['unit_pemilik_id']
            );
            $newFilePath = $media['bukti_kondisi_path'];
            $asetData = array_merge($asetData, $media);
        }

        try {
            $aset = DB::transaction(function () use ($asetData) {
                $rawKodeAset = isset($asetData['kode_aset']) ? trim((string) $asetData['kode_aset']) : '';
                $autoGenerateKode = $rawKodeAset === '';

                if ($autoGenerateKode) {
                    $asetData['kode_aset'] = 'TMP-' . Str::uuid();
                } else {
                    $asetData['kode_aset'] = $rawKodeAset;
                }

                $aset = Aset::query()->create($asetData);

                if ($autoGenerateKode) {
                    $aset->kode_aset = (string) $aset->idx;
                    $aset->save();
                }

                $this->auditService->record(
                    'CREATE_ASET',
                    'aset',
                    (int) $aset->idx,
                    null,
                    $this->assetSnapshot($aset),
                    'Inventaris aset dibuat.'
                );

                return $aset;
            });
        } catch (Throwable $exception) {
            if ($newFilePath !== null) {
                Storage::disk('public')->delete($newFilePath);
            }

            throw $exception;
        }

        $aset->load([
            'sumberAset',
            'unitPemilik',
            'kategori',
            'klasifikasiInformasi',
        ]);

        return (new AsetResource($aset))
            ->response()
            ->setStatusCode(201);
    }

    public function show(Aset $aset)
    {
        Gate::authorize('view', $aset);

        $aset->load([
            'sumberAset',
            'unitPemilik.parentUnit',
            'kategori',
            'klasifikasiInformasi',
            'penugasan.pegawai',
        ]);

        return new AsetResource($aset);
    }

    public function update(Request $request, Aset $aset)
    {
        Gate::authorize('update', $aset);

        $validated = $request->validate([
            'sumber_id' => ['sometimes', 'required', 'integer', 'exists:sumber_aset,id'],
            'external_id' => ['sometimes', 'nullable', 'string', 'max:255'],
            'unit_pemilik_id' => ['prohibited'],
            'kategori_id' => ['sometimes', 'required', 'integer', 'exists:kategori_aset,id'],
            'klasifikasi_informasi_id' => ['sometimes', 'required', 'integer', 'exists:klasifikasi_informasi,id'],
            'kode_aset' => [
                'sometimes',
                'nullable',
                'string',
                'max:255',
                Rule::unique('aset', 'kode_aset')->ignore($aset->idx, 'idx'),
            ],
            'nama' => ['sometimes', 'required', 'string', 'max:255'],
            'deskripsi' => ['sometimes', 'required', 'string'],
            'merk' => ['sometimes', 'required', 'string', 'max:150'],
            'nomor_seri' => ['sometimes', 'nullable', 'string', 'max:255'],
            'jumlah' => ['sometimes', 'required', 'integer', 'min:1'],
            'kondisi' => ['sometimes', 'required', 'string', 'max:50'],
            'lokasi' => ['sometimes', 'required', 'string', 'max:255'],
            'tanggal_pengadaan' => ['sometimes', 'required', 'date'],
            'status' => ['sometimes', 'required', 'string', 'max:50'],
            'bukti_kondisi' => $this->buktiKondisiValidationRules(),
            'hapus_bukti_kondisi' => [
                'nullable',
                Rule::in([true, false, 0, 1, '0', '1', 'true', 'false']),
            ],
        ], $this->mediaValidationMessages());

        $newFilePath = null;
        $newMedia = null;
        $shouldDeleteProof = $request->boolean('hapus_bukti_kondisi');

        if ($request->hasFile('bukti_kondisi')) {
            $newMedia = $this->storeBuktiKondisiFile(
                $request->file('bukti_kondisi'),
                (int) $aset->unit_pemilik_id
            );
            $newFilePath = $newMedia['bukti_kondisi_path'];
        }

        $oldPathToDelete = null;

        try {
            $updatedAset = DB::transaction(function () use (
                $aset,
                $validated,
                $request,
                $newMedia,
                $shouldDeleteProof,
                &$oldPathToDelete
            ) {
                $lockedAset = Aset::query()
                    ->whereKey($aset->getKey())
                    ->lockForUpdate()
                    ->firstOrFail();

                if ($lockedAset->external_id !== null) {
                    $externalFields = [
                        'sumber_id',
                        'external_id',
                        'kode_aset',
                        'nama',
                        'deskripsi',
                        'merk',
                        'nomor_seri',
                        'jumlah',
                        'kondisi',
                        'lokasi',
                        'tanggal_pengadaan',
                    ];

                    foreach ($externalFields as $field) {
                        if ($request->has($field)) {
                            abort(
                                409,
                                "Field [{$field}] tidak dapat diubah secara manual pada aset hasil sinkronisasi eksternal."
                            );
                        }
                    }
                }

                $updateData = collect($validated)
                    ->except(['bukti_kondisi', 'hapus_bukti_kondisi'])
                    ->all();

                if (array_key_exists('kode_aset', $updateData)) {
                    $trimmedKode = trim((string) ($updateData['kode_aset'] ?? ''));
                    $updateData['kode_aset'] = $trimmedKode !== '' ? $trimmedKode : (string) $lockedAset->idx;
                }

                if ($newMedia !== null) {
                    if ($lockedAset->bukti_kondisi_path) {
                        $oldPathToDelete = $lockedAset->bukti_kondisi_path;
                    }
                    $updateData = array_merge($updateData, $newMedia);
                } elseif ($shouldDeleteProof) {
                    if ($lockedAset->bukti_kondisi_path) {
                        $oldPathToDelete = $lockedAset->bukti_kondisi_path;
                    }
                    $updateData = array_merge($updateData, [
                        'bukti_kondisi_path' => null,
                        'bukti_kondisi_nama' => null,
                        'bukti_kondisi_mime' => null,
                    ]);
                }

                $dataLama = $this->assetSnapshot($lockedAset);

                $lockedAset->update($updateData);
                $dataBaru = $this->assetSnapshot($lockedAset->fresh());

                $this->auditService->record(
                    'UPDATE_ASET',
                    'aset',
                    (int) $lockedAset->idx,
                    $dataLama,
                    $dataBaru,
                    'Data inventaris aset diperbarui.'
                );

                return $lockedAset->fresh();
            });
        } catch (Throwable $exception) {
            if ($newFilePath !== null) {
                Storage::disk('public')->delete($newFilePath);
            }

            throw $exception;
        }

        if ($oldPathToDelete !== null && $oldPathToDelete !== $newFilePath) {
            Storage::disk('public')->delete($oldPathToDelete);
        }

        $updatedAset->load([
            'sumberAset',
            'unitPemilik',
            'kategori',
            'klasifikasiInformasi',
        ]);

        return new AsetResource($updatedAset);
    }

    public function destroy(Aset $aset)
    {
        Gate::authorize('delete', $aset);

        DB::transaction(function () use ($aset) {
            $lockedAset = Aset::query()
                ->whereKey($aset->getKey())
                ->lockForUpdate()
                ->firstOrFail();

            if ($lockedAset->external_id !== null) {
                abort(
                    409,
                    'Aset hasil sinkronisasi eksternal tidak dapat dihapus secara manual.'
                );
            }

            if ($lockedAset->penugasan()->exists()) {
                abort(
                    409,
                    'Aset tidak dapat dihapus karena memiliki riwayat penugasan.'
                );
            }

            if (RisikoAset::query()->where('aset_idx', $lockedAset->idx)->exists()) {
                abort(
                    409,
                    'Aset tidak dapat dihapus karena tercatat dalam identifikasi risiko.'
                );
            }

            $snapshot = $this->assetSnapshot($lockedAset);

            $this->auditService->record(
                'DELETE_ASET',
                'aset',
                (int) $lockedAset->idx,
                $snapshot,
                null,
                'Inventaris aset dihapus.'
            );

            $lockedAset->delete();
        });

        return response()->json([
            'message' => 'Aset berhasil dihapus.',
        ]);
    }

    private function assetSnapshot(Aset $aset): array
    {
        $fields = [
            'idx',
            'sumber_id',
            'external_id',
            'unit_pemilik_id',
            'kategori_id',
            'klasifikasi_informasi_id',
            'kode_aset',
            'nama',
            'deskripsi',
            'merk',
            'nomor_seri',
            'jumlah',
            'kondisi',
            'bukti_kondisi_path',
            'bukti_kondisi_nama',
            'bukti_kondisi_mime',
            'lokasi',
            'tanggal_pengadaan',
            'status',
            'last_synced_at',
            'dibuat_pada',
            'diperbarui_pada',
        ];

        return array_intersect_key(
            $aset->getAttributes(),
            array_flip($fields)
        );
    }

    private function buktiKondisiValidationRules(): array
    {
        return [
            'nullable',
            'file',
            'max:51200',
            function (string $attribute, mixed $value, Closure $fail): void {
                if (! $value instanceof UploadedFile) {
                    $fail('Bukti kondisi harus berupa berkas yang valid.');

                    return;
                }

                $ext = strtolower(trim((string) $value->getClientOriginalExtension()));
                if (! in_array($ext, ['jpg', 'jpeg', 'png', 'webp', 'mp4', 'webm', 'mov'], true)) {
                    $fail('Format bukti kondisi tidak didukung. Gunakan JPG, JPEG, PNG, WEBP, MP4, WEBM, atau MOV.');
                }
            },
        ];
    }

    private function mediaValidationMessages(): array
    {
        return [
            'bukti_kondisi.file' => 'Bukti kondisi harus berupa berkas yang valid.',
            'bukti_kondisi.uploaded' => 'Bukti kondisi gagal diunggah karena melebihi batas ukuran server PHP.',
            'bukti_kondisi.max' => 'Ukuran bukti kondisi maksimal 50 MB.',
        ];
    }

    /**
     * @return array{bukti_kondisi_path: string, bukti_kondisi_nama: string, bukti_kondisi_mime: string}
     */
    private function storeBuktiKondisiFile(UploadedFile $file, int $unitId): array
    {
        $ext = strtolower(trim((string) $file->getClientOriginalExtension()));
        $filename = Str::uuid().'.'.$ext;
        $directory = 'aset-bukti/'.$unitId;
        $path = Storage::disk('public')->putFileAs($directory, $file, $filename);

        if (! $path) {
            abort(422, 'Gagal menyimpan file bukti kondisi aset.');
        }

        $clientMime = strtolower(trim((string) $file->getClientMimeType()));
        $canonicalMime = match ($ext) {
            'jpg', 'jpeg' => 'image/jpeg',
            'png' => 'image/png',
            'webp' => 'image/webp',
            'mp4' => 'video/mp4',
            'webm' => 'video/webm',
            'mov' => 'video/quicktime',
            default => 'application/octet-stream',
        };

        $isVideoExt = in_array($ext, ['mp4', 'webm', 'mov'], true);
        $isImageExt = in_array($ext, ['jpg', 'jpeg', 'png', 'webp'], true);

        $mime = ($isVideoExt && str_starts_with($clientMime, 'video/'))
            || ($isImageExt && str_starts_with($clientMime, 'image/'))
            ? $clientMime
            : $canonicalMime;

        return [
            'bukti_kondisi_path' => $path,
            'bukti_kondisi_nama' => Str::limit($file->getClientOriginalName() ?: $filename, 255, ''),
            'bukti_kondisi_mime' => Str::limit($mime, 100, ''),
        ];
    }
}
