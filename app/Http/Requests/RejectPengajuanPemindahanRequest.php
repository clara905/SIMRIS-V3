<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class RejectPengajuanPemindahanRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'catatan' => [
                'required',
                'string',
                'min:1',
                'max:2000',
            ],
        ];
    }
}
