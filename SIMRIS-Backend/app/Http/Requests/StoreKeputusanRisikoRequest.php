<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreKeputusanRisikoRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'usulkan' => ['sometimes', 'boolean'],
            'kembalikan_ke_staff' => ['sometimes', 'boolean'],
            'keputusan' => [
                'required',
                'string',
                'max:100',
                Rule::in(['TERIMA', 'MODIFIKASI']),
            ],
            'alasan' => ['required', 'string', 'min:1', 'max:5000'],
        ];
    }
}
