<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

#[Fillable([
    'nip',
    'nama',
    'email_kontak',
    'jenis_kepegawaian',
    'aktif',
])]
class Pegawai extends Model
{
    use HasFactory;

    protected $table = 'pegawai';

    public $timestamps = false;

    protected function casts(): array
    {
        return [
            'aktif' => 'boolean',
        ];
    }

    public function penempatan(): HasMany
    {
        return $this->hasMany(PenempatanPegawai::class, 'pegawai_id');
    }

    public function pengajuanPemindahan(): HasMany
    {
        return $this->hasMany(PengajuanPemindahan::class, 'pegawai_id');
    }

    public function user(): HasOne
    {
        return $this->hasOne(User::class, 'pegawai_id');
    }
}
