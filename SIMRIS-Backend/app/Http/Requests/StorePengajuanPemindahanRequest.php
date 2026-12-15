<?php

namespace App\Http\Requests;

use App\Services\RoleScopeService;
use Illuminate\Foundation\Http\FormRequest;
use LogicException;

class StorePengajuanPemindahanRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        $isAdminSatker = false;
        if ($this->user()) {
            try {
                $isAdminSatker = app(RoleScopeService::class)
                    ->getActiveRoleCode($this->user()) === 'ADMIN_SATKER';
            } catch (LogicException) {
                $isAdminSatker = false;
            }
        }

        $rules = [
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

        if ($isAdminSatker) {
            $rules['pegawai_id'] = [
                'sometimes',
                'nullable',
                'integer',
                'exists:pegawai,id',
            ];
        }

        return $rules;
    }
}
