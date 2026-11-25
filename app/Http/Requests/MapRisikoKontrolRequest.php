<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class MapRisikoKontrolRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'kontrol_id' => ['required', 'integer', 'exists:kontrol_keamanan,id'],
            'uraian_penerapan' => ['required', 'string', 'max:5000'],
        ];
    }
}
