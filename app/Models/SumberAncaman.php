<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;

#[Fillable([
    'kode',
    'nama',
    'deskripsi',
])]
class SumberAncaman extends Model
{
    protected $table = 'sumber_ancaman';

    public $timestamps = false;

    public function risiko(): HasMany
    {
        return $this->hasMany(Risiko::class, 'sumber_ancaman_id');
    }

    public function ancaman(): BelongsToMany
    {
        return $this->belongsToMany(
            Ancaman::class,
            'ancaman_sumber_ancaman',
            'sumber_ancaman_id',
            'ancaman_id'
        );
    }
}
