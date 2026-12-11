import React, { useState } from 'react'
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query'
import { LIVE_POLL_NORMAL, invalidateSimrisDomains } from '@/lib/realtime'
import { api, parseConflictError, parseValidationErrors } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import { StatusBadge } from '@/components/shared/StatusBadge'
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
  Building2,
  Plus,
  GitFork,
  List,
  Edit2,
  PowerOff,
  Power,
  ChevronRight,
  FolderTree,
  AlertCircle,
  Search,
  CornerDownRight,
} from 'lucide-react'
import type { ApiResponse, UnitOrganisasi, UnitOrganisasiJenis } from '@/types/simris'
import { sortUnitsHierarchically, HierarchicalUnit } from '@/lib/unitSort'
import { canManageUnitOrganisasi, canManageSatker } from '@/lib/permissions'

const UNIT_JENIS_LIST: UnitOrganisasiJenis[] = [
  'SATKER',
  'BIDANG',
  'BAGIAN',
  'SUBBIDANG',
  'SUBBAGIAN',
]

export const UnitOrganisasiPage: React.FC = () => {
  const { session } = useAuth()
  const queryClient = useQueryClient()
  const role = session?.active_role
  const isSuperAdmin = canManageSatker(role)
  const canManage = canManageUnitOrganisasi(role)
  const isAdminSatker = role === 'ADMIN_SATKER'
  const satkerScopeId = session?.role_scope?.unit_id

  const [viewMode, setViewMode] = useState<'tree' | 'table'>('tree')
  const [searchQuery, setSearchQuery] = useState('')
  const [filterJenis, setFilterJenis] = useState<string>('ALL')

  // Modal State
  const [isCreateOpen, setIsCreateOpen] = useState(false)
  const [isEditOpen, setIsEditOpen] = useState(false)
  const [editingUnit, setEditingUnit] = useState<UnitOrganisasi | null>(null)
  const [isStatusDialogOpen, setIsStatusDialogOpen] = useState(false)
  const [targetStatusUnit, setTargetStatusUnit] = useState<UnitOrganisasi | null>(null)

  // Form State
  const [formKode, setFormKode] = useState('')
  const [formNama, setFormNama] = useState('')
  const [formJenis, setFormJenis] = useState<UnitOrganisasiJenis>('SATKER')
  const [formParentId, setFormParentId] = useState<string>('NONE')
  const [formErrors, setFormErrors] = useState<Record<string, string>>({})

  // 1. Fetch Units (sertakan unit nonaktif khusus SUPER_ADMIN agar dapat diaktifkan kembali)
  const { data: units = [], isLoading } = useQuery({
    queryKey: ['unit-organisasi-list', isSuperAdmin],
    placeholderData: keepPreviousData,
    refetchInterval: LIVE_POLL_NORMAL,
    queryFn: async () => {
      const res = await api.get<ApiResponse<UnitOrganisasi[]>>('/unit-organisasi', {
        params: isSuperAdmin ? { include_inactive: 1 } : undefined,
      })
      return res.data.data
    },
  })

  // 2. Fetch All Units (termasuk nonaktif untuk SUPER_ADMIN jika ada query param)
  const selectableJenis = React.useMemo(() => {
    return UNIT_JENIS_LIST.filter((j) => (isSuperAdmin ? true : j !== 'SATKER'))
  }, [isSuperAdmin])

  const sortedAllUnits = sortUnitsHierarchically(units)
  const availableParents = sortedAllUnits.filter((u) => {
    if (editingUnit && u.id === editingUnit.id) return false
    // Untuk ADMIN_SATKER, hanya boleh memilih unit dalam lingkup Satkernya
    if (isAdminSatker && satkerScopeId) {
      const isInSatker = u.id === satkerScopeId || u.parent_id === satkerScopeId
      if (!isInSatker) return false
    }
    if (formJenis === 'BIDANG' || formJenis === 'BAGIAN') {
      return u.jenis === 'SATKER'
    }
    if (formJenis === 'SUBBIDANG' || formJenis === 'SUBBAGIAN') {
      return u.jenis === 'BIDANG' || u.jenis === 'BAGIAN'
    }
    return false
  })

  // 3. Mutations
  const createMutation = useMutation({
    mutationFn: async (payload: any) => {
      return await api.post('/unit-organisasi', payload)
    },
    onSuccess: () => {
      toast.success('Unit organisasi baru berhasil ditambahkan.')
      invalidateSimrisDomains(queryClient, ['unit-organisasi', 'dashboard'])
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
      return await api.put(`/unit-organisasi/${id}`, payload)
    },
    onSuccess: () => {
      toast.success('Perubahan unit organisasi berhasil disimpan.')
      invalidateSimrisDomains(queryClient, ['unit-organisasi', 'dashboard'])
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

  const toggleStatusMutation = useMutation({
    mutationFn: async ({ id, activate }: { id: number; activate: boolean }) => {
      const endpoint = activate
        ? `/unit-organisasi/${id}/aktifkan-kembali`
        : `/unit-organisasi/${id}/nonaktifkan`
      return await api.patch(endpoint)
    },
    onSuccess: (_, variables) => {
      toast.success(
        variables.activate
          ? 'Unit organisasi berhasil diaktifkan kembali.'
          : 'Unit organisasi berhasil dinonaktifkan.'
      )
      invalidateSimrisDomains(queryClient, ['unit-organisasi', 'dashboard'])
      setIsStatusDialogOpen(false)
      setTargetStatusUnit(null)
    },
    onError: (err) => {
      const conflict = parseConflictError(err)
      toast.error(conflict.message)
    },
  })

  const resetForm = (initialJenis?: UnitOrganisasiJenis) => {
    setFormKode('')
    setFormNama('')
    const defaultJenis = initialJenis || (isAdminSatker ? 'BIDANG' : 'SATKER')
    setFormJenis(defaultJenis)
    if (isAdminSatker && satkerScopeId && defaultJenis === 'BIDANG') {
      setFormParentId(String(satkerScopeId))
    } else {
      setFormParentId('NONE')
    }
    setFormErrors({})
    setEditingUnit(null)
  }

  const handleOpenCreate = () => {
    resetForm(isAdminSatker ? 'BIDANG' : 'SATKER')
    setIsCreateOpen(true)
  }

  const handleOpenEdit = (unit: UnitOrganisasi) => {
    setEditingUnit(unit)
    setFormKode(unit.kode)
    setFormNama(unit.nama)
    setFormJenis(unit.jenis)
    setFormParentId(unit.parent_id ? String(unit.parent_id) : 'NONE')
    setFormErrors({})
    setIsEditOpen(true)
  }

  const handleSubmitCreate = (e: React.FormEvent) => {
    e.preventDefault()
    setFormErrors({})
    const payload: any = {
      kode: formKode,
      nama: formNama,
      jenis: formJenis,
      parent_id: formParentId !== 'NONE' ? Number(formParentId) : null,
    }
    createMutation.mutate(payload)
  }

  const handleSubmitEdit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingUnit) return
    setFormErrors({})
    const payload: any = {
      kode: formKode,
      nama: formNama,
      jenis: formJenis,
      parent_id: formParentId !== 'NONE' ? Number(formParentId) : null,
    }
    updateMutation.mutate({ id: editingUnit.id, payload })
  }

  // Filtered List for Table with Hierarchical Sorting
  const filteredUnits = React.useMemo(() => {
    // Jika tidak sedang difilter jenis khusus, susun secara hierarkis (DFS: SATKER -> BIDANG -> SUBBIDANG)
    if (filterJenis === 'ALL' && !searchQuery) {
      return sortUnitsHierarchically(units)
    }

    // Jika sedang dicari atau difilter jenis tertentu, filter data dulu lalu urutkan hierarkis
    const matches = units.filter((u) => {
      const matchQ =
        u.nama.toLowerCase().includes(searchQuery.toLowerCase()) ||
        u.kode.toLowerCase().includes(searchQuery.toLowerCase())
      const matchJenis = filterJenis === 'ALL' || u.jenis === filterJenis
      return matchQ && matchJenis
    })

    return sortUnitsHierarchically(matches)
  }, [units, searchQuery, filterJenis])

  // Build Tree Representation (dengan urutan SATKER dan anak yang terurut)
  const treeRoots = React.useMemo(() => {
    const sorted = sortUnitsHierarchically(units)
    // Ambil level root (depth === 0)
    return sorted.filter((u) => u.depth === 0)
  }, [units])

  const getSortedChildren = React.useMemo(() => {
    const sorted = sortUnitsHierarchically(units)
    return (parentId: number) => sorted.filter((u) => u.parent_id === parentId)
  }, [units])

  return (
    <div className="space-y-6">
      {/* HEADER SECTION */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Building2 className="w-5 h-5 text-[#88131B]" />
            <h2 className="text-xl font-bold tracking-tight text-slate-900">
              Tata Kelola Unit Organisasi
            </h2>
          </div>
          <p className="text-xs text-slate-500">
            Pohon struktur hierarki dan kewenangan unit kerja di lingkungan Pusdatin Kemhan RI
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Toggle View Mode */}
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
            <button
              type="button"
              onClick={() => setViewMode('tree')}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition ${
                viewMode === 'tree'
                  ? 'bg-white text-[#88131B] shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <GitFork className="w-3.5 h-3.5" />
              <span>Hierarki</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition ${
                viewMode === 'table'
                  ? 'bg-white text-[#88131B] shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>Tabel</span>
            </button>
          </div>

          {/* Tombol Tambah untuk SUPER_ADMIN & ADMIN_SATKER */}
          {canManage && (
            <Button
              onClick={handleOpenCreate}
              className="bg-[#88131B] hover:bg-[#6E0E15] text-white h-9 px-3.5 text-xs font-semibold gap-1.5 shadow-xs"
            >
              <Plus className="w-4 h-4" />
              <span>Tambah Unit</span>
            </Button>
          )}
        </div>
      </div>

      {/* FILTER BAR UNTUK MODE TABEL */}
      {viewMode === 'table' && (
        <div className="flex flex-col sm:flex-row gap-3 bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              placeholder="Cari kode atau nama unit organisasi..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 h-9 text-xs"
            />
          </div>
          <div className="w-48">
            <Select value={filterJenis} onValueChange={setFilterJenis}>
              <SelectTrigger className="h-9 text-xs">
                <SelectValue placeholder="Semua Tingkat" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">Semua Tingkatan</SelectItem>
                {UNIT_JENIS_LIST.map((j) => (
                  <SelectItem key={j} value={j}>
                    {j}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      )}

      {/* CONTENT: TREE ATAU TABEL */}
      {isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-20 w-full rounded-2xl" />
          <Skeleton className="h-32 w-full rounded-2xl" />
          <Skeleton className="h-32 w-full rounded-2xl" />
        </div>
      ) : viewMode === 'tree' ? (
        /* VIEW 1: TREE VISUAL HIERARKIS */
        <div className="space-y-4">
          {treeRoots.length === 0 ? (
            <Card className="p-8 text-center border-dashed border-2 text-slate-400 text-xs">
              Belum ada data unit organisasi.
            </Card>
          ) : (
            treeRoots.map((satker) => {
              const bidangList = getSortedChildren(satker.id)
              return (
                <Card key={satker.id} className="border-slate-200 shadow-2xs overflow-hidden">
                  <div className="p-4 bg-slate-50/70 border-b border-slate-200/80 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="p-2 rounded-xl bg-[#88131B]/10 text-[#88131B]">
                        <Building2 className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-slate-900 text-sm">{satker.nama}</span>
                          <span className="font-mono text-xs text-slate-400">({satker.kode})</span>
                          <StatusBadge status={satker.jenis} type="unit" />
                        </div>
                        <p className="text-[11px] text-slate-500">Tingkat Satuan Kerja Utama</p>
                      </div>
                    </div>

                    {/* Khusus SUPER_ADMIN: Satker utama hanya boleh diedit oleh Super Admin */}
                    {isSuperAdmin && (
                      <div className="flex items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleOpenEdit(satker)}
                          className="h-8 px-2 text-xs text-slate-600 hover:text-[#88131B]"
                        >
                          <Edit2 className="w-3.5 h-3.5 mr-1" /> Edit
                        </Button>
                      </div>
                    )}
                  </div>

                  {/* Level 2: Bidang */}
                  <div className="p-4 space-y-3">
                    {bidangList.length === 0 ? (
                      <div className="text-xs text-slate-400 italic pl-6 py-2">
                        Tidak ada bidang di bawah satker ini.
                      </div>
                    ) : (
                      bidangList.map((bidang) => {
                        const subList = getSortedChildren(bidang.id)
                        return (
                          <div
                            key={bidang.id}
                            className="rounded-xl border border-slate-200/80 bg-white p-3.5 space-y-2.5"
                          >
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-2.5 pl-2">
                                <ChevronRight className="w-4 h-4 text-slate-400" />
                                <div>
                                  <div className="flex items-center gap-2 font-semibold text-xs text-slate-900">
                                    <span>{bidang.nama}</span>
                                    <span className="text-[10px] font-mono text-slate-400">({bidang.kode})</span>
                                    <StatusBadge status={bidang.jenis} type="unit" />
                                  </div>
                                </div>
                              </div>

                              {/* Bidang dapat diedit oleh SUPER_ADMIN & ADMIN_SATKER */}
                              {canManage && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => handleOpenEdit(bidang)}
                                  className="h-7 px-2 text-xs text-slate-500 hover:text-[#88131B]"
                                >
                                  <Edit2 className="w-3 h-3 mr-1" /> Edit
                                </Button>
                              )}
                            </div>

                            {/* Level 3: Subbidang */}
                            {subList.length > 0 && (
                              <div className="ml-8 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 pt-1 border-t border-slate-100">
                                {subList.map((sub) => (
                                  <div
                                    key={sub.id}
                                    className="p-2.5 rounded-lg border border-slate-100 bg-slate-50/60 flex items-center justify-between text-xs hover:border-slate-300 transition"
                                  >
                                    <div className="truncate pr-2">
                                      <div className="font-medium text-slate-800 truncate">{sub.nama}</div>
                                      <div className="text-[10px] text-slate-400 font-mono">{sub.kode} &bull; {sub.jenis}</div>
                                    </div>

                                    {/* Subbidang dapat diedit oleh SUPER_ADMIN & ADMIN_SATKER */}
                                    {canManage && (
                                      <button
                                        type="button"
                                        onClick={() => handleOpenEdit(sub)}
                                        className="text-slate-400 hover:text-[#88131B] p-1 rounded"
                                      >
                                        <Edit2 className="w-3 h-3" />
                                      </button>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )
                      })
                    )}
                  </div>
                </Card>
              )
            })
          )}
        </div>
      ) : (
        /* VIEW 2: TABEL DATAR */
        <Card className="border-slate-200 shadow-2xs overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-40 whitespace-nowrap">Kode</TableHead>
                <TableHead>Nama Unit Organisasi</TableHead>
                <TableHead className="w-32">Tingkat</TableHead>
                <TableHead className="w-48">Unit Induk (Parent)</TableHead>
                <TableHead className="w-24">Status</TableHead>
                {canManage && <TableHead className="w-28 text-right">Aksi</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredUnits.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={canManage ? 6 : 5} className="text-center py-8 text-xs text-slate-400">
                    Tidak ada unit organisasi yang cocok dengan kriteria pencarian.
                  </TableCell>
                </TableRow>
              ) : (
                filteredUnits.map((u: HierarchicalUnit) => {
                  const parentUnit = units.find((p) => p.id === u.parent_id)
                  const indentLevel = filterJenis === 'ALL' ? (u.depth || 0) : 0
                  const canEditThisUnit = isSuperAdmin || (isAdminSatker && u.jenis !== 'SATKER')
                  return (
                    <TableRow key={u.id} className={indentLevel === 0 ? 'bg-slate-50/40 font-semibold' : ''}>
                      <TableCell className="font-mono text-xs font-semibold text-slate-700 whitespace-nowrap">
                        {u.kode}
                      </TableCell>
                      <TableCell className="font-medium text-slate-900 text-xs">
                        <div
                          className="flex items-center gap-1.5"
                          style={{ paddingLeft: `${indentLevel * 18}px` }}
                        >
                          {indentLevel > 0 && (
                            <CornerDownRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          )}
                          <span className={indentLevel === 0 ? 'text-slate-950 font-bold' : 'text-slate-800'}>
                            {u.nama}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={u.jenis} type="unit" />
                      </TableCell>
                      <TableCell className="text-xs text-slate-500">
                        {parentUnit ? parentUnit.nama : '-'}
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={u.aktif !== false ? 'AKTIF' : 'NONAKTIF'} />
                      </TableCell>
                      {canManage && (
                        <TableCell className="text-right">
                          {canEditThisUnit ? (
                            <div className="flex items-center justify-end gap-1">
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => handleOpenEdit(u)}
                                className="h-8 px-2 text-xs text-slate-600 hover:text-[#88131B]"
                              >
                                <Edit2 className="w-3.5 h-3.5 mr-1" /> Edit
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => {
                                  const action = u.aktif !== false ? 'menonaktifkan' : 'mengaktifkan kembali'
                                  if (confirm(`Apakah Anda yakin ingin ${action} unit ${u.nama}?`)) {
                                    toggleStatusMutation.mutate({ id: u.id, activate: u.aktif === false })
                                  }
                                }}
                                className={`h-8 px-2 text-xs ${u.aktif !== false ? 'text-slate-400 hover:text-red-600' : 'text-slate-400 hover:text-green-600'}`}
                                title={u.aktif !== false ? 'Nonaktifkan Unit' : 'Aktifkan Kembali Unit'}
                              >
                                {u.aktif !== false ? <PowerOff className="w-3.5 h-3.5" /> : <Power className="w-3.5 h-3.5" />}
                              </Button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400 italic">Khusus Super Admin</span>
                          )}
                        </TableCell>
                      )}
                    </TableRow>
                  )
                })
              )}
            </TableBody>
          </Table>
        </Card>
      )}

      {/* MODAL TAMBAH UNIT */}
      <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl p-6">
          <DialogHeader className="space-y-1">
            <DialogTitle className="text-lg font-bold text-slate-900">
              Tambah Unit Organisasi Baru
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Masukkan identitas struktur unit kerja baru di lingkungan Pusdatin Kemhan.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmitCreate} className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">Kode Unit</label>
              <Input
                required
                placeholder="Contoh: PUSDATIN-TI"
                value={formKode}
                onChange={(e) => setFormKode(e.target.value.toUpperCase())}
                className="h-10 text-xs font-mono"
              />
              {formErrors.kode && <p className="text-[11px] text-red-600">{formErrors.kode}</p>}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">Nama Unit</label>
              <Input
                required
                placeholder="Contoh: Bidang Infrastruktur & Jaringan"
                value={formNama}
                onChange={(e) => setFormNama(e.target.value)}
                className="h-10 text-xs"
              />
              {formErrors.nama && <p className="text-[11px] text-red-600">{formErrors.nama}</p>}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">Tingkat Struktur</label>
              <Select
                value={formJenis}
                onValueChange={(val: UnitOrganisasiJenis) => {
                  setFormJenis(val)
                  if (isAdminSatker && satkerScopeId && val === 'BIDANG') {
                    setFormParentId(String(satkerScopeId))
                  } else {
                    setFormParentId('NONE')
                  }
                }}
              >
                <SelectTrigger className="h-10 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {selectableJenis.map((j) => (
                    <SelectItem key={j} value={j}>
                      {j}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {formJenis !== 'SATKER' && (
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700">Unit Induk (Parent)</label>
                <Select value={formParentId} onValueChange={setFormParentId}>
                  <SelectTrigger className="h-10 text-xs">
                    <SelectValue placeholder="Pilih unit induk" />
                  </SelectTrigger>
                  <SelectContent>
                    {availableParents.map((p) => (
                      <SelectItem key={p.id} value={String(p.id)}>
                        {p.nama} ({p.kode})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {formErrors.parent_id && (
                  <p className="text-[11px] text-red-600">{formErrors.parent_id}</p>
                )}
              </div>
            )}

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsCreateOpen(false)}
              >
                Batal
              </Button>
              <Button
                type="submit"
                disabled={createMutation.isPending}
                size="sm"
                className="bg-[#88131B] hover:bg-[#6E0E15] text-white"
              >
                {createMutation.isPending ? 'Menyimpan...' : 'Simpan Unit'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL EDIT UNIT */}
      <Dialog open={isEditOpen} onOpenChange={setIsEditOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl p-6">
          <DialogHeader className="space-y-1">
            <DialogTitle className="text-lg font-bold text-slate-900">
              Edit Unit Organisasi
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Perbarui identitas atau tingkat unit kerja #{editingUnit?.id}.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmitEdit} className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">Kode Unit</label>
              <Input
                required
                value={formKode}
                onChange={(e) => setFormKode(e.target.value.toUpperCase())}
                className="h-10 text-xs font-mono"
              />
              {formErrors.kode && <p className="text-[11px] text-red-600">{formErrors.kode}</p>}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">Nama Unit</label>
              <Input
                required
                value={formNama}
                onChange={(e) => setFormNama(e.target.value)}
                className="h-10 text-xs"
              />
              {formErrors.nama && <p className="text-[11px] text-red-600">{formErrors.nama}</p>}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">Tingkat Struktur</label>
              <Select
                value={formJenis}
                onValueChange={(val: UnitOrganisasiJenis) => {
                  setFormJenis(val)
                  if (isAdminSatker && satkerScopeId && val === 'BIDANG') {
                    setFormParentId(String(satkerScopeId))
                  } else {
                    setFormParentId('NONE')
                  }
                }}
              >
                <SelectTrigger className="h-10 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {selectableJenis.map((j) => (
                    <SelectItem key={j} value={j}>
                      {j}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {formJenis !== 'SATKER' && (
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700">Unit Induk (Parent)</label>
                <Select value={formParentId} onValueChange={setFormParentId}>
                  <SelectTrigger className="h-10 text-xs">
                    <SelectValue placeholder="Pilih unit induk" />
                  </SelectTrigger>
                  <SelectContent>
                    {availableParents.map((p) => (
                      <SelectItem key={p.id} value={String(p.id)}>
                        {p.nama} ({p.kode})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsEditOpen(false)}
              >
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
    </div>
  )
}
