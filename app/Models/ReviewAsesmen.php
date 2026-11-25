<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable([
    'asesmen_id',
    'reviewer_id',
    'tahap',
    'keputusan',
    'catatan',
    'waktu',
])]
class ReviewAsesmen extends Model
{
    protected $table = 'review_asesmen';

    public $timestamps = false;

    protected function casts(): array
    {
        return [
            'asesmen_id' => 'integer',
            'reviewer_id' => 'integer',
            'waktu' => 'datetime',
        ];
    }

    public function asesmen(): BelongsTo
    {
        return $this->belongsTo(AsesmenRisiko::class, 'asesmen_id');
    }

    public function reviewer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'reviewer_id');
    }
}
