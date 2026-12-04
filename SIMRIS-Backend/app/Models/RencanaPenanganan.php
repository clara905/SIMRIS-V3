<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;

#[Fillable([
    'asesmen_id',
    'pic_id',
    'kode',
    'uraian',
    'target_selesai',
    'kategori_penanganan',
    'status',
    'dibuat_pada',
])]
class RencanaPenanganan extends Model
{
    protected $table = 'rencana_penanganan';

    public $timestamps = false;

    protected function casts(): array
    {
        return [
            'asesmen_id' => 'integer',
            'pic_id' => 'integer',
            'target_selesai' => 'date',
            'dibuat_pada' => 'datetime',
        ];
    }

    public function asesmen(): BelongsTo
    {
        return $this->belongsTo(AsesmenRisiko::class, 'asesmen_id');
    }

    public function pic(): BelongsTo
    {
        return $this->belongsTo(Pegawai::class, 'pic_id');
    }

    public function progres(): HasMany
    {
        return $this->hasMany(ProgresPenanganan::class, 'rencana_penanganan_id');
    }

    public function risiko(): BelongsToMany
    {
        return $this->belongsToMany(
            Risiko::class,
            'risiko_penanganan',
            'rencana_penanganan_id',
            'risiko_id'
        )->withPivot('asesmen_id');
    }
}
