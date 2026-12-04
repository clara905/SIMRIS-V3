<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreRencanaPenangananRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'kode' => ['required', 'string', 'max:100'],
            'uraian' => ['required', 'string', 'max:5000'],
            'pic_id' => ['required', 'integer', 'exists:pegawai,id'],
            'target_selesai' => ['required', 'date'],
            'kategori_penanganan' => [
                'required',
                'string',
                Rule::in(['HINDARI', 'MITIGASI', 'ALIH_BAGI', 'TERIMA']),
            ],
            'risiko_ids' => ['required', 'array', 'min:1'],
            'risiko_ids.*' => ['required', 'integer', 'exists:risiko,id', 'distinct'],
        ];
    }
}
