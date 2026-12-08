<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable([
    'risiko_id',
    'diputuskan_oleh',
    'keputusan',
    'alasan',
    'tindak_lanjut',
    'diputuskan_pada',
])]
class KeputusanRisiko extends Model
{
    protected $table = 'keputusan_risiko';

    public $timestamps = false;

    protected function casts(): array
    {
        return [
            'risiko_id' => 'integer',
            'diputuskan_oleh' => 'integer',
            'diputuskan_pada' => 'datetime',
        ];
    }

    public function risiko(): BelongsTo
    {
        return $this->belongsTo(Risiko::class, 'risiko_id');
    }

    public function pembuat(): BelongsTo
    {
        return $this->belongsTo(User::class, 'diputuskan_oleh');
    }

    public function pemutus(): BelongsTo
    {
        return $this->belongsTo(User::class, 'diputuskan_oleh');
    }
}
