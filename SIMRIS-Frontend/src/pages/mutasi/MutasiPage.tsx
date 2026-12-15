import React, { useEffect, useState } from 'react'
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query'
import { LIVE_POLL_FAST, invalidateSimrisDomains } from '@/lib/realtime'
import { api, parseConflictError, parseValidationErrors } from '@/lib/api'
import { downloadAuthenticatedFile } from '@/lib/download'
import { useAuth } from '@/context/AuthContext'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { PaginationBar } from '@/components/shared/PaginationBar'
import { ActivePicConflictDialog, type ActivePicItem } from '@/components/shared/ActivePicConflictDialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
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
  ArrowRightLeft,
  Plus,
  Download,
  Check,
  X,
  Ban,
  FileText,
  Calendar,
  Building,
  User,
  Inbox,
  Send,
} from 'lucide-react'
import type { ApiResponse, PaginatedResponse, Pegawai, UnitOrganisasi } from '@/types/simris'
import { sortUnitsHierarchically, formatUnitOptionLabel } from '@/lib/unitSort'

export const MutasiPage: React.FC = () => {
  const { session } = useAuth()
  const queryClient = useQueryClient()
  const role = session?.active_role || 'ADMIN_SATKER'
  const isAdminSatker = role === 'ADMIN_SATKER'

  // Tab State
  const [activeTab, setActiveTab] = useState<'saya' | 'masuk'>('saya')

  // Paginasi State
  const [pageSaya, setPageSaya] = useState(1)
  const [pageMasuk, setPageMasuk] = useState(1)

  // Conflict Dialog State
  const [conflictOpen, setConflictOpen] = useState(false)
  const [conflictList, setConflictList] = useState<ActivePicItem[]>([])
  const [conflictMsg, setConflictMsg] = useState('')

  // Modal State
  const [isAjukanOpen, setIsAjukanOpen] = useState(false)
  const [isSetujuiOpen, setIsSetujuiOpen] = useState(false)
  const [isTolakOpen, setIsTolakOpen] = useState(false)
  const [targetPengajuan, setTargetPengajuan] = useState<any | null>(null)

  // Form Ajukan Mutasi
  const [formPegawaiId, setFormPegawaiId] = useState('')
  const [formUnitTujuan, setFormUnitTujuan] = useState('')
  const [formTanggalEfektif, setFormTanggalEfektif] = useState('')
  const [formCatatan, setFormCatatan] = useState('')
  const [formFile, setFormFile] = useState<File | null>(null)
  const [formErrors, setFormErrors] = useState<Record<string, string>>({})

  // Form Persetujuan Mutasi
  const [approveRoleCode, setApproveRoleCode] = useState<string>('STAFF')
  const [approveUnitScopeId, setApproveUnitScopeId] = useState<string>('')
  const [approveTanggalEfektif, setApproveTanggalEfektif] = useState<string>('')
  const [approveCatatan, setApproveCatatan] = useState<string>('')
  const [rejectCatatan, setRejectCatatan] = useState<string>('')

  // 0. Fetch Daftar Pegawai Satker untuk Pilihan User yang Dipindahkan (ADMIN_SATKER)
  const { data: pegawaiResponse } = useQuery({
    queryKey: ['mutasi-pegawai-options'],
    enabled: isAdminSatker,
    queryFn: async () => {
      const res = await api.get<PaginatedResponse<Pegawai>>('/pegawai', {
        params: { aktif: true, per_page: 100 },
      })
      return res.data
    },
  })

  const eligiblePegawai = React.useMemo(
    () => (pegawaiResponse?.data ?? []).filter((p) => p.aktif && p.penempatan?.unit_id),
    [pegawaiResponse]
  )

  const selectedPegawai = React.useMemo(
    () => eligiblePegawai.find((p) => String(p.id) === formPegawaiId) ?? null,
    [eligiblePegawai, formPegawaiId]
  )

  // 1. Fetch Units untuk Pilihan Tujuan (Internal Satker)
  const unitOptionsTargetId = isAdminSatker ? formPegawaiId : 'self'
  const { data: rawUnits = [], isLoading: isUnitOptionsLoading } = useQuery({
    queryKey: ['mutasi-unit-options', unitOptionsTargetId],
    enabled: !isAdminSatker || Boolean(formPegawaiId),
    queryFn: async () => {
      const res = await api.get<ApiResponse<UnitOrganisasi[]>>('/pengajuan-pemindahan/unit-options', {
        params: isAdminSatker && formPegawaiId ? { pegawai_id: formPegawaiId } : undefined,
      })
      return res.data.data
    },
  })

  const { data: allOrgUnitsRaw = [] } = useQuery({
    queryKey: ['mutasi-all-org-units'],
    enabled: isAdminSatker,
    queryFn: async () => {
      const res = await api.get<ApiResponse<UnitOrganisasi[]>>('/unit-organisasi')
      return res.data.data
    },
  })

  const units = React.useMemo(() => sortUnitsHierarchically(rawUnits), [rawUnits])
  const allOrgUnits = React.useMemo(
    () => sortUnitsHierarchically(allOrgUnitsRaw.filter((u) => u.aktif !== false)),
    [allOrgUnitsRaw]
  )

  const expectedScopeJenis = React.useMemo(() => {
    switch (approveRoleCode) {
      case 'KASATKER':
        return 'SATKER'
      case 'KABID':
        return 'BIDANG'
      case 'KASUB':
      case 'STAFF':
      default:
        return 'SUBBIDANG'
    }
  }, [approveRoleCode])

  const approveScopeUnits = React.useMemo(() => {
    const source = allOrgUnits.length > 0 ? allOrgUnits : units
    const filtered = source.filter((u) => u.jenis === expectedScopeJenis)
    return filtered.length > 0 ? filtered : source
  }, [allOrgUnits, units, expectedScopeJenis])

  useEffect(() => {
    if (!isSetujuiOpen) return
    if (approveScopeUnits.length === 0) return
    if (!approveScopeUnits.some((u) => String(u.id) === approveUnitScopeId)) {
      setApproveUnitScopeId(String(approveScopeUnits[0].id))
    }
  }, [isSetujuiOpen, approveScopeUnits, approveUnitScopeId])

  useEffect(() => {
    if (!isAjukanOpen) return
    if (units.length === 0) {
      if (formUnitTujuan) setFormUnitTujuan('')
      return
    }
    if (!units.some((u) => String(u.id) === formUnitTujuan)) {
      setFormUnitTujuan(String(units[0].id))
    }
  }, [isAjukanOpen, units, formUnitTujuan])

  // 2. Fetch Roles untuk Persetujuan Mutasi
  const { data: roles = [] } = useQuery({
    queryKey: ['mutasi-roles-list'],
    enabled: isAdminSatker,
    queryFn: async () => {
      const res = await api.get<ApiResponse<any[]>>('/roles')
      return res.data.data
    },
  })

  // 3. Fetch Mutasi Sendiri
  const { data: mutasiSayaData, isLoading: isSayaLoading } = useQuery({
    queryKey: ['mutasi-saya-list', pageSaya],
    placeholderData: keepPreviousData,
    refetchInterval: LIVE_POLL_FAST,
    queryFn: async () => {
      const res = await api.get<PaginatedResponse<any>>('/pengajuan-pemindahan', {
        params: { page: pageSaya },
      })
      return res.data
    },
  })

  // 4. Fetch Mutasi Masuk (Administrasi Pengajuan Pemindahan untuk ADMIN_SATKER)
  const { data: mutasiMasukData, isLoading: isMasukLoading } = useQuery({
    queryKey: ['mutasi-masuk-list', pageMasuk],
    enabled: isAdminSatker,
    placeholderData: keepPreviousData,
    refetchInterval: LIVE_POLL_FAST,
    queryFn: async () => {
      const res = await api.get<PaginatedResponse<any>>('/administrasi/pengajuan-pemindahan', {
        params: { page: pageMasuk },
      })
      return res.data
    },
  })

  // 5. Mutations
  const ajukanMutation = useMutation({
    mutationFn: async (formData: FormData) => {
      return await api.post('/pengajuan-pemindahan', formData)
    },
    onSuccess: () => {
      toast.success('Permohonan mutasi internal Satker berhasil diajukan.')
      invalidateSimrisDomains(queryClient, ['pengajuan-pemindahan', 'pegawai', 'dashboard'])
      setIsAjukanOpen(false)
      resetAjukanForm()
    },
    onError: (err: any) => {
      const conflict = parseConflictError(err)
      if (conflict.rencanaAktif && conflict.rencanaAktif.length > 0) {
        setConflictList(conflict.rencanaAktif)
        setConflictMsg(conflict.message)
        setConflictOpen(true)
      } else {
        const valErrors = parseValidationErrors(err)
        setFormErrors(valErrors)
        toast.error(conflict.message)
      }
    },
  })

  const batalkanMutation = useMutation({
    mutationFn: async (id: number) => {
      return await api.post(`/pengajuan-pemindahan/${id}/batal`)
    },
    onSuccess: () => {
      toast.success('Permohonan mutasi berhasil dibatalkan.')
      invalidateSimrisDomains(queryClient, ['pengajuan-pemindahan', 'dashboard'])
    },
    onError: (err) => {
      const conflict = parseConflictError(err)
      toast.error(conflict.message)
    },
  })

  const approveMutation = useMutation({
    mutationFn: async ({ id, payload }: { id: number; payload: any }) => {
      return await api.post(`/administrasi/pengajuan-pemindahan/${id}/setujui`, payload)
    },
    onSuccess: () => {
      toast.success('Mutasi pegawai berhasil disetujui.')
      invalidateSimrisDomains(queryClient, ['pengajuan-pemindahan', 'pegawai', 'dashboard'])
      setIsSetujuiOpen(false)
      setTargetPengajuan(null)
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

  const rejectMutation = useMutation({
    mutationFn: async ({ id, payload }: { id: number; payload: any }) => {
      return await api.post(`/administrasi/pengajuan-pemindahan/${id}/tolak`, payload)
    },
    onSuccess: () => {
      toast.success('Permohonan mutasi telah ditolak.')
      invalidateSimrisDomains(queryClient, ['pengajuan-pemindahan', 'dashboard'])
      setIsTolakOpen(false)
      setTargetPengajuan(null)
    },
    onError: (err) => {
      const conflict = parseConflictError(err)
      toast.error(conflict.message)
    },
  })

  const resetAjukanForm = () => {
    setFormPegawaiId('')
    setFormUnitTujuan('')
    setFormTanggalEfektif('')
    setFormCatatan('')
    setFormFile(null)
    setFormErrors({})
  }

  const handleOpenAjukan = () => {
    resetAjukanForm()
    const tomorrow = new Date(Date.now() + 86400000).toISOString().split('T')[0]
    setFormTanggalEfektif(tomorrow)
    if (!isAdminSatker && units.length > 0) setFormUnitTujuan(String(units[0].id))
    setIsAjukanOpen(true)
  }

  const handleSubmitAjukan = (e: React.FormEvent) => {
    e.preventDefault()
    if (isAdminSatker && !formPegawaiId) {
      toast.error('User / pegawai yang akan dipindahkan wajib dipilih.')
      return
    }
    if (!formUnitTujuan) {
      toast.error('Unit kerja tujuan wajib dipilih.')
      return
    }
    if (!formFile) {
      toast.error('Surat Keputusan (SK) mutasi wajib diunggah.')
      return
    }
    const fd = new FormData()
    if (isAdminSatker && formPegawaiId) fd.append('pegawai_id', formPegawaiId)
    fd.append('unit_tujuan_id', formUnitTujuan)
    fd.append('tanggal_efektif', formTanggalEfektif)
    if (formCatatan) fd.append('catatan', formCatatan)
    fd.append('dokumen', formFile)
    ajukanMutation.mutate(fd)
  }

  const handleOpenSetujui = (item: any) => {
    setTargetPengajuan(item)
    setApproveRoleCode('STAFF')
    setApproveUnitScopeId(String(item.unit_tujuan_id))
    setApproveTanggalEfektif(
      typeof item.tanggal_efektif === 'string' ? item.tanggal_efektif.slice(0, 10) : ''
    )
    setApproveCatatan('')
    setIsSetujuiOpen(true)
  }

  const handleOpenTolak = (item: any) => {
    setTargetPengajuan(item)
    setRejectCatatan('')
    setIsTolakOpen(true)
  }

  const handleSubmitSetujui = (e: React.FormEvent) => {
    e.preventDefault()
    if (!targetPengajuan) return
    approveMutation.mutate({
      id: targetPengajuan.id,
      payload: {
        role_code: approveRoleCode,
        unit_scope_id: Number(approveUnitScopeId),
        tanggal_efektif: approveTanggalEfektif || undefined,
        catatan: approveCatatan || null,
      },
    })
  }

  const handleSubmitTolak = (e: React.FormEvent) => {
    e.preventDefault()
    if (!targetPengajuan) return
    rejectMutation.mutate({
      id: targetPengajuan.id,
      payload: {
        catatan: rejectCatatan,
      },
    })
  }

  return (
    <div className="space-y-6">
      {/* HEADER SECTION */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <ArrowRightLeft className="w-5 h-5 text-[#88131B]" />
            <h2 className="text-xl font-bold tracking-tight text-slate-900">
              Mutasi Pegawai Internal Satker
            </h2>
          </div>
          <p className="text-xs text-slate-500">
            Pengajuan pemindahan penugasan ke Bidang atau Subbidang lain dalam Satuan Kerja yang sama.
          </p>
        </div>

        {role !== 'SUPER_ADMIN' && (
          <Button
            onClick={handleOpenAjukan}
            className="bg-[#88131B] hover:bg-[#6E0E15] text-white h-9 px-3.5 text-xs font-semibold gap-1.5 shadow-xs"
          >
            <Plus className="w-4 h-4" />
            <span>Ajukan Mutasi Baru</span>
          </Button>
        )}
      </div>

      {/* TABS (JIKA ADMIN_SATKER) ATAU HANYA TAB MUTASI SAYA */}
      <Tabs value={activeTab} onValueChange={(v: any) => setActiveTab(v)}>
        {isAdminSatker && (
          <TabsList className="bg-slate-100 p-1 rounded-xl">
            <TabsTrigger value="saya" className="gap-2 text-xs font-semibold">
              <Send className="w-3.5 h-3.5" />
              <span>Pengajuan Saya / Keluar</span>
            </TabsTrigger>
            <TabsTrigger value="masuk" className="gap-2 text-xs font-semibold">
              <Inbox className="w-3.5 h-3.5" />
              <span>Permohonan Masuk Ke Satker</span>
            </TabsTrigger>
          </TabsList>
        )}

        {/* TAB 1: PENGAJUAN SAYA */}
        <TabsContent value="saya" className="space-y-4 pt-2">
          <Card className="border-slate-200 shadow-2xs overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-36">Tgl Pengajuan</TableHead>
                  <TableHead>Unit Asal &rarr; Tujuan</TableHead>
                  <TableHead className="w-36">Tgl Efektif</TableHead>
                  <TableHead className="w-28">Status</TableHead>
                  <TableHead className="w-48 text-right">Aksi &amp; SK</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isSayaLoading ? (
                  <TableRow>
                    <TableCell colSpan={5} className="py-8 text-center text-xs text-slate-400">
                      Memuat daftar pengajuan mutasi...
                    </TableCell>
                  </TableRow>
                ) : mutasiSayaData?.data && mutasiSayaData.data.length > 0 ? (
                  mutasiSayaData.data.map((m: any) => {
                    const isMenunggu = m.status === 'MENUNGGU'
                    return (
                      <TableRow key={m.id}>
                        <TableCell className="text-xs text-slate-500 tabular-nums">
                          {(() => {
                            const raw = m.diajukan_pada ?? m.tanggal_pengajuan ?? m.created_at
                            if (!raw) return '-'
                            const d = new Date(raw)
                            return Number.isNaN(d.getTime())
                              ? '-'
                              : d.toLocaleString('id-ID', {
                                  day: '2-digit',
                                  month: 'short',
                                  year: 'numeric',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })
                          })()}
                        </TableCell>
                        <TableCell className="text-xs">
                          {m.pegawai && (
                            <div className="text-[11px] font-medium text-slate-600 mb-0.5">
                              {m.pegawai.nama}
                              {m.pegawai.nip ? ` (${m.pegawai.nip})` : ''}
                            </div>
                          )}
                          <div className="font-semibold text-slate-800">
                            {m.unit_asal?.nama || `Unit #${m.unit_asal_id}`} &rarr;{' '}
                            <span className="text-[#88131B]">{m.unit_tujuan?.nama || `Unit #${m.unit_tujuan_id}`}</span>
                          </div>
                          {m.catatan && (
                            <div className="text-[11px] text-slate-500 italic mt-0.5">&ldquo;{m.catatan}&rdquo;</div>
                          )}
                        </TableCell>
                        <TableCell className="text-xs font-mono text-slate-600 tabular-nums">
                          {m.tanggal_efektif}
                        </TableCell>
                        <TableCell>
                          <StatusBadge status={m.status} />
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => downloadAuthenticatedFile(`/pengajuan-pemindahan/${m.id}/dokumen`, `SK_Mutasi_${m.id}.pdf`)}
                              className="h-7 px-2 text-xs gap-1 text-slate-600 hover:text-slate-900"
                              title="Unduh SK Mutasi"
                            >
                              <Download className="w-3 h-3" /> SK
                            </Button>

                            {isMenunggu && (
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => {
                                  if (confirm('Batalkan pengajuan mutasi ini?')) {
                                    batalkanMutation.mutate(m.id)
                                  }
                                }}
                                className="h-7 px-2 text-xs text-red-600 hover:bg-red-50 gap-1"
                              >
                                <Ban className="w-3 h-3" /> Batal
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    )
                  })
                ) : (
                  <TableRow>
                    <TableCell colSpan={5} className="text-center py-8 text-xs text-slate-400">
                      Belum ada riwayat pengajuan mutasi.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
            <PaginationBar meta={mutasiSayaData?.meta} onPageChange={setPageSaya} disabled={isSayaLoading} />
          </Card>
        </TabsContent>

        {/* TAB 2: PERMOHONAN MASUK KE SATKER (ADMIN_SATKER) */}
        {isAdminSatker && (
          <TabsContent value="masuk" className="space-y-4 pt-2">
            <Card className="border-slate-200 shadow-2xs overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-36">Tgl Pengajuan</TableHead>
                    <TableHead>Pegawai Pemohon</TableHead>
                    <TableHead>Unit Asal &rarr; Unit Tujuan</TableHead>
                    <TableHead className="w-28">Status</TableHead>
                    <TableHead className="w-56 text-right">Keputusan Mutasi</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isMasukLoading ? (
                    <TableRow>
                      <TableCell colSpan={5} className="py-8 text-center text-xs text-slate-400">
                        Memuat permohonan mutasi masuk...
                      </TableCell>
                    </TableRow>
                  ) : mutasiMasukData?.data && mutasiMasukData.data.length > 0 ? (
                    mutasiMasukData.data.map((m: any) => {
                      const isMenunggu = m.status === 'MENUNGGU'
                      return (
                        <TableRow key={m.id}>
                          <TableCell className="text-xs text-slate-500 tabular-nums">
                            {(() => {
                              const raw = m.diajukan_pada ?? m.tanggal_pengajuan ?? m.created_at
                              if (!raw) return '-'
                              const d = new Date(raw)
                              return Number.isNaN(d.getTime())
                                ? '-'
                                : d.toLocaleString('id-ID', {
                                    day: '2-digit',
                                    month: 'short',
                                    year: 'numeric',
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })
                            })()}
                          </TableCell>
                          <TableCell className="text-xs">
                            <div className="font-bold text-slate-900">{m.pegawai?.nama || 'Pegawai'}</div>
                            <div className="text-[10px] font-mono text-slate-400">NIP: {m.pegawai?.nip || '-'}</div>
                          </TableCell>
                          <TableCell className="text-xs">
                            <div>{m.unit_asal?.nama} &rarr; <span className="font-bold text-[#88131B]">{m.unit_tujuan?.nama}</span></div>
                            <div className="text-[10px] text-slate-400 font-mono">Efektif: {m.tanggal_efektif}</div>
                          </TableCell>
                          <TableCell>
                            <StatusBadge status={m.status} />
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => downloadAuthenticatedFile(`/administrasi/pengajuan-pemindahan/${m.id}/dokumen`, `SK_Mutasi_${m.id}.pdf`)}
                                className="h-7 px-2 text-xs gap-1"
                                title="Unduh Berkas SK"
                              >
                                <Download className="w-3 h-3" />
                              </Button>

                              {isMenunggu && (
                                <>
                                  <Button
                                    size="sm"
                                    onClick={() => handleOpenSetujui(m)}
                                    className="h-7 px-2.5 text-xs bg-green-600 hover:bg-green-700 text-white gap-1"
                                  >
                                    <Check className="w-3 h-3" /> Setujui
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => handleOpenTolak(m)}
                                    className="h-7 px-2.5 text-xs text-red-600 border-red-200 hover:bg-red-50 gap-1"
                                  >
                                    <X className="w-3 h-3" /> Tolak
                                  </Button>
                                </>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      )
                    })
                  ) : (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center py-8 text-xs text-slate-400">
                        Tidak ada permohonan mutasi masuk yang menunggu persetujuan.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
              <PaginationBar meta={mutasiMasukData?.meta} onPageChange={setPageMasuk} disabled={isMasukLoading} />
            </Card>
          </TabsContent>
        )}
      </Tabs>

      {/* MODAL AJUKAN MUTASI BARU */}
      <Dialog open={isAjukanOpen} onOpenChange={setIsAjukanOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl p-6">
          <DialogHeader className="space-y-1">
            <DialogTitle className="text-lg font-bold text-slate-900">
              Permohonan Mutasi Internal Satker
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Pengajuan pemindahan penugasan ke Bidang atau Subbidang lain dalam Satuan Kerja yang sama dengan melampirkan berkas SK resmi.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmitAjukan} className="space-y-3.5 pt-2">
            {isAdminSatker ? (
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">
                  User / Pegawai yang Dipindahkan <span className="text-red-600">*</span>
                </label>
                <Select
                  value={formPegawaiId}
                  onValueChange={(val) => {
                    setFormPegawaiId(val)
                    setFormUnitTujuan('')
                  }}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Pilih user / pegawai yang akan dipindahkan" />
                  </SelectTrigger>
                  <SelectContent>
                    {eligiblePegawai.map((p) => (
                      <SelectItem key={p.id} value={String(p.id)}>
                        {p.nama} ({p.nip}){p.penempatan?.unit ? ` — ${p.penempatan.unit.nama}` : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {selectedPegawai?.penempatan?.unit && (
                  <p className="text-[11px] text-slate-500">
                    Unit saat ini:{' '}
                    <span className="font-medium text-slate-700">
                      {selectedPegawai.penempatan.unit.kode} — {selectedPegawai.penempatan.unit.nama}
                    </span>
                  </p>
                )}
                {formErrors.pegawai_id && <p className="text-[11px] text-red-600">{formErrors.pegawai_id}</p>}
              </div>
            ) : (
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">Pegawai yang Dipindahkan</label>
                <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                  <div className="font-semibold text-slate-900">
                    {session?.pegawai?.nama || session?.user?.username || '-'}
                    {session?.pegawai?.nip ? ` (${session.pegawai.nip})` : ''}
                  </div>
                  {session?.pegawai?.penempatan?.unit && (
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Unit saat ini: {session.pegawai.penempatan.unit.kode} — {session.pegawai.penempatan.unit.nama}
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700">Unit Kerja Tujuan</label>
              <Select
                value={formUnitTujuan}
                onValueChange={setFormUnitTujuan}
                disabled={isAdminSatker && !formPegawaiId}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue
                    placeholder={
                      isAdminSatker && !formPegawaiId
                        ? 'Pilih pegawai terlebih dahulu'
                        : isUnitOptionsLoading
                          ? 'Memuat daftar unit tujuan...'
                          : units.length === 0
                            ? 'Tidak ada unit tujuan lain dalam Satker'
                            : 'Pilih unit tujuan'
                    }
                  />
                </SelectTrigger>
                <SelectContent>
                  {units.map((u) => (
                    <SelectItem key={u.id} value={String(u.id)}>
                      {formatUnitOptionLabel(u, true)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {formErrors.unit_tujuan_id && <p className="text-[11px] text-red-600">{formErrors.unit_tujuan_id}</p>}
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700">Tanggal Efektif Pemindahan</label>
              <Input
                type="date"
                required
                value={formTanggalEfektif}
                onChange={(e) => setFormTanggalEfektif(e.target.value)}
                className="h-9 text-xs"
              />
              {formErrors.tanggal_efektif && <p className="text-[11px] text-red-600">{formErrors.tanggal_efektif}</p>}
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700">Dokumen SK Mutasi (PDF/Gambar, Max 10MB)</label>
              <Input
                type="file"
                required
                accept=".pdf,.jpg,.jpeg,.png,.webp"
                onChange={(e) => {
                  if (e.target.files && e.target.files[0]) {
                    setFormFile(e.target.files[0])
                  }
                }}
                className="h-9 text-xs file:mr-3 file:py-1 file:px-2 file:rounded-md file:border-0 file:text-xs file:bg-slate-100 file:text-slate-700"
              />
              {formErrors.dokumen && <p className="text-[11px] text-red-600">{formErrors.dokumen}</p>}
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700">Catatan Pengajuan (Opsional)</label>
              <Input
                placeholder="Nomor surat atau keterangan alasan pemindahan"
                value={formCatatan}
                onChange={(e) => setFormCatatan(e.target.value)}
                className="h-9 text-xs"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setIsAjukanOpen(false)}>
                Batal
              </Button>
              <Button
                type="submit"
                disabled={ajukanMutation.isPending}
                size="sm"
                className="bg-[#88131B] hover:bg-[#6E0E15] text-white"
              >
                {ajukanMutation.isPending ? 'Mengajukan...' : 'Kirim Permohonan'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL SETUJUI MUTASI MASUK (ADMIN_SATKER) */}
      <Dialog open={isSetujuiOpen} onOpenChange={setIsSetujuiOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl p-6">
          <DialogHeader className="space-y-1">
            <DialogTitle className="text-lg font-bold text-slate-900">
              Setujui Penerimaan Pegawai
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Terima mutasi pegawai <strong>{targetPengajuan?.pegawai?.nama}</strong> dan tetapkan peran operasional baru.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmitSetujui} className="space-y-3.5 pt-2">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700">Peran Operasional Baru</label>
              <Select value={approveRoleCode} onValueChange={setApproveRoleCode}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {roles.filter(r => ['KASATKER', 'KABID', 'KASUB', 'STAFF'].includes(r.kode)).map((r) => (
                    <SelectItem key={r.id} value={r.kode}>
                      {r.nama || r.kode}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700">Cakupan Wilayah / Unit Penugasan</label>
              <Select value={approveUnitScopeId} onValueChange={setApproveUnitScopeId}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Pilih unit penugasan" />
                </SelectTrigger>
                <SelectContent>
                  {approveScopeUnits.map((u) => (
                    <SelectItem key={u.id} value={String(u.id)}>
                      {formatUnitOptionLabel(u, true)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700">Tanggal Efektif Mutasi *</label>
              <Input
                type="date"
                required
                value={approveTanggalEfektif}
                onChange={(e) => setApproveTanggalEfektif(e.target.value)}
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700">Catatan Penerimaan (Opsional)</label>
              <Input
                placeholder="Penugasan subbidang atau ruangan kerja"
                value={approveCatatan}
                onChange={(e) => setApproveCatatan(e.target.value)}
                className="h-9 text-xs"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setIsSetujuiOpen(false)}>
                Batal
              </Button>
              <Button
                type="submit"
                disabled={approveMutation.isPending}
                size="sm"
                className="bg-green-600 hover:bg-green-700 text-white"
              >
                {approveMutation.isPending ? 'Menyetujui...' : 'Setujui Mutasi'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL TOLAK MUTASI MASUK (ADMIN_SATKER) */}
      <Dialog open={isTolakOpen} onOpenChange={setIsTolakOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl p-6">
          <DialogHeader className="space-y-1">
            <DialogTitle className="text-lg font-bold text-slate-900">
              Tolak Permohonan Mutasi
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Wajib menyertakan alasan penolakan bagi pemohon <strong>{targetPengajuan?.pegawai?.nama}</strong>.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmitTolak} className="space-y-3.5 pt-2">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700">Alasan Penolakan</label>
              <Input
                required
                placeholder="Contoh: Formasi jabatan unit tujuan telah penuh"
                value={rejectCatatan}
                onChange={(e) => setRejectCatatan(e.target.value)}
                className="h-9 text-xs"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setIsTolakOpen(false)}>
                Batal
              </Button>
              <Button
                type="submit"
                disabled={rejectMutation.isPending || !rejectCatatan}
                size="sm"
                className="bg-red-600 hover:bg-red-700 text-white"
              >
                {rejectMutation.isPending ? 'Menolak...' : 'Tolak Mutasi'}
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
