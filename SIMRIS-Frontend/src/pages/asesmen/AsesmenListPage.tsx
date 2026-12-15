import React, { useState } from 'react'
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { api, parseValidationErrors } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import { LIVE_POLL_FAST, LIVE_POLL_NORMAL, invalidateSimrisDomains } from '@/lib/realtime'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { PaginationBar } from '@/components/shared/PaginationBar'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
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
import { downloadAuthenticatedFile } from '@/lib/download'
import {
  ShieldAlert,
  Plus,
  Search,
  Filter,
  ArrowRight,
  Building2,
  Calendar,
  Layers,
  Clock,
  AlertTriangle,
  FileText,
  UserCheck,
  Info,
  Download,
  FileSpreadsheet,
} from 'lucide-react'
import type { ApiResponse, PaginatedResponse, AsesmenRisiko, UnitOrganisasi, PeriodePenilaian } from '@/types/simris'
import { sortUnitsHierarchically, formatUnitOptionLabel } from '@/lib/unitSort'

interface AsesmenListPageProps {
  isStaffWorkspace?: boolean
}

export const AsesmenListPage: React.FC<AsesmenListPageProps> = ({ isStaffWorkspace = false }) => {
  const { session } = useAuth()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const role = session?.active_role || 'STAFF'
  const isStaff = role === 'STAFF'
  const canCreateAsesmen = isStaff || role === 'KASUB'

  const initialStatusParam = (searchParams.get('status') || 'ALL').toUpperCase()
  const initialStatus =
    initialStatusParam === 'DRAFT,REVISI' || initialStatusParam === 'DRAFT,DIKEMBALIKAN'
      ? 'TINDAK_LANJUT'
      : initialStatusParam

  // Filter States
  const [searchQuery, setSearchQuery] = useState<string>('')
  const [selectedUnit, setSelectedUnit] = useState<string>('ALL')
  const [selectedPeriode, setSelectedPeriode] = useState<string>('ALL')
  const [selectedStatus, setSelectedStatus] = useState<string>(initialStatus)
  const [page, setPage] = useState<number>(1)

  // Modal State for Staff: Buat Asesmen Baru
  const [createModalOpen, setCreateModalOpen] = useState(false)
  const [createSeriInlineOpen, setCreateSeriInlineOpen] = useState(false)
  const [newSeriForm, setNewSeriForm] = useState({ kode: '', nama: '' })
  const [formErrors, setFormErrors] = useState<Record<string, string[]>>({})

  const [formData, setFormData] = useState({
    seri_asesmen_id: '',
    periode_id: '',
    versi_metode_id: '',
    unit_id: session?.role_scope?.unit_id ? String(session.role_scope.unit_id) : '',
    tujuan: '',
    ruang_lingkup: '',
  })

  // 1. Fetch Seri Asesmen (Hanya yang belum memiliki berkas asesmen saat membuat draf baru)
  const { data: seriList = [] } = useQuery({
    queryKey: ['seri-asesmen-list', canCreateAsesmen ? 'available' : 'all'],
    queryFn: async () => {
      const res = await api.get<ApiResponse<any[]>>('/seri-asesmen', {
        params: canCreateAsesmen ? { available_for_create: 1, per_page: 100 } : { per_page: 100 },
      })
      return res.data.data
    },
  })

  // 2. Fetch Periode Penilaian (Hanya AKTIF untuk Form Create)
  const { data: periodeList = [] } = useQuery({
    queryKey: ['periode-penilaian-dropdown'],
    queryFn: async () => {
      const res = await api.get<PaginatedResponse<PeriodePenilaian>>('/periode-penilaian', {
        params: { status: 'AKTIF', per_page: 100 },
      })
      return res.data.data
    },
  })

  // 3. Fetch Versi Metode Risiko (Hanya dibekukan === true untuk Form Create)
  const { data: metodeList = [] } = useQuery({
    queryKey: ['metode-risiko-frozen-dropdown'],
    queryFn: async () => {
      const res = await api.get<ApiResponse<any[]>>('/metode-risiko')
      return res.data.data
    },
  })

  // 4. Fetch Units (Khusus Filter Executive)
  const { data: rawUnits = [] } = useQuery({
    queryKey: ['units-filter-list'],
    enabled: !isStaffWorkspace,
    queryFn: async () => {
      const res = await api.get<ApiResponse<UnitOrganisasi[]>>('/unit-organisasi')
      return res.data.data
    },
  })

  const units = React.useMemo(() => sortUnitsHierarchically(rawUnits), [rawUnits])

  // Download state map per item ID
  const [downloadingId, setDownloadingId] = useState<string | null>(null)

  const handleDownloadPdf = async (item: AsesmenRisiko, e: React.MouseEvent) => {
    e.stopPropagation()
    const key = `pdf-${item.id}`
    setDownloadingId(key)
    try {
      await downloadAuthenticatedFile(
        `/asesmen/${item.id}/export/pdf`,
        `Laporan_Penilaian_Risiko_${item.seri?.kode || 'ASESMEN'}_v${item.nomor_versi}.pdf`
      )
    } finally {
      setDownloadingId(null)
    }
  }

  const handleDownloadXlsx = async (item: AsesmenRisiko, e: React.MouseEvent) => {
    e.stopPropagation()
    const key = `xlsx-${item.id}`
    setDownloadingId(key)
    try {
      await downloadAuthenticatedFile(
        `/asesmen/${item.id}/export/xlsx`,
        `Laporan_Penilaian_Risiko_${item.seri?.kode || 'ASESMEN'}_v${item.nomor_versi}.xlsx`
      )
    } finally {
      setDownloadingId(null)
    }
  }

  // 5. Fetch Asesmen Risiko List (Paginated)
  const {
    data: asesmenResponse,
    isLoading,
    isFetching,
  } = useQuery({
    queryKey: ['asesmen-list', page, searchQuery, selectedUnit, selectedPeriode, selectedStatus],
    refetchInterval: LIVE_POLL_FAST,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const params: Record<string, any> = { page, per_page: 10 }
      if (searchQuery) params.q = searchQuery
      if (selectedUnit !== 'ALL') params.unit_id = selectedUnit
      if (selectedPeriode !== 'ALL') params.periode_id = selectedPeriode
      if (selectedStatus !== 'ALL') {
        params.status = selectedStatus
      }
      const res = await api.get<PaginatedResponse<AsesmenRisiko>>('/asesmen', { params })
      return res.data
    },
  })

  // Mutation: Buat Seri Asesmen Baru (Inline)
  const createSeriMutation = useMutation({
    mutationFn: async (payload: typeof newSeriForm) => {
      const res = await api.post('/seri-asesmen', payload)
      return res.data
    },
    onSuccess: (res) => {
      toast.success('Seri asesmen baru berhasil dibuat.')
      invalidateSimrisDomains(queryClient, ['asesmen'])
      queryClient.invalidateQueries({ queryKey: ['seri-asesmen-list'] })
      if (res?.data?.id) {
        setFormData((prev) => ({ ...prev, seri_asesmen_id: String(res.data.id) }))
      }
      setCreateSeriInlineOpen(false)
      setNewSeriForm({ kode: '', nama: '' })
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Gagal membuat seri asesmen.')
    },
  })

  // Mutation: Buat Asesmen Baru
  const createAsesmenMutation = useMutation({
    mutationFn: async (payload: typeof formData) => {
      const res = await api.post('/asesmen', {
        seri_asesmen_id: Number(payload.seri_asesmen_id),
        periode_id: Number(payload.periode_id),
        versi_metode_id: Number(payload.versi_metode_id),
        unit_id: Number(payload.unit_id),
        tujuan: payload.tujuan,
        ruang_lingkup: payload.ruang_lingkup,
      })
      return res.data
    },
    onSuccess: (res) => {
      toast.success('Draft asesmen risiko berhasil dibuat.')
      setCreateModalOpen(false)
      setFormData((prev) => ({ ...prev, seri_asesmen_id: '', tujuan: '', ruang_lingkup: '' }))
      invalidateSimrisDomains(queryClient, ['asesmen', 'dashboard', 'antrean-review'])
      queryClient.invalidateQueries({ queryKey: ['seri-asesmen-list'] })
      const newId = res?.data?.id
      if (newId) {
        navigate(
          isStaffWorkspace
            ? `/staff/asesmen/${newId}`
            : role === 'KASUB'
              ? `/kasub/pengajuan-risiko/${newId}`
              : `/asesmen/${newId}`
        )
      }
    },
    onError: (err: any) => {
      const valErrors = parseValidationErrors(err)
      if (valErrors) setFormErrors(valErrors as any)
      else toast.error(err.response?.data?.message || 'Gagal membuat asesmen risiko.')
    },
  })

  const dataList = asesmenResponse?.data || []
  const activePeriodeList = periodeList.filter((p) => p.status === 'AKTIF')
  const frozenMetodeList = metodeList.filter((m) => m.dibekukan === true || m.dibekukan === 1)

  return (
    <div className={isStaffWorkspace ? 'max-w-6xl mx-auto space-y-6' : 'space-y-6'}>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {isStaffWorkspace ? 'Daftar Asesmen Risiko' : 'Koleksi Asesmen Risiko Satker'}
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            {isStaffWorkspace
              ? 'Kelola input penilaian risiko, identifikasi ancaman aset, dan ajukan review berjenjang ke pimpinan.'
              : 'Pemantauan berkas asesmen risiko seluruh unit organisasi di bawah wewenang Anda.'}
          </p>
        </div>

        {canCreateAsesmen && (
          <Button
            onClick={() => {
              setFormErrors({})
              setCreateModalOpen(true)
            }}
            className="bg-[#88131B] hover:bg-[#701016] text-white shadow-xs cursor-pointer"
          >
            <Plus className="w-4 h-4 mr-2" />
            Buat Asesmen Baru
          </Button>
        )}
      </div>

      {/* Filter Bar */}
      <Card className="border border-slate-200 shadow-2xs bg-white">
        <CardContent className="p-4 flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
            <Input
              placeholder="Cari seri, tujuan, atau ruang lingkup..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value)
                setPage(1)
              }}
              className="pl-9 h-9 text-xs"
            />
          </div>

          {!isStaffWorkspace && (
            <div className="w-48">
              <Select value={selectedUnit} onValueChange={(val) => { setSelectedUnit(val); setPage(1); }}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Semua Unit" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Semua Unit Kerja</SelectItem>
                  {units.map((u) => (
                    <SelectItem key={u.id} value={String(u.id)}>
                      {formatUnitOptionLabel(u, false)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="w-44">
            <Select value={selectedPeriode} onValueChange={(val) => { setSelectedPeriode(val); setPage(1); }}>
              <SelectTrigger className="h-9 text-xs">
                <SelectValue placeholder="Semua Periode" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">Semua Periode</SelectItem>
                {periodeList.map((p) => (
                  <SelectItem key={p.id} value={String(p.id)}>
                    {p.nama_periode} ({p.unit?.nama || `Unit #${p.unit_id}`})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="w-40">
            <Select value={selectedStatus} onValueChange={(val) => { setSelectedStatus(val); setPage(1); }}>
              <SelectTrigger className="h-9 text-xs">
                <SelectValue placeholder="Semua Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">Semua Status</SelectItem>
                <SelectItem value="TINDAK_LANJUT">Perlu Tindak Lanjut (Draft &amp; Revisi)</SelectItem>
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

      {/* VIEW: STAFF CARD LIST vs EXECUTIVE TABLE */}
      {isStaffWorkspace ? (
        /* STAFF WORKSPACE VIEW: Task-focused cards */
        <div className="space-y-4">
          {isLoading ? (
            Array.from({ length: 3 }).map((_, i) => (
              <Card key={i} className="p-5 border border-slate-200">
                <Skeleton className="h-6 w-1/3 mb-2" />
                <Skeleton className="h-4 w-full mb-3" />
                <Skeleton className="h-4 w-1/2" />
              </Card>
            ))
          ) : dataList.length === 0 ? (
            <Card className="border-dashed border-2 border-slate-200 p-12 text-center text-slate-500 bg-white">
              <ShieldAlert className="w-12 h-12 mx-auto mb-3 text-slate-300 stroke-1" />
              <h3 className="font-semibold text-slate-800 text-base">Belum Ada Berkas Asesmen Risiko</h3>
              <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                Mulai identifikasi risiko sistem informasi pada unit Anda dengan membuat berkas asesmen baru.
              </p>
              {canCreateAsesmen && (
                <Button
                  onClick={() => setCreateModalOpen(true)}
                  className="mt-4 bg-[#88131B] text-white text-xs"
                >
                  <Plus className="w-3.5 h-3.5 mr-1.5" /> Buat Asesmen Baru
                </Button>
              )}
            </Card>
          ) : (
            dataList.map((item) => {
              const isReturned = item.status === 'DIKEMBALIKAN'
              const isDraft = item.status === 'DRAFT'
              const latestRev = Array.isArray((item as any).review) ? (item as any).review[0] : null
              const isRejected = isReturned && String(latestRev?.keputusan ?? '').toUpperCase() === 'DIPENOLAKAN'

              return (
                <Card
                  key={item.id}
                  className={`border transition-all hover:shadow-xs bg-white ${
                    isRejected
                      ? 'border-rose-300 bg-rose-50/20'
                      : isReturned
                      ? 'border-amber-300 bg-amber-50/20'
                      : isDraft
                      ? 'border-amber-200'
                      : 'border-slate-200'
                  }`}
                >
                  <CardContent className="p-5">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                      <div className="space-y-1.5 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-xs font-bold text-slate-900 bg-slate-100 px-2 py-0.5 rounded">
                            {item.seri?.kode || `SERI-${item.seri_asesmen_id}`} v{item.nomor_versi}
                          </span>
                          <StatusBadge status={item.status} />
                          {isReturned && (
                            <Badge
                              variant={isRejected ? 'destructive' : 'outline'}
                              className={
                                isRejected
                                  ? 'text-[10px] bg-rose-600 text-white'
                                  : 'text-[10px] bg-amber-100 text-amber-900 border-amber-300'
                              }
                            >
                              {isRejected ? 'Ditolak — Perbaikan Data' : 'Menunggu Mitigasi & Residual'}
                            </Badge>
                          )}
                        </div>

                        <h3 className="font-bold text-base text-slate-900">
                          {item.seri?.nama || item.tujuan}
                        </h3>

                        <p className="text-xs text-slate-600 line-clamp-2">
                          <strong>Tujuan:</strong> {item.tujuan}
                        </p>

                        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 pt-1">
                          <span className="flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5 text-slate-400" />
                            {item.periode?.nama_periode || `Periode #${item.periode_id}`}
                          </span>
                          <span className="flex items-center gap-1">
                            <Layers className="w-3.5 h-3.5 text-slate-400" />
                            {item.versi_metode?.kode_versi || 'Metode ISO 27005'}
                          </span>
                          <span className="flex items-center gap-1 font-semibold text-slate-700">
                            <ShieldAlert className="w-3.5 h-3.5 text-[#88131B]" />
                            {item.risiko_count ?? 0} Risiko Teridentifikasi
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center md:flex-col justify-end gap-2 shrink-0">
                        <Button
                          onClick={() => navigate(`/staff/asesmen/${item.id}`)}
                          className={`text-xs ${
                            isReturned
                              ? 'bg-red-700 hover:bg-red-800 text-white'
                              : 'bg-[#88131B] hover:bg-[#701016] text-white'
                          }`}
                        >
                          Buka Workspace
                          <ArrowRight className="w-3.5 h-3.5 ml-1.5" />
                        </Button>

                        <div className="flex items-center gap-1.5">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={(e) => handleDownloadPdf(item, e)}
                            disabled={downloadingId === `pdf-${item.id}`}
                            className="h-7 text-[11px] px-2 rounded-full border-slate-200 text-slate-700 hover:border-[#7A0C12] hover:text-[#7A0C12]"
                          >
                            <Download className="w-3 h-3 mr-1 text-[#7A0C12]" />
                            {downloadingId === `pdf-${item.id}` ? '...' : 'PDF'}
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={(e) => handleDownloadXlsx(item, e)}
                            disabled={downloadingId === `xlsx-${item.id}`}
                            className="h-7 text-[11px] px-2 rounded-full border-slate-200 text-slate-700 hover:border-emerald-600 hover:text-emerald-700"
                          >
                            <FileSpreadsheet className="w-3 h-3 mr-1 text-emerald-700" />
                            {downloadingId === `xlsx-${item.id}` ? '...' : 'Excel'}
                          </Button>
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              )
            })
          )}
        </div>
      ) : (
        /* EXECUTIVE VIEW: Clean table */
        <Card className="border border-slate-200 shadow-2xs overflow-hidden bg-white">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader className="bg-slate-50/80">
                <TableRow>
                  <TableHead className="w-28 text-xs font-bold">Kode Seri</TableHead>
                  <TableHead className="text-xs font-bold">Unit Organisasi</TableHead>
                  <TableHead className="text-xs font-bold">Periode Evaluasi</TableHead>
                  <TableHead className="text-xs font-bold">Versi Metode</TableHead>
                  <TableHead className="w-24 text-center text-xs font-bold">Jml Risiko</TableHead>
                  <TableHead className="w-32 text-center text-xs font-bold">Status</TableHead>
                  <TableHead className="w-44 text-right text-xs font-bold">Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  Array.from({ length: 5 }).map((_, i) => (
                    <TableRow key={i}>
                      <TableCell colSpan={7} className="py-4">
                        <Skeleton className="h-6 w-full" />
                      </TableCell>
                    </TableRow>
                  ))
                ) : dataList.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-12 text-slate-400">
                      <ShieldAlert className="w-10 h-10 mx-auto mb-2 text-slate-300 stroke-1" />
                      <p className="text-sm">Tidak ada berkas asesmen risiko ditemukan.</p>
                    </TableCell>
                  </TableRow>
                ) : (
                  dataList.map((item) => (
                    <TableRow key={item.id} className="hover:bg-slate-50/60 transition-colors">
                      <TableCell>
                        <div className="font-mono text-xs font-bold text-slate-900">
                          {item.seri?.kode || `SERI-${item.seri_asesmen_id}`}
                        </div>
                        <Badge variant="outline" className="text-[10px] font-mono mt-0.5 px-1 py-0">
                          v{item.nomor_versi}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <div className="text-xs font-semibold text-slate-900">
                          {item.unit?.nama || `Unit #${item.unit_id}`}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate max-w-[220px]">
                          {item.tujuan}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs text-slate-700">
                        {item.periode?.nama_periode || `Periode #${item.periode_id}`}
                      </TableCell>
                      <TableCell className="text-xs text-slate-600 font-mono">
                        {item.versi_metode?.kode_versi || '-'}
                      </TableCell>
                      <TableCell className="text-center font-bold text-xs tabular-nums text-slate-900">
                        {item.risiko_count ?? 0}
                      </TableCell>
                      <TableCell className="text-center">
                        <StatusBadge status={item.status} />
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            size="sm"
                            variant="ghost"
                            title="Unduh PDF"
                            onClick={(e) => handleDownloadPdf(item, e)}
                            disabled={downloadingId === `pdf-${item.id}`}
                            className="h-7 w-7 p-0 rounded-full text-slate-500 hover:text-[#7A0C12] hover:bg-[#7A0C12]/5"
                          >
                            <Download className="w-3.5 h-3.5 text-[#7A0C12]" />
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            title="Unduh Excel"
                            onClick={(e) => handleDownloadXlsx(item, e)}
                            disabled={downloadingId === `xlsx-${item.id}`}
                            className="h-7 w-7 p-0 rounded-full text-slate-500 hover:text-emerald-700 hover:bg-emerald-50"
                          >
                            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => navigate(`/asesmen/${item.id}`)}
                            className="h-7 text-xs px-2.5 text-[#88131B] border-[#88131B]/30 hover:bg-[#88131B]/5 rounded-full"
                          >
                            Detail
                            <ArrowRight className="w-3 h-3 ml-1" />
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
      )}

      {/* Paginasi Bar */}
      {asesmenResponse?.meta && (
        <div className="p-4 border-t border-slate-100 bg-white rounded-lg shadow-2xs">
          <PaginationBar meta={asesmenResponse.meta} onPageChange={setPage} disabled={isFetching} />
        </div>
      )}

      {/* MODAL: BUAT ASESMEN BARU (Khusus STAFF) */}
      <Dialog open={createModalOpen} onOpenChange={setCreateModalOpen}>
        <DialogContent className="sm:max-w-lg bg-white">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              Buat Berkas Asesmen Risiko Baru
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Inisialisasi draf versi pertama evaluasi risiko keamanan informasi untuk unit kerja Anda.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            {/* Seri Asesmen Selector + Inline Create */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-slate-700">Seri Asesmen *</label>
                <button
                  type="button"
                  onClick={() => setCreateSeriInlineOpen(!createSeriInlineOpen)}
                  className="text-xs text-[#88131B] font-semibold hover:underline"
                >
                  {createSeriInlineOpen ? 'Batal Tambah Seri' : 'Buat Seri Baru'}
                </button>
              </div>

              {createSeriInlineOpen ? (
                <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 space-y-2 mb-2">
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      placeholder="Kode Seri (misal: ASR-TIK-2026)"
                      value={newSeriForm.kode}
                      onChange={(e) => setNewSeriForm((prev) => ({ ...prev, kode: e.target.value }))}
                      className="h-8 text-xs bg-white"
                    />
                    <Input
                      placeholder="Nama Seri Asesmen"
                      value={newSeriForm.nama}
                      onChange={(e) => setNewSeriForm((prev) => ({ ...prev, nama: e.target.value }))}
                      className="h-8 text-xs bg-white"
                    />
                  </div>
                  <Button
                    size="sm"
                    onClick={() => createSeriMutation.mutate(newSeriForm)}
                    disabled={createSeriMutation.isPending || !newSeriForm.kode || !newSeriForm.nama}
                    className="h-7 text-xs bg-slate-800 text-white w-full"
                  >
                    {createSeriMutation.isPending ? 'Menyimpan Seri...' : 'Simpan Seri Asesmen'}
                  </Button>
                </div>
              ) : (
                <Select
                  value={formData.seri_asesmen_id}
                  onValueChange={(val) => setFormData((prev) => ({ ...prev, seri_asesmen_id: val }))}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Pilih Seri Asesmen..." />
                  </SelectTrigger>
                  <SelectContent>
                    {seriList.length === 0 ? (
                      <SelectItem value="EMPTY_SERI" disabled>
                        Belum ada seri tersedia — klik &ldquo;Buat Seri Baru&rdquo;
                      </SelectItem>
                    ) : (
                      seriList.map((s: any) => (
                        <SelectItem key={s.id} value={String(s.id)}>
                          {s.kode} — {s.nama}
                        </SelectItem>
                      ))
                    )}
                  </SelectContent>
                </Select>
              )}
              {formErrors.seri_asesmen_id && <p className="text-[11px] text-red-600 mt-1">{formErrors.seri_asesmen_id[0]}</p>}
            </div>

            {/* Periode Penilaian (Hanya AKTIF) */}
            <div>
              <label className="text-xs font-semibold text-slate-700">Periode Penilaian (Aktif) *</label>
              <Select
                value={formData.periode_id}
                onValueChange={(val) => setFormData((prev) => ({ ...prev, periode_id: val }))}
              >
                <SelectTrigger className="mt-1 h-9 text-xs">
                  <SelectValue placeholder="Pilih Periode Aktif..." />
                </SelectTrigger>
                <SelectContent>
                  {activePeriodeList.length === 0 ? (
                    <SelectItem value="EMPTY" disabled>
                      Tidak ada periode berstatus AKTIF saat ini
                    </SelectItem>
                  ) : (
                    activePeriodeList.map((p) => (
                      <SelectItem key={p.id} value={String(p.id)}>
                        {p.nama_periode} ({p.unit?.nama || `Unit #${p.unit_id}`})
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>
              {activePeriodeList.length === 0 && (
                <p className="text-[11px] text-amber-600 mt-1">
                  Peringatan: Kasatker belum membuka periode penilaian berstatus AKTIF.
                </p>
              )}
              {(() => {
                const selectedP = activePeriodeList.find((p) => String(p.id) === formData.periode_id)
                if (selectedP?.deskripsi) {
                  return (
                    <div className="mt-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1">
                      <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                        <Info className="w-3.5 h-3.5 text-[#88131B] shrink-0" />
                        <span>Arahan / Deskripsi Periode ({selectedP.nama_periode}):</span>
                      </div>
                      <p className="text-slate-600 pl-5 text-[11px] leading-relaxed">
                        {selectedP.deskripsi}
                      </p>
                    </div>
                  )
                }
                return null
              })()}
              {formErrors.periode_id && <p className="text-[11px] text-red-600 mt-1">{formErrors.periode_id[0]}</p>}
            </div>

            {/* Versi Metode Risiko (Hanya DIBEKUKAN) */}
            <div>
              <label className="text-xs font-semibold text-slate-700">Versi Metode Risiko (Baku/Dibekukan) *</label>
              <Select
                value={formData.versi_metode_id}
                onValueChange={(val) => setFormData((prev) => ({ ...prev, versi_metode_id: val }))}
              >
                <SelectTrigger className="mt-1 h-9 text-xs">
                  <SelectValue placeholder="Pilih Versi Metode..." />
                </SelectTrigger>
                <SelectContent>
                  {frozenMetodeList.map((m: any) => (
                    <SelectItem key={m.id} value={String(m.id)}>
                      {m.kode_versi} — {m.nama}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {formErrors.versi_metode_id && <p className="text-[11px] text-red-600 mt-1">{formErrors.versi_metode_id[0]}</p>}
            </div>

            {/* Tujuan */}
            <div>
              <label className="text-xs font-semibold text-slate-700">Tujuan Asesmen *</label>
              <Input
                placeholder="Contoh: Mengidentifikasi kerentanan server dan aplikasi portal internal"
                value={formData.tujuan}
                onChange={(e) => setFormData((prev) => ({ ...prev, tujuan: e.target.value }))}
                className="mt-1 h-9 text-xs"
              />
              {formErrors.tujuan && <p className="text-[11px] text-red-600 mt-1">{formErrors.tujuan[0]}</p>}
            </div>

            {/* Ruang Lingkup */}
            <div>
              <label className="text-xs font-semibold text-slate-700">Ruang Lingkup *</label>
              <Input
                placeholder="Contoh: Infrastruktur Jaringan, Database Kepegawaian, dan Ruang Data Center"
                value={formData.ruang_lingkup}
                onChange={(e) => setFormData((prev) => ({ ...prev, ruang_lingkup: e.target.value }))}
                className="mt-1 h-9 text-xs"
              />
              {formErrors.ruang_lingkup && <p className="text-[11px] text-red-600 mt-1">{formErrors.ruang_lingkup[0]}</p>}
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" size="sm" onClick={() => setCreateModalOpen(false)}>
              Batal
            </Button>
            <Button
              size="sm"
              onClick={() => createAsesmenMutation.mutate(formData)}
              disabled={
                createAsesmenMutation.isPending ||
                !formData.seri_asesmen_id ||
                !formData.periode_id ||
                !formData.versi_metode_id ||
                !formData.tujuan ||
                !formData.ruang_lingkup
              }
              className="bg-[#88131B] hover:bg-[#701016] text-white"
            >
              {createAsesmenMutation.isPending ? 'Membuat Draf...' : 'Buat Draf Asesmen'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default AsesmenListPage
