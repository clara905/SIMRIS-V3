<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

#[Fillable([
    'unit_pemilik_id',
    'kode',
    'judul',
    'deskripsi',
    'aktif',
])]
class Sop extends Model
{
    protected $table = 'sop';

    public $timestamps = false;

    protected function casts(): array
    {
        return [
            'unit_pemilik_id' => 'integer',
            'aktif' => 'boolean',
        ];
    }

    public function unit(): BelongsTo
    {
        return $this->belongsTo(UnitOrganisasi::class, 'unit_pemilik_id');
    }

    public function versi(): HasMany
    {
        return $this->hasMany(SopVersi::class, 'sop_id');
    }
}
