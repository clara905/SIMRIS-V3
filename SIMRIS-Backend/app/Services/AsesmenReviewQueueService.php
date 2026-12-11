<?php

namespace App\Services;

use App\Models\AsesmenRisiko;
use App\Models\ReviewAsesmen;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;

class AsesmenReviewQueueService
{
    public function __construct(
        private readonly RoleScopeService $roleScopeService,
        private readonly UnitAccessService $unitAccessService
    ) {}

    /**
     * Membangun query asesmen yang menunggu tindakan review dari aktor.
     *
     * Aturan:
     * 1. Aktor harus ber-role KASUB, KABID, atau KASATKER.
     * 2. Asesmen dalam unit_id yang accessible oleh aktor.
     * 3. Anti self-review: dibuat_oleh !== aktor->id.
     * 4. Tahap review sesuai siklus submit terbaru:
     *    - KASUB: status == 'DIAJUKAN' dan belum ada review KASUB pada siklus submit terbaru.
     *    - KABID: status == 'DIREVIU', review KASUB terbaru DISETUJUI, dan belum ada review KABID setelah review KASUB tersebut.
     *    - KASATKER: status == 'DIREVIU', review KABID terbaru DISETUJUI (dan setelah review KASUB terbaru), dan belum ada review KASATKER setelah review KABID tersebut.
     */
    public function getReviewQueueQuery(User $actor): ?Builder
    {
        $role = $this->roleScopeService->getActiveRoleCode($actor);

        if (! in_array($role, ['KASUB', 'KABID', 'KASATKER'], true)) {
            return null;
        }

        $accessibleUnitIds = $this->unitAccessService->getAccessibleUnitIds($actor);

        if ($accessibleUnitIds === []) {
            return AsesmenRisiko::query()->whereRaw('1 = 0');
        }

        $query = AsesmenRisiko::query()
            ->with([
                'unit',
                'pembuat.pegawai',
                'seri',
                'periode',
                'versiMetode',
            ])
            ->withCount('risiko')
            ->where('dibuat_oleh', '!=', $actor->id);

        if ($accessibleUnitIds !== null) {
            $query->whereIn('unit_id', $accessibleUnitIds);
        }

        if ($role === 'KASUB') {
            $query->where(function ($q) {
                $q->where('status', 'DIAJUKAN')
                    ->orWhere(function ($postMitigation) {
                        // Asesmen milik Staff yang sudah dilengkapi tindakan mitigasi dan
                        // penilaian INHEREN + RESIDUAL pada seluruh risikonya langsung masuk
                        // kembali ke antrean review KASUB pasca-mitigasi.
                        $postMitigation
                            ->whereIn('status', ['DRAFT', 'DIKEMBALIKAN'])
                            ->whereNotExists(function ($scope) {
                                $scope->select('urs.id')
                                    ->from('user_role_scope as urs')
                                    ->join('roles', 'roles.id', '=', 'urs.role_id')
                                    ->whereColumn('urs.user_id', 'asesmen_risiko.dibuat_oleh')
                                    ->where('roles.kode', 'KASUB');
                            })
                            ->whereHas('risiko')
                            ->whereHas('rencanaPenanganan')
                            ->whereDoesntHave('risiko', function ($r) {
                                $r->whereDoesntHave('penilaianRisiko', fn ($p) => $p->where('jenis_penilaian', 'INHEREN'))
                                    ->orWhereDoesntHave('penilaianRisiko', fn ($p) => $p->where('jenis_penilaian', 'RESIDUAL'));
                            })
                            ->where(function ($freshAfterKasubReview) {
                                $freshAfterKasubReview
                                    ->whereDoesntHave('review', fn ($rev) => $rev->where('tahap', 'KASUB'))
                                    ->orWhereExists(function ($sub) {
                                        $sub->select('pr.id')
                                            ->from('penilaian_risiko as pr')
                                            ->join('risiko as r_sub', 'r_sub.id', '=', 'pr.risiko_id')
                                            ->whereColumn('r_sub.asesmen_id', 'asesmen_risiko.id')
                                            ->where('pr.jenis_penilaian', 'RESIDUAL')
                                            ->whereRaw(
                                                'pr.dinilai_pada > (SELECT MAX(rv.waktu) FROM review_asesmen rv WHERE rv.asesmen_id = asesmen_risiko.id AND rv.tahap = ?)',
                                                ['KASUB']
                                            );
                                    });
                            });
                    });
            });
        } elseif ($role === 'KABID') {
            $query->where('status', 'DIREVIU')
                ->where(function ($q) {
                    // Ada review KASUB terbaru yang DISETUJUI, dan KABID belum me-review setelahnya
                    $q->whereExists(function ($sub) {
                        $sub->select('id')
                            ->from('review_asesmen as r_kasub')
                            ->whereColumn('r_kasub.asesmen_id', 'asesmen_risiko.id')
                            ->where('r_kasub.tahap', 'KASUB')
                            ->where('r_kasub.keputusan', 'DISETUJUI')
                            ->whereNotExists(function ($newerKasub) {
                                $newerKasub->select('id')
                                    ->from('review_asesmen as rk2')
                                    ->whereColumn('rk2.asesmen_id', 'r_kasub.asesmen_id')
                                    ->where('rk2.tahap', 'KASUB')
                                    ->whereColumn('rk2.id', '>', 'r_kasub.id');
                            })
                            ->whereNotExists(function ($newerKabid) {
                                $newerKabid->select('id')
                                    ->from('review_asesmen as r_kabid')
                                    ->whereColumn('r_kabid.asesmen_id', 'r_kasub.asesmen_id')
                                    ->where('r_kabid.tahap', 'KABID')
                                    ->whereColumn('r_kabid.id', '>', 'r_kasub.id');
                            });
                    })->orWhere(function ($kasubSelf) {
                        // Pengajuan mandiri KASUB langsung ke KABID tanpa baris ReviewAsesmen palsu
                        $kasubSelf->whereExists(function ($scope) {
                            $scope->select('urs.id')
                                ->from('user_role_scope as urs')
                                ->join('roles', 'roles.id', '=', 'urs.role_id')
                                ->whereColumn('urs.user_id', 'asesmen_risiko.dibuat_oleh')
                                ->where('roles.kode', 'KASUB');
                        })->whereNotExists(function ($approvedKabid) {
                            $approvedKabid->select('id')
                                ->from('review_asesmen as r_kabid')
                                ->whereColumn('r_kabid.asesmen_id', 'asesmen_risiko.id')
                                ->where('r_kabid.tahap', 'KABID')
                                ->where('r_kabid.keputusan', 'DISETUJUI');
                        });
                    });
                });
        } elseif ($role === 'KASATKER') {
            $query->where('status', 'DIREVIU')
                ->where(function ($q) {
                    // Ada review KABID terbaru yang DISETUJUI (dan sesudah KASUB), serta KASATKER belum me-review setelahnya
                    $q->whereExists(function ($sub) {
                        $sub->select('id')
                            ->from('review_asesmen as r_kabid')
                            ->whereColumn('r_kabid.asesmen_id', 'asesmen_risiko.id')
                            ->where('r_kabid.tahap', 'KABID')
                            ->where('r_kabid.keputusan', 'DISETUJUI')
                            ->whereNotExists(function ($newerKabid) {
                                $newerKabid->select('id')
                                    ->from('review_asesmen as rkb2')
                                    ->whereColumn('rkb2.asesmen_id', 'r_kabid.asesmen_id')
                                    ->where('rkb2.tahap', 'KABID')
                                    ->whereColumn('rkb2.id', '>', 'r_kabid.id');
                            })
                            ->where(function ($kasubOrSelf) {
                                $kasubOrSelf->whereExists(function ($matchingKasub) {
                                    $matchingKasub->select('id')
                                        ->from('review_asesmen as r_kasub')
                                        ->whereColumn('r_kasub.asesmen_id', 'r_kabid.asesmen_id')
                                        ->where('r_kasub.tahap', 'KASUB')
                                        ->where('r_kasub.keputusan', 'DISETUJUI')
                                        ->whereColumn('r_kasub.id', '<', 'r_kabid.id')
                                        ->whereNotExists(function ($newerKasub) {
                                            $newerKasub->select('id')
                                                ->from('review_asesmen as rk2')
                                                ->whereColumn('rk2.asesmen_id', 'r_kasub.asesmen_id')
                                                ->where('rk2.tahap', 'KASUB')
                                                ->whereColumn('rk2.id', '>', 'r_kasub.id');
                                        });
                                })->orWhereExists(function ($scope) {
                                    $scope->select('urs.id')
                                        ->from('user_role_scope as urs')
                                        ->join('roles', 'roles.id', '=', 'urs.role_id')
                                        ->whereColumn('urs.user_id', 'asesmen_risiko.dibuat_oleh')
                                        ->where('roles.kode', 'KASUB');
                                });
                            })
                            ->whereNotExists(function ($newerKasatker) {
                                $newerKasatker->select('id')
                                    ->from('review_asesmen as r_kasatker')
                                    ->whereColumn('r_kasatker.asesmen_id', 'r_kabid.asesmen_id')
                                    ->where('r_kasatker.tahap', 'KASATKER')
                                    ->whereColumn('r_kasatker.id', '>', 'r_kabid.id');
                            });
                    });
                });
        }

        return $query;
    }

    /**
     * Hitung jumlah asesmen yang menunggu review oleh aktor.
     */
    public function countPendingReviews(User $actor): int
    {
        $query = $this->getReviewQueueQuery($actor);

        return $query ? $query->count() : 0;
    }
}
