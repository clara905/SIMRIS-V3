<?php

namespace App\Providers;

use App\Models\AsesmenRisiko;
use App\Models\Aset;
use App\Models\Dokumen;
use App\Models\KategoriAset;
use App\Models\KlasifikasiInformasi;
use App\Models\PengajuanPemindahan;
use App\Models\PenugasanAset;
use App\Models\PeriodePenilaian;
use App\Models\Risiko;
use App\Models\SumberAset;
use App\Models\VersiMetodeRisiko;
use App\Policies\AsesmenRisikoPolicy;
use App\Policies\AsetPolicy;
use App\Policies\DokumenPolicy;
use App\Policies\KategoriAsetPolicy;
use App\Policies\KlasifikasiInformasiPolicy;
use App\Policies\MetodeRisikoPolicy;
use App\Policies\PengajuanPemindahanPolicy;
use App\Policies\PenugasanAsetPolicy;
use App\Policies\PeriodePenilaianPolicy;
use App\Policies\RisikoPolicy;
use App\Policies\SumberAsetPolicy;
use App\Services\Contracts\FirebaseTokenVerifier;
use App\Services\DefaultFirebaseTokenVerifier;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        // Binding bersifat lazy: DefaultFirebaseTokenVerifier tidak membawa dependensi Kreait pada constructor.
        $this->app->bind(
            FirebaseTokenVerifier::class,
            static fn (): FirebaseTokenVerifier => new DefaultFirebaseTokenVerifier()
        );
    }

    public function boot(): void
    {
        Gate::policy(Aset::class, AsetPolicy::class);
        Gate::policy(Dokumen::class, DokumenPolicy::class);
        Gate::policy(SumberAset::class, SumberAsetPolicy::class);
        Gate::policy(KategoriAset::class, KategoriAsetPolicy::class);

        Gate::policy(
            KlasifikasiInformasi::class,
            KlasifikasiInformasiPolicy::class
        );

        Gate::policy(
            PenugasanAset::class,
            PenugasanAsetPolicy::class
        );

        Gate::policy(
            VersiMetodeRisiko::class,
            MetodeRisikoPolicy::class
        );

        Gate::policy(
            Risiko::class, RisikoPolicy::class
        );
        Gate::policy(
            PengajuanPemindahan::class,
            PengajuanPemindahanPolicy::class
        );
        Gate::policy(
            PeriodePenilaian::class,
            PeriodePenilaianPolicy::class
        );
        Gate::policy(
            AsesmenRisiko::class,
            AsesmenRisikoPolicy::class
        );
    }
}
