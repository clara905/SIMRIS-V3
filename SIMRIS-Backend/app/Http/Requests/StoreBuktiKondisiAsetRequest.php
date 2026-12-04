<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class StoreBuktiKondisiAsetRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'jenis' => ['prohibited'],
            'bukti' => ['required', 'array', 'min:1', 'max:10'],
            'bukti.*.file' => [
                'required',
                'file',
                'mimes:jpg,jpeg,png,webp,pdf',
                'max:10240',
            ],
            'bukti.*.keterangan' => ['required', 'string', 'max:2000'],
        ];
    }
}
