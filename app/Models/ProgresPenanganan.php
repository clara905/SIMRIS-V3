<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

#[Fillable([
    'rencana_penanganan_id',
    'dilaporkan_oleh',
    'uraian',
    'hasil',
    'kendala',
    'status',
    'dilaporkan_pada',
])]
class ProgresPenanganan extends Model
{
    protected $table = 'progres_penanganan';

    public $timestamps = false;

    protected function casts(): array
    {
        return [
            'rencana_penanganan_id' => 'integer',
            'dilaporkan_oleh' => 'integer',
            'dilaporkan_pada' => 'datetime',
        ];
    }

    public function rencana(): BelongsTo
    {
        return $this->belongsTo(RencanaPenanganan::class, 'rencana_penanganan_id');
    }

    public function pelapor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'dilaporkan_oleh');
    }

    public function bukti(): BelongsToMany
    {
        return $this->belongsToMany(
            Dokumen::class,
            'bukti_penanganan',
            'progres_penanganan_id',
            'dokumen_id'
        )->withPivot('keterangan');
    }
}
