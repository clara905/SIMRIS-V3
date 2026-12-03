<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::create('risiko_sumber_ancaman', function (Blueprint $table) {
            $table->foreignId('risiko_id')
                ->constrained('risiko')
                ->cascadeOnDelete();

            $table->foreignId('sumber_ancaman_id')
                ->constrained('sumber_ancaman')
                ->restrictOnDelete();

            $table->primary(['risiko_id', 'sumber_ancaman_id']);
        });

        $existingRows = DB::table('risiko')
            ->whereNotNull('sumber_ancaman_id')
            ->select(['id', 'sumber_ancaman_id'])
            ->get()
            ->map(fn ($row) => [
                'risiko_id' => $row->id,
                'sumber_ancaman_id' => $row->sumber_ancaman_id,
            ])
            ->all();

        if ($existingRows !== []) {
            DB::table('risiko_sumber_ancaman')->insertOrIgnore($existingRows);
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('risiko_sumber_ancaman');
    }
};
