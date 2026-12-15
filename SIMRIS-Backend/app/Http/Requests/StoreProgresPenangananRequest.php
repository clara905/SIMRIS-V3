<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class StoreProgresPenangananRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'uraian' => ['required', 'string', 'max:5000'],
            'hasil' => ['required', 'string', 'max:5000'],
            'kendala' => ['required', 'string', 'max:5000'],
            'status' => ['required', 'string', 'in:SEDANG_DILAKSANAKAN,SELESAI'],
            'file' => ['sometimes', 'nullable', 'file', 'mimes:jpg,jpeg,png,webp,pdf', 'max:10240'],
            'keterangan_bukti' => ['nullable', 'string', 'max:2000'],
            'bukti_files' => ['sometimes', 'array', 'max:10'],
            'bukti_files.*.file' => ['required', 'file', 'mimes:jpg,jpeg,png,webp,pdf', 'max:10240'],
            'bukti_files.*.keterangan' => ['nullable', 'string', 'max:2000'],
            'bukti' => ['sometimes', 'array', 'max:10'],
            'bukti.*.dokumen_id' => [
                'required',
                'integer',
                'exists:dokumen,id',
                'distinct',
            ],
            'bukti.*.keterangan' => ['required', 'string', 'max:2000'],
        ];
    }
}
