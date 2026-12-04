<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

#[Fillable([
    'kode',
    'nama',
    'versi',
    'referensi',
    'dokumen_path',
    'dokumen_nama',
    'dokumen_mime',
    'dokumen_ukuran',
])]
class StandarKontrol extends Model
{
    protected $table = 'standar_kontrol';

    public $timestamps = false;

    protected $hidden = [
        'dokumen_path',
    ];

    protected $appends = [
        'has_dokumen',
    ];

    protected function casts(): array
    {
        return [
            'dokumen_ukuran' => 'integer',
        ];
    }

    public function getHasDokumenAttribute(): bool
    {
        return $this->dokumen_path !== null;
    }

    public function kontrol(): HasMany
    {
        return $this->hasMany(KontrolKeamanan::class, 'standar_kontrol_id');
    }
}
