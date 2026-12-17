<?php

namespace App\Http\Controllers;

use App\Models\AsesmenRisiko;
use App\Services\AuditService;
use Barryvdh\DomPDF\Facade\Pdf;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Style\Alignment;
use PhpOffice\PhpSpreadsheet\Style\Border;
use PhpOffice\PhpSpreadsheet\Style\Fill;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx;
use Symfony\Component\HttpFoundation\StreamedResponse;

class AsesmenExportController extends Controller
{
    public function __construct(
        protected AuditService $auditService
    ) {}

    protected function loadAsesmenRelations(AsesmenRisiko $asesmen): AsesmenRisiko
    {
        return $asesmen->load([
            'seri',
            'periode',
            'unit',
            'versiMetode',
            'pembuat.pegawai',
            'risiko.risikoAset.aset',
            'risiko.ancaman',
            'risiko.sumberAncaman',
            'risiko.sumberAncamanList:id,kode,nama',
            'risiko.kerentanan',
            'risiko.penilaianRisiko.matriks.kemungkinan',
            'risiko.penilaianRisiko.matriks.dampak',
            'risiko.penilaianRisiko.matriks.tingkatRisiko',
            'risiko.keputusanRisiko.pemutus.pegawai',
            'rencanaPenanganan.pic',
            'rencanaPenanganan.risiko',
            'review.reviewer.pegawai',
        ]);
    }

    /**
     * Mengambil pemetaan kontrol keamanan per risiko_id untuk PDF & Excel.
     *
     * @return Collection<int, Collection<int, object>>
     */
    protected function loadKontrolByRisiko(AsesmenRisiko $asesmen): Collection
    {
        $risikoIds = $asesmen->risiko->pluck('id')->all();
        if ($risikoIds === []) {
            return collect();
        }

        return DB::table('risiko_kontrol as rk')
            ->join('kontrol_keamanan as k', 'k.id', '=', 'rk.kontrol_id')
            ->leftJoin('standar_kontrol as sk', 'sk.id', '=', 'k.standar_kontrol_id')
            ->whereIn('rk.risiko_id', $risikoIds)
            ->select(
                'rk.risiko_id',
                'rk.kode_snapshot as kode',
                'rk.nama_snapshot as nama',
                'rk.uraian_penerapan',
                'k.jenis as kategori',
                'sk.nama as standar_nama'
            )
            ->orderBy('rk.kode_snapshot')
            ->get()
            ->groupBy('risiko_id');
    }

    public function exportPdf(Request $request, AsesmenRisiko $asesmen): Response
    {
        Gate::authorize('view', $asesmen);

        $asesmen = $this->loadAsesmenRelations($asesmen);
        $kontrolByRisiko = $this->loadKontrolByRisiko($asesmen);

        $this->auditService->record(
            'EXPORT_PDF',
            'asesmen_risiko',
            $asesmen->id,
            null,
            ['format' => 'pdf', 'versi' => $asesmen->nomor_versi],
            "Ekspor dokumen PDF asesmen " . ($asesmen->seri->nama ?? "ASESMEN-{$asesmen->id}") . " versi {$asesmen->nomor_versi}"
        );

        $printedAt = now()->timezone('Asia/Jakarta')->format('d/m/Y H:i T');

        $pdf = Pdf::loadView('exports.asesmen_penilaian_pdf', [
            'asesmen' => $asesmen,
            'kontrolByRisiko' => $kontrolByRisiko,
            'printed_at' => $printedAt,
        ])->setPaper('a4', 'landscape');

        $kodeClean = preg_replace('/[^A-Za-z0-9_-]/', '_', $asesmen->seri->nama ?? "ASESMEN-{$asesmen->id}");
        $filename = "Laporan_Penilaian_Risiko_{$kodeClean}_v{$asesmen->nomor_versi}.pdf";

        return response($pdf->output(), 200, [
            'Content-Type' => 'application/pdf',
            'Content-Disposition' => "attachment; filename=\"{$filename}\"",
        ]);
    }

    public function exportXlsx(Request $request, AsesmenRisiko $asesmen): StreamedResponse
    {
        Gate::authorize('view', $asesmen);

        $asesmen = $this->loadAsesmenRelations($asesmen);
        $kontrolByRisiko = $this->loadKontrolByRisiko($asesmen);

        $this->auditService->record(
            'EXPORT_XLSX',
            'asesmen_risiko',
            $asesmen->id,
            null,
            ['format' => 'xlsx', 'versi' => $asesmen->nomor_versi],
            "Ekspor spreadsheet Excel asesmen " . ($asesmen->seri->nama ?? "ASESMEN-{$asesmen->id}") . " versi {$asesmen->nomor_versi}"
        );

        $spreadsheet = new Spreadsheet();
        $maroonColor = '7A0C12';
        $headerStyle = [
            'font' => [
                'bold' => true,
                'color' => ['argb' => 'FFFFFFFF'],
                'size' => 10,
            ],
            'fill' => [
                'fillType' => Fill::FILL_SOLID,
                'startColor' => ['argb' => 'FF' . $maroonColor],
            ],
            'alignment' => [
                'horizontal' => Alignment::HORIZONTAL_CENTER,
                'vertical' => Alignment::VERTICAL_CENTER,
                'wrapText' => true,
            ],
            'borders' => [
                'allBorders' => [
                    'borderStyle' => Border::BORDER_THIN,
                    'color' => ['argb' => 'FF55070C'],
                ],
            ],
        ];
        $borderThin = [
            'borders' => [
                'allBorders' => [
                    'borderStyle' => Border::BORDER_THIN,
                    'color' => ['argb' => 'FFCBD5E1'],
                ],
            ],
        ];

        // ==================== SHEET 1: Penilaian Risiko ====================
        $sheet1 = $spreadsheet->getActiveSheet();
        $sheet1->setTitle('Penilaian Risiko');

        $sheet1->setCellValue('A1', 'KEMENTERIAN PERTAHANAN RI - PUSAT DATA DAN INFORMASI (PUSDATIN)');
        $sheet1->setCellValue('A2', 'LAPORAN PENILAIAN RISIKO KEAMANAN INFORMASI & SPBE');
        $sheet1->mergeCells('A1:L1');
        $sheet1->mergeCells('A2:L2');
        $sheet1->getStyle('A1:A2')->getFont()->setBold(true);
        $sheet1->getStyle('A1')->getFont()->setSize(12)->getColor()->setARGB('FF' . $maroonColor);
        $sheet1->getStyle('A2')->getFont()->setSize(10);

        $penyusunNama = $asesmen->pembuat?->pegawai?->nama ?? $asesmen->pembuat?->username ?? '-';

        $sheet1->setCellValue('A4', 'Nama Asesmen:');
        $sheet1->setCellValue('B4', $asesmen->seri->nama ?? '-');
        $sheet1->setCellValue('D4', 'Unit Kerja:');
        $sheet1->setCellValue('E4', $asesmen->unit->nama ?? '-');

        $sheet1->setCellValue('A5', 'Periode Penilaian:');
        $sheet1->setCellValue('B5', $asesmen->periode->nama_periode ?? '-');
        $sheet1->setCellValue('D5', 'Metode:');
        $sheet1->setCellValue('E5', $asesmen->versiMetode->nama ?? '-');

        $sheet1->setCellValue('A6', 'Status:');
        $sheet1->setCellValue('B6', $asesmen->status);
        $sheet1->setCellValue('D6', 'Penyusun:');
        $sheet1->setCellValue('E6', $penyusunNama);
        $sheet1->getStyle('A4:A6')->getFont()->setBold(true);
        $sheet1->getStyle('D4:D6')->getFont()->setBold(true);

        $headersSheet1 = [
            'A8' => 'No',
            'B8' => 'Kode Risiko',
            'C8' => 'Aset / Layanan',
            'D8' => 'Skenario Risiko',
            'E8' => 'Kerentanan',
            'F8' => 'Ancaman',
            'G8' => 'Sumber Ancaman',
            'H8' => 'K (Inh)',
            'I8' => 'D (Inh)',
            'J8' => 'Skor (Inh)',
            'K8' => 'Tingkat (Inh)',
            'L8' => 'K (Res)',
            'M8' => 'D (Res)',
            'N8' => 'Skor (Res)',
            'O8' => 'Tingkat (Res)',
            'P8' => 'Keputusan',
            'Q8' => 'Alasan Keputusan',
        ];

        foreach ($headersSheet1 as $cell => $label) {
            $sheet1->setCellValue($cell, $label);
        }
        $sheet1->getStyle('A8:Q8')->applyFromArray($headerStyle);

        $row1 = 9;
        foreach ($asesmen->risiko as $idx => $r) {
            $penilaianInh = $r->penilaianRisiko->firstWhere('jenis_penilaian', 'INHEREN');
            $penilaianRes = $r->penilaianRisiko->firstWhere('jenis_penilaian', 'RESIDUAL');
            $inhMatriks = $penilaianInh?->matriks;
            $resMatriks = $penilaianRes?->matriks;

            $asetNames = $r->risikoAset
                ->map(fn ($ra) => $ra->nama_aset_snapshot ?: $ra->aset?->nama)
                ->filter()
                ->implode(', ');

            $sumberList = $r->sumberAncamanList;
            $sumberText = ($sumberList && $sumberList->isNotEmpty())
                ? $sumberList->map(fn ($s) => $s->kode ?: $s->nama)->filter()->implode(', ')
                : ($r->sumberAncaman->nama ?? '-');

            $sheet1->setCellValue("A{$row1}", $idx + 1);
            $sheet1->setCellValue("B{$row1}", $r->kode ?? '-');
            $sheet1->setCellValue("C{$row1}", $asetNames !== '' ? $asetNames : '-');
            $sheet1->setCellValue("D{$row1}", $r->skenario ?? '-');
            $sheet1->setCellValue("E{$row1}", $r->kerentanan->nama ?? $r->uraian_kerentanan ?? '-');
            $sheet1->setCellValue("F{$row1}", $r->ancaman->nama ?? '-');
            $sheet1->setCellValue("G{$row1}", $sumberText);
            $sheet1->setCellValue("H{$row1}", $inhMatriks?->kemungkinan?->nilai ?? '-');
            $sheet1->setCellValue("I{$row1}", $inhMatriks?->dampak?->nilai ?? '-');
            $sheet1->setCellValue("J{$row1}", $inhMatriks?->skor ?? '-');
            $sheet1->setCellValue("K{$row1}", $inhMatriks?->tingkatRisiko?->nama ?? '-');
            $sheet1->setCellValue("L{$row1}", $resMatriks?->kemungkinan?->nilai ?? '-');
            $sheet1->setCellValue("M{$row1}", $resMatriks?->dampak?->nilai ?? '-');
            $sheet1->setCellValue("N{$row1}", $resMatriks?->skor ?? '-');
            $sheet1->setCellValue("O{$row1}", $resMatriks?->tingkatRisiko?->nama ?? '-');
            $sheet1->setCellValue("P{$row1}", $r->keputusanRisiko?->keputusan ?? 'BELUM DITENTUKAN');
            $sheet1->setCellValue("Q{$row1}", $r->keputusanRisiko?->alasan ?? '-');

            $sheet1->getStyle("A{$row1}:Q{$row1}")->applyFromArray($borderThin);
            $sheet1->getStyle("A{$row1}")->getAlignment()->setHorizontal(Alignment::HORIZONTAL_CENTER);
            $sheet1->getStyle("B{$row1}")->getAlignment()->setHorizontal(Alignment::HORIZONTAL_CENTER);
            $sheet1->getStyle("H{$row1}:O{$row1}")->getAlignment()->setHorizontal(Alignment::HORIZONTAL_CENTER);
            $sheet1->getStyle("P{$row1}")->getAlignment()->setHorizontal(Alignment::HORIZONTAL_CENTER);
            $row1++;
        }

        foreach (range('A', 'Q') as $col) {
            $sheet1->getColumnDimension($col)->setAutoSize(true);
        }

        // ==================== SHEET 2: SOA & Kontrol ====================
        $sheet2 = $spreadsheet->createSheet();
        $sheet2->setTitle('SOA & Kontrol');

        $headersSheet2 = [
            'A1' => 'No',
            'B1' => 'Kode Risiko',
            'C1' => 'Kode Kontrol',
            'D1' => 'Nama Kontrol',
            'E1' => 'Standar Referensi',
            'F1' => 'Kategori Kontrol',
            'G1' => 'Uraian Penerapan',
        ];
        foreach ($headersSheet2 as $cell => $title) {
            $sheet2->setCellValue($cell, $title);
        }
        $sheet2->getStyle('A1:G1')->applyFromArray($headerStyle);

        $row2 = 2;
        $no2 = 1;
        foreach ($asesmen->risiko as $r) {
            $kontrols = $kontrolByRisiko->get($r->id, collect());
            foreach ($kontrols as $k) {
                $sheet2->setCellValue("A{$row2}", $no2++);
                $sheet2->setCellValue("B{$row2}", $r->kode ?? '-');
                $sheet2->setCellValue("C{$row2}", $k->kode ?? '-');
                $sheet2->setCellValue("D{$row2}", $k->nama ?? '-');
                $sheet2->setCellValue("E{$row2}", $k->standar_nama ?? '-');
                $sheet2->setCellValue("F{$row2}", $k->kategori ?? '-');
                $sheet2->setCellValue("G{$row2}", $k->uraian_penerapan ?? '-');
                $sheet2->getStyle("A{$row2}:G{$row2}")->applyFromArray($borderThin);
                $sheet2->getStyle("A{$row2}:C{$row2}")->getAlignment()->setHorizontal(Alignment::HORIZONTAL_CENTER);
                $row2++;
            }
        }
        foreach (range('A', 'G') as $col) {
            $sheet2->getColumnDimension($col)->setAutoSize(true);
        }

        // ==================== SHEET 3: Riwayat Review ====================
        $sheet3 = $spreadsheet->createSheet();
        $sheet3->setTitle('Riwayat Review');

        $headersSheet3 = [
            'A1' => 'No',
            'B1' => 'Tahap Review',
            'C1' => 'Nama Pejabat Reviewer',
            'D1' => 'Username Reviewer',
            'E1' => 'Keputusan',
            'F1' => 'Waktu Telaah',
            'G1' => 'Catatan / Komentar Review',
        ];
        foreach ($headersSheet3 as $cell => $title) {
            $sheet3->setCellValue($cell, $title);
        }
        $sheet3->getStyle('A1:G1')->applyFromArray($headerStyle);

        $row3 = 2;
        foreach ($asesmen->review as $idxRev => $rev) {
            $reviewerNama = $rev->reviewer?->pegawai?->nama ?? $rev->reviewer?->username ?? '-';
            $sheet3->setCellValue("A{$row3}", $idxRev + 1);
            $sheet3->setCellValue("B{$row3}", $rev->tahap ?? '-');
            $sheet3->setCellValue("C{$row3}", $reviewerNama);
            $sheet3->setCellValue("D{$row3}", $rev->reviewer?->username ?? '-');
            $sheet3->setCellValue("E{$row3}", $rev->keputusan ?? '-');
            $sheet3->setCellValue("F{$row3}", $rev->waktu ? \Carbon\Carbon::parse($rev->waktu)->format('d/m/Y H:i') : '-');
            $sheet3->setCellValue("G{$row3}", $rev->catatan ?? '-');
            $sheet3->getStyle("A{$row3}:G{$row3}")->applyFromArray($borderThin);
            $sheet3->getStyle("A{$row3}:B{$row3}")->getAlignment()->setHorizontal(Alignment::HORIZONTAL_CENTER);
            $sheet3->getStyle("E{$row3}:F{$row3}")->getAlignment()->setHorizontal(Alignment::HORIZONTAL_CENTER);
            $row3++;
        }
        foreach (range('A', 'G') as $col) {
            $sheet3->getColumnDimension($col)->setAutoSize(true);
        }

        $spreadsheet->setActiveSheetIndex(0);

        $kodeClean = preg_replace('/[^A-Za-z0-9_-]/', '_', $asesmen->seri->nama ?? "ASESMEN-{$asesmen->id}");
        $filename = "Laporan_Penilaian_Risiko_{$kodeClean}_v{$asesmen->nomor_versi}.xlsx";

        $response = new StreamedResponse(function () use ($spreadsheet) {
            $writer = new Xlsx($spreadsheet);
            $writer->save('php://output');
        });

        $response->headers->set('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        $response->headers->set('Content-Disposition', "attachment; filename=\"{$filename}\"");
        $response->headers->set('Cache-Control', 'max-age=0');

        return $response;
    }
}
