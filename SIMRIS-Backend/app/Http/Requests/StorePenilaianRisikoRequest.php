<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StorePenilaianRisikoRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'matriks_id' => [
                'required_without_all:nilai_kemungkinan,nilai_dampak',
                'nullable',
                'integer',
                'exists:matriks_risiko,id',
            ],
            'nilai_kemungkinan' => [
                'required_without:matriks_id',
                'nullable',
                'integer',
                'between:1,10',
            ],
            'nilai_dampak' => [
                'required_without:matriks_id',
                'nullable',
                'integer',
                'between:1,10',
            ],
            'jenis_penilaian' => [
                'required',
                'string',
                Rule::in(['INHEREN', 'RESIDUAL']),
            ],
            'alasan_kemungkinan' => [
                'nullable',
                'string',
            ],
            'alasan_dampak' => [
                'nullable',
                'string',
            ],
            'kesimpulan' => [
                'nullable',
                'string',
            ],
        ];
    }
}
