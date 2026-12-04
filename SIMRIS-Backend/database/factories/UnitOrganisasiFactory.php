<?php

namespace Database\Factories;

use App\Models\UnitOrganisasi;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<UnitOrganisasi> */
class UnitOrganisasiFactory extends Factory
{
    protected $model = UnitOrganisasi::class;

    public function definition(): array
    {
        return [
            'parent_id' => null,
            'kode' => fake()->unique()->bothify('UNIT-DB8-####'),
            'nama' => 'Unit Dummy DB-8',
            'jenis' => 'SATKER',
            'aktif' => true,
        ];
    }
}
