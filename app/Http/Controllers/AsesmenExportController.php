<?php

namespace App\Http\Controllers;

use App\Models\AsesmenRisiko;
use App\Services\AuditService;
use Barryvdh\DomPDF\Facade\Pdf;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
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
            'periode.unit',
            'unit',
            'versiMetode',
            'pembuat.pegawai',
            'risiko.ancaman',
            'risiko.sumberAncaman',
            'risiko.sumberAncamanList:id,kode,nama',
            'risiko.kerentanan',
            'risiko.penilaianInheren.skalaKemungkinan',
            'risiko.penilaianInheren.skalaDampak',
            'risiko.penilaianInheren.matriks.tingkatRisiko',
            'risiko.penilaianResidual.skalaKemungkinan',
            'risiko.penilaianResidual.skalaDampak',
            'risiko.penilaianResidual.matriks.tingkatRisiko',
            'risiko.keputusanRisiko.ditetapkanOleh',
            'risiko.rencanaPenanganan.picPegawai',
            'risiko.kontrol.standar',
            'risiko.kontrol.sopVersi.sop',
            'review.reviewer.pegawai',
        ]);
    }

    public function exportPdf(Request $request, AsesmenRisiko $asesmen): Response
    {
        Gate::authorize('view', $asesmen);

        $asesmen = $this->loadAsesmenRelations($asesmen);

        $this->auditService->record(
            'EXPORT_PDF',
            'asesmen_risiko',
            $asesmen->id,
            null,
            ['format' => 'pdf', 'versi' => $asesmen->nomor_versi],
            "Ekspor dokumen PDF asesmen {$asesmen->seri->kode} versi {$asesmen->nomor_versi}"
        );

        $printedAt = now()->timezone('Asia/Jakarta')->format('d/m/Y H:i T');

        $pdf = Pdf::loadView('exports.asesmen_penilaian_pdf', [
            'asesmen' => $asesmen,
            'printed_at' => $printedAt,
        ])->setPaper('a4', 'landscape');

        $kodeClean = preg_replace('/[^A-Za-z0-9_-]/', '_', $asesmen->seri->kode ?? 'ASESMEN');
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

        $this->auditService->record(
            'EXPORT_XLSX',
            'asesmen_risiko',
            $asesmen->id,
            null,
            ['format' => 'xlsx', 'versi' => $asesmen->nomor_versi],
            "Ekspor spreadsheet Excel asesmen {$asesmen->seri->kode} versi {$asesmen->nomor_versi}"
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

        // Header Metadata
        $sheet1->setCellValue('A1', 'KEMENTERIAN PERTAHANAN RI - PUSAT DATA DAN INFORMASI (PUSDATIN)');
        $sheet1->setCellValue('A2', 'LAPORAN PENILAIAN RISIKO KEAMANAN INFORMASI & SPBE');
        $sheet1->mergeCells('A1:L1');
        $sheet1->mergeCells('A2:L2');
        $sheet1->getStyle('A1:A2')->getFont()->setBold(true);
        $sheet1->getStyle('A1')->getFont()->setSize(12)->getColor()->setARGB('FF' . $maroonColor);
        $sheet1->getStyle('A2')->getFont()->setSize(10);

        $sheet1->setCellValue('A4', 'Nomor Seri:');
        $sheet1->setCellValue('B4', $asesmen->seri->kode ?? '-');
        $sheet1->setCellValue('D4', 'Unit Kerja:');
        $sheet1->setCellValue('E4', $asesmen->unit->nama_unit ?? '-');

        $sheet1->setCellValue('A5', 'Periode Penilaian:');
        $sheet1->setCellValue('B5', $asesmen->periode->nama_periode ?? '-');
        $sheet1->setCellValue('D5', 'Metode:');
        $sheet1->setCellValue('E5', $asesmen->versiMetode->nama_metode ?? '-');

        $sheet1->setCellValue('A6', 'Status:');
        $sheet1->setCellValue('B6', $asesmen->status);
        $sheet1->setCellValue('D6', 'Penyusun:');
        $sheet1->setCellValue('E6', $asesmen->pembuat->name ?? '-');
        $sheet1->getStyle('A4:A6')->getFont()->setBold(true);
        $sheet1->getStyle('D4:D6')->getFont()->setBold(true);

        // Header Tabel Sheet 1
        $headersSheet1 = [
            'A8' => ['No', 'A8'],
            'B8' => ['Kode Risiko', 'B8'],
            'C8' => ['Aset / Layanan', 'C8'],
            'D8' => ['Skenario Risiko', 'D8'],
            'E8' => ['Kerentanan', 'E8'],
            'F8' => ['Ancaman', 'F8'],
            'G8' => ['Sumber Ancaman', 'G8'],
            'H8' => ['K (Inh)', 'H8'],
            'I8' => ['D (Inh)', 'I8'],
            'J8' => ['Skor (Inh)', 'J8'],
            'K8' => ['Tingkat (Inh)', 'K8'],
            'L8' => ['K (Res)', 'L8'],
            'M8' => ['D (Res)', 'M8'],
            'N8' => ['Skor (Res)', 'N8'],
            'O8' => ['Tingkat (Res)', 'O8'],
            'P8' => ['Keputusan', 'P8'],
            'Q8' => ['Alasan Keputusan', 'Q8'],
        ];

        foreach ($headersSheet1 as $cell => $info) {
            $sheet1->setCellValue($cell, $info[0]);
        }
        $sheet1->getStyle('A8:Q8')->applyFromArray($headerStyle);

        $row1 = 9;
        foreach ($asesmen->risiko as $idx => $r) {
            $inhMatriks = $r->penilaianInheren->matriks ?? null;
            $resMatriks = $r->penilaianResidual->matriks ?? null;

            $sheet1->setCellValue("A{$row1}", $idx + 1);
            $sheet1->setCellValue("B{$row1}", $r->kode_risiko);
            $sheet1->setCellValue("C{$row1}", $r->aset);
            $sheet1->setCellValue("D{$row1}", $r->skenario);
            $sheet1->setCellValue("E{$row1}", $r->kerentanan->nama ?? $r->kerentanan_teks ?? '-');
            $sumberList = $r->sumberAncamanList;
            $sumberText = ($sumberList && $sumberList->isNotEmpty())
                ? $sumberList->map(fn ($s) => $s->kode ?: $s->nama)->filter()->implode(', ')
                : ($r->sumberAncaman->nama ?? $r->sumber_ancaman_teks ?? '-');

            $sheet1->setCellValue("F{$row1}", $r->ancaman->nama ?? $r->ancaman_teks ?? '-');
            $sheet1->setCellValue("G{$row1}", $sumberText);
            $sheet1->setCellValue("H{$row1}", $r->penilaianInheren->skalaKemungkinan->urutan ?? '-');
            $sheet1->setCellValue("I{$row1}", $r->penilaianInheren->skalaDampak->urutan ?? '-');
            $sheet1->setCellValue("J{$row1}", $r->penilaianInheren->skor ?? '-');
            $sheet1->setCellValue("K{$row1}", $inhMatriks->tingkatRisiko->nama ?? '-');
            $sheet1->setCellValue("L{$row1}", $r->penilaianResidual->skalaKemungkinan->urutan ?? '-');
            $sheet1->setCellValue("M{$row1}", $r->penilaianResidual->skalaDampak->urutan ?? '-');
            $sheet1->setCellValue("N{$row1}", $r->penilaianResidual->skor ?? '-');
            $sheet1->setCellValue("O{$row1}", $resMatriks->tingkatRisiko->nama ?? '-');
            $sheet1->setCellValue("P{$row1}", $r->keputusanRisiko->opsi_penanganan ?? 'BELUM DITENTUKAN');
            $sheet1->setCellValue("Q{$row1}", $r->keputusanRisiko->alasan ?? '-');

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
            'G1' => 'Terkait SOP',
        ];
        foreach ($headersSheet2 as $cell => $title) {
            $sheet2->setCellValue($cell, $title);
        }
        $sheet2->getStyle('A1:G1')->applyFromArray($headerStyle);

        $row2 = 2;
        $no2 = 1;
        foreach ($asesmen->risiko as $r) {
            if ($r->kontrol && $r->kontrol->count() > 0) {
                foreach ($r->kontrol as $k) {
                    $sheet2->setCellValue("A{$row2}", $no2++);
                    $sheet2->setCellValue("B{$row2}", $r->kode_risiko);
                    $sheet2->setCellValue("C{$row2}", $k->kode_kontrol);
                    $sheet2->setCellValue("D{$row2}", $k->nama_kontrol);
                    $sheet2->setCellValue("E{$row2}", $k->standar->nama ?? '-');
                    $sheet2->setCellValue("F{$row2}", $k->kategori ?? '-');
                    $sheet2->setCellValue("G{$row2}", $k->sopVersi->sop->judul ?? '-');
                    $sheet2->getStyle("A{$row2}:G{$row2}")->applyFromArray($borderThin);
                    $sheet2->getStyle("A{$row2}:C{$row2}")->getAlignment()->setHorizontal(Alignment::HORIZONTAL_CENTER);
                    $row2++;
                }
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
            'D1' => 'Role Pejabat',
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
            $sheet3->setCellValue("A{$row3}", $idxRev + 1);
            $sheet3->setCellValue("B{$row3}", $rev->tahap);
            $sheet3->setCellValue("C{$row3}", $rev->reviewer->name ?? '-');
            $sheet3->setCellValue("D{$row3}", $rev->reviewer->role ?? '-');
            $sheet3->setCellValue("E{$row3}", $rev->keputusan);
            $sheet3->setCellValue("F{$row3}", $rev->ditelaah_pada ? \Carbon\Carbon::parse($rev->ditelaah_pada)->format('d/m/Y H:i') : '-');
            $sheet3->setCellValue("G{$row3}", $rev->catatan ?? '-');
            $sheet3->getStyle("A{$row3}:G{$row3}")->applyFromArray($borderThin);
            $sheet3->getStyle("A{$row3}:B{$row3}")->getAlignment()->setHorizontal(Alignment::HORIZONTAL_CENTER);
            $sheet3->getStyle("E{$row3}:F{$row3}")->getAlignment()->setHorizontal(Alignment::HORIZONTAL_CENTER);
            $row3++;
        }
        foreach (range('A', 'G') as $col) {
            $sheet3->getColumnDimension($col)->setAutoSize(true);
        }

        // Set active sheet kembali ke sheet 1
        $spreadsheet->setActiveSheetIndex(0);

        $kodeClean = preg_replace('/[^A-Za-z0-9_-]/', '_', $asesmen->seri->kode ?? 'ASESMEN');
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
