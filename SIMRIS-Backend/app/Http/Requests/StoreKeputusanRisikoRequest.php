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
                'required_without:status_keputusan',
                'nullable',
                'string',
                'max:100',
                Rule::in(['TERIMA', 'MODIFIKASI', 'TRANSFER', 'HINDARI', 'ACCEPT', 'REJECT']),
            ],
            'status_keputusan' => [
                'nullable',
                'string',
                Rule::in(['ACCEPT', 'REJECT']),
            ],
            'alasan' => ['required_without:deskripsi_keputusan', 'nullable', 'string', 'min:1', 'max:5000'],
            'deskripsi_keputusan' => ['nullable', 'string', 'min:1', 'max:5000'],
            'tindak_lanjut' => ['nullable', 'string', 'max:5000'],
        ];
    }
}
