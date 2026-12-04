<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdatePegawaiRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        $pegawai = $this->route('pegawai');

        return [
            'nip' => [
                'required',
                'string',
                'regex:/^[0-9]+$/',
                'max:18',
                Rule::unique('pegawai', 'nip')
                    ->ignore($pegawai?->id),
            ],
            'nama' => [
                'required',
                'string',
                'max:255',
            ],
            'email_kontak' => [
                'nullable',
                'email',
                'max:255',
            ],
            'jenis_kepegawaian' => [
                'required',
                Rule::in([
                    'PNS',
                    'PPPK',
                    'NON_PNS',
                    'TNI',
                ]),
            ],
        ];
    }

    public function messages(): array
    {
        return [
            'nip.regex' => 'NIP/NRP hanya boleh berupa angka dan maksimal 18 digit.',
            'nip.max' => 'NIP/NRP hanya boleh berupa angka dan maksimal 18 digit.',
        ];
    }
}
