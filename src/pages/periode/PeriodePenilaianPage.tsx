import React, { useState } from 'react'
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query'
import { api, parseConflictError, parseValidationErrors } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import { LIVE_POLL_NORMAL, invalidateSimrisDomains } from '@/lib/realtime'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { PaginationBar } from '@/components/shared/PaginationBar'
import { sortUnitsHierarchically, formatUnitOptionLabel } from '@/lib/unitSort'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Card, CardContent } from '@/components/ui/card'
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
import {
  Calendar,
  Plus,
  Edit2,
  ArrowRight,
  Filter,
  Building2,
  Clock,
  CheckCircle2,
  Archive,
  AlertCircle,
  Trash2,
} from 'lucide-react'
import type { ApiResponse, PaginatedResponse, PeriodePenilaian, UnitOrganisasi } from '@/types/simris'

export const PeriodePenilaianPage: React.FC = () => {
  const { session } = useAuth()
  const queryClient = useQueryClient()
  const role = session?.active_role || 'STAFF'
  const isKasatker = role === 'KASATKER'
  const satkerScopeId = session?.role_scope?.unit_id

  // Filter States
  const [selectedUnit, setSelectedUnit] = useState<string>('ALL')
  const [selectedStatus, setSelectedStatus] = useState<string>('ALL')
  const [page, setPage] = useState<number>(1)

  // Dialog States
  const [createModalOpen, setCreateModalOpen] = useState(false)
  const [editModalOpen, setEditModalOpen] = useState(false)
  const [statusConfirmOpen, setStatusConfirmOpen] = useState(false)
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false)
  const [selectedPeriode, setSelectedPeriode] = useState<PeriodePenilaian | null>(null)
  const [targetStatus, setTargetStatus] = useState<string>('')

  // Form State
  const [formData, setFormData] = useState({
    unit_id: '',
    nama_periode: '',
    deskripsi: '',
    tanggal_mulai: '',
    tanggal_selesai: '',
    status: 'DRAFT',
  })
  const [formErrors, setFormErrors] = useState<Record<string, string[]>>({})

  // Fetch Units for Filter & Create
  const { data: units = [] } = useQuery({
    queryKey: ['units-list'],
    queryFn: async () => {
      const res = await api.get<ApiResponse<UnitOrganisasi[]>>('/unit-organisasi')
      return res.data.data
    },
  })

  // Unit Satker milik KASATKER aktif (atau unit tingkat SATKER jika ada)
  const kasatkerSatkerUnit = React.useMemo(() => {
    if (!isKasatker) return null
    // Prioritaskan unit yang id-nya sama dengan satkerScopeId
    const foundScope = units.find((u) => u.id === satkerScopeId)
    if (foundScope) {
      if (foundScope.jenis === 'SATKER') return foundScope
      // Jika scope-nya bukan jenis SATKER, cari parent SATKER
      let cur: UnitOrganisasi | undefined = foundScope
      while (cur && cur.parent_id) {
        const parent = units.find((p) => p.id === cur!.parent_id)
        if (parent?.jenis === 'SATKER') return parent
        cur = parent
      }
      return foundScope
    }
    // Fallback: cari unit pertama dengan jenis SATKER
    return units.find((u) => u.jenis === 'SATKER') || null
  }, [isKasatker, units, satkerScopeId])

  const sortedUnits = React.useMemo(() => sortUnitsHierarchically(units), [units])

  // Helper deskripsi dinamis cakupan unit yang dipilih
  const getUnitScopeHelpText = (unitIdStr: string) => {
    const selected = units.find((u) => String(u.id) === unitIdStr)
    if (!selected) return null
    if (selected.jenis === 'SATKER') {
      return 'Berlaku untuk seluruh Bidang dan Subbidang di bawah Satker ini.'
    }
    if (selected.jenis === 'BIDANG') {
      return 'Berlaku untuk Bidang ini dan seluruh Subbidang di bawahnya.'
    }
    if (selected.jenis === 'SUBBIDANG') {
      return 'Berlaku khusus untuk Subbidang ini.'
    }
    return null
  }

  // Fetch Periode Penilaian (Paginated)
  const {
    data: periodeResponse,
    isLoading,
    isFetching,
  } = useQuery({
    queryKey: ['periode-penilaian', page, selectedUnit, selectedStatus],
    refetchInterval: LIVE_POLL_NORMAL,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const params: Record<string, any> = { page, per_page: 10 }
      if (selectedUnit !== 'ALL') params.unit_id = selectedUnit
      if (selectedStatus !== 'ALL') params.status = selectedStatus
      const res = await api.get<PaginatedResponse<PeriodePenilaian>>('/periode-penilaian', { params })
      return res.data
    },
  })

  // Mutation: Create Periode
  const createMutation = useMutation({
    mutationFn: async (payload: typeof formData) => {
      const res = await api.post('/periode-penilaian', {
        ...payload,
        unit_id: Number(payload.unit_id),
      })
      return res.data
    },
    onSuccess: () => {
      toast.success('Periode penilaian berhasil dibuat.')
      setCreateModalOpen(false)
      resetForm()
      invalidateSimrisDomains(queryClient, ['periode-penilaian', 'asesmen', 'dashboard'])
    },
    onError: (err: any) => {
      const valErrors = parseValidationErrors(err)
      if (valErrors) setFormErrors(valErrors as any)
      else toast.error(err.response?.data?.message || 'Gagal membuat periode penilaian.')
    },
  })

  // Mutation: Update Periode
  const updateMutation = useMutation({
    mutationFn: async ({ id, payload }: { id: number; payload: Partial<typeof formData> }) => {
      const res = await api.put(`/periode-penilaian/${id}`, {
        nama_periode: payload.nama_periode,
        tanggal_mulai: payload.tanggal_mulai,
        tanggal_selesai: payload.tanggal_selesai,
      })
      return res.data
    },
    onSuccess: () => {
      toast.success('Periode penilaian berhasil diperbarui.')
      setEditModalOpen(false)
      resetForm()
      invalidateSimrisDomains(queryClient, ['periode-penilaian', 'asesmen', 'dashboard'])
    },
    onError: (err: any) => {
      const valErrors = parseValidationErrors(err)
      if (valErrors) setFormErrors(valErrors as any)
      else toast.error(err.response?.data?.message || 'Gagal memperbarui periode penilaian.')
    },
  })

  // Mutation: Update Status Transisi
  const statusMutation = useMutation({
    mutationFn: async ({ id, status }: { id: number; status: string }) => {
      const res = await api.patch(`/periode-penilaian/${id}/status`, { status })
      return res.data
    },
    onSuccess: (_, vars) => {
      toast.success(`Status periode berhasil diubah menjadi ${vars.status}.`)
      setStatusConfirmOpen(false)
      setSelectedPeriode(null)
      invalidateSimrisDomains(queryClient, ['periode-penilaian', 'asesmen', 'dashboard'])
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Gagal memperbarui status periode.')
    },
  })

  // Mutation: Hapus Periode DRAFT
  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await api.delete(`/periode-penilaian/${id}`)
      return res.data
    },
    onSuccess: () => {
      toast.success('Periode penilaian berhasil dihapus.')
      setDeleteConfirmOpen(false)
      setSelectedPeriode(null)
      invalidateSimrisDomains(queryClient, ['periode-penilaian', 'asesmen', 'dashboard'])
    },
    onError: (err: any) => {
      if (err?.response?.status === 409) {
        const conflict = parseConflictError(err)
        toast.error(conflict.message)
      } else {
        toast.error(err?.response?.data?.message || 'Gagal menghapus periode penilaian.')
      }
      setDeleteConfirmOpen(false)
      invalidateSimrisDomains(queryClient, ['periode-penilaian'])
    },
  })

  const resetForm = () => {
    const defaultUnitId = kasatkerSatkerUnit?.id ? String(kasatkerSatkerUnit.id) : (satkerScopeId ? String(satkerScopeId) : '')
    setFormData({
      unit_id: defaultUnitId,
      nama_periode: '',
      deskripsi: '',
      tanggal_mulai: '',
      tanggal_selesai: '',
      status: 'DRAFT',
    })
    setFormErrors({})
    setSelectedPeriode(null)
  }

  const handleOpenEdit = (item: PeriodePenilaian) => {
    setSelectedPeriode(item)
    setFormData({
      unit_id: String(item.unit_id || item.unit_organisasi_id || ''),
      nama_periode: item.nama_periode || item.nama || '',
      deskripsi: item.deskripsi || '',
      tanggal_mulai: typeof item.tanggal_mulai === 'string' ? item.tanggal_mulai.slice(0, 10) : '',
      tanggal_selesai: typeof item.tanggal_selesai === 'string' ? item.tanggal_selesai.slice(0, 10) : '',
      status: item.status,
    })
    setFormErrors({})
    setEditModalOpen(true)
  }

  const handleOpenStatusTransition = (item: PeriodePenilaian, next: string) => {
    setSelectedPeriode(item)
    setTargetStatus(next)
    setStatusConfirmOpen(true)
  }

  const handleOpenDelete = (item: PeriodePenilaian) => {
    setSelectedPeriode(item)
    setDeleteConfirmOpen(true)
  }

  // Alur Maju Ketat: DRAFT -> AKTIF -> SELESAI -> DITUTUP
  const getNextStatus = (current: string): string | null => {
    switch (current) {
      case 'DRAFT': return 'AKTIF'
      case 'AKTIF': return 'SELESAI'
      case 'SELESAI': return 'DITUTUP'
      default: return null
    }
  }

  const getNextStatusLabel = (next: string): string => {
    switch (next) {
      case 'AKTIF': return 'Aktifkan Periode'
      case 'SELESAI': return 'Selesaikan Periode'
      case 'DITUTUP': return 'Tutup Periode'
      default: return next
    }
  }

  const dataList = periodeResponse?.data || []

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Siklus Periode Penilaian
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Pengelolaan rentang evaluasi asesmen risiko tahunan atau berkala per Satker Pusdatin Kemhan.
          </p>
        </div>

        {isKasatker && (
          <Button
            onClick={() => {
              resetForm()
              setCreateModalOpen(true)
            }}
            className="bg-[#88131B] hover:bg-[#701016] text-white shadow-xs cursor-pointer"
          >
            <Plus className="w-4 h-4 mr-2" />
            Buat Periode Baru
          </Button>
        )}
      </div>

      {/* Filter Toolbar */}
      <Card className="border border-slate-200 shadow-2xs bg-white">
        <CardContent className="p-4 flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
            <Filter className="w-3.5 h-3.5 text-[#88131B]" />
            Filter:
          </div>

          <div className="w-56">
            <Select value={selectedUnit} onValueChange={(val) => { setSelectedUnit(val); setPage(1); }}>
              <SelectTrigger className="h-9 text-xs">
                <SelectValue placeholder="Semua Unit Organisasi" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">Semua Unit Kerja</SelectItem>
                {sortedUnits.map((u) => (
                  <SelectItem key={u.id} value={String(u.id)}>
                    {formatUnitOptionLabel(u)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="w-44">
            <Select value={selectedStatus} onValueChange={(val) => { setSelectedStatus(val); setPage(1); }}>
              <SelectTrigger className="h-9 text-xs">
                <SelectValue placeholder="Semua Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">Semua Status</SelectItem>
                <SelectItem value="DRAFT">DRAFT</SelectItem>
                <SelectItem value="AKTIF">AKTIF</SelectItem>
                <SelectItem value="SELESAI">SELESAI</SelectItem>
                <SelectItem value="DITUTUP">DITUTUP</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {(selectedUnit !== 'ALL' || selectedStatus !== 'ALL') && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setSelectedUnit('ALL')
                setSelectedStatus('ALL')
                setPage(1)
              }}
              className="text-xs text-slate-500 hover:text-slate-900 h-9"
            >
              Reset Filter
            </Button>
          )}
        </CardContent>
      </Card>

      {/* Table Data */}
      <Card className="border border-slate-200 shadow-2xs overflow-hidden bg-white">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader className="bg-slate-50/80">
              <TableRow>
                <TableHead className="w-12 text-center text-xs font-bold">No</TableHead>
                <TableHead className="text-xs font-bold">Nama Periode</TableHead>
                <TableHead className="text-xs font-bold">Unit Kerja</TableHead>
                <TableHead className="text-xs font-bold">Rentang Waktu</TableHead>
                <TableHead className="w-32 text-center text-xs font-bold">Status</TableHead>
                <TableHead className="text-xs font-bold">Dibuat Oleh</TableHead>
                {isKasatker && <TableHead className="w-56 text-right text-xs font-bold">Aksi Kelola</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <TableRow key={i}>
                    <TableCell colSpan={isKasatker ? 7 : 6} className="py-4">
                      <Skeleton className="h-6 w-full" />
                    </TableCell>
                  </TableRow>
                ))
              ) : dataList.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={isKasatker ? 7 : 6} className="text-center py-12 text-slate-400">
                    <Calendar className="w-10 h-10 mx-auto mb-2 text-slate-300 stroke-1" />
                    <p className="text-sm">Tidak ada data periode penilaian ditemukan.</p>
                  </TableCell>
                </TableRow>
              ) : (
                dataList.map((item, index) => {
                  const nextStatus = getNextStatus(item.status)
                  const startStr = typeof item.tanggal_mulai === 'string' ? item.tanggal_mulai.slice(0, 10) : ''
                  const endStr = typeof item.tanggal_selesai === 'string' ? item.tanggal_selesai.slice(0, 10) : ''

                  return (
                    <TableRow key={item.id} className="hover:bg-slate-50/60 transition-colors">
                      <TableCell className="text-center text-xs font-mono text-slate-500 tabular-nums">
                        {((periodeResponse?.meta?.current_page || 1) - 1) * (periodeResponse?.meta?.per_page || 10) + index + 1}
                      </TableCell>
                      <TableCell>
                        <div className="font-semibold text-xs text-slate-900">{item.nama_periode}</div>
                        {item.deskripsi && (
                          <p className="line-clamp-2 text-xs text-slate-500 mt-0.5 max-w-xs sm:max-w-sm">
                            {item.deskripsi}
                          </p>
                        )}
                        <div className="text-[11px] text-slate-400 mt-0.5">ID: {item.id}</div>
                      </TableCell>
                      <TableCell className="text-xs text-slate-700">
                        <div className="flex items-center gap-1.5">
                          <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>{item.unit?.nama || `Unit #${item.unit_id}`}</span>
                        </div>
                      </TableCell>
                      <TableCell className="text-xs text-slate-700 tabular-nums">
                        <div className="flex items-center gap-1.5 font-mono">
                          <span>{startStr}</span>
                          <span className="text-slate-400">&rarr;</span>
                          <span>{endStr}</span>
                        </div>
                      </TableCell>
                      <TableCell className="text-center">
                        <StatusBadge status={item.status} />
                      </TableCell>
                      <TableCell className="text-xs text-slate-500">
                        {item.pembuat?.username || item.pembuat?.nama || '-'}
                      </TableCell>

                      {isKasatker && (
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {/* Tombol Edit & Hapus: hanya bisa saat DRAFT */}
                            {item.status === 'DRAFT' && (
                              <>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => handleOpenEdit(item)}
                                  className="h-7 text-xs px-2 text-slate-600 hover:text-slate-900"
                                >
                                  <Edit2 className="w-3 h-3 mr-1" />
                                  Edit
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  title="Hapus Draf Periode"
                                  aria-label="Hapus Periode"
                                  onClick={() => handleOpenDelete(item)}
                                  className="h-7 w-7 p-0 text-rose-600 border-rose-200 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-300"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </Button>
                              </>
                            )}

                            {/* Tombol Transisi Status Alur Maju */}
                            {nextStatus && (
                              <Button
                                size="sm"
                                onClick={() => handleOpenStatusTransition(item, nextStatus)}
                                className={`h-7 text-xs px-2.5 shadow-2xs ${
                                  nextStatus === 'AKTIF'
                                    ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                                    : nextStatus === 'SELESAI'
                                    ? 'bg-[#C59B27] hover:bg-[#A37E1C] text-slate-950 font-semibold'
                                    : 'bg-slate-800 hover:bg-slate-900 text-white'
                                }`}
                              >
                                <ArrowRight className="w-3 h-3 mr-1" />
                                {getNextStatusLabel(nextStatus)}
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      )}
                    </TableRow>
                  )
                })
              )}
            </TableBody>
          </Table>
        </div>

        {/* Paginasi */}
        {periodeResponse?.meta && (
          <div className="p-4 border-t border-slate-100">
            <PaginationBar meta={periodeResponse.meta} onPageChange={setPage} disabled={isFetching} />
          </div>
        )}
      </Card>

      {/* MODAL: BUAT PERIODE (Khusus KASATKER) */}
      <Dialog open={createModalOpen} onOpenChange={setCreateModalOpen}>
        <DialogContent className="sm:max-w-md bg-white">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              Buat Periode Penilaian Baru
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Tetapkan siklus evaluasi risiko untuk unit kerja di bawah kewenangan Satker Anda.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div>
              <label className="text-xs font-semibold text-slate-700">Unit Penyelenggara *</label>
              <Select
                value={formData.unit_id}
                onValueChange={(val) => setFormData((prev) => ({ ...prev, unit_id: val }))}
              >
                <SelectTrigger className="mt-1 h-9 text-xs">
                  <SelectValue placeholder="Pilih unit penyelenggara..." />
                </SelectTrigger>
                <SelectContent className="max-h-60">
                  {sortedUnits.map((u) => (
                    <SelectItem key={u.id} value={String(u.id)} className="font-mono text-xs">
                      {formatUnitOptionLabel(u)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {getUnitScopeHelpText(formData.unit_id) && (
                <p className="text-[11px] text-slate-500 mt-1 italic">
                  {getUnitScopeHelpText(formData.unit_id)}
                </p>
              )}
              {formErrors.unit_id && <p className="text-[11px] text-red-600 mt-1">{formErrors.unit_id[0]}</p>}
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700">Nama Periode Penilaian *</label>
              <Input
                placeholder="Contoh: Evaluasi Risiko TIK Tahunan 2026"
                value={formData.nama_periode}
                onChange={(e) => setFormData((prev) => ({ ...prev, nama_periode: e.target.value }))}
                className="mt-1 h-9 text-xs"
              />
              {formErrors.nama_periode && <p className="text-[11px] text-red-600 mt-1">{formErrors.nama_periode[0]}</p>}
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700">Deskripsi (Opsional)</label>
              <Textarea
                placeholder="Contoh: Evaluasi berkala keamanan informasi Semester I pada seluruh sistem layanan Satker."
                value={formData.deskripsi}
                onChange={(e) => setFormData((prev) => ({ ...prev, deskripsi: e.target.value }))}
                className="mt-1 text-xs"
                rows={2}
              />
              {formErrors.deskripsi && <p className="text-[11px] text-red-600 mt-1">{formErrors.deskripsi[0]}</p>}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-700">Tanggal Mulai *</label>
                <Input
                  type="date"
                  value={formData.tanggal_mulai}
                  onChange={(e) => setFormData((prev) => ({ ...prev, tanggal_mulai: e.target.value }))}
                  className="mt-1 h-9 text-xs"
                />
                {formErrors.tanggal_mulai && <p className="text-[11px] text-red-600 mt-1">{formErrors.tanggal_mulai[0]}</p>}
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700">Tanggal Selesai *</label>
                <Input
                  type="date"
                  value={formData.tanggal_selesai}
                  onChange={(e) => setFormData((prev) => ({ ...prev, tanggal_selesai: e.target.value }))}
                  className="mt-1 h-9 text-xs"
                />
                {formErrors.tanggal_selesai && <p className="text-[11px] text-red-600 mt-1">{formErrors.tanggal_selesai[0]}</p>}
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700">Status Awal</label>
              <Select
                value={formData.status}
                onValueChange={(val) => setFormData((prev) => ({ ...prev, status: val }))}
              >
                <SelectTrigger className="mt-1 h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="DRAFT">DRAFT (Penyusunan)</SelectItem>
                  <SelectItem value="AKTIF">AKTIF (Langsung Buka Asesmen)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" size="sm" onClick={() => setCreateModalOpen(false)}>
              Batal
            </Button>
            <Button
              size="sm"
              onClick={() => createMutation.mutate(formData)}
              disabled={createMutation.isPending || !formData.unit_id || !formData.nama_periode}
              className="bg-[#88131B] hover:bg-[#701016] text-white"
            >
              {createMutation.isPending ? 'Menyimpan...' : 'Simpan Periode'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: EDIT PERIODE */}
      <Dialog open={editModalOpen} onOpenChange={setEditModalOpen}>
        <DialogContent className="sm:max-w-md bg-white">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              Edit Periode Penilaian
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Perbarui detail nama atau rentang tanggal periode yang masih berstatus DRAFT.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            {selectedPeriode?.unit && (
              <div>
                <label className="text-xs font-semibold text-slate-700">Unit Penyelenggara</label>
                <div className="mt-1 p-2 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-800">
                    {selectedPeriode.unit.kode} — {selectedPeriode.unit.nama}
                  </span>
                  <StatusBadge status={selectedPeriode.unit.jenis} type="unit" />
                </div>
                {getUnitScopeHelpText(String(selectedPeriode.unit.id)) && (
                  <p className="text-[11px] text-slate-500 mt-1 italic">
                    {getUnitScopeHelpText(String(selectedPeriode.unit.id))}
                  </p>
                )}
              </div>
            )}

            <div>
              <label className="text-xs font-semibold text-slate-700">Nama Periode Penilaian *</label>
              <Input
                value={formData.nama_periode}
                onChange={(e) => setFormData((prev) => ({ ...prev, nama_periode: e.target.value }))}
                className="mt-1 h-9 text-xs"
              />
              {formErrors.nama_periode && <p className="text-[11px] text-red-600 mt-1">{formErrors.nama_periode[0]}</p>}
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700">Deskripsi (Opsional)</label>
              <Textarea
                placeholder="Contoh: Evaluasi berkala keamanan informasi Semester I pada seluruh sistem layanan Satker."
                value={formData.deskripsi}
                onChange={(e) => setFormData((prev) => ({ ...prev, deskripsi: e.target.value }))}
                className="mt-1 text-xs"
                rows={2}
              />
              {formErrors.deskripsi && <p className="text-[11px] text-red-600 mt-1">{formErrors.deskripsi[0]}</p>}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-700">Tanggal Mulai *</label>
                <Input
                  type="date"
                  value={formData.tanggal_mulai}
                  onChange={(e) => setFormData((prev) => ({ ...prev, tanggal_mulai: e.target.value }))}
                  className="mt-1 h-9 text-xs"
                />
                {formErrors.tanggal_mulai && <p className="text-[11px] text-red-600 mt-1">{formErrors.tanggal_mulai[0]}</p>}
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700">Tanggal Selesai *</label>
                <Input
                  type="date"
                  value={formData.tanggal_selesai}
                  onChange={(e) => setFormData((prev) => ({ ...prev, tanggal_selesai: e.target.value }))}
                  className="mt-1 h-9 text-xs"
                />
                {formErrors.tanggal_selesai && <p className="text-[11px] text-red-600 mt-1">{formErrors.tanggal_selesai[0]}</p>}
              </div>
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" size="sm" onClick={() => setEditModalOpen(false)}>
              Batal
            </Button>
            <Button
              size="sm"
              onClick={() => {
                if (selectedPeriode) {
                  updateMutation.mutate({ id: selectedPeriode.id, payload: formData })
                }
              }}
              disabled={updateMutation.isPending || !formData.nama_periode}
              className="bg-[#88131B] hover:bg-[#701016] text-white"
            >
              {updateMutation.isPending ? 'Menyimpan...' : 'Perbarui'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* DIALOG KONFIRMASI: TRANSISI STATUS MAJU */}
      <Dialog open={statusConfirmOpen} onOpenChange={setStatusConfirmOpen}>
        <DialogContent className="sm:max-w-md bg-white">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <AlertCircle className="w-5 h-5 text-[#C59B27]" />
              Konfirmasi Perubahan Status Periode
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-600 mt-1">
              Apakah Anda yakin ingin memajukan status periode{' '}
              <strong className="text-slate-900">{selectedPeriode?.nama_periode}</strong> dari{' '}
              <Badge variant="outline" className="text-[10px] px-1 py-0">{selectedPeriode?.status}</Badge> menjadi{' '}
              <Badge variant="outline" className="text-[10px] px-1 py-0 font-bold bg-amber-50 text-amber-900">{targetStatus}</Badge>?
            </DialogDescription>
          </DialogHeader>

          <div className="bg-slate-50 p-3 rounded-lg border border-slate-200 text-xs text-slate-600 space-y-1">
            <p><strong>Catatan Aturan Alur:</strong></p>
            {targetStatus === 'AKTIF' && (
              <p>Periode AKTIF akan memungkinkan seluruh staf di unit tersebut membuat dan mengajukan berkas asesmen risiko baru.</p>
            )}
            {targetStatus === 'SELESAI' && (
              <p>Periode SELESAI menandakan batas waktu penilaian telah berakhir. Staf tidak dapat lagi membuat berkas asesmen baru di periode ini.</p>
            )}
            {targetStatus === 'DITUTUP' && (
              <p>Periode DITUTUP akan mengunci seluruh siklus secara permanen. Perubahan ini tidak dapat dibatalkan.</p>
            )}
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" size="sm" onClick={() => setStatusConfirmOpen(false)}>
              Batal
            </Button>
            <Button
              size="sm"
              onClick={() => {
                if (selectedPeriode && targetStatus) {
                  statusMutation.mutate({ id: selectedPeriode.id, status: targetStatus })
                }
              }}
              disabled={statusMutation.isPending}
              className="bg-[#88131B] hover:bg-[#701016] text-white"
            >
              {statusMutation.isPending ? 'Memproses...' : 'Ya, Ubah Status'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* DIALOG KONFIRMASI: HAPUS PERIODE DRAFT */}
      <Dialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
        <DialogContent className="sm:max-w-md bg-white">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Trash2 className="w-5 h-5 text-rose-600" />
              Hapus Draf Periode Penilaian
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-600 mt-1">
              Apakah Anda yakin ingin menghapus periode{' '}
              <strong className="text-slate-900">{selectedPeriode?.nama_periode}</strong>?
            </DialogDescription>
          </DialogHeader>

          <div className="bg-rose-50/70 p-3 rounded-lg border border-rose-200 text-xs text-rose-900 space-y-1">
            <p className="font-semibold">Ketentuan Penghapusan:</p>
            <p>
              Penghapusan hanya berlaku untuk periode yang masih berstatus <strong>DRAFT</strong> dan belum memiliki berkas asesmen risiko tertaut. Tindakan ini bersifat permanen.
            </p>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setDeleteConfirmOpen(false)}
              disabled={deleteMutation.isPending}
            >
              Batal
            </Button>
            <Button
              size="sm"
              onClick={() => {
                if (selectedPeriode) {
                  deleteMutation.mutate(selectedPeriode.id)
                }
              }}
              disabled={deleteMutation.isPending}
              className="bg-rose-600 hover:bg-rose-700 text-white"
            >
              {deleteMutation.isPending ? 'Menghapus...' : 'Ya, Hapus Periode'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default PeriodePenilaianPage
