<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

#[Fillable(['kode', 'nama', 'versi', 'referensi'])]
class StandarKontrol extends Model
{
    protected $table = 'standar_kontrol';

    public $timestamps = false;

    public function kontrol(): HasMany
    {
        return $this->hasMany(KontrolKeamanan::class, 'standar_kontrol_id');
    }
}
