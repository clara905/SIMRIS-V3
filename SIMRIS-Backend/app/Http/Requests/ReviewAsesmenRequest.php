<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class ReviewAsesmenRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'keputusan' => ['required', 'string', 'in:DISETUJUI,DIKEMBALIKAN,DIPENOLAKAN'],
            'catatan' => ['required', 'string', 'min:1', 'max:5000'],
        ];
    }
}
