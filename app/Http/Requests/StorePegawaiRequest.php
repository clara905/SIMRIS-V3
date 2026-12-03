<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StorePegawaiRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'nip' => [
                'required',
                'string',
                'regex:/^[0-9]+$/',
                'max:18',
                'unique:pegawai,nip',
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
            'unit_id' => [
                'required',
                'integer',
                'exists:unit_organisasi,id',
            ],
            'tanggal_mulai' => [
                'required',
                'date',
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
