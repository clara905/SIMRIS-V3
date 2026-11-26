<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class StorePengajuanPemindahanRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'unit_tujuan_id' => [
                'required',
                'integer',
                'exists:unit_organisasi,id',
            ],
            'tanggal_efektif' => [
                'required',
                'date_format:Y-m-d',
                'after_or_equal:today',
            ],
            'catatan' => [
                'sometimes',
                'nullable',
                'string',
                'max:2000',
            ],
            'dokumen' => [
                'required',
                'file',
                'mimes:pdf,jpg,jpeg,png,webp',
                'max:10240',
            ],
        ];
    }
}
