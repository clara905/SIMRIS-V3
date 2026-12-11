import React, { useState, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query'
import { LIVE_POLL_NORMAL, invalidateSimrisDomains } from '@/lib/realtime'
import { api, parseConflictError, parseValidationErrors } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { PaginationBar } from '@/components/shared/PaginationBar'
import { ActivePicConflictDialog, type ActivePicItem } from '@/components/shared/ActivePicConflictDialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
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
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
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
  Users,
  Plus,
  Search,
  RotateCcw,
  Eye,
  Edit,
  ArrowRightLeft,
  UserX,
  History,
  Building,
  Calendar,
  Mail,
  AlertTriangle,
} from 'lucide-react'
import type {
  ApiResponse,
  PaginatedResponse,
  Pegawai,
  PegawaiJenisKepegawaian,
  UnitOrganisasi,
} from '@/types/simris'
import { sortUnitsHierarchically, formatUnitOptionLabel } from '@/lib/unitSort'

const JENIS_KEPEGAWAIAN_LIST: PegawaiJenisKepegawaian[] = ['PNS', 'PPPK', 'NON_PNS', 'TNI']

export const PegawaiPage: React.FC = () => {
  const { session } = useAuth()
  const queryClient = useQueryClient()
  const role = session?.active_role || 'STAFF'
  const canManage = role === 'ADMIN_SATKER' || role === 'SUPER_ADMIN'
  const isAdminSatker = role === 'ADMIN_SATKER'

  // Filter & Paginasi State
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [selectedUnitId, setSelectedUnitId] = useState<string>('ALL')
  const [selectedStatus, setSelectedStatus] = useState<string>('ALL')

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search)
    }, 300)

    return () => window.clearTimeout(timer)
  }, [search])

  useEffect(() => {
    setPage(1)
  }, [debouncedSearch, selectedUnitId, selectedStatus])

  const hasActiveFilters =
    search.trim() !== '' || selectedUnitId !== 'ALL' || selectedStatus !== 'ALL'

  const handleResetFilters = () => {
    setSearch('')
    setDebouncedSearch('')
    setSelectedUnitId('ALL')
    setSelectedStatus('ALL')
    setPage(1)
  }

  // Conflict Dialog State
  const [conflictOpen, setConflictOpen] = useState(false)
  const [conflictList, setConflictList] = useState<ActivePicItem[]>([])
  const [conflictMsg, setConflictMsg] = useState('')

  // Detail Sheet State
  const [selectedPegawai, setSelectedPegawai] = useState<Pegawai | null>(null)
  const [isDetailOpen, setIsDetailOpen] = useState(false)

  // Form Modal State
  const [isCreateOpen, setIsCreateOpen] = useState(false)
  const [isEditOpen, setIsEditOpen] = useState(false)
  const [isTransferOpen, setIsTransferOpen] = useState(false)
  const [targetPegawai, setTargetPegawai] = useState<Pegawai | null>(null)

  // Deactivate Modal State
  const [isDeactivateOpen, setIsDeactivateOpen] = useState(false)
  const [deactivatePegawai, setDeactivatePegawai] = useState<Pegawai | null>(null)
  const [deactivateTanggalSelesai, setDeactivateTanggalSelesai] = useState('')
  const [deactivateCatatan, setDeactivateCatatan] = useState('')

  // Form Fields
  const [formNip, setFormNip] = useState('')
  const [formNama, setFormNama] = useState('')
  const [formEmail, setFormEmail] = useState('')
  const [formJenis, setFormJenis] = useState<PegawaiJenisKepegawaian>('PNS')
  const [formUnitId, setFormUnitId] = useState<string>('')
  const [formTanggalMulai, setFormTanggalMulai] = useState('')
  const [transferUnitId, setTransferUnitId] = useState<string>('')
  const [transferTanggal, setTransferTanggal] = useState('')
  const [transferCatatan, setTransferCatatan] = useState('')
  const [formErrors, setFormErrors] = useState<Record<string, string>>({})

  // 1. Fetch Units untuk Dropdown
  const { data: rawUnits = [] } = useQuery({
    queryKey: ['pegawai-filter-units'],
    queryFn: async () => {
      const res = await api.get<ApiResponse<UnitOrganisasi[]>>('/unit-organisasi')
      return res.data.data
    },
  })

  const units = React.useMemo(() => sortUnitsHierarchically(rawUnits), [rawUnits])

  // 2. Fetch Pegawai List
  const { data: pegawaiData, isLoading } = useQuery({
    queryKey: ['pegawai', { q: debouncedSearch, unit_id: selectedUnitId, aktif: selectedStatus }, page],
    placeholderData: keepPreviousData,
    refetchInterval: LIVE_POLL_NORMAL,
    queryFn: async () => {
      const res = await api.get<PaginatedResponse<Pegawai>>('/pegawai', {
        params: {
          page,
          q: debouncedSearch.trim() || undefined,
          unit_id: selectedUnitId && selectedUnitId !== 'ALL' ? Number(selectedUnitId) : undefined,
          aktif:
            selectedStatus === 'AKTIF'
              ? '1'
              : selectedStatus === 'NONAKTIF'
              ? '0'
              : undefined,
        },
      })
      return res.data
    },
  })

  // 3. Fetch Detail Riwayat Penempatan Pegawai Terpilih
  const { data: riwayatPenempatan = [], isLoading: isRiwayatLoading } = useQuery({
    queryKey: ['pegawai-riwayat', selectedPegawai?.id],
    enabled: Boolean(selectedPegawai?.id),
    placeholderData: keepPreviousData,
    refetchInterval: LIVE_POLL_NORMAL,
    queryFn: async () => {
      const res = await api.get<ApiResponse<any[]>>(`/pegawai/${selectedPegawai!.id}/riwayat-penempatan`)
      return res.data.data
    },
  })

  // 4. Mutations
  const createMutation = useMutation({
    mutationFn: async (payload: any) => {
      return await api.post('/pegawai', payload)
    },
    onSuccess: () => {
      toast.success('Pegawai baru berhasil ditambahkan.')
      invalidateSimrisDomains(queryClient, ['pegawai', 'dashboard'])
      setIsCreateOpen(false)
      resetForm()
    },
    onError: (err) => {
      const valErrors = parseValidationErrors(err)
      setFormErrors(valErrors)
      const conflict = parseConflictError(err)
      toast.error(conflict.message)
    },
  })

  const updateMutation = useMutation({
    mutationFn: async ({ id, payload }: { id: number; payload: any }) => {
      return await api.put(`/pegawai/${id}`, payload)
    },
    onSuccess: () => {
      toast.success('Data pegawai berhasil diperbarui.')
      invalidateSimrisDomains(queryClient, ['pegawai', 'dashboard'])
      setIsEditOpen(false)
      resetForm()
    },
    onError: (err) => {
      const valErrors = parseValidationErrors(err)
      setFormErrors(valErrors)
      const conflict = parseConflictError(err)
      toast.error(conflict.message)
    },
  })

  const transferMutation = useMutation({
    mutationFn: async ({ id, payload }: { id: number; payload: any }) => {
      return await api.patch(`/pegawai/${id}/transfer`, payload)
    },
    onSuccess: () => {
      toast.success('Mutasi penempatan internal pegawai berhasil dijadwalkan.')
      invalidateSimrisDomains(queryClient, ['pegawai', 'dashboard'])
      setIsTransferOpen(false)
      resetForm()
    },
    onError: (err: any) => {
      const conflict = parseConflictError(err)
      if (conflict.rencanaAktif && conflict.rencanaAktif.length > 0) {
        setConflictList(conflict.rencanaAktif)
        setConflictMsg(conflict.message)
        setConflictOpen(true)
      } else {
        toast.error(conflict.message)
      }
    },
  })

  const cancelTransferMutation = useMutation({
    mutationFn: async (id: number) => {
      return await api.delete(`/pegawai/${id}/transfer`)
    },
    onSuccess: () => {
      toast.success('Mutasi penempatan terjadwal berhasil dibatalkan.')
      invalidateSimrisDomains(queryClient, ['pegawai', 'dashboard'])
    },
    onError: (err) => {
      const conflict = parseConflictError(err)
      toast.error(conflict.message)
    },
  })

  const deactivateMutation = useMutation({
    mutationFn: async ({
      id,
      tanggal_selesai,
      catatan,
    }: {
      id: number
      tanggal_selesai: string
      catatan?: string
    }) => {
      return await api.patch(`/pegawai/${id}/nonaktifkan`, {
        tanggal_selesai,
        ...(catatan && catatan.trim() ? { catatan: catatan.trim() } : {}),
      })
    },
    onSuccess: () => {
      toast.success('Pegawai berhasil dinonaktifkan.')
      setIsDeactivateOpen(false)
      setDeactivatePegawai(null)
      setDeactivateCatatan('')
      invalidateSimrisDomains(queryClient, ['pegawai', 'dashboard'])
    },
    onError: (err: any) => {
      const conflict = parseConflictError(err)
      if (conflict.rencanaAktif && conflict.rencanaAktif.length > 0) {
        setIsDeactivateOpen(false)
        setConflictList(conflict.rencanaAktif)
        setConflictMsg(conflict.message)
        setConflictOpen(true)
      } else {
        toast.error(conflict.message)
      }
    },
  })

  const handleOpenDeactivate = (p: Pegawai) => {
    setDeactivatePegawai(p)
    setDeactivateTanggalSelesai(new Date().toISOString().slice(0, 10))
    setDeactivateCatatan('')
    setIsDeactivateOpen(true)
  }

  const resetForm = () => {
    setFormNip('')
    setFormNama('')
    setFormEmail('')
    setFormJenis('PNS')
    setFormUnitId('')
    setFormTanggalMulai('')
    setTransferUnitId('')
    setTransferTanggal('')
    setTransferCatatan('')
    setFormErrors({})
    setTargetPegawai(null)
  }

  const handleOpenCreate = () => {
    resetForm()
    const today = new Date().toISOString().split('T')[0]
    setFormTanggalMulai(today)
    if (units.length > 0) setFormUnitId(String(units[0].id))
    setIsCreateOpen(true)
  }

  const handleOpenEdit = (p: Pegawai) => {
    resetForm()
    setTargetPegawai(p)
    setFormNip(p.nip)
    setFormNama(p.nama)
    setFormEmail((p as any).email_kontak || '')
    setFormJenis(p.jenis_kepegawaian)
    setIsEditOpen(true)
  }

  const handleOpenTransfer = (p: Pegawai) => {
    resetForm()
    setTargetPegawai(p)
    const today = new Date().toISOString().split('T')[0]
    setTransferTanggal(today)
    if (units.length > 0) setTransferUnitId(String(units[0].id))
    setIsTransferOpen(true)
  }

  const handleOpenDetail = (p: Pegawai) => {
    setSelectedPegawai(p)
    setIsDetailOpen(true)
  }

  const handleNipChange = (val: string) => {
    const sanitized = val.replace(/\D/g, '').slice(0, 18)
    setFormNip(sanitized)
    if (formErrors.nip) {
      setFormErrors((prev) => {
        const copy = { ...prev }
        delete copy.nip
        return copy
      })
    }
  }

  const handleNipPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault()
    const text = e.clipboardData.getData('text')
    const sanitized = text.replace(/\D/g, '').slice(0, 18)
    setFormNip(sanitized)
    if (formErrors.nip) {
      setFormErrors((prev) => {
        const copy = { ...prev }
        delete copy.nip
        return copy
      })
    }
  }

  const validateNip = (nipValue: string): string | null => {
    if (!nipValue || nipValue.trim() === '') {
      return 'NIP / NRP wajib diisi.'
    }
    if (!/^\d{1,18}$/.test(nipValue)) {
      return 'NIP / NRP hanya boleh berisi angka maksimal 18 digit.'
    }
    return null
  }

  const handleSubmitCreate = (e: React.FormEvent) => {
    e.preventDefault()
    setFormErrors({})

    const nipError = validateNip(formNip)
    if (nipError) {
      setFormErrors({ nip: nipError })
      toast.error(nipError)
      return
    }

    createMutation.mutate({
      nip: formNip,
      nama: formNama,
      email_kontak: formEmail || null,
      jenis_kepegawaian: formJenis,
      unit_id: Number(formUnitId),
      tanggal_mulai: formTanggalMulai,
    })
  }

  const handleSubmitEdit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!targetPegawai) return
    setFormErrors({})

    const nipError = validateNip(formNip)
    if (nipError) {
      setFormErrors({ nip: nipError })
      toast.error(nipError)
      return
    }

    updateMutation.mutate({
      id: targetPegawai.id,
      payload: {
        nip: formNip,
        nama: formNama,
        email_kontak: formEmail || null,
        jenis_kepegawaian: formJenis,
      },
    })
  }

  const handleSubmitTransfer = (e: React.FormEvent) => {
    e.preventDefault()
    if (!targetPegawai) return
    transferMutation.mutate({
      id: targetPegawai.id,
      payload: {
        unit_tujuan_id: Number(transferUnitId),
        tanggal_efektif: transferTanggal,
        catatan: transferCatatan || null,
      },
    })
  }

  return (
    <div className="space-y-6">
      {/* HEADER SECTION */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-[#88131B]" />
            <h2 className="text-xl font-bold tracking-tight text-slate-900">
              Pegawai &amp; Penempatan
            </h2>
          </div>
          <p className="text-xs text-slate-500">
            Daftar aparatur sipil dan personel pertahanan beserta riwayat mutasi internal unit kerja
          </p>
        </div>

        {canManage && (
          <Button
            onClick={handleOpenCreate}
            className="bg-[#88131B] hover:bg-[#6E0E15] text-white h-9 px-3.5 text-xs font-semibold gap-1.5 shadow-xs"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Pegawai</span>
          </Button>
        )}
      </div>

      {/* FILTER BAR */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            placeholder="Cari berdasarkan NIP atau nama pegawai..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 h-9 text-xs"
          />
        </div>

        <div className="w-full sm:w-52">
          <Select value={selectedUnitId} onValueChange={setSelectedUnitId}>
            <SelectTrigger className="h-9 text-xs">
              <SelectValue placeholder="Semua Unit Kerja" />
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

        <div className="w-full sm:w-40">
          <Select value={selectedStatus} onValueChange={setSelectedStatus}>
            <SelectTrigger className="h-9 text-xs">
              <SelectValue placeholder="Semua Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">Semua Status</SelectItem>
              <SelectItem value="AKTIF">Aktif</SelectItem>
              <SelectItem value="NONAKTIF">Nonaktif</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {hasActiveFilters && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleResetFilters}
            className="h-9 px-3 text-xs font-medium text-slate-600 hover:text-[#88131B] border-slate-200 shrink-0 gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Filter</span>
          </Button>
        )}
      </div>

      {/* TABEL DAFTAR PEGAWAI */}
      <Card className="border-slate-200 shadow-2xs overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-36">NIP</TableHead>
              <TableHead>Nama Pegawai</TableHead>
              <TableHead className="w-28">Kategori</TableHead>
              <TableHead className="w-56">Unit Penempatan</TableHead>
              <TableHead className="w-24">Status</TableHead>
              <TableHead className="w-36 text-right">Aksi</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={6} className="py-8 text-center text-xs text-slate-400">
                  Memuat data pegawai...
                </TableCell>
              </TableRow>
            ) : pegawaiData?.data && pegawaiData.data.length > 0 ? (
              pegawaiData.data.map((p) => {
                const penempatanUnit = p.penempatan?.unit
                const penempatanUnitId = p.penempatan?.unit_id || p.unit_organisasi_id
                const fallbackUnit = penempatanUnitId ? units.find((u) => u.id === penempatanUnitId) : null
                const unitNama = penempatanUnit?.nama || fallbackUnit?.nama || '-'
                const unitKode = penempatanUnit?.kode || fallbackUnit?.kode
                return (
                  <TableRow key={p.id}>
                    <TableCell className="font-mono text-xs font-semibold text-slate-700">
                      {p.nip}
                    </TableCell>
                    <TableCell className="text-xs font-medium text-slate-900">
                      <div>{p.nama}</div>
                      {(p as any).email_kontak && (
                        <div className="text-[10px] text-slate-400">{(p as any).email_kontak}</div>
                      )}
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={p.jenis_kepegawaian} type="kepegawaian" />
                    </TableCell>
                    <TableCell className="text-xs text-slate-600">
                      <div className="font-medium text-slate-800">{unitNama}</div>
                      {unitKode && (
                        <div className="text-[10px] text-slate-400 font-mono">{unitKode}</div>
                      )}
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={p.aktif ? 'AKTIF' : 'NONAKTIF'} />
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleOpenDetail(p)}
                          className="h-7 w-7 p-0 text-slate-500 hover:text-slate-900"
                          title="Lihat Riwayat & Profil"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </Button>

                        {isAdminSatker && (
                          <>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => handleOpenEdit(p)}
                              className="h-7 w-7 p-0 text-slate-500 hover:text-[#88131B]"
                              title="Edit Data"
                            >
                              <Edit className="w-3.5 h-3.5" />
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => handleOpenTransfer(p)}
                              className="h-7 w-7 p-0 text-slate-500 hover:text-amber-600"
                              title="Mutasi Internal Unit"
                            >
                              <ArrowRightLeft className="w-3.5 h-3.5" />
                            </Button>
                            {p.aktif && (
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => handleOpenDeactivate(p)}
                                className="h-7 w-7 p-0 text-slate-400 hover:text-red-600"
                                title="Nonaktifkan"
                              >
                                <UserX className="w-3.5 h-3.5" />
                              </Button>
                            )}
                          </>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                )
              })
            ) : (
              <TableRow>
                <TableCell colSpan={6} className="text-center py-8 text-xs text-slate-400">
                  Tidak ada data pegawai yang ditemukan.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>

        <PaginationBar meta={pegawaiData?.meta} onPageChange={setPage} disabled={isLoading} />
      </Card>

      {/* DRAWER DETAIL & TIMELINE RIWAYAT PENEMPATAN */}
      <Sheet open={isDetailOpen} onOpenChange={setIsDetailOpen}>
        <SheetContent className="w-full sm:max-w-md p-6 overflow-y-auto">
          <SheetHeader className="space-y-1 pb-4 border-b border-slate-100">
            <SheetTitle className="text-lg font-bold text-slate-900">
              Profil &amp; Riwayat Penempatan
            </SheetTitle>
          </SheetHeader>

          {selectedPegawai && (
            <div className="space-y-6 pt-4">
              {/* Profil Singkat */}
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200/80 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono font-bold text-[#88131B]">
                    {selectedPegawai.nip}
                  </span>
                  <StatusBadge status={selectedPegawai.aktif ? 'AKTIF' : 'NONAKTIF'} />
                </div>
                <h3 className="font-extrabold text-base text-slate-900">
                  {selectedPegawai.nama}
                </h3>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 pt-1">
                  <StatusBadge status={selectedPegawai.jenis_kepegawaian} type="kepegawaian" />
                  {(selectedPegawai as any).email_kontak && (
                    <span className="flex items-center gap-1">
                      <Mail className="w-3.5 h-3.5 text-slate-400" />
                      {(selectedPegawai as any).email_kontak}
                    </span>
                  )}
                </div>
              </div>

              {/* Timeline Riwayat Penempatan */}
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700">
                  <History className="w-4 h-4 text-[#88131B]" />
                  <span>Riwayat Penugasan &amp; Mutasi Internal</span>
                </div>

                {isRiwayatLoading ? (
                  <Skeleton className="h-28 w-full rounded-xl" />
                ) : riwayatPenempatan.length > 0 ? (
                  <div className="relative pl-6 space-y-4 before:absolute before:left-2 before:top-2 before:bottom-2 before:w-[2px] before:bg-slate-200">
                    {riwayatPenempatan.map((r, i) => (
                      <div key={r.id || i} className="relative space-y-1 text-xs">
                        <span className={`absolute -left-6 top-1 w-2.5 h-2.5 rounded-full ${i === 0 ? 'bg-[#88131B] ring-4 ring-[#88131B]/15' : 'bg-slate-300'}`} />
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-slate-900">
                            {r.unit_organisasi?.nama || r.unit_nama || `Unit #${r.unit_organisasi_id}`}
                          </span>
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] text-slate-400 font-mono">
                              {r.tanggal_mulai} {r.tanggal_selesai ? `s.d. ${r.tanggal_selesai}` : '(Sekarang)'}
                            </span>
                            {/* Tombol Batalkan Mutasi Terjadwal khusus ADMIN_SATKER */}
                            {role === 'ADMIN_SATKER' && new Date(r.tanggal_mulai) > new Date() && (
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => {
                                  if (confirm('Batalkan mutasi terjadwal ini?')) {
                                    cancelTransferMutation.mutate(selectedPegawai.id)
                                  }
                                }}
                                className="h-6 px-1.5 text-[10px] text-red-600 hover:bg-red-50"
                              >
                                Batalkan Terjadwal
                              </Button>
                            )}
                          </div>
                        </div>
                        {r.catatan && (
                          <p className="text-[11px] text-slate-500 italic bg-white p-2 rounded border border-slate-100">
                            &ldquo;{r.catatan}&rdquo;
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-xs text-slate-400 italic py-2">
                    Belum ada riwayat penempatan tambahan.
                  </div>
                )}
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>

      {/* MODAL TAMBAH PEGAWAI */}
      <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl p-6">
          <DialogHeader className="space-y-1">
            <DialogTitle className="text-lg font-bold text-slate-900">
              Tambah Pegawai Baru
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Masukkan identitas aparatur dan penempatan awal unit kerja.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmitCreate} className="space-y-3.5 pt-2">
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700">NIP / NRP</label>
                <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                  {formNip.length}/18 digit
                </span>
              </div>
              <Input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={18}
                required
                placeholder="198901012015011001"
                value={formNip}
                onChange={(e) => handleNipChange(e.target.value)}
                onPaste={handleNipPaste}
                className="h-9 text-xs font-mono"
              />
              {formErrors.nip && <p className="text-[11px] text-red-600">{formErrors.nip}</p>}
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700">Nama Lengkap</label>
              <Input
                required
                placeholder="Nama pegawai beserta gelar"
                value={formNama}
                onChange={(e) => setFormNama(e.target.value)}
                className="h-9 text-xs"
              />
              {formErrors.nama && <p className="text-[11px] text-red-600">{formErrors.nama}</p>}
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700">Email Kontak (Opsional)</label>
              <Input
                type="email"
                placeholder="nama.pegawai@kemhan.go.id"
                value={formEmail}
                onChange={(e) => setFormEmail(e.target.value)}
                className="h-9 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">Jenis Kepegawaian</label>
                <Select value={formJenis} onValueChange={(val: any) => setFormJenis(val)}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {JENIS_KEPEGAWAIAN_LIST.map((k) => (
                      <SelectItem key={k} value={k}>
                        {k}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">Tanggal Mulai</label>
                <Input
                  type="date"
                  required
                  value={formTanggalMulai}
                  onChange={(e) => setFormTanggalMulai(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700">Unit Penempatan Awal</label>
              <Select value={formUnitId} onValueChange={setFormUnitId}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Pilih unit" />
                </SelectTrigger>
                <SelectContent>
                  {units.map((u) => (
                    <SelectItem key={u.id} value={String(u.id)}>
                      {formatUnitOptionLabel(u, true)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {formErrors.unit_id && <p className="text-[11px] text-red-600">{formErrors.unit_id}</p>}
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setIsCreateOpen(false)}>
                Batal
              </Button>
              <Button
                type="submit"
                disabled={createMutation.isPending}
                size="sm"
                className="bg-[#88131B] hover:bg-[#6E0E15] text-white"
              >
                {createMutation.isPending ? 'Menyimpan...' : 'Simpan Pegawai'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL EDIT PEGAWAI */}
      <Dialog open={isEditOpen} onOpenChange={setIsEditOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl p-6">
          <DialogHeader className="space-y-1">
            <DialogTitle className="text-lg font-bold text-slate-900">
              Edit Data Pegawai
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Perbarui profil aparatur #{targetPegawai?.nip}.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmitEdit} className="space-y-3.5 pt-2">
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700">NIP / NRP</label>
                <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                  {formNip.length}/18 digit
                </span>
              </div>
              <Input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={18}
                required
                value={formNip}
                onChange={(e) => handleNipChange(e.target.value)}
                onPaste={handleNipPaste}
                className="h-9 text-xs font-mono"
              />
              {formErrors.nip && <p className="text-[11px] text-red-600">{formErrors.nip}</p>}
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700">Nama Lengkap</label>
              <Input
                required
                value={formNama}
                onChange={(e) => setFormNama(e.target.value)}
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700">Email Kontak (Opsional)</label>
              <Input
                type="email"
                value={formEmail}
                onChange={(e) => setFormEmail(e.target.value)}
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700">Jenis Kepegawaian</label>
              <Select value={formJenis} onValueChange={(val: any) => setFormJenis(val)}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {JENIS_KEPEGAWAIAN_LIST.map((k) => (
                    <SelectItem key={k} value={k}>
                      {k}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setIsEditOpen(false)}>
                Batal
              </Button>
              <Button
                type="submit"
                disabled={updateMutation.isPending}
                size="sm"
                className="bg-[#88131B] hover:bg-[#6E0E15] text-white"
              >
                {updateMutation.isPending ? 'Menyimpan...' : 'Simpan Perubahan'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL MUTASI INTERNAL UNIT */}
      <Dialog open={isTransferOpen} onOpenChange={setIsTransferOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl p-6">
          <DialogHeader className="space-y-1">
            <DialogTitle className="text-lg font-bold text-slate-900">
              Mutasi Penempatan Internal Satker
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Pindahkan penempatan kerja pegawai <strong>{targetPegawai?.nama}</strong> ke unit baru.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmitTransfer} className="space-y-3.5 pt-2">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700">Unit Tujuan Penempatan</label>
              <Select value={transferUnitId} onValueChange={setTransferUnitId}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Pilih unit tujuan" />
                </SelectTrigger>
                <SelectContent>
                  {units.map((u) => (
                    <SelectItem key={u.id} value={String(u.id)}>
                      {formatUnitOptionLabel(u, true)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700">Tanggal Efektif</label>
              <Input
                type="date"
                required
                value={transferTanggal}
                onChange={(e) => setTransferTanggal(e.target.value)}
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700">Catatan Mutasi (Opsional)</label>
              <Input
                placeholder="Alasan pergeseran atau nomor surat perintah"
                value={transferCatatan}
                onChange={(e) => setTransferCatatan(e.target.value)}
                className="h-9 text-xs"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setIsTransferOpen(false)}>
                Batal
              </Button>
              <Button
                type="submit"
                disabled={transferMutation.isPending}
                size="sm"
                className="bg-[#88131B] hover:bg-[#6E0E15] text-white"
              >
                {transferMutation.isPending ? 'Memproses...' : 'Proses Mutasi'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL NONAKTIFKAN PEGAWAI */}
      <Dialog
        open={isDeactivateOpen}
        onOpenChange={(open) => {
          setIsDeactivateOpen(open)
          if (!open) {
            setDeactivatePegawai(null)
            setDeactivateCatatan('')
          }
        }}
      >
        <DialogContent className="sm:max-w-md rounded-2xl p-6">
          <DialogHeader className="space-y-1">
            <DialogTitle className="text-lg font-bold text-slate-900">
              Nonaktifkan Pegawai
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Penonaktifan akan mengakhiri penempatan aktif pegawai pada tanggal selesai yang ditentukan.
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (!deactivatePegawai || !deactivateTanggalSelesai || deactivateMutation.isPending) return
              deactivateMutation.mutate({
                id: deactivatePegawai.id,
                tanggal_selesai: deactivateTanggalSelesai,
                catatan: deactivateCatatan,
              })
            }}
            className="space-y-3.5 pt-2 text-xs"
          >
            {deactivatePegawai && (
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">Nama Pegawai</span>
                  <span className="font-bold text-slate-900 text-right">{deactivatePegawai.nama}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">NIP / NRP</span>
                  <span className="font-mono font-semibold text-slate-700">{deactivatePegawai.nip}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">Unit Penempatan Aktif</span>
                  <span className="font-semibold text-slate-800 text-right">
                    {deactivatePegawai.penempatan?.unit?.nama || '-'}
                  </span>
                </div>
              </div>
            )}

            <div className="space-y-1">
              <label className="font-semibold text-slate-700">
                Tanggal Selesai Penempatan <span className="text-red-600">*</span>
              </label>
              <Input
                type="date"
                required
                value={deactivateTanggalSelesai}
                onChange={(e) => setDeactivateTanggalSelesai(e.target.value)}
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-700">
                Catatan Penonaktifan (Opsional)
              </label>
              <textarea
                rows={3}
                placeholder="Pensiun / Berhenti / Mutasi keluar instansi"
                value={deactivateCatatan}
                onChange={(e) => setDeactivateCatatan(e.target.value)}
                className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-xs shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsDeactivateOpen(false)}
              >
                Batal
              </Button>
              <Button
                type="submit"
                variant="destructive"
                size="sm"
                disabled={deactivateMutation.isPending || !deactivateTanggalSelesai}
              >
                {deactivateMutation.isPending ? 'Memproses...' : 'Nonaktifkan Pegawai'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* DIALOG KONFLIK PIC AKTIF (409) */}
      <ActivePicConflictDialog
        open={conflictOpen}
        onOpenChange={setConflictOpen}
        rencanaAktif={conflictList}
        message={conflictMsg}
      />
    </div>
  )
}
