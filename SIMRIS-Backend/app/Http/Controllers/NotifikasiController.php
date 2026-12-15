<?php

namespace App\Http\Controllers;

use App\Models\AsesmenRisiko;
use App\Models\PengajuanAkun;
use App\Models\PengajuanPemindahan;
use App\Models\RencanaPenanganan;
use App\Models\User;
use App\Services\AsesmenReviewQueueService;
use App\Services\RoleScopeService;
use App\Services\UnitAccessService;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class NotifikasiController extends Controller
{
    public function __construct(
        protected RoleScopeService $roleScopeService,
        protected UnitAccessService $unitAccessService,
        protected AsesmenReviewQueueService $reviewQueueService
    ) {}

    public function index(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        $role = $this->roleScopeService->getActiveRoleCode($user);
        $accessibleUnitIds = $this->unitAccessService->getAccessibleUnitIds($user);

        $notifications = [];

        if (in_array($role, ['KASUB', 'KABID', 'KASATKER'], true)) {
            $notifications = array_merge($notifications, $this->buildReviewQueueNotifications($user, (string) $role));
        }

        if (in_array($role, ['ADMIN_SATKER', 'SUPER_ADMIN'], true)) {
            $notifications = array_merge(
                $notifications,
                $this->buildAccountSubmissionNotifications($user, $accessibleUnitIds)
            );
        }

        if ($role === 'ADMIN_SATKER') {
            $notifications = array_merge(
                $notifications,
                $this->buildIncomingMutationNotifications($accessibleUnitIds)
            );
        }

        if ($role === 'STAFF') {
            $notifications = array_merge(
                $notifications,
                $this->buildStaffNotifications($user, $accessibleUnitIds)
            );
        }

        if (in_array($role, ['KASUB', 'KABID', 'KASATKER', 'ADMIN_SATKER'], true)) {
            $notifications = array_merge(
                $notifications,
                $this->buildManagerOverdueNotifications($accessibleUnitIds)
            );
        }

        $priorityWeight = [
            'TINGGI' => 3,
            'SEDANG' => 2,
            'RENDAH' => 1,
        ];

        usort($notifications, function (array $a, array $b) use ($priorityWeight): int {
            $weightA = $priorityWeight[$a['prioritas']] ?? 0;
            $weightB = $priorityWeight[$b['prioritas']] ?? 0;

            if ($weightA !== $weightB) {
                return $weightB <=> $weightA;
            }

            return strcmp($b['waktu'], $a['waktu']);
        });

        $unreadCount = count($notifications);
        $notifications = array_slice($notifications, 0, 15);

        return response()->json([
            'message' => 'Daftar notifikasi berhasil dimuat.',
            'data' => $notifications,
            'unread_count' => $unreadCount,
        ]);
    }

    /**
     * Sinkron dengan PengajuanAkunController@index untuk permohonan akun berstatus MENUNGGU.
     *
     * @param  int[]|null  $accessibleUnitIds
     * @return array<int, array<string, mixed>>
     */
    private function buildAccountSubmissionNotifications(User $actor, ?array $accessibleUnitIds): array
    {
        $query = PengajuanAkun::query()
            ->with(['user:id,pegawai_id,username', 'user.pegawai:id,nama,nip'])
            ->where('status', PengajuanAkun::STATUS_MENUNGGU)
            ->orderByDesc('diajukan_pada');

        if (! $this->roleScopeService->hasGlobalAccess($actor)) {
            $unitIds = $accessibleUnitIds ?? [];

            $query->whereHas(
                'user.pegawai.penempatan',
                function ($placementQuery) use ($unitIds) {
                    $placementQuery
                        ->whereIn('unit_id', $unitIds)
                        ->whereDate('mulai', '<=', today())
                        ->where(function ($dateQuery) {
                            $dateQuery
                                ->whereNull('selesai')
                                ->orWhereDate('selesai', '>=', today());
                        })
                        ->whereHas('unit', fn ($unitQuery) => $unitQuery->where('aktif', true));
                }
            );
        }

        $pendingAccounts = $query->take(10)->get();
        $items = [];

        foreach ($pendingAccounts as $pa) {
            $targetUser = $pa->user;
            $pegawai = $targetUser?->pegawai;
            $nama = $pegawai?->nama ?? $targetUser?->username ?? 'Calon Pengguna';
            $nip = $pegawai?->nip ?? '-';
            $waktu = ($pa->dibuat_pada ?? $pa->created_at ?? $pa->diajukan_pada)?->toISOString()
                ?? now()->toISOString();

            $items[] = [
                'id' => "pengajuan-akun-{$pa->id}",
                'kategori' => 'PENGAJUAN_AKUN',
                'judul' => 'Permohonan Akun Baru',
                'pesan' => "{$nama} ({$nip}) mengajukan aktivasi akun.",
                'waktu' => $waktu,
                'url_executive' => '/administrasi/pengguna?tab=pengajuan',
                'url_staff' => '/administrasi/pengguna?tab=pengajuan',
                'prioritas' => 'TINGGI',
            ];
        }

        return $items;
    }

    /**
     * Sinkron dengan PengajuanPemindahanController@adminIndex (mutasi masuk MENUNGGU).
     *
     * @param  int[]|null  $accessibleUnitIds
     * @return array<int, array<string, mixed>>
     */
    private function buildIncomingMutationNotifications(?array $accessibleUnitIds): array
    {
        $query = PengajuanPemindahan::query()
            ->with(['pegawai:id,nama', 'unitAsal:id,nama', 'unitTujuan:id,nama'])
            ->where('status', PengajuanPemindahan::STATUS_MENUNGGU)
            ->orderByDesc('diajukan_pada');

        if ($accessibleUnitIds !== null) {
            $query->whereIn('unit_tujuan_id', $accessibleUnitIds);
        }

        $items = [];
        foreach ($query->take(10)->get() as $pm) {
            $namaPegawai = $pm->pegawai?->nama ?? 'Pegawai';
            $unitAsal = $pm->unitAsal?->nama ?? '-';
            $unitTujuan = $pm->unitTujuan?->nama ?? '-';

            $items[] = [
                'id' => "pengajuan-mutasi-{$pm->id}",
                'kategori' => 'PENGAJUAN_MUTASI',
                'judul' => "Pengajuan Pemindahan Pegawai: {$namaPegawai}",
                'pesan' => "Pengajuan mutasi untuk {$namaPegawai} ({$unitAsal} -> {$unitTujuan}) menunggu konfirmasi.",
                'waktu' => $pm->diajukan_pada?->toISOString() ?? now()->toISOString(),
                'url_executive' => '/mutasi?tab=masuk',
                'url_staff' => '/staff/mutasi',
                'prioritas' => 'SEDANG',
            ];
        }

        return $items;
    }

    /**
     * Sinkron dengan AsesmenReviewQueueService untuk KASUB, KABID, dan KASATKER.
     *
     * @return array<int, array<string, mixed>>
     */
    private function buildReviewQueueNotifications(User $user, string $role): array
    {
        $queueQuery = $this->reviewQueueService->getReviewQueueQuery($user);
        if (! $queueQuery) {
            return [];
        }

        $pendingReviews = $queueQuery
            ->orderByDesc('dibuat_pada')
            ->orderByDesc('id')
            ->take(10)
            ->get();

        $items = [];
        foreach ($pendingReviews as $asesmen) {
            $seriKode = $asesmen->seri?->kode ?? '-';
            $unitNama = $asesmen->unit?->nama ?? '-';

            $items[] = [
                'id' => "review-asesmen-{$asesmen->id}",
                'kategori' => 'REVIEW_ASESMEN',
                'judul' => "Asesmen Menunggu Telaah: {$seriKode}",
                'pesan' => "Asesmen risiko dari unit {$unitNama} membutuhkan telaah/persetujuan Anda pada tahap {$role}.",
                'waktu' => $asesmen->dibuat_pada?->toISOString() ?? now()->toISOString(),
                'url_executive' => "/asesmen/{$asesmen->id}",
                'url_staff' => "/staff/asesmen/{$asesmen->id}",
                'prioritas' => 'TINGGI',
            ];
        }

        return $items;
    }

    /**
     * Notifikasi operasional STAFF (asesmen DIKEMBALIKAN / DISAHKAN & tugas mitigasi SEDANG_DILAKSANAKAN).
     *
     * @param  int[]|null  $accessibleUnitIds
     * @return array<int, array<string, mixed>>
     */
    private function buildStaffNotifications(User $user, ?array $accessibleUnitIds): array
    {
        $items = [];
        $today = Carbon::today();
        $threeDaysLater = Carbon::today()->addDays(3);

        $returnedAsesmen = AsesmenRisiko::with([
            'seri:id,kode',
            'review' => fn ($q) => $q->orderBy('id'),
            'risiko.usulanKeputusan' => fn ($q) => $q->orderBy('id'),
        ])
            ->where('dibuat_oleh', $user->id)
            ->where(function ($q) {
                $q->where('status', 'DIKEMBALIKAN')
                    ->orWhere(function ($sub) {
                        $sub->where('status', 'DRAFT')
                            ->whereHas('risiko.usulanKeputusan');
                    });
            })
            ->orderByDesc('dibuat_pada')
            ->orderByDesc('id')
            ->take(10)
            ->get();

        foreach ($returnedAsesmen as $asesmen) {
            $lastReview = $asesmen->review->last();
            $latestUsulan = $asesmen->risiko
                ->flatMap(fn ($r) => $r->usulanKeputusan)
                ->sortByDesc('id')
                ->first();

            $keputusanLabel = $latestUsulan?->keputusan ? "[{$latestUsulan->keputusan}] " : '';
            $catatanText = $lastReview?->catatan ?: ($latestUsulan?->alasan ?? '');
            $catatan = $catatanText !== '' ? " Pertimbangan Kasub: {$keputusanLabel}{$catatanText}" : '';
            $seriKode = $asesmen->seri?->kode ?? '-';
            $waktu = $lastReview?->waktu ?? $latestUsulan?->diusulkan_pada ?? $asesmen->dibuat_pada;
            $notifVersion = ($lastReview?->id ?? 0) . '-' . ($latestUsulan?->id ?? 0);

            $items[] = [
                'id' => "asesmen-dikembalikan-{$asesmen->id}-{$notifVersion}",
                'kategori' => 'ASESMEN_DIKEMBALIKAN',
                'judul' => $asesmen->status === 'DIKEMBALIKAN'
                    ? "Asesmen Dikembalikan Kasub: {$seriKode}"
                    : "Arahan Keputusan Kasub: {$seriKode}",
                'pesan' => "Perlu tindak lanjut rencana penanganan & penilaian ulang residual.{$catatan}",
                'waktu' => $waktu?->toISOString() ?? now()->toISOString(),
                'url_executive' => "/asesmen/{$asesmen->id}",
                'url_staff' => "/staff/asesmen/{$asesmen->id}",
                'prioritas' => 'TINGGI',
            ];
        }

        $approvedAsesmen = AsesmenRisiko::with(['seri:id,kode', 'unit:id,nama'])
            ->where('dibuat_oleh', $user->id)
            ->where('status', 'DISAHKAN')
            ->where('dibekukan_pada', '>=', now()->subDays(7))
            ->orderByDesc('dibekukan_pada')
            ->orderByDesc('id')
            ->take(5)
            ->get();

        foreach ($approvedAsesmen as $asesmen) {
            $seriKode = $asesmen->seri?->kode ?? '-';
            $unitNama = $asesmen->unit?->nama ?? '-';

            $items[] = [
                'id' => "asesmen-disahkan-{$asesmen->id}",
                'kategori' => 'ASESMEN_DISAHKAN',
                'judul' => "Asesmen Disahkan: {$seriKode}",
                'pesan' => "Berkas asesmen risiko unit {$unitNama} telah resmi disahkan oleh Kepala Satuan Kerja.",
                'waktu' => ($asesmen->dibekukan_pada ?? $asesmen->dibuat_pada)?->toISOString() ?? now()->toISOString(),
                'url_executive' => "/asesmen/{$asesmen->id}",
                'url_staff' => "/staff/asesmen/{$asesmen->id}",
                'prioritas' => 'RENDAH',
            ];
        }

        $userPegawaiId = $user->pegawai_id;
        $ongoingPlans = RencanaPenanganan::query()
            ->where('status', 'SEDANG_DILAKSANAKAN')
            ->where(function ($q) use ($userPegawaiId, $accessibleUnitIds) {
                $hasFilter = false;
                if ($userPegawaiId) {
                    $q->where('pic_id', $userPegawaiId);
                    $hasFilter = true;
                }
                if ($accessibleUnitIds !== null && count($accessibleUnitIds) > 0) {
                    if ($hasFilter) {
                        $q->orWhereHas('asesmen', fn ($aq) => $aq->whereIn('unit_id', $accessibleUnitIds));
                    } else {
                        $q->whereHas('asesmen', fn ($aq) => $aq->whereIn('unit_id', $accessibleUnitIds));
                    }
                    $hasFilter = true;
                }
                if (! $hasFilter) {
                    $q->whereRaw('1 = 0');
                }
            })
            ->orderBy('target_selesai', 'asc')
            ->take(10)
            ->get();

        foreach ($ongoingPlans as $plan) {
            $target = $plan->target_selesai ? Carbon::parse($plan->target_selesai) : null;
            $isOverdue = $target ? $target->lt($today) : false;
            $isNearDeadline = $target ? $target->lte($threeDaysLater) : false;
            $targetFormat = $target ? $target->format('d/m/Y') : '-';

            $kategori = $isOverdue
                ? 'MITIGASI_OVERDUE'
                : ($isNearDeadline ? 'MITIGASI_DEADLINE_DEKAT' : 'MITIGASI_BERJALAN');

            $judulPrefix = $isOverdue
                ? 'Mitigasi Lewat Target: '
                : ($isNearDeadline ? 'Mendekati Batas Waktu: ' : 'Tugas Mitigasi Aktif: ');

            $items[] = [
                'id' => "rencana-penanganan-{$plan->id}",
                'kategori' => $kategori,
                'judul' => $judulPrefix.($plan->kode ?? 'Rencana Aksi'),
                'pesan' => "Tindakan \"{$plan->uraian}\" memiliki target selesai pada {$targetFormat}.",
                'waktu' => $target?->toISOString() ?? ($plan->dibuat_pada?->toISOString() ?? now()->toISOString()),
                'url_executive' => "/rencana-penanganan?rencana_id={$plan->id}",
                'url_staff' => '/staff/mitigasi',
                'prioritas' => $isOverdue ? 'TINGGI' : 'SEDANG',
            ];
        }

        return $items;
    }

    /**
     * Mitigasi melewati tenggat untuk peran manajerial.
     *
     * @param  int[]|null  $accessibleUnitIds
     * @return array<int, array<string, mixed>>
     */
    private function buildManagerOverdueNotifications(?array $accessibleUnitIds): array
    {
        $today = Carbon::today();

        $managerOverduePlans = RencanaPenanganan::with(['pic:id,nama'])
            ->where('status', 'SEDANG_DILAKSANAKAN')
            ->where('target_selesai', '<', $today->toDateString())
            ->when($accessibleUnitIds !== null, function ($q) use ($accessibleUnitIds) {
                $q->whereHas('asesmen', fn ($aq) => $aq->whereIn('unit_id', $accessibleUnitIds));
            })
            ->orderBy('target_selesai', 'asc')
            ->take(5)
            ->get();

        $items = [];
        foreach ($managerOverduePlans as $plan) {
            $picNama = $plan->pic?->nama ?? 'PIC Unit';
            $targetFormat = Carbon::parse($plan->target_selesai)->format('d/m/Y');

            $items[] = [
                'id' => "manager-overdue-{$plan->id}",
                'kategori' => 'MITIGASI_OVERDUE',
                'judul' => "Tindakan Mitigasi Terlambat: {$plan->kode}",
                'pesan' => "Rencana penanganan risiko oleh {$picNama} telah melewati target penyelesaian ({$targetFormat}).",
                'waktu' => Carbon::parse($plan->target_selesai)->toISOString(),
                'url_executive' => "/rencana-penanganan?rencana_id={$plan->id}",
                'url_staff' => '/staff/mitigasi',
                'prioritas' => 'TINGGI',
            ];
        }

        return $items;
    }
}
