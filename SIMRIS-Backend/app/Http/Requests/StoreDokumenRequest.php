<?php

namespace App\Http\Requests;

use App\Models\Dokumen;
use Closure;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

class StoreDokumenRequest extends FormRequest
{
    public function authorize(): bool
    {
        $user = $this->user();

        return $user !== null && Gate::forUser($user)->allows('create', Dokumen::class);
    }

    public function rules(): array
    {
        return [
            'unit_pemilik_id' => [
                'required',
                'integer',
                'exists:unit_organisasi,id',
            ],
            'kode' => [
                'nullable',
                'string',
                'max:100',
                Rule::unique('dokumen', 'kode'),
            ],
            'judul' => ['required', 'string', 'max:255'],
            'jenis' => ['required', 'string', 'max:100'],
            'file' => [
                'required',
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
        ];
    }

    public function messages(): array
    {
        return [
            'unit_pemilik_id.required' => 'Unit pemilik (Subbidang) wajib dipilih.',
            'unit_pemilik_id.integer' => 'ID unit pemilik dokumen tidak valid.',
            'unit_pemilik_id.exists' => 'Unit pemilik dokumen tidak ditemukan.',
            'kode.string' => 'Kode dokumen harus berupa teks.',
            'kode.max' => 'Kode dokumen maksimal 100 karakter.',
            'kode.unique' => 'Kode dokumen sudah digunakan. Gunakan kode lain atau kosongkan untuk pembuatan kode otomatis.',
            'judul.required' => 'Judul dokumen wajib diisi.',
            'judul.max' => 'Judul dokumen maksimal 255 karakter.',
            'jenis.required' => 'Jenis dokumen wajib diisi.',
            'jenis.max' => 'Jenis dokumen maksimal 100 karakter.',
            'file.required' => 'Berkas dokumen wajib dipilih.',
            'file.uploaded' => 'Berkas gagal diunggah karena ukuran file melebihi batas maksimal server PHP.',
            'file.file' => 'Berkas yang diunggah tidak valid.',
            'file.max' => 'Ukuran berkas maksimal 10 MB.',
        ];
    }
}
