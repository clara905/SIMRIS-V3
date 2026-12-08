<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable([
    'risiko_id',
    'diusulkan_oleh',
    'keputusan',
    'alasan',
    'kembalikan_ke_staff',
    'diusulkan_pada',
])]
class UsulanKeputusan extends Model
{
    protected $table = 'usulan_keputusan';

    public $timestamps = false;

    protected function casts(): array
    {
        return [
            'risiko_id' => 'integer',
            'diusulkan_oleh' => 'integer',
            'kembalikan_ke_staff' => 'boolean',
            'diusulkan_pada' => 'datetime',
        ];
    }

    public function risiko(): BelongsTo
    {
        return $this->belongsTo(Risiko::class, 'risiko_id');
    }

    public function pengusul(): BelongsTo
    {
        return $this->belongsTo(User::class, 'diusulkan_oleh');
    }
}
