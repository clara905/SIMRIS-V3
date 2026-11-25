<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class MapSopKontrolRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'kontrol_id' => ['required', 'integer', 'exists:kontrol_keamanan,id'],
        ];
    }
}
