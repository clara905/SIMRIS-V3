<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable([
    'pegawai_id',
    'unit_asal_id',
    'unit_tujuan_id',
    'dokumen_id',
    'diajukan_oleh',
    'diproses_oleh',
    'role_baru_id',
    'unit_scope_baru_id',
    'tanggal_efektif',
    'status',
    'catatan',
    'diajukan_pada',
    'diproses_pada',
    'dibatalkan_pada',
    'diaktifkan_pada',
    'aktif_key',
])]
class PengajuanPemindahan extends Model
{
    public const STATUS_MENUNGGU = 'MENUNGGU';

    public const STATUS_DISETUJUI = 'DISETUJUI';

    public const STATUS_DITOLAK = 'DITOLAK';

    public const STATUS_DIBATALKAN = 'DIBATALKAN';

    protected $table = 'pengajuan_pemindahan';

    public $timestamps = false;

    protected $attributes = [
        'status' => self::STATUS_MENUNGGU,
    ];

    protected function casts(): array
    {
        return [
            'pegawai_id' => 'integer',
            'unit_asal_id' => 'integer',
            'unit_tujuan_id' => 'integer',
            'dokumen_id' => 'integer',
            'diajukan_oleh' => 'integer',
            'diproses_oleh' => 'integer',
            'role_baru_id' => 'integer',
            'unit_scope_baru_id' => 'integer',
            'tanggal_efektif' => 'date',
            'diajukan_pada' => 'datetime',
            'diproses_pada' => 'datetime',
            'dibatalkan_pada' => 'datetime',
            'diaktifkan_pada' => 'datetime',
        ];
    }

    public function pegawai(): BelongsTo
    {
        return $this->belongsTo(Pegawai::class, 'pegawai_id');
    }

    public function unitAsal(): BelongsTo
    {
        return $this->belongsTo(UnitOrganisasi::class, 'unit_asal_id');
    }

    public function unitTujuan(): BelongsTo
    {
        return $this->belongsTo(UnitOrganisasi::class, 'unit_tujuan_id');
    }

    public function dokumen(): BelongsTo
    {
        return $this->belongsTo(Dokumen::class, 'dokumen_id');
    }

    public function pengaju(): BelongsTo
    {
        return $this->belongsTo(User::class, 'diajukan_oleh');
    }

    public function pemroses(): BelongsTo
    {
        return $this->belongsTo(User::class, 'diproses_oleh');
    }

    public function roleBaru(): BelongsTo
    {
        return $this->belongsTo(Role::class, 'role_baru_id');
    }

    public function unitScopeBaru(): BelongsTo
    {
        return $this->belongsTo(UnitOrganisasi::class, 'unit_scope_baru_id');
    }
}
