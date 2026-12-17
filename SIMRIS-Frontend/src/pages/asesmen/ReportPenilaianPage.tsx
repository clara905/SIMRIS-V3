import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, keepPreviousData } from '@tanstack/react-query'
import { api, getApiErrorMessage } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import { LIVE_POLL_FAST } from '@/lib/realtime'
import { downloadAuthenticatedFile } from '@/lib/download'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { TableRowsSkeleton } from '@/components/shared/PageSkeleton'
import { sortUnitsHierarchically, formatUnitOptionLabel } from '@/lib/unitSort'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { toast } from 'sonner'
import {
  FileSpreadsheet,
  Download,
  Search,
  Eye,
  ShieldAlert,
  CheckCircle2,
  Clock,
  FileText,
  UserCheck,
} from 'lucide-react'
import type { ApiResponse, PeriodePenilaian, UnitOrganisasi } from '@/types/simris'

interface ReportPenilaianPageProps {
  isStaffWorkspace?: boolean
}

export const ReportPenilaianPage: React.FC<ReportPenilaianPageProps> = ({
  isStaffWorkspace = false,
}) => {
  const navigate = useNavigate()
  const { session } = useAuth()
  const role = session?.active_role || 'STAFF'

  const [search, setSearch] = useState('')
  const [selectedUnit, setSelectedUnit] = useState('ALL')
  const [selectedPeriode, setSelectedPeriode] = useState('ALL')
  const [selectedStatus, setSelectedStatus] = useState('ALL')
  const [isExportingRekap, setIsExportingRekap] = useState(false)
  const [downloadingId, setDownloadingId] = useState<string | null>(null)

  const { data: units = [] } = useQuery({
    queryKey: ['units-list'],
    queryFn: async () => {
      const res = await api.get<ApiResponse<UnitOrganisasi[]>>('/unit-organisasi')
      return res.data.data
    },
  })
  const sortedUnits = React.useMemo(() => sortUnitsHierarchically(units), [units])

  const { data: periodeList = [] } = useQuery({
    queryKey: ['filter-periode'],
    queryFn: async () => {
      const res = await api.get<any>('/periode-penilaian', { params: { per_page: 100 } })
      return (res.data?.data || []) as PeriodePenilaian[]
    },
  })

  const { data: reportResponse, isLoading } = useQuery({
    queryKey: ['report-penilaian', selectedUnit, selectedPeriode, selectedStatus, search],
    refetchInterval: LIVE_POLL_FAST,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const params: Record<string, string> = {}
      if (selectedUnit !== 'ALL') params.unit_id = selectedUnit
      if (selectedPeriode !== 'ALL') params.periode_id = selectedPeriode
      if (selectedStatus !== 'ALL') params.status = selectedStatus
      if (search.trim()) params.q = search.trim()
      const res = await api.get('/report/penilaian', { params })
      return res.data
    },
  })

  const summary = reportResponse?.summary ?? {
    total_asesmen: 0,
    total_risiko: 0,
    disahkan: 0,
    draft_atau_proses: 0,
  }
  const rows: any[] = Array.isArray(reportResponse?.data) ? reportResponse.data : []

  const handleExportRekapExcel = async () => {
    setIsExportingRekap(true)
    try {
      const query = new URLSearchParams()
      if (selectedUnit !== 'ALL') query.set('unit_id', selectedUnit)
      if (selectedPeriode !== 'ALL') query.set('periode_id', selectedPeriode)
      if (selectedStatus !== 'ALL') query.set('status', selectedStatus)
      if (search.trim()) query.set('q', search.trim())
      const qs = query.toString()
      await downloadAuthenticatedFile(
        `/report/penilaian/export/xlsx${qs ? `?${qs}` : ''}`,
        `Report_Penilaian_Risiko_SIMRIS.xlsx`
      )
      toast.success('Rekap Report Penilaian Excel berhasil diunduh.')
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Gagal mengunduh rekap Excel.'))
    } finally {
      setIsExportingRekap(false)
    }
  }

  const handleDownloadAsesmen = async (asesmenId: number, namaAsesmen: string, format: 'pdf' | 'xlsx') => {
    const key = `${format}-${asesmenId}`
    setDownloadingId(key)
    try {
      const cleanName = (namaAsesmen || `Asesmen_${asesmenId}`).replace(/[^A-Za-z0-9_-]/g, '_')
      await downloadAuthenticatedFile(
        `/asesmen/${asesmenId}/export/${format}`,
        `Laporan_Asesmen_${cleanName}.${format}`
      )
      toast.success(`Dokumen ${format.toUpperCase()} berhasil diunduh.`)
    } catch (err) {
      toast.error(getApiErrorMessage(err, `Gagal mengunduh ${format.toUpperCase()}.`))
    } finally {
      setDownloadingId(null)
    }
  }

  const detailBasePath = isStaffWorkspace || role === 'STAFF' ? '/staff/asesmen' : '/asesmen'

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Report Penilaian Risiko &amp; Aset
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Rekapitulasi hasil penilaian inheren, residual, PIC aset, draft, dan riwayat asesmen seluruh Satker (Mode Baca).
          </p>
        </div>

        <Button
          onClick={handleExportRekapExcel}
          disabled={isExportingRekap}
          className="bg-emerald-700 hover:bg-emerald-800 text-white rounded-full px-5 text-xs font-semibold shadow-xs cursor-pointer shrink-0"
        >
          <FileSpreadsheet className="w-4 h-4 mr-2" />
          {isExportingRekap ? 'Menyiapkan Excel...' : 'Export Rekap Excel'}
        </Button>
      </div>

      {/* KPI Ringkas */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="bento-card p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>Total Berkas Asesmen</span>
            <FileText className="w-4 h-4 text-[#7A0C12]" />
          </div>
          <p className="text-2xl font-extrabold text-slate-900 mt-2 tabular-nums">
            {summary.total_asesmen}
          </p>
        </Card>
        <Card className="bento-card p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>Baris Risiko &amp; Aset</span>
            <ShieldAlert className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-2xl font-extrabold text-slate-900 mt-2 tabular-nums">
            {summary.total_risiko}
          </p>
        </Card>
        <Card className="bento-card p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>Sudah Disahkan</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-extrabold text-emerald-700 mt-2 tabular-nums">
            {summary.disahkan}
          </p>
        </Card>
        <Card className="bento-card p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>Draft &amp; Dalam Proses</span>
            <Clock className="w-4 h-4 text-slate-500" />
          </div>
          <p className="text-2xl font-extrabold text-slate-700 mt-2 tabular-nums">
            {summary.draft_atau_proses}
          </p>
        </Card>
      </div>

      {/* Filter Bar */}
      <Card className="border border-slate-200 shadow-2xs bg-white">
        <CardContent className="p-4 flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
            <Input
              placeholder="Cari nama asesmen, kode risiko, atau nama aset..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 h-9 text-xs"
            />
          </div>

          <div className="w-56">
            <Select value={selectedUnit} onValueChange={setSelectedUnit}>
              <SelectTrigger className="h-9 text-xs">
                <SelectValue placeholder="Semua Satker / Unit" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">Semua Satker / Unit</SelectItem>
                {sortedUnits.map((u) => (
                  <SelectItem key={u.id} value={String(u.id)}>
                    {formatUnitOptionLabel(u)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="w-52">
            <Select value={selectedPeriode} onValueChange={setSelectedPeriode}>
              <SelectTrigger className="h-9 text-xs">
                <SelectValue placeholder="Semua Periode" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">Semua Periode</SelectItem>
                {periodeList.map((p) => (
                  <SelectItem key={p.id} value={String(p.id)}>
                    {p.nama_periode || p.nama} ({p.status})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="w-40">
            <Select value={selectedStatus} onValueChange={setSelectedStatus}>
              <SelectTrigger className="h-9 text-xs">
                <SelectValue placeholder="Semua Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">Semua Status</SelectItem>
                <SelectItem value="DRAFT">DRAFT</SelectItem>
                <SelectItem value="DIAJUKAN">DIAJUKAN</SelectItem>
                <SelectItem value="DIREVIU">DIREVIU</SelectItem>
                <SelectItem value="DIKEMBALIKAN">DIKEMBALIKAN</SelectItem>
                <SelectItem value="DISAHKAN">DISAHKAN</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Tabel Report Penilaian */}
      <Card className="border border-slate-200 shadow-2xs overflow-hidden bg-white">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader className="bg-slate-50/80">
              <TableRow>
                <TableHead className="min-w-[180px] text-xs font-bold">Asesmen &amp; Periode</TableHead>
                <TableHead className="min-w-[150px] text-xs font-bold">Satker / Unit</TableHead>
                <TableHead className="min-w-[180px] text-xs font-bold">Aset &amp; PIC Aset</TableHead>
                <TableHead className="w-28 text-xs font-bold">Kode Risiko</TableHead>
                <TableHead className="w-28 text-center text-xs font-bold">Inheren</TableHead>
                <TableHead className="w-28 text-center text-xs font-bold">Residual</TableHead>
                <TableHead className="w-28 text-center text-xs font-bold">Status</TableHead>
                <TableHead className="w-44 text-right text-xs font-bold">Aksi Report</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRowsSkeleton columns={8} rows={6} />
              ) : rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center py-12 text-slate-400">
                    <ShieldAlert className="w-10 h-10 mx-auto mb-2 text-slate-300 stroke-1" />
                    <p className="text-sm">Belum ada data report penilaian yang sesuai filter.</p>
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((row, idx) => (
                  <TableRow key={`${row.asesmen_id}-${row.risiko_id ?? 'draft'}-${idx}`} className="hover:bg-slate-50/60">
                    <TableCell className="text-xs">
                      <div className="font-bold text-slate-900">
                        {row.nama_asesmen}{' '}
                        <Badge variant="outline" className="text-[10px] font-mono ml-1 px-1 py-0">
                          v{row.nomor_versi}
                        </Badge>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {row.periode_nama} ({row.periode_status})
                      </div>
                    </TableCell>
                    <TableCell className="text-xs">
                      <div className="font-semibold text-slate-800">{row.satker_nama}</div>
                      <div className="text-[11px] text-slate-400">
                        {row.unit_nama} &bull; {row.pembuat_nama}
                      </div>
                    </TableCell>
                    <TableCell className="text-xs">
                      <div className="font-medium text-slate-800">{row.aset_nama || '-'}</div>
                      <div className="flex items-center gap-1 text-[11px] text-slate-500 mt-0.5">
                        <UserCheck className="w-3 h-3 text-[#7A0C12]" />
                        <span>PIC: {row.pic_nama || '-'}</span>
                      </div>
                    </TableCell>
                    <TableCell className="font-mono text-xs font-bold text-slate-800">
                      {row.kode_risiko || '-'}
                    </TableCell>
                    <TableCell className="text-center text-xs">
                      {row.inheren_skor ? (
                        <div>
                          <span className="font-bold text-slate-900 tabular-nums">{row.inheren_skor}</span>
                          {row.inheren_tingkat && (
                            <div className="text-[10px] text-slate-500">{row.inheren_tingkat}</div>
                          )}
                        </div>
                      ) : (
                        <span className="text-slate-400">-</span>
                      )}
                    </TableCell>
                    <TableCell className="text-center text-xs">
                      {row.residual_skor ? (
                        <div>
                          <span className="font-bold text-slate-900 tabular-nums">{row.residual_skor}</span>
                          {row.residual_tingkat && (
                            <div className="text-[10px] text-slate-500">{row.residual_tingkat}</div>
                          )}
                        </div>
                      ) : (
                        <span className="text-slate-400">-</span>
                      )}
                    </TableCell>
                    <TableCell className="text-center">
                      <StatusBadge status={row.status} />
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          title="Unduh PDF"
                          disabled={downloadingId === `pdf-${row.asesmen_id}`}
                          onClick={() => handleDownloadAsesmen(row.asesmen_id, row.nama_asesmen, 'pdf')}
                          className="h-7 w-7 p-0 rounded-full text-slate-500 hover:text-[#7A0C12]"
                        >
                          <Download className="w-3.5 h-3.5 text-[#7A0C12]" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          title="Unduh Excel"
                          disabled={downloadingId === `xlsx-${row.asesmen_id}`}
                          onClick={() => handleDownloadAsesmen(row.asesmen_id, row.nama_asesmen, 'xlsx')}
                          className="h-7 w-7 p-0 rounded-full text-slate-500 hover:text-emerald-700"
                        >
                          <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => navigate(`${detailBasePath}/${row.asesmen_id}`)}
                          className="h-7 text-xs px-2.5 rounded-full text-[#7A0C12] border-[#7A0C12]/30 hover:bg-[#7A0C12]/5"
                        >
                          <Eye className="w-3 h-3 mr-1" />
                          Lihat
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </Card>
    </div>
  )
}

export default ReportPenilaianPage
