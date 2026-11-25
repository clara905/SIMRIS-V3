<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class StoreRisikoRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'aset_idx' => ['required', 'integer', 'exists:aset,idx'],
            'ancaman_id' => ['required', 'integer', 'exists:ancaman,id'],
            'sumber_ancaman_id' => ['required', 'integer', 'exists:sumber_ancaman,id'],
            'kerentanan_id' => ['required', 'integer', 'exists:kerentanan,id'],
            'pemilik_risiko_id' => ['required', 'integer', 'exists:pegawai,id'],
            'kode' => ['required', 'string', 'max:100'],
            'skenario' => ['required', 'string'],
            'uraian_kerentanan' => ['required', 'string'],
            'uraian_dampak' => ['required', 'string'],
            'arah_dampak' => ['required', 'boolean'],
        ];
    }
}
