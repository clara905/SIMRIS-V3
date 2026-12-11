import React, { useEffect, useState } from 'react'
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query'
import { LIVE_POLL_NORMAL, invalidateSimrisDomains } from '@/lib/realtime'
import { api, getApiErrorMessage, parseConflictError, parseValidationErrors } from '@/lib/api'
import { canManageKontrolSop } from '@/lib/permissions'
import { downloadAuthenticatedFile } from '@/lib/download'
import { useAuth } from '@/context/AuthContext'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { PaginationBar } from '@/components/shared/PaginationBar'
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
  FileCheck2,
  FileText,
  Plus,
  Edit,
  Download,
  Link as LinkIcon,
  Search,
  CheckCircle2,
  ChevronDown,
  Layers,
} from 'lucide-react'
import type { ApiResponse, PaginatedResponse, UnitOrganisasi } from '@/types/simris'
import { sortUnitsHierarchically, formatUnitOptionLabel } from '@/lib/unitSort'

export const KontrolSopPage: React.FC = () => {
  const { session } = useAuth()
  const queryClient = useQueryClient()
  const role = session?.active_role
  const canManage = canManageKontrolSop(role)

  const [activeTab, setActiveTab] = useState<'kontrol' | 'sop'>('kontrol')

  // Tab 1: Kontrol Keamanan
  const [pageKontrol, setPageKontrol] = useState(1)
  const [kontrolSearch, setKontrolSearch] = useState('')
  const [filterStandarKontrol, setFilterStandarKontrol] = useState('ALL')

  // Tab 2: SOP
  const [pageSop, setPageSop] = useState(1)

  // Modal Kontrol State
  const [isKontrolModalOpen, setIsKontrolModalOpen] = useState(false)
  const [editingKontrol, setEditingKontrol] = useState<any | null>(null)
  const [formStandarId, setFormStandarId] = useState('')
  const [formUnitPemilikId, setFormUnitPemilikId] = useState('')
  const [formParentId, setFormParentId] = useState('NONE')
  const [formKodeKontrol, setFormKodeKontrol] = useState('')
  const [formNamaKontrol, setFormNamaKontrol] = useState('')
  const [formJenisKontrol, setFormJenisKontrol] = useState('PREVENTIF')
  const [formDeskripsiKontrol, setFormDeskripsiKontrol] = useState('')

  // Modal SOP State
  const [isSopModalOpen, setIsSopModalOpen] = useState(false)
  const [editingSop, setEditingSop] = useState<any | null>(null)
  const [formUnitSopId, setFormUnitSopId] = useState('')
  const [formKodeSop, setFormKodeSop] = useState('')
  const [formJudulSop, setFormJudulSop] = useState('')
  const [formDeskripsiSop, setFormDeskripsiSop] = useState('')

  // Modal Tambah Versi SOP
  const [isVersiModalOpen, setIsVersiModalOpen] = useState(false)
  const [targetSop, setTargetSop] = useState<any | null>(null)
  const [formNomorVersi, setFormNomorVersi] = useState('')
  const [formTglBerlaku, setFormTglBerlaku] = useState('')
  const [formDokumenId, setFormDokumenId] = useState('')

  // Modal Map Kontrol ke Versi SOP
  const [isMapModalOpen, setIsMapModalOpen] = useState(false)
  const [targetVersiSop, setTargetVersiSop] = useState<any | null>(null)
  const [selectedKontrolId, setSelectedKontrolId] = useState('')

  // 1. Fetch Masters
  const { data: standarKontrolList = [] } = useQuery({
    queryKey: ['standar-kontrol-list'],
    queryFn: async () => {
      const res = await api.get<ApiResponse<any[]>>('/standar-kontrol')
      return res.data.data
    },
  })

  const { data: rawUnitsList = [] } = useQuery({
    queryKey: ['kontrol-units-list'],
    queryFn: async () => {
      const res = await api.get<ApiResponse<UnitOrganisasi[]>>('/unit-organisasi')
      return res.data.data
    },
  })

  const unitsList = React.useMemo(() => sortUnitsHierarchically(rawUnitsList), [rawUnitsList])
  const ownedUnits = React.useMemo(() => {
    const roleUnitId = session?.role_scope?.unit_id
    if (canManage && roleUnitId) {
      const ownUnit = unitsList.filter((u) => u.aktif && u.id === roleUnitId)
      if (ownUnit.length > 0) return ownUnit
    }
    const activeSubUnits = unitsList.filter(
      (u) => u.aktif && (u.jenis === 'SUBBIDANG' || u.jenis === 'SUBBAGIAN')
    )
    return activeSubUnits
  }, [unitsList, canManage, session?.role_scope?.unit_id])

  useEffect(() => {
    if (!isKontrolModalOpen || editingKontrol || ownedUnits.length === 0) return
    const roleUnitId = session?.role_scope?.unit_id
    const matched = roleUnitId ? ownedUnits.find((u) => u.id === roleUnitId) : undefined
    if (!formUnitPemilikId || !ownedUnits.some((u) => String(u.id) === formUnitPemilikId)) {
      setFormUnitPemilikId(matched ? String(matched.id) : String(ownedUnits[0].id))
    }
  }, [isKontrolModalOpen, editingKontrol, ownedUnits, session?.role_scope?.unit_id, formUnitPemilikId])

  useEffect(() => {
    if (!isSopModalOpen || editingSop || ownedUnits.length === 0) return
    const roleUnitId = session?.role_scope?.unit_id
    const matched = roleUnitId ? ownedUnits.find((u) => u.id === roleUnitId) : undefined
    if (!formUnitSopId || !ownedUnits.some((u) => String(u.id) === formUnitSopId)) {
      setFormUnitSopId(matched ? String(matched.id) : String(ownedUnits[0].id))
    }
  }, [isSopModalOpen, editingSop, ownedUnits, session?.role_scope?.unit_id, formUnitSopId])

  // 2. Fetch Kontrol Keamanan List
  const { data: kontrolData, isLoading: isKontrolLoading } = useQuery({
    queryKey: ['kontrol-keamanan-list', pageKontrol, kontrolSearch, filterStandarKontrol],
    placeholderData: keepPreviousData,
    refetchInterval: LIVE_POLL_NORMAL,
    queryFn: async () => {
      const params: Record<string, any> = { page: pageKontrol }
      if (kontrolSearch) params.q = kontrolSearch
      if (filterStandarKontrol !== 'ALL') params.standar_kontrol_id = filterStandarKontrol
      const res = await api.get<PaginatedResponse<any>>('/kontrol-keamanan', { params })
      return res.data
    },
  })

  // 3. Fetch SOP List
  const { data: sopData, isLoading: isSopLoading } = useQuery({
    queryKey: ['sop-list', pageSop],
    placeholderData: keepPreviousData,
    refetchInterval: LIVE_POLL_NORMAL,
    queryFn: async () => {
      const res = await api.get<PaginatedResponse<any>>('/sop', { params: { page: pageSop } })
      return res.data
    },
  })

  // 4. Fetch Dokumen Unit untuk Pemilihan Versi SOP
  const { data: dokumenList = [] } = useQuery({
    queryKey: ['dokumen-for-sop'],
    enabled: isVersiModalOpen,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const res = await api.get<PaginatedResponse<any>>('/dokumen', { params: { per_page: 50 } })
      return res.data.data || []
    },
  })

  // 5. Mutations
  const saveKontrolMutation = useMutation({
    mutationFn: async (payload: any) => {
      if (editingKontrol) {
        return await api.put(`/kontrol-keamanan/${editingKontrol.id}`, payload)
      }
      return await api.post('/kontrol-keamanan', payload)
    },
    onSuccess: () => {
      toast.success('Kontrol keamanan berhasil disimpan.')
      invalidateSimrisDomains(queryClient, ['kontrol-keamanan', 'dashboard'])
      setIsKontrolModalOpen(false)
      resetKontrolForm()
    },
    onError: (err) => {
      const conflict = parseConflictError(err)
      toast.error(conflict.message)
    },
  })

  const saveSopMutation = useMutation({
    mutationFn: async (payload: any) => {
      if (editingSop) {
        return await api.put(`/sop/${editingSop.id}`, payload)
      }
      return await api.post('/sop', payload)
    },
    onSuccess: () => {
      toast.success('Header SOP berhasil disimpan.')
      invalidateSimrisDomains(queryClient, ['sop', 'dashboard'])
      setIsSopModalOpen(false)
      resetSopForm()
    },
    onError: (err) => {
      const conflict = parseConflictError(err)
      toast.error(conflict.message)
    },
  })

  const createVersiMutation = useMutation({
    mutationFn: async (payload: any) => {
      return await api.post('/sop-versi', payload)
    },
    onSuccess: () => {
      toast.success('Versi SOP baru berhasil ditambahkan.')
      invalidateSimrisDomains(queryClient, ['sop', 'kontrol-keamanan'])
      setIsVersiModalOpen(false)
    },
    onError: (err) => {
      const conflict = parseConflictError(err)
      toast.error(conflict.message)
    },
  })

  const changeStatusVersiMutation = useMutation({
    mutationFn: async ({ versiId, status }: { versiId: number; status: string }) => {
      return await api.patch(`/sop-versi/${versiId}/status`, { status })
    },
    onSuccess: () => {
      toast.success('Status versi SOP berhasil diperbarui.')
      invalidateSimrisDomains(queryClient, ['sop', 'kontrol-keamanan'])
    },
    onError: (err) => {
      const conflict = parseConflictError(err)
      toast.error(conflict.message)
    },
  })

  const mapKontrolMutation = useMutation({
    mutationFn: async ({ versiId, kontrolId }: { versiId: number; kontrolId: number }) => {
      return await api.post(`/sop-versi/${versiId}/kontrol`, { kontrol_id: kontrolId })
    },
    onSuccess: () => {
      toast.success('Kontrol keamanan berhasil ditautkan ke versi SOP.')
      invalidateSimrisDomains(queryClient, ['sop', 'kontrol-keamanan'])
      setIsMapModalOpen(false)
    },
    onError: (err) => {
      const conflict = parseConflictError(err)
      toast.error(conflict.message)
    },
  })

  const resetKontrolForm = () => {
    setFormStandarId('')
    setFormUnitPemilikId('')
    setFormParentId('NONE')
    setFormKodeKontrol('')
    setFormNamaKontrol('')
    setFormJenisKontrol('PREVENTIF')
    setFormDeskripsiKontrol('')
    setEditingKontrol(null)
  }

  const handleOpenAddKontrol = () => {
    resetKontrolForm()
    if (standarKontrolList.length > 0) setFormStandarId(String(standarKontrolList[0].id))
    const roleUnitId = session?.role_scope?.unit_id
    const matched = roleUnitId ? ownedUnits.find((u) => u.id === roleUnitId) : undefined
    if (matched) {
      setFormUnitPemilikId(String(matched.id))
    } else if (ownedUnits.length > 0) {
      setFormUnitPemilikId(String(ownedUnits[0].id))
    }
    setIsKontrolModalOpen(true)
  }

  const handleOpenEditKontrol = (k: any) => {
    resetKontrolForm()
    setEditingKontrol(k)
    setFormStandarId(String(k.standar_kontrol_id))
    setFormUnitPemilikId(String(k.unit_pemilik_id))
    setFormParentId(k.parent_id ? String(k.parent_id) : 'NONE')
    setFormKodeKontrol(k.kode)
    setFormNamaKontrol(k.nama)
    setFormJenisKontrol(k.jenis || 'PREVENTIF')
    setFormDeskripsiKontrol(k.deskripsi || '')
    setIsKontrolModalOpen(true)
  }

  const handleSubmitKontrol = (e: React.FormEvent) => {
    e.preventDefault()
    saveKontrolMutation.mutate({
      standar_kontrol_id: Number(formStandarId),
      unit_pemilik_id: Number(formUnitPemilikId),
      parent_id: formParentId !== 'NONE' ? Number(formParentId) : null,
      kode: formKodeKontrol,
      nama: formNamaKontrol,
      jenis: formJenisKontrol,
      deskripsi: formDeskripsiKontrol,
      aktif: true,
    })
  }

  const resetSopForm = () => {
    setFormUnitSopId('')
    setFormKodeSop('')
    setFormJudulSop('')
    setFormDeskripsiSop('')
    setEditingSop(null)
  }

  const handleOpenAddSop = () => {
    resetSopForm()
    const roleUnitId = session?.role_scope?.unit_id
    const matched = roleUnitId ? ownedUnits.find((u) => u.id === roleUnitId) : undefined
    if (matched) {
      setFormUnitSopId(String(matched.id))
    } else if (ownedUnits.length > 0) {
      setFormUnitSopId(String(ownedUnits[0].id))
    }
    setIsSopModalOpen(true)
  }

  const handleOpenEditSop = (sop: any) => {
    resetSopForm()
    setEditingSop(sop)
    setFormUnitSopId(sop.unit_pemilik_id ? String(sop.unit_pemilik_id) : '')
    setFormKodeSop(sop.kode || '')
    setFormJudulSop(sop.judul || '')
    setFormDeskripsiSop(sop.deskripsi || '')
    setIsSopModalOpen(true)
  }

  const handleSubmitSop = (e: React.FormEvent) => {
    e.preventDefault()
    const unitId = formUnitSopId
      ? Number(formUnitSopId)
      : session?.role_scope?.unit_id || ownedUnits[0]?.id

    saveSopMutation.mutate({
      unit_pemilik_id: unitId,
      kode: formKodeSop,
      judul: formJudulSop,
      deskripsi: formDeskripsiSop,
    })
  }

  const handleOpenAddVersi = (sop: any) => {
    setTargetSop(sop)
    setFormNomorVersi('v1.0')
    setFormTglBerlaku(new Date().toISOString().split('T')[0])
    setFormDokumenId('')
    setIsVersiModalOpen(true)
  }

  const handleSubmitVersi = (e: React.FormEvent) => {
    e.preventDefault()
    if (!targetSop || !formDokumenId) {
      toast.error('Dokumen lampiran SOP wajib dipilih.')
      return
    }
    createVersiMutation.mutate({
      sop_id: targetSop.id,
      dokumen_id: Number(formDokumenId),
      nomor_versi: formNomorVersi,
      tanggal_berlaku: formTglBerlaku,
      status: 'DRAFT',
    })
  }

  const handleOpenMap = (versi: any) => {
    setTargetVersiSop(versi)
    if (kontrolData?.data && kontrolData.data.length > 0) {
      setSelectedKontrolId(String(kontrolData.data[0].id))
    }
    setIsMapModalOpen(true)
  }

  const handleSubmitMap = (e: React.FormEvent) => {
    e.preventDefault()
    if (!targetVersiSop || !selectedKontrolId) return
    mapKontrolMutation.mutate({
      versiId: targetVersiSop.id,
      kontrolId: Number(selectedKontrolId),
    })
  }

  return (
    <div className="space-y-6">
      {/* HEADER SECTION */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-xl border border-slate-200/80 shadow-xs">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <FileCheck2 className="w-5 h-5 text-[#88131B]" />
            <h2 className="text-xl font-bold tracking-tight text-slate-900">
              Kontrol Keamanan &amp; SOP Unit
            </h2>
            {!canManage && (
              <Badge className="bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-semibold rounded-full px-2.5 py-0.5">
                Mode Baca (Read-Only)
              </Badge>
            )}
          </div>
          <p className="text-xs text-slate-500">
            Daftar klausul kontrol pengamanan informasi dan dokumen versi SOP unit kerja (kelola khusus KASUB pada Subbidang miliknya, baca oleh Kabid/Kasatker/Staff)
          </p>
        </div>
      </div>

      {/* 2 TABS UTAMA */}
      <Tabs value={activeTab} onValueChange={(v: any) => setActiveTab(v)}>
        <TabsList className="bg-slate-100 p-1 rounded-xl">
          <TabsTrigger value="kontrol" className="text-xs font-semibold gap-1.5">
            <FileCheck2 className="w-3.5 h-3.5" />
            <span>Kontrol Keamanan</span>
          </TabsTrigger>
          <TabsTrigger value="sop" className="text-xs font-semibold gap-1.5">
            <FileText className="w-3.5 h-3.5" />
            <span>SOP &amp; Versi Dokumen</span>
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: KONTROL KEAMANAN */}
        <TabsContent value="kontrol" className="space-y-4 pt-2">
          <div className="flex flex-col sm:flex-row gap-3 bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                placeholder="Cari kode atau nama kontrol keamanan..."
                value={kontrolSearch}
                onChange={(e) => { setKontrolSearch(e.target.value); setPageKontrol(1) }}
                className="pl-9 h-9 text-xs"
              />
            </div>

            <div className="w-56">
              <Select value={filterStandarKontrol} onValueChange={(v) => { setFilterStandarKontrol(v); setPageKontrol(1) }}>
                <SelectTrigger className="h-9 text-xs"><SelectValue placeholder="Standar Kontrol" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Semua Standar Acuan</SelectItem>
                  {standarKontrolList.map((s) => (
                    <SelectItem key={s.id} value={String(s.id)}>{s.nama}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {canManage && (
              <Button onClick={handleOpenAddKontrol} className="bg-[#88131B] text-white text-xs h-9 px-3 gap-1">
                <Plus className="w-3.5 h-3.5" /> Tambah Kontrol
              </Button>
            )}
          </div>

          <Card className="border-slate-200 shadow-2xs overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-32">Kode</TableHead>
                  <TableHead>Nama Kontrol Keamanan</TableHead>
                  <TableHead className="w-32">Jenis</TableHead>
                  <TableHead className="w-44">Standar Acuan</TableHead>
                  <TableHead className="w-24">Status</TableHead>
                  {canManage && <TableHead className="w-24 text-right">Aksi</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {isKontrolLoading ? (
                  <TableRow>
                    <TableCell colSpan={canManage ? 6 : 5} className="py-8 text-center text-xs text-slate-400">Memuat kontrol...</TableCell>
                  </TableRow>
                ) : kontrolData?.data && kontrolData.data.length > 0 ? (
                  kontrolData.data.map((k: any) => (
                    <TableRow key={k.id}>
                      <TableCell className="font-mono text-xs font-bold text-slate-800">{k.kode}</TableCell>
                      <TableCell className="text-xs">
                        <div className="font-semibold text-slate-900">{k.nama}</div>
                        <div className="text-[11px] text-slate-400 line-clamp-1">{k.deskripsi}</div>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="text-[10px] font-mono">{k.jenis || 'PREVENTIF'}</Badge>
                      </TableCell>
                      <TableCell className="text-xs text-slate-600">{k.standar?.nama || k.standar_kontrol?.nama || '-'}</TableCell>
                      <TableCell>
                        <StatusBadge status={k.aktif !== false ? 'AKTIF' : 'NONAKTIF'} />
                      </TableCell>
                      {canManage && (
                        <TableCell className="text-right">
                          <Button size="sm" variant="ghost" onClick={() => handleOpenEditKontrol(k)} className="h-7 w-7 p-0 text-slate-500 hover:text-[#88131B]">
                            <Edit className="w-3.5 h-3.5" />
                          </Button>
                        </TableCell>
                      )}
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell colSpan={canManage ? 6 : 5} className="py-8 text-center text-xs text-slate-400">Tidak ada kontrol keamanan yang sesuai.</TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
            <PaginationBar meta={kontrolData?.meta} onPageChange={setPageKontrol} disabled={isKontrolLoading} />
          </Card>
        </TabsContent>

        {/* TAB 2: SOP & VERSI */}
        <TabsContent value="sop" className="space-y-4 pt-2">
          <div className="flex justify-between items-center bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
            <p className="text-xs text-slate-500">Standar Operasional Prosedur tingkat Bidang dan siklus penerbitan versi dokumen.</p>
            {canManage && (
              <Button onClick={handleOpenAddSop} className="bg-[#88131B] text-white text-xs h-9 px-3 gap-1">
                <Plus className="w-3.5 h-3.5" /> Tambah SOP
              </Button>
            )}
          </div>

          <div className="space-y-3">
            {isSopLoading ? (
              <div className="space-y-3">
                <Skeleton className="h-28 w-full rounded-2xl" />
                <Skeleton className="h-28 w-full rounded-2xl" />
              </div>
            ) : sopData?.data && sopData.data.length > 0 ? (
              sopData.data.map((sop: any) => (
                <Card key={sop.id} className="border-slate-200 shadow-2xs p-5 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
                    <div>
                      <div className="flex items-center gap-2">
                        {sop.kode && <span className="font-mono text-[11px] font-bold text-[#88131B]">{sop.kode}</span>}
                        <h3 className="font-extrabold text-sm text-slate-900">{sop.judul}</h3>
                      </div>
                      <p className="text-xs text-slate-500">{sop.deskripsi || 'Tanpa keterangan'}</p>
                    </div>

                    {canManage && (
                      <div className="flex items-center gap-2">
                        <Button size="sm" variant="outline" onClick={() => handleOpenAddVersi(sop)} className="h-7 text-xs gap-1">
                          <Plus className="w-3 h-3" /> Tambah Versi
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => handleOpenEditSop(sop)} className="h-7 w-7 p-0 text-slate-500">
                          <Edit className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    )}
                  </div>

                  {/* Riwayat Versi SOP */}
                  <div className="space-y-2">
                    <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Versi Terbitan:</span>
                    {sop.versi && sop.versi.length > 0 ? (
                      <div className="space-y-1.5">
                        {sop.versi.map((v: any) => (
                          <div key={v.id} className="space-y-1.5 p-2.5 rounded-lg bg-slate-50 border text-xs">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <Badge variant="accent" className="font-mono text-[10px]">{v.nomor_versi}</Badge>
                                <span className="text-slate-600">Berlaku: {v.tanggal_berlaku}</span>
                                <Badge variant={v.status === 'AKTIF' ? 'success' : 'outline'} className="text-[10px]">{v.status}</Badge>
                              </div>

                              <div className="flex items-center gap-1.5">
                                {v.dokumen_id && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => downloadAuthenticatedFile(`/dokumen/${v.dokumen_id}/download`, `SOP_${sop.judul}_${v.nomor_versi}.pdf`)}
                                    className="h-6 px-2 text-[10px] gap-1"
                                  >
                                    <Download className="w-2.5 h-2.5" /> SK/Lampiran
                                  </Button>
                                )}

                                {canManage && (
                                  <>
                                    {v.status !== 'DIARSIPKAN' && (
                                      <Button size="sm" variant="ghost" onClick={() => handleOpenMap(v)} className="h-6 px-2 text-[10px] gap-1 text-[#88131B]">
                                        <LinkIcon className="w-2.5 h-2.5" /> Taut Kontrol
                                      </Button>
                                    )}

                                    {v.status === 'DRAFT' && (
                                      <Button size="sm" variant="ghost" onClick={() => changeStatusVersiMutation.mutate({ versiId: v.id, status: 'AKTIF' })} className="h-6 px-1.5 text-[10px] text-green-700">
                                        Aktifkan
                                      </Button>
                                    )}
                                    {v.status === 'AKTIF' && (
                                      <Button size="sm" variant="ghost" onClick={() => changeStatusVersiMutation.mutate({ versiId: v.id, status: 'DIARSIPKAN' })} className="h-6 px-1.5 text-[10px] text-slate-500">
                                        Arsipkan
                                      </Button>
                                    )}
                                  </>
                                )}
                              </div>
                            </div>

                            {Array.isArray(v.controls) && v.controls.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-slate-200/70">
                                <span className="text-[10px] font-semibold text-slate-500 mr-1">Kontrol Tertaut:</span>
                                {v.controls.map((ctrl: any) => (
                                  <Badge key={ctrl.id} variant="outline" className="text-[10px] font-mono bg-white text-slate-700">
                                    {ctrl.kode} — {ctrl.nama}
                                  </Badge>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-400 italic">Belum ada versi terbitan untuk SOP ini.</p>
                    )}
                  </div>
                </Card>
              ))
            ) : (
              <Card className="p-8 text-center border-dashed border-2 text-slate-400 text-xs">
                Belum ada dokumen SOP yang dibuat.
              </Card>
            )}
          </div>
        </TabsContent>
      </Tabs>

      {/* MODAL TAMBAH/EDIT KONTROL KEAMANAN */}
      <Dialog open={isKontrolModalOpen} onOpenChange={setIsKontrolModalOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl p-6">
          <DialogHeader className="space-y-1">
            <DialogTitle className="text-lg font-bold text-slate-900">
              {editingKontrol ? 'Edit' : 'Tambah'} Kontrol Keamanan
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleSubmitKontrol} className="space-y-3 pt-2 text-xs">
            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Unit Pemilik (Subbidang)</label>
              <Select
                value={formUnitPemilikId}
                onValueChange={setFormUnitPemilikId}
                disabled={Boolean(editingKontrol)}
              >
                <SelectTrigger className="h-9 text-xs"><SelectValue placeholder="Pilih unit Subbidang" /></SelectTrigger>
                <SelectContent>
                  {ownedUnits.map((u) => (
                    <SelectItem key={u.id} value={String(u.id)}>{formatUnitOptionLabel(u, true)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Standar Acuan</label>
              <Select value={formStandarId} onValueChange={setFormStandarId}>
                <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {standarKontrolList.map((s) => (
                    <SelectItem key={s.id} value={String(s.id)}>{s.nama}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Kode Kontrol</label>
                <Input required placeholder="Contoh: KTR-01" value={formKodeKontrol} onChange={(e) => setFormKodeKontrol(e.target.value.toUpperCase())} className="h-9 text-xs font-mono" />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Jenis</label>
                <Select value={formJenisKontrol} onValueChange={setFormJenisKontrol}>
                  <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="PREVENTIF">PREVENTIF</SelectItem>
                    <SelectItem value="DETEKTIF">DETEKTIF</SelectItem>
                    <SelectItem value="KOREKTIF">KOREKTIF</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Nama Kontrol</label>
              <Input required value={formNamaKontrol} onChange={(e) => setFormNamaKontrol(e.target.value)} className="h-9 text-xs" />
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Deskripsi Uraian</label>
              <textarea rows={2} value={formDeskripsiKontrol} onChange={(e) => setFormDeskripsiKontrol(e.target.value)} className="w-full rounded-xl border border-slate-200 p-2 text-xs focus:outline-none focus:border-[#88131B]" />
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setIsKontrolModalOpen(false)}>Batal</Button>
              <Button type="submit" disabled={saveKontrolMutation.isPending} size="sm" className="bg-[#88131B] text-white">Simpan</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL TAMBAH/EDIT SOP HEADER */}
      <Dialog open={isSopModalOpen} onOpenChange={setIsSopModalOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl p-6">
          <DialogHeader className="space-y-1">
            <DialogTitle className="text-lg font-bold text-slate-900">{editingSop ? 'Edit' : 'Tambah'} SOP</DialogTitle>
          </DialogHeader>

          <form onSubmit={handleSubmitSop} className="space-y-3 pt-2 text-xs">
            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Unit Pemilik (Subbidang)</label>
              <Select
                value={formUnitSopId}
                onValueChange={setFormUnitSopId}
                disabled={Boolean(editingSop)}
              >
                <SelectTrigger className="h-9 text-xs"><SelectValue placeholder="Pilih unit Subbidang" /></SelectTrigger>
                <SelectContent>
                  {ownedUnits.map((u) => (
                    <SelectItem key={u.id} value={String(u.id)}>{formatUnitOptionLabel(u, true)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Kode SOP</label>
              <Input
                required
                placeholder="Contoh: SOP-SUB-01"
                value={formKodeSop}
                onChange={(e) => setFormKodeSop(e.target.value.toUpperCase())}
                className="h-9 text-xs font-mono"
              />
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Judul SOP</label>
              <Input required placeholder="Contoh: SOP Penanganan Insiden Keamanan TI" value={formJudulSop} onChange={(e) => setFormJudulSop(e.target.value)} className="h-9 text-xs" />
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Deskripsi / Ruang Lingkup</label>
              <textarea rows={2} value={formDeskripsiSop} onChange={(e) => setFormDeskripsiSop(e.target.value)} className="w-full rounded-xl border border-slate-200 p-2 text-xs focus:outline-none focus:border-[#88131B]" />
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setIsSopModalOpen(false)}>Batal</Button>
              <Button type="submit" disabled={saveSopMutation.isPending} size="sm" className="bg-[#88131B] text-white">Simpan SOP</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL TAMBAH VERSI SOP */}
      <Dialog open={isVersiModalOpen} onOpenChange={setIsVersiModalOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl p-6">
          <DialogHeader className="space-y-1">
            <DialogTitle className="text-lg font-bold text-slate-900">Tambah Versi SOP</DialogTitle>
          </DialogHeader>

          <form onSubmit={handleSubmitVersi} className="space-y-3 pt-2 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Nomor Versi</label>
                <Input required placeholder="v1.0" value={formNomorVersi} onChange={(e) => setFormNomorVersi(e.target.value)} className="h-9 text-xs font-mono" />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Tanggal Berlaku</label>
                <Input type="date" required value={formTglBerlaku} onChange={(e) => setFormTglBerlaku(e.target.value)} className="h-9 text-xs" />
              </div>
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Pilih Dokumen Privat Terunggah</label>
              <Select value={formDokumenId} onValueChange={setFormDokumenId}>
                <SelectTrigger className="h-9 text-xs"><SelectValue placeholder="Pilih dokumen lampiran" /></SelectTrigger>
                <SelectContent>
                  {dokumenList
                    .filter((d: any) => !targetSop?.unit_pemilik_id || d.unit_pemilik_id === targetSop.unit_pemilik_id)
                    .map((d: any) => (
                      <SelectItem key={d.id} value={String(d.id)}>{d.judul} ({d.kode})</SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setIsVersiModalOpen(false)}>Batal</Button>
              <Button type="submit" disabled={createVersiMutation.isPending || !formDokumenId} size="sm" className="bg-[#88131B] text-white">Buat Versi</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL TAUTKAN KONTROL KE VERSI SOP */}
      <Dialog open={isMapModalOpen} onOpenChange={setIsMapModalOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl p-6">
          <DialogHeader className="space-y-1">
            <DialogTitle className="text-lg font-bold text-slate-900">Tautkan Kontrol ke SOP</DialogTitle>
          </DialogHeader>

          <form onSubmit={handleSubmitMap} className="space-y-3 pt-2 text-xs">
            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Pilih Kontrol Keamanan</label>
              <Select value={selectedKontrolId} onValueChange={setSelectedKontrolId}>
                <SelectTrigger className="h-9 text-xs"><SelectValue placeholder="Pilih kontrol" /></SelectTrigger>
                <SelectContent>
                  {kontrolData?.data?.map((k: any) => (
                    <SelectItem key={k.id} value={String(k.id)}>{k.kode} &bull; {k.nama}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setIsMapModalOpen(false)}>Batal</Button>
              <Button type="submit" disabled={mapKontrolMutation.isPending || !selectedKontrolId} size="sm" className="bg-[#88131B] text-white">Tautkan</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
