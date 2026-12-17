<?php

namespace App\Http\Controllers;

use App\Models\AsesmenRisiko;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Style\Alignment;
use PhpOffice\PhpSpreadsheet\Style\Fill;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx;
use Symfony\Component\HttpFoundation\StreamedResponse;

class ReportPenilaianController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $rows = $this->buildReportRows($request);

        $asesmenQuery = AsesmenRisiko::query();
        $this->applyAsesmenFilters($asesmenQuery, $request);

        $totalAsesmen = (clone $asesmenQuery)->count();
        $disahkan = (clone $asesmenQuery)->where('status', 'DISAHKAN')->count();
        $draftAtauProses = max(0, $totalAsesmen - $disahkan);

        return response()->json([
            'summary' => [
                'total_asesmen' => $totalAsesmen,
                'total_risiko' => count($rows),
                'disahkan' => $disahkan,
                'draft_atau_proses' => $draftAtauProses,
            ],
            'data' => $rows,
        ]);
    }

    public function exportXlsx(Request $request): StreamedResponse
    {
        $rows = $this->buildReportRows($request);

        $spreadsheet = new Spreadsheet();
        $sheet = $spreadsheet->getActiveSheet();
        $sheet->setTitle('Report Penilaian Risiko');

        $headers = [
            'No',
            'Nama Asesmen',
            'Versi',
            'Status Asesmen',
            'Satker / Unit',
            'Periode Penilaian',
            'Pembuat',
            'Kode Risiko',
            'Aset Terdampak',
            'PIC Aset',
            'Skor Inheren',
            'Tingkat Inheren',
            'Skor Residual',
            'Tingkat Residual',
            'Keputusan Risiko',
            'Rencana Mitigasi',
        ];

        $col = 'A';
        foreach ($headers as $header) {
            $sheet->setCellValue("{$col}1", $header);
            $col++;
        }

        $sheet->getStyle('A1:P1')->applyFromArray([
            'font' => ['bold' => true, 'color' => ['rgb' => 'FFFFFF']],
            'fill' => ['fillType' => Fill::FILL_SOLID, 'startColor' => ['rgb' => '7A0C12']],
            'alignment' => ['horizontal' => Alignment::HORIZONTAL_CENTER],
        ]);

        $rowNum = 2;
        foreach ($rows as $idx => $item) {
            $sheet->setCellValue("A{$rowNum}", $idx + 1);
            $sheet->setCellValue("B{$rowNum}", $item['nama_asesmen']);
            $sheet->setCellValue("C{$rowNum}", 'v' . $item['nomor_versi']);
            $sheet->setCellValue("D{$rowNum}", $item['status']);
            $sheet->setCellValue("E{$rowNum}", $item['satker_nama'] ? "{$item['satker_nama']} / {$item['unit_nama']}" : $item['unit_nama']);
            $sheet->setCellValue("F{$rowNum}", $item['periode_nama']);
            $sheet->setCellValue("G{$rowNum}", $item['pembuat_nama']);
            $sheet->setCellValue("H{$rowNum}", $item['kode_risiko'] ?? '-');
            $sheet->setCellValue("I{$rowNum}", $item['aset_nama'] ?? '-');
            $sheet->setCellValue("J{$rowNum}", $item['pic_nama'] ?? '-');
            $sheet->setCellValue("K{$rowNum}", $item['inheren_skor'] ?? '-');
            $sheet->setCellValue("L{$rowNum}", $item['inheren_tingkat'] ?? '-');
            $sheet->setCellValue("M{$rowNum}", $item['residual_skor'] ?? '-');
            $sheet->setCellValue("N{$rowNum}", $item['residual_tingkat'] ?? '-');
            $sheet->setCellValue("O{$rowNum}", $item['keputusan'] ?? '-');
            $sheet->setCellValue("P{$rowNum}", $item['rencana_count']);
            $rowNum++;
        }

        foreach (range('A', 'P') as $columnId) {
            $sheet->getColumnDimension($columnId)->setAutoSize(true);
        }

        $filename = 'Report_Penilaian_Risiko_SIMRIS_' . date('Ymd_His') . '.xlsx';

        return response()->streamDownload(function () use ($spreadsheet) {
            $writer = new Xlsx($spreadsheet);
            $writer->save('php://output');
        }, $filename, [
            'Content-Type' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        ]);
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function buildReportRows(Request $request): array
    {
        $query = AsesmenRisiko::query()
            ->with([
                'seri',
                'periode',
                'unit.parentUnit.parentUnit',
                'pembuat.pegawai',
                'risiko.risikoAset.aset.penugasan' => fn ($q) => $q->with('pegawai')->orderByDesc('mulai')->orderByDesc('id'),
                'risiko.penilaianRisiko.matriks.tingkatRisiko',
                'risiko.keputusanRisiko',
            ])
            ->withCount('rencanaPenanganan');

        $this->applyAsesmenFilters($query, $request);

        $asesmenList = $query->orderByDesc('id')->limit(200)->get();
        $today = today();
        $rows = [];

        foreach ($asesmenList as $asesmen) {
            $unit = $asesmen->unit;
            $satkerName = null;
            $cursor = $unit;
            while ($cursor) {
                if ($cursor->jenis === 'SATKER') {
                    $satkerName = $cursor->nama;
                    break;
                }
                $cursor = $cursor->parentUnit;
            }

            $base = [
                'asesmen_id' => (int) $asesmen->id,
                'nama_asesmen' => $asesmen->seri?->nama ?? "Asesmen #{$asesmen->id}",
                'nomor_versi' => (int) $asesmen->nomor_versi,
                'status' => $asesmen->status,
                'dibuat_pada' => $asesmen->dibuat_pada?->toISOString(),
                'dibekukan_pada' => $asesmen->dibekukan_pada?->toISOString(),
                'periode_id' => (int) $asesmen->periode_id,
                'periode_nama' => $asesmen->periode?->nama_periode ?? '-',
                'periode_status' => $asesmen->periode?->status ?? '-',
                'unit_id' => (int) $asesmen->unit_id,
                'unit_nama' => $unit?->nama ?? '-',
                'satker_nama' => $satkerName ?? ($unit?->nama ?? '-'),
                'pembuat_nama' => $asesmen->pembuat?->pegawai?->nama ?? $asesmen->pembuat?->username ?? '-',
                'rencana_count' => (int) ($asesmen->rencana_penanganan_count ?? 0),
            ];

            if ($asesmen->risiko->isEmpty()) {
                $rows[] = array_merge($base, [
                    'risiko_id' => null,
                    'kode_risiko' => null,
                    'skenario' => 'Belum ada identifikasi risiko (Draft)',
                    'aset_idx' => null,
                    'aset_kode' => null,
                    'aset_nama' => '-',
                    'pic_nama' => '-',
                    'inheren_skor' => null,
                    'inheren_tingkat' => null,
                    'residual_skor' => null,
                    'residual_tingkat' => null,
                    'keputusan' => null,
                ]);
                continue;
            }

            foreach ($asesmen->risiko as $risk) {
                $firstAsetRel = $risk->risikoAset->first();
                $asetModel = $firstAsetRel?->aset;
                $activePic = $asetModel?->penugasan?->first(function ($p) use ($today) {
                    $started = ! $p->mulai || $p->mulai->lte($today);
                    $notEnded = $p->selesai === null || $p->selesai->gte($today);
                    return $started && $notEnded;
                });

                $inheren = $risk->penilaianRisiko->firstWhere('jenis_penilaian', 'INHEREN');
                $residual = $risk->penilaianRisiko->firstWhere('jenis_penilaian', 'RESIDUAL');
                $latestDecision = $risk->keputusanRisiko;

                $rows[] = array_merge($base, [
                    'risiko_id' => (int) $risk->id,
                    'kode_risiko' => $risk->kode,
                    'skenario' => $risk->skenario,
                    'aset_idx' => $asetModel?->idx ? (int) $asetModel->idx : null,
                    'aset_kode' => $firstAsetRel?->kode_aset_snapshot ?? $asetModel?->kode_aset,
                    'aset_nama' => $firstAsetRel?->nama_aset_snapshot ?? $asetModel?->nama ?? '-',
                    'pic_nama' => $activePic?->pegawai?->nama ?? '-',
                    'inheren_skor' => $inheren ? (int) ($inheren->matriks?->skor ?? $inheren->skor) : null,
                    'inheren_tingkat' => $inheren?->matriks?->tingkatRisiko?->nama,
                    'residual_skor' => $residual ? (int) ($residual->matriks?->skor ?? $residual->skor) : null,
                    'residual_tingkat' => $residual?->matriks?->tingkatRisiko?->nama,
                    'keputusan' => $latestDecision?->keputusan,
                ]);
            }
        }

        return $rows;
    }

    private function applyAsesmenFilters($query, Request $request): void
    {
        if ($request->filled('unit_id')) {
            $query->where('unit_id', (int) $request->query('unit_id'));
        }

        if ($request->filled('periode_id')) {
            $query->where('periode_id', (int) $request->query('periode_id'));
        }

        if ($request->filled('status')) {
            $status = strtoupper((string) $request->query('status'));
            $query->where('status', $status);
        }

        if ($request->filled('q')) {
            $q = trim((string) $request->query('q'));
            $query->where(function ($sub) use ($q) {
                $sub->where('tujuan', 'like', "%{$q}%")
                    ->orWhereHas('seri', fn ($s) => $s->where('nama', 'like', "%{$q}%"))
                    ->orWhereHas('risiko', fn ($r) => $r->where('kode', 'like', "%{$q}%")->orWhere('skenario', 'like', "%{$q}%"))
                    ->orWhereHas('risiko.risikoAset', fn ($ra) => $ra->where('nama_aset_snapshot', 'like', "%{$q}%")->orWhere('kode_aset_snapshot', 'like', "%{$q}%"));
            });
        }
    }
}
