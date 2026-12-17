<!DOCTYPE html>
<html lang="id">
<head>
    <meta charset="UTF-8">
    <title>Laporan Penilaian Risiko - {{ $asesmen->seri->nama ?? 'ASESMEN' }} v{{ $asesmen->nomor_versi }}</title>
    <style>
        @page {
            size: A4 landscape;
            margin: 12mm 10mm 15mm 10mm;
        }
        body {
            font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif;
            font-size: 8pt;
            color: #1e293b;
            line-height: 1.3;
        }
        .header-table {
            width: 100%;
            border-bottom: 2px solid #7A0C12;
            padding-bottom: 8px;
            margin-bottom: 12px;
        }
        .header-title {
            text-align: center;
        }
        .header-title h1 {
            font-size: 13pt;
            font-weight: bold;
            color: #7A0C12;
            margin: 0;
            text-transform: uppercase;
            letter-spacing: 0.5px;
        }
        .header-title h2 {
            font-size: 10pt;
            font-weight: bold;
            color: #0f172a;
            margin: 2px 0;
            text-transform: uppercase;
        }
        .header-title p {
            font-size: 7.5pt;
            color: #64748b;
            margin: 0;
        }
        .meta-box {
            width: 100%;
            margin-bottom: 14px;
            background-color: #f8fafc;
            border: 1px solid #e2e8f0;
            border-radius: 4px;
            padding: 8px;
        }
        .meta-table {
            width: 100%;
            border-collapse: collapse;
        }
        .meta-table td {
            padding: 3px 6px;
            font-size: 8pt;
            vertical-align: top;
        }
        .meta-label {
            font-weight: bold;
            color: #475569;
            width: 15%;
        }
        .meta-val {
            color: #0f172a;
            width: 35%;
        }
        .section-title {
            font-size: 9.5pt;
            font-weight: bold;
            color: #7A0C12;
            border-left: 3px solid #7A0C12;
            padding-left: 6px;
            margin-top: 14px;
            margin-bottom: 6px;
            text-transform: uppercase;
        }
        table.data-table {
            width: 100%;
            border-collapse: collapse;
            margin-bottom: 14px;
        }
        table.data-table th {
            background-color: #7A0C12;
            color: #ffffff;
            font-size: 7.5pt;
            font-weight: bold;
            text-align: center;
            padding: 5px 4px;
            border: 1px solid #55070c;
        }
        table.data-table td {
            border: 1px solid #cbd5e1;
            padding: 4px 5px;
            font-size: 7.5pt;
            vertical-align: top;
        }
        table.data-table tr:nth-child(even) {
            background-color: #f8fafc;
        }
        .badge {
            display: inline-block;
            padding: 2px 5px;
            border-radius: 3px;
            font-weight: bold;
            font-size: 7pt;
            text-align: center;
        }
        .badge-danger { background-color: #fee2e2; color: #991b1b; border: 1px solid #f87171; }
        .badge-warning { background-color: #fef3c7; color: #92400e; border: 1px solid #fbbf24; }
        .badge-success { background-color: #dcfce7; color: #166534; border: 1px solid #4ade80; }
        .badge-info { background-color: #e0f2fe; color: #075985; border: 1px solid #38bdf8; }
        .badge-secondary { background-color: #f1f5f9; color: #475569; border: 1px solid #cbd5e1; }

        .review-card {
            border: 1px solid #e2e8f0;
            background: #ffffff;
            margin-bottom: 6px;
            padding: 6px 8px;
            border-radius: 3px;
        }
        .page-break {
            page-break-after: always;
        }
        .footer {
            position: fixed;
            bottom: -10mm;
            left: 0;
            right: 0;
            height: 8mm;
            font-size: 7pt;
            color: #94a3b8;
            border-top: 1px solid #e2e8f0;
            padding-top: 3px;
            display: flex;
            justify-content: space-between;
        }
        .text-center { text-align: center; }
        .text-right { text-align: right; }
    </style>
</head>
<body>

    <div class="footer">
        <table style="width: 100%;">
            <tr>
                <td style="text-align: left;">SIMRIS Kemhan - Sistem Informasi Manajemen Risiko SPBE & Keamanan Informasi</td>
                <td style="text-align: right;">Dicetak pada: {{ $printed_at }}</td>
            </tr>
        </table>
    </div>

    <!-- Header / Kop Dokumen -->
    <table class="header-table">
        <tr>
            <td class="header-title">
                <h1>KEMENTERIAN PERTAHANAN REPUBLIK INDONESIA</h1>
                <h2>PUSAT DATA DAN INFORMASI (PUSDATIN)</h2>
                <p>LAPORAN PENILAIAN RISIKO KEAMANAN INFORMASI & SPBE (ISO 27005 / PERPRES 95 TAHUN 2018)</p>
            </td>
        </tr>
    </table>

    <!-- Metadata Asesmen -->
    <div class="meta-box">
        <table class="meta-table">
            <tr>
                <td class="meta-label">Nama Asesmen &amp; Versi:</td>
                <td class="meta-val"><strong>{{ $asesmen->seri->nama ?? '-' }}</strong> (Versi {{ $asesmen->nomor_versi }})</td>
                <td class="meta-label">Unit Kerja / Satker:</td>
                <td class="meta-val">{{ $asesmen->unit->nama ?? '-' }} ({{ $asesmen->unit->jenis ?? '-' }})</td>
            </tr>
            <tr>
                <td class="meta-label">Periode Penilaian:</td>
                <td class="meta-val">{{ $asesmen->periode->nama_periode ?? '-' }}</td>
                <td class="meta-label">Metode Risiko:</td>
                <td class="meta-val">{{ $asesmen->versiMetode->nama ?? '-' }} ({{ $asesmen->versiMetode->kode_versi ?? '-' }})</td>
            </tr>
            <tr>
                <td class="meta-label">Status Asesmen:</td>
                <td class="meta-val">
                    <span class="badge {{ $asesmen->status === 'DISAHKAN' ? 'badge-success' : ($asesmen->status === 'DIKEMBALIKAN' ? 'badge-danger' : 'badge-warning') }}">
                        {{ $asesmen->status }}
                    </span>
                </td>
                <td class="meta-label">Penyusun / Tanggal:</td>
                <td class="meta-val">{{ $asesmen->pembuat?->pegawai?->nama ?? $asesmen->pembuat?->username ?? '-' }} / {{ $asesmen->dibuat_pada ? \Carbon\Carbon::parse($asesmen->dibuat_pada)->format('d/m/Y H:i') : '-' }}</td>
            </tr>
        </table>
    </div>

    <!-- Tabel Identifikasi & Penilaian Risiko -->
    <div class="section-title">I. Matriks Identifikasi dan Analisis Risiko</div>
    <table class="data-table">
        <thead>
            <tr>
                <th style="width: 3%;">No</th>
                <th style="width: 7%;">Kode</th>
                <th style="width: 12%;">Aset / Layanan</th>
                <th style="width: 18%;">Skenario Risiko & Kerentanan</th>
                <th style="width: 14%;">Ancaman & Sumber</th>
                <th style="width: 10%;">Analisis Inheren</th>
                <th style="width: 16%;">Kontrol Eksisting / SOP</th>
                <th style="width: 10%;">Analisis Residual</th>
                <th style="width: 10%;">Keputusan</th>
            </tr>
        </thead>
        <tbody>
            @forelse($asesmen->risiko as $index => $item)
                @php
                    $penilaianInh = $item->penilaianRisiko->firstWhere('jenis_penilaian', 'INHEREN');
                    $penilaianRes = $item->penilaianRisiko->firstWhere('jenis_penilaian', 'RESIDUAL');
                    $inhMatriks = $penilaianInh?->matriks;
                    $resMatriks = $penilaianRes?->matriks;
                    $tingkatInh = $inhMatriks?->tingkatRisiko?->nama ?? '-';
                    $tingkatRes = $resMatriks?->tingkatRisiko?->nama ?? '-';
                    $asetNames = $item->risikoAset
                        ->map(fn ($ra) => $ra->nama_aset_snapshot ?: $ra->aset?->nama)
                        ->filter()
                        ->implode(', ');
                    $itemKontrols = ($kontrolByRisiko ?? collect())->get($item->id, collect());
                @endphp
                <tr>
                    <td class="text-center">{{ $index + 1 }}</td>
                    <td class="text-center"><strong>{{ $item->kode ?? '-' }}</strong></td>
                    <td>{{ $asetNames !== '' ? $asetNames : '-' }}</td>
                    <td>
                        <strong>Skenario:</strong> {{ $item->skenario ?? '-' }}<br>
                        <span style="color: #64748b;">Kerentanan: {{ $item->kerentanan->nama ?? $item->uraian_kerentanan ?? '-' }}</span>
                    </td>
                    <td>
                        @php
                            $sumberDisplay = ($item->sumberAncamanList && $item->sumberAncamanList->isNotEmpty())
                                ? $item->sumberAncamanList->map(fn ($s) => $s->kode ?: $s->nama)->filter()->implode(', ')
                                : ($item->sumberAncaman->nama ?? '-');
                        @endphp
                        <strong>Ancaman:</strong> {{ $item->ancaman->nama ?? '-' }}<br>
                        <span style="color: #64748b;">Sumber: {{ $sumberDisplay }}</span>
                    </td>
                    <td class="text-center">
                        K: {{ $inhMatriks?->kemungkinan?->nilai ?? '-' }} | D: {{ $inhMatriks?->dampak?->nilai ?? '-' }}<br>
                        Skor: <strong>{{ $inhMatriks?->skor ?? '-' }}</strong><br>
                        <span class="badge {{ str_contains(strtoupper($tingkatInh), 'HIGH') || str_contains(strtoupper($tingkatInh), 'TINGGI') ? 'badge-danger' : (str_contains(strtoupper($tingkatInh), 'MIDDLE') || str_contains(strtoupper($tingkatInh), 'SEDANG') ? 'badge-warning' : 'badge-success') }}">
                            {{ $tingkatInh }}
                        </span>
                    </td>
                    <td>
                        @if($itemKontrols->count() > 0)
                            <ul style="margin: 0; padding-left: 12px;">
                                @foreach($itemKontrols as $k)
                                    <li>{{ $k->kode }}: {{ $k->nama }}</li>
                                @endforeach
                            </ul>
                        @else
                            <span style="color: #94a3b8; font-style: italic;">Tidak ada kontrol khusus</span>
                        @endif
                    </td>
                    <td class="text-center">
                        @if($penilaianRes)
                            K: {{ $resMatriks?->kemungkinan?->nilai ?? '-' }} | D: {{ $resMatriks?->dampak?->nilai ?? '-' }}<br>
                            Skor: <strong>{{ $resMatriks?->skor ?? '-' }}</strong><br>
                            <span class="badge {{ str_contains(strtoupper($tingkatRes), 'HIGH') || str_contains(strtoupper($tingkatRes), 'TINGGI') ? 'badge-danger' : (str_contains(strtoupper($tingkatRes), 'MIDDLE') || str_contains(strtoupper($tingkatRes), 'SEDANG') ? 'badge-warning' : 'badge-success') }}">
                                {{ $tingkatRes }}
                            </span>
                        @else
                            <span style="color: #94a3b8;">-</span>
                        @endif
                    </td>
                    <td class="text-center">
                        <strong>{{ $item->keputusanRisiko?->keputusan ?? 'BELUM DITENTUKAN' }}</strong>
                        @if($item->keputusanRisiko && $item->keputusanRisiko->alasan)
                            <br><span style="color: #64748b; font-size: 7pt;">{{ $item->keputusanRisiko->alasan }}</span>
                        @endif
                    </td>
                </tr>
            @empty
                <tr>
                    <td colspan="9" class="text-center" style="padding: 12px; color: #94a3b8;">Belum ada butir risiko yang tercatat pada berkas asesmen ini.</td>
                </tr>
            @endforelse
        </tbody>
    </table>

    <div class="page-break"></div>

    <!-- Tabel Rencana Mitigasi / Penanganan Risiko -->
    <div class="section-title">II. Rencana Penanganan Risiko (Mitigasi)</div>
    <table class="data-table">
        <thead>
            <tr>
                <th style="width: 4%;">No</th>
                <th style="width: 10%;">Kode Risiko</th>
                <th style="width: 26%;">Rencana Aksi / Mitigasi</th>
                <th style="width: 14%;">Target Selesai</th>
                <th style="width: 20%;">Penanggung Jawab (PIC)</th>
                <th style="width: 12%;">Status Mitigasi</th>
                <th style="width: 14%;">Biaya / Sumber Daya</th>
            </tr>
        </thead>
        <tbody>
            @php $noRtp = 1; @endphp
            @forelse($asesmen->rencanaPenanganan as $rtp)
                <tr>
                    <td class="text-center">{{ $noRtp++ }}</td>
                    <td class="text-center"><strong>{{ $rtp->risiko->pluck('kode')->filter()->implode(', ') ?: '-' }}</strong></td>
                    <td>{{ $rtp->deskripsi_tindakan }}</td>
                    <td class="text-center">{{ $rtp->target_selesai ? \Carbon\Carbon::parse($rtp->target_selesai)->format('d/m/Y') : '-' }}</td>
                    <td>{{ $rtp->pic?->nama ?? '-' }}</td>
                    <td class="text-center">
                        <span class="badge {{ $rtp->status === 'SELESAI' ? 'badge-success' : ($rtp->status === 'SEDANG_DILAKSANAKAN' ? 'badge-info' : 'badge-warning') }}">
                            {{ $rtp->status ?? 'RENCANA' }}
                        </span>
                    </td>
                    <td>{{ $rtp->kategori_penanganan ?? '-' }}</td>
                </tr>
            @empty
                <tr>
                    <td colspan="7" class="text-center" style="padding: 10px; color: #94a3b8;">Tidak ada data rencana penanganan.</td>
                </tr>
            @endforelse
        </tbody>
    </table>

    <!-- Riwayat Review & Lembar Pengesahan -->
    <div class="section-title">III. Riwayat Telaah dan Pengesahan Berjenjang</div>
    <table class="data-table" style="margin-bottom: 25px;">
        <thead>
            <tr>
                <th style="width: 5%;">Tahap</th>
                <th style="width: 15%;">Pejabat Penelaah</th>
                <th style="width: 15%;">Keputusan</th>
                <th style="width: 15%;">Tanggal Telaah</th>
                <th style="width: 50%;">Catatan / Rekomendasi Reviewer</th>
            </tr>
        </thead>
        <tbody>
            @forelse($asesmen->review as $rev)
                <tr>
                    <td class="text-center"><strong>{{ $rev->tahap }}</strong></td>
                    <td>{{ $rev->reviewer?->pegawai?->nama ?? $rev->reviewer?->username ?? '-' }}</td>
                    <td class="text-center">
                        <span class="badge {{ $rev->keputusan === 'DISETUJUI' ? 'badge-success' : ($rev->keputusan === 'DIKEMBALIKAN' ? 'badge-danger' : 'badge-secondary') }}">
                            {{ $rev->keputusan }}
                        </span>
                    </td>
                    <td class="text-center">{{ $rev->ditelaah_pada ? \Carbon\Carbon::parse($rev->ditelaah_pada)->format('d/m/Y H:i') : '-' }}</td>
                    <td>{{ $rev->catatan ?? '-' }}</td>
                </tr>
            @empty
                <tr>
                    <td colspan="5" class="text-center" style="padding: 10px; color: #94a3b8;">Belum ada riwayat telaah untuk berkas asesmen ini.</td>
                </tr>
            @endforelse
        </tbody>
    </table>

    <!-- Tanda Tangan Ringkas -->
    <table style="width: 100%; border: none; margin-top: 20px;">
        <tr>
            <td style="width: 33%; text-align: center; vertical-align: top;">
                <p style="margin: 0; font-size: 8pt;">Penyusun / Staf:</p>
                <div style="height: 45px;"></div>
                <p style="margin: 0; font-weight: bold; text-decoration: underline;">{{ $asesmen->pembuat?->pegawai?->nama ?? $asesmen->pembuat?->username ?? '....................................' }}</p>
                <p style="margin: 0; font-size: 7.5pt; color: #64748b;">NIP. {{ $asesmen->pembuat?->pegawai?->nip ?? '........................' }}</p>
            </td>
            <td style="width: 33%; text-align: center; vertical-align: top;">
                <p style="margin: 0; font-size: 8pt;">Mengetahui / Penelaah:</p>
                <div style="height: 45px;"></div>
                <p style="margin: 0; font-weight: bold; text-decoration: underline;">{{ $asesmen->review->last()?->reviewer?->pegawai?->nama ?? $asesmen->review->last()?->reviewer?->username ?? '....................................' }}</p>
                <p style="margin: 0; font-size: 7.5pt; color: #64748b;">Pejabat Penelaah</p>
            </td>
            <td style="width: 33%; text-align: center; vertical-align: top;">
                <p style="margin: 0; font-size: 8pt;">Disahkan oleh:</p>
                <div style="height: 45px;"></div>
                <p style="margin: 0; font-weight: bold; text-decoration: underline;">Kepala Satuan Kerja</p>
                <p style="margin: 0; font-size: 7.5pt; color: #64748b;">{{ $asesmen->unit->nama ?? 'Satuan Kerja' }}</p>
            </td>
        </tr>
    </table>

</body>
</html>
