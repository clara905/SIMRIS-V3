<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

#[Fillable([
    'sop_id',
    'dokumen_id',
    'dibuat_oleh',
    'nomor_versi',
    'tanggal_berlaku',
    'status',
    'dibuat_pada',
])]
class SopVersi extends Model
{
    protected $table = 'sop_versi';

    public $timestamps = false;

    protected function casts(): array
    {
        return [
            'sop_id' => 'integer',
            'dokumen_id' => 'integer',
            'dibuat_oleh' => 'integer',
            'tanggal_berlaku' => 'date',
            'dibuat_pada' => 'datetime',
        ];
    }

    public function sop(): BelongsTo
    {
        return $this->belongsTo(Sop::class, 'sop_id');
    }

    public function dokumen(): BelongsTo
    {
        return $this->belongsTo(Dokumen::class, 'dokumen_id');
    }

    public function controls(): BelongsToMany
    {
        return $this->belongsToMany(
            KontrolKeamanan::class,
            'sop_kontrol',
            'sop_versi_id',
            'kontrol_id'
        );
    }
}
