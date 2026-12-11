<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class ApprovePengajuanPemindahanRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'role_code' => [
                'required',
                'string',
                Rule::in(['KASATKER', 'KABID', 'KASUB', 'STAFF']),
                Rule::exists('roles', 'kode'),
            ],
            'unit_scope_id' => [
                'required',
                'integer',
                'exists:unit_organisasi,id',
            ],
            'tanggal_efektif' => [
                'sometimes',
                'nullable',
                'date',
                'after_or_equal:today',
            ],
            'catatan' => [
                'sometimes',
                'nullable',
                'string',
                'max:2000',
            ],
        ];
    }
}
