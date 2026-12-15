import React, { useEffect, useState } from 'react'
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query'
import { LIVE_POLL_NORMAL, invalidateSimrisDomains } from '@/lib/realtime'
import { api, parseConflictError } from '@/lib/api'
import { canManageKontrolSop } from '@/lib/permissions'
import { downloadAuthenticatedFile } from '@/lib/download'
import { useAuth } from '@/context/AuthContext'
import { PaginationBar } from '@/components/shared/PaginationBar'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card } from '@/components/ui/card'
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
import { toast } from 'sonner'
import {
  FileCheck2,
  Plus,
  Edit,
  Trash2,
  Download,
  Search,
} from 'lucide-react'
import type { ApiResponse, PaginatedResponse, UnitOrganisasi } from '@/types/simris'
import { sortUnitsHierarchically, formatUnitOptionLabel } from '@/lib/unitSort'

type DeleteTarget =
  | { type: 'sop'; id: number; kode: string; label: string; versionCount: number }
  | { type: 'versi'; id: number; label: string; sopKode: string }

export const KontrolSopPage: React.FC = () => {
  const { session } = useAuth()
  const queryClient = useQueryClient()
  const role = session?.active_role
  const canManage = canManageKontrolSop(role)

  const [pageSop, setPageSop] = useState(1)
  const [searchTerm, setSearchTerm] = useState('')
  const [filterStandarKontrol, setFilterStandarKontrol] = useState('ALL')

  // Modal Tambah/Edit SOP Kontrol Keamanan (Terpadu: 1 Kontrol Keamanan = 1 SOP)
  const [isSopModalOpen, setIsSopModalOpen] = useState(false)
  const [editingSop, setEditingSop] = useState<any | null>(null)
  const [formUnitSopId, setFormUnitSopId] = useState('')
  const [formStandarId, setFormStandarId] = useState('')
  const [formJenisKontrol, setFormJenisKontrol] = useState('PREVENTIF')
  const [formKodeSop, setFormKodeSop] = useState('')
  const [formJudulSop, setFormJudulSop] = useState('')
  const [formDeskripsiSop, setFormDeskripsiSop] = useState('')

  // Modal Tambah Versi SOP
  const [isVersiModalOpen, setIsVersiModalOpen] = useState(false)
  const [targetSop, setTargetSop] = useState<any | null>(null)
  const [formNomorVersi, setFormNomorVersi] = useState('')
  const [formTglBerlaku, setFormTglBerlaku] = useState('')
  const [formDokumenId, setFormDokumenId] = useState('')

  // Modal Konfirmasi Hapus
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null)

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
    return unitsList.filter(
      (u) => u.aktif && (u.jenis === 'SUBBIDANG' || u.jenis === 'SUBBAGIAN')
    )
  }, [unitsList, canManage, session?.role_scope?.unit_id])

  useEffect(() => {
    if (!isSopModalOpen || editingSop || ownedUnits.length === 0) return
    const roleUnitId = session?.role_scope?.unit_id
    const matched = roleUnitId ? ownedUnits.find((u) => u.id === roleUnitId) : undefined
    if (!formUnitSopId || !ownedUnits.some((u) => String(u.id) === formUnitSopId)) {
      setFormUnitSopId(matched ? String(matched.id) : String(ownedUnits[0].id))
    }
  }, [isSopModalOpen, editingSop, ownedUnits, session?.role_scope?.unit_id, formUnitSopId])

  useEffect(() => {
    if (!isSopModalOpen || standarKontrolList.length === 0) return
    if (!formStandarId || !standarKontrolList.some((s: any) => String(s.id) === formStandarId)) {
      setFormStandarId(String(standarKontrolList[0].id))
    }
  }, [isSopModalOpen, standarKontrolList, formStandarId])

  // 2. Fetch SOP Kontrol Keamanan List
  const { data: sopData, isLoading: isSopLoading } = useQuery({
    queryKey: ['sop-list', pageSop, searchTerm],
    placeholderData: keepPreviousData,
    refetchInterval: LIVE_POLL_NORMAL,
    queryFn: async () => {
      const params: Record<string, any> = { page: pageSop }
      if (searchTerm.trim()) params.q = searchTerm.trim()
      const res = await api.get<PaginatedResponse<any>>('/sop', { params })
      return res.data
    },
  })

  // 3. Fetch Dokumen Unit untuk Pemilihan Versi SOP
  const { data: dokumenList = [] } = useQuery({
    queryKey: ['dokumen-for-sop'],
    enabled: isVersiModalOpen,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const res = await api.get<PaginatedResponse<any>>('/dokumen', { params: { per_page: 50 } })
      return res.data.data || []
    },
  })

  // 4. Mutations
  const saveSopMutation = useMutation({
    mutationFn: async (payload: any) => {
      if (editingSop) {
        return await api.put(`/sop/${editingSop.id}`, payload)
      }
      return await api.post('/sop', payload)
    },
    onSuccess: () => {
      toast.success('SOP Kontrol Keamanan berhasil disimpan.')
      invalidateSimrisDomains(queryClient, ['sop', 'kontrol-keamanan', 'dashboard'])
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
      toast.success('Versi SOP Kontrol Keamanan berhasil ditambahkan.')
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
      toast.success('Status versi SOP Kontrol Keamanan berhasil diperbarui.')
      invalidateSimrisDomains(queryClient, ['sop', 'kontrol-keamanan'])
    },
    onError: (err) => {
      const conflict = parseConflictError(err)
      toast.error(conflict.message)
    },
  })

  const deleteMutation = useMutation({
    mutationFn: async (target: DeleteTarget) => {
      if (target.type === 'sop') {
        return await api.delete(`/sop/${target.id}`)
      }
      return await api.delete(`/sop-versi/${target.id}`)
    },
    onSuccess: (_res, target) => {
      toast.success(
        target.type === 'sop'
          ? 'SOP Kontrol Keamanan berhasil dihapus.'
          : 'Versi SOP Kontrol Keamanan berhasil dihapus.'
      )
      invalidateSimrisDomains(queryClient, ['sop', 'kontrol-keamanan', 'dashboard'])
      setDeleteTarget(null)
    },
    onError: (err) => {
      const conflict = parseConflictError(err)
      toast.error(conflict.message)
    },
  })

  const resetSopForm = () => {
    setFormUnitSopId('')
    setFormStandarId('')
    setFormJenisKontrol('PREVENTIF')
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
    if (standarKontrolList.length > 0) {
      setFormStandarId(String(standarKontrolList[0].id))
    }
    setIsSopModalOpen(true)
  }

  const handleOpenEditSop = (sop: any) => {
    resetSopForm()
    setEditingSop(sop)
    const pairedControl = sop.kontrol || sop.versi?.[0]?.controls?.[0]
    setFormUnitSopId(sop.unit_pemilik_id ? String(sop.unit_pemilik_id) : '')
    setFormStandarId(
      pairedControl?.standar_kontrol_id
        ? String(pairedControl.standar_kontrol_id)
        : standarKontrolList[0]?.id
          ? String(standarKontrolList[0].id)
          : ''
    )
    setFormJenisKontrol(pairedControl?.jenis || 'PREVENTIF')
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
      standar_kontrol_id: formStandarId ? Number(formStandarId) : undefined,
      jenis: formJenisKontrol,
      sync_kontrol: true,
      kode: formKodeSop,
      judul: formJudulSop,
      deskripsi: formDeskripsiSop,
    })
  }

  const handleOpenAddVersi = (sop: any) => {
    setTargetSop(sop)
    const nextNum = Array.isArray(sop.versi) ? sop.versi.length + 1 : 1
    setFormNomorVersi(`v${nextNum}.0`)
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
    const pairedControl = targetSop.kontrol || targetSop.versi?.[0]?.controls?.[0]
    createVersiMutation.mutate({
      sop_id: targetSop.id,
      dokumen_id: Number(formDokumenId),
      nomor_versi: formNomorVersi,
      tanggal_berlaku: formTglBerlaku,
      status: 'DRAFT',
      sync_kontrol: true,
      standar_kontrol_id: pairedControl?.standar_kontrol_id || standarKontrolList[0]?.id,
      jenis: pairedControl?.jenis || 'PREVENTIF',
    })
  }

  const filteredSopList = React.useMemo(() => {
    const list = sopData?.data || []
    if (filterStandarKontrol === 'ALL') return list
    return list.filter((sop: any) => {
      const pairedControl = sop.kontrol || sop.versi?.[0]?.controls?.[0]
      return String(pairedControl?.standar_kontrol_id || '') === filterStandarKontrol
    })
  }, [sopData?.data, filterStandarKontrol])

  return (
    <div className="space-y-6">
      {/* HEADER SECTION */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-xl border border-slate-200/80 shadow-xs">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <FileCheck2 className="w-5 h-5 text-[#88131B]" />
            <h2 className="text-xl font-bold tracking-tight text-slate-900">
              SOP Kontrol Keamanan
            </h2>
            {!canManage && (
              <Badge className="bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-semibold rounded-full px-2.5 py-0.5">
                Mode Baca (Read-Only)
              </Badge>
            )}
          </div>
          <p className="text-xs text-slate-500">
            Daftar SOP kontrol keamanan informasi beserta dokumen versi terbitan unit kerja
          </p>
        </div>
      </div>

      {/* FILTER & AKSI TERPADU */}
      <div className="flex flex-col sm:flex-row gap-3 bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            placeholder="Cari kode atau judul SOP kontrol keamanan..."
            value={searchTerm}
            onChange={(e) => { setSearchTerm(e.target.value); setPageSop(1) }}
            className="pl-9 h-9 text-xs"
          />
        </div>

        <div className="w-56">
          <Select value={filterStandarKontrol} onValueChange={setFilterStandarKontrol}>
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
          <Button onClick={handleOpenAddSop} className="bg-[#88131B] text-white text-xs h-9 px-3 gap-1">
            <Plus className="w-3.5 h-3.5" /> Tambah SOP Kontrol Keamanan
          </Button>
        )}
      </div>

      {/* DAFTAR TERPADU SOP KONTROL KEAMANAN */}
      <div className="space-y-3">
        {isSopLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-28 w-full rounded-2xl" />
            <Skeleton className="h-28 w-full rounded-2xl" />
          </div>
        ) : filteredSopList.length > 0 ? (
          filteredSopList.map((sop: any) => {
            const pairedControl = sop.kontrol || sop.versi?.[0]?.controls?.[0]
            return (
              <Card key={sop.id} className="border-slate-200 shadow-2xs p-5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {sop.kode && (
                        <span className="font-mono text-[11px] font-bold text-[#88131B]">{sop.kode}</span>
                      )}
                      <h3 className="font-extrabold text-sm text-slate-900">{sop.judul}</h3>
                      {pairedControl?.jenis && (
                        <Badge variant="outline" className="text-[10px] font-mono">
                          {pairedControl.jenis}
                        </Badge>
                      )}
                      {pairedControl?.standar?.nama && (
                        <Badge className="bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-medium">
                          {pairedControl.standar.nama}
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-slate-500">{sop.deskripsi || 'Tanpa keterangan'}</p>
                  </div>

                  {canManage && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button size="sm" variant="outline" onClick={() => handleOpenAddVersi(sop)} className="h-7 text-xs gap-1">
                        <Plus className="w-3 h-3" /> Tambah Versi
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        title="Edit SOP Kontrol Keamanan"
                        onClick={() => handleOpenEditSop(sop)}
                        className="h-7 w-7 p-0 text-slate-500 hover:text-[#88131B]"
                      >
                        <Edit className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        title="Hapus SOP Kontrol Keamanan"
                        onClick={() =>
                          setDeleteTarget({
                            type: 'sop',
                            id: sop.id,
                            kode: sop.kode || `SOP-${sop.id}`,
                            label: sop.judul,
                            versionCount: Array.isArray(sop.versi) ? sop.versi.length : 0,
                          })
                        }
                        className="h-7 w-7 p-0 text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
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
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    title="Hapus versi SOP ini"
                                    onClick={() =>
                                      setDeleteTarget({
                                        type: 'versi',
                                        id: v.id,
                                        label: v.nomor_versi,
                                        sopKode: sop.kode || `SOP-${sop.id}`,
                                      })
                                    }
                                    className="h-6 w-6 p-0 text-slate-400 hover:text-red-600"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </Button>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400 italic">Belum ada versi terbitan untuk SOP kontrol keamanan ini.</p>
                  )}
                </div>
              </Card>
            )
          })
        ) : (
          <Card className="p-8 text-center border-dashed border-2 text-slate-400 text-xs">
            Belum ada SOP kontrol keamanan yang dibuat.
          </Card>
        )}

        <PaginationBar meta={sopData?.meta} onPageChange={setPageSop} disabled={isSopLoading} />
      </div>

      {/* MODAL TAMBAH/EDIT SOP KONTROL KEAMANAN */}
      <Dialog open={isSopModalOpen} onOpenChange={setIsSopModalOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl p-6">
          <DialogHeader className="space-y-1">
            <DialogTitle className="text-lg font-bold text-slate-900">
              {editingSop ? 'Edit' : 'Tambah'} SOP Kontrol Keamanan
            </DialogTitle>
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
              <label className="font-semibold text-slate-700">Standar Acuan</label>
              <Select value={formStandarId} onValueChange={setFormStandarId}>
                <SelectTrigger className="h-9 text-xs"><SelectValue placeholder="Pilih standar acuan" /></SelectTrigger>
                <SelectContent>
                  {standarKontrolList.map((s) => (
                    <SelectItem key={s.id} value={String(s.id)}>{s.nama}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Kode SOP Kontrol</label>
                <Input
                  required
                  placeholder="Contoh: SOP-01"
                  value={formKodeSop}
                  onChange={(e) => setFormKodeSop(e.target.value.toUpperCase())}
                  className="h-9 text-xs font-mono"
                />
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
              <label className="font-semibold text-slate-700">Judul SOP Kontrol Keamanan</label>
              <Input
                required
                placeholder="Contoh: SOP Penanganan Insiden Keamanan TI"
                value={formJudulSop}
                onChange={(e) => setFormJudulSop(e.target.value)}
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Deskripsi / Ruang Lingkup</label>
              <textarea
                rows={2}
                value={formDeskripsiSop}
                onChange={(e) => setFormDeskripsiSop(e.target.value)}
                className="w-full rounded-xl border border-slate-200 p-2 text-xs focus:outline-none focus:border-[#88131B]"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setIsSopModalOpen(false)}>Batal</Button>
              <Button type="submit" disabled={saveSopMutation.isPending} size="sm" className="bg-[#88131B] text-white">Simpan</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL TAMBAH VERSI SOP */}
      <Dialog open={isVersiModalOpen} onOpenChange={setIsVersiModalOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl p-6">
          <DialogHeader className="space-y-1">
            <DialogTitle className="text-lg font-bold text-slate-900">Tambah Versi SOP Kontrol Keamanan</DialogTitle>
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

      {/* MODAL KONFIRMASI HAPUS SOP / VERSI */}
      <Dialog open={Boolean(deleteTarget)} onOpenChange={(open) => { if (!open) setDeleteTarget(null) }}>
        <DialogContent className="sm:max-w-md rounded-2xl p-6">
          <DialogHeader className="space-y-1">
            <DialogTitle className="text-base font-bold text-slate-900">
              {deleteTarget?.type === 'sop'
                ? 'Hapus SOP Kontrol Keamanan?'
                : 'Hapus Versi SOP Kontrol Keamanan?'}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-600">
              {deleteTarget?.type === 'sop' ? (
                <>
                  Anda akan menghapus <span className="font-mono font-semibold text-slate-900">{deleteTarget.kode}</span> ({deleteTarget.label})
                  {deleteTarget.versionCount > 0
                    ? ` beserta ${deleteTarget.versionCount} versi terbitannya`
                    : ''}. Tindakan ini tidak dapat dibatalkan.
                </>
              ) : deleteTarget?.type === 'versi' ? (
                <>
                  Anda akan menghapus versi <span className="font-mono font-semibold text-slate-900">{deleteTarget.label}</span> dari{' '}
                  <span className="font-mono font-semibold text-slate-800">{deleteTarget.sopKode}</span>. Tindakan ini tidak dapat dibatalkan.
                </>
              ) : null}
            </DialogDescription>
          </DialogHeader>

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setDeleteTarget(null)}
              disabled={deleteMutation.isPending}
            >
              Batal
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={deleteMutation.isPending}
              onClick={() => { if (deleteTarget) deleteMutation.mutate(deleteTarget) }}
              className="bg-red-600 hover:bg-red-700 text-white"
            >
              {deleteMutation.isPending ? 'Menghapus...' : 'Hapus'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
