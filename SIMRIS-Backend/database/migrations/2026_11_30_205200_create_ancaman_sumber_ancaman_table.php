<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('ancaman_sumber_ancaman', function (Blueprint $table) {
            $table->foreignId('ancaman_id')
                ->constrained('ancaman')
                ->cascadeOnDelete();

            $table->foreignId('sumber_ancaman_id')
                ->constrained('sumber_ancaman')
                ->restrictOnDelete();

            $table->primary(['ancaman_id', 'sumber_ancaman_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('ancaman_sumber_ancaman');
    }
};
