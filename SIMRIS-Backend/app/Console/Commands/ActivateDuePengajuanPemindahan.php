<?php

namespace App\Console\Commands;

use App\Services\PengajuanPemindahanActivationService;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;

#[Signature('pemindahan:activate-due')]
#[Description('Activate approved employee transfers that have reached their effective date')]
class ActivateDuePengajuanPemindahan extends Command
{
    public function handle(
        PengajuanPemindahanActivationService $activationService
    ): int {
        $activatedCount = $activationService->activateDue();

        $this->info("Activated {$activatedCount} due employee transfer(s).");

        return self::SUCCESS;
    }
}
