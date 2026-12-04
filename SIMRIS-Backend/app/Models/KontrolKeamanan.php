<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;

#[Fillable([
    'standar_kontrol_id',
    'unit_pemilik_id',
    'parent_id',
    'kode',
    'nama',
    'jenis',
    'deskripsi',
    'aktif',
    'dibuat_oleh',
    'dibuat_pada',
    'diperbarui_pada',
])]
class KontrolKeamanan extends Model
{
    protected $table = 'kontrol_keamanan';

    public $timestamps = false;

    protected function casts(): array
    {
        return [
            'standar_kontrol_id' => 'integer',
            'unit_pemilik_id' => 'integer',
            'parent_id' => 'integer',
            'aktif' => 'boolean',
            'dibuat_oleh' => 'integer',
            'dibuat_pada' => 'datetime',
            'diperbarui_pada' => 'datetime',
        ];
    }

    public function standar(): BelongsTo
    {
        return $this->belongsTo(StandarKontrol::class, 'standar_kontrol_id');
    }

    public function unit(): BelongsTo
    {
        return $this->belongsTo(UnitOrganisasi::class, 'unit_pemilik_id');
    }

    public function parent(): BelongsTo
    {
        return $this->belongsTo(self::class, 'parent_id');
    }

    public function children(): HasMany
    {
        return $this->hasMany(self::class, 'parent_id');
    }

    public function risiko(): BelongsToMany
    {
        return $this->belongsToMany(
            Risiko::class,
            'risiko_kontrol',
            'kontrol_id',
            'risiko_id'
        )->withPivot([
            'kode_snapshot',
            'nama_snapshot',
            'deskripsi_snapshot',
            'uraian_penerapan',
        ]);
    }
}
