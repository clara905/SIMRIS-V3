import React, { useState } from 'react'
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query'
import { LIVE_POLL_NORMAL, invalidateSimrisDomains } from '@/lib/realtime'
import { api, getApiErrorMessage, parseConflictError } from '@/lib/api'
import { sortKategoriTwoLevel } from '@/lib/kategoriSort'
import { useAuth } from '@/context/AuthContext'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { toast } from 'sonner'
import { Layers, Plus, Edit, Trash2, FolderTree, Database, Shield, ChevronRight, ChevronDown } from 'lucide-react'
import type { ApiResponse, SumberAset } from '@/types/simris'

export const MasterAsetPage: React.FC = () => {
  const { session } = useAuth()
  const queryClient = useQueryClient()
  const role = session?.active_role || 'STAFF'
  const isKasub = role === 'KASUB'

  const [activeTab, setActiveTab] = useState<'sumber' | 'kategori' | 'klasifikasi'>('sumber')

  // Modal State
  const [modalType, setModalType] = useState<'sumber' | 'kategori' | 'klasifikasi' | null>(null)
  const [editingItem, setEditingItem] = useState<any | null>(null)
  const [formNama, setFormNama] = useState('')
  const [formKode, setFormKode] = useState('')
  const [formDeskripsi, setFormDeskripsi] = useState('')
  const [formParentId, setFormParentId] = useState<string>('NONE')
  const [expandedParentIds, setExpandedParentIds] = useState<Record<number, boolean>>({})

  // 1. Fetch 3 Masters
  const { data: sumberList = [], isLoading: isSumberLoading } = useQuery({
    queryKey: ['master-sumber-aset'],
    placeholderData: keepPreviousData,
    refetchInterval: LIVE_POLL_NORMAL,
    queryFn: async () => {
      const res = await api.get<ApiResponse<SumberAset[]>>('/sumber-aset')
      return res.data.data
    },
  })

  const { data: kategoriList = [], isLoading: isKategoriLoading } = useQuery({
    queryKey: ['master-kategori-aset'],
    placeholderData: keepPreviousData,
    refetchInterval: LIVE_POLL_NORMAL,
    queryFn: async () => {
      const res = await api.get<ApiResponse<any[]>>('/kategori-aset')
      return res.data.data
    },
  })

  const sortedKategoriRows = React.useMemo(
    () => sortKategoriTwoLevel(kategoriList),
    [kategoriList]
  )

  const groupedKategori = React.useMemo(() => {
    const groups: Array<{ root: any; children: any[] }> = []
    const rootMap = new Map<number, { root: any; children: any[] }>()

    sortedKategoriRows.forEach(({ item, isChild, parent }) => {
      if (!isChild) {
        const entry = { root: item, children: [] as any[] }
        rootMap.set(item.id, entry)
        groups.push(entry)
      } else if (parent && rootMap.has(parent.id)) {
        rootMap.get(parent.id)!.children.push(item)
      } else {
        groups.push({ root: item, children: [] })
      }
    })

    return groups
  }, [sortedKategoriRows])

  const hasAnyChildren = groupedKategori.some((g) => g.children.length > 0)
  const allExpanded =
    hasAnyChildren &&
    groupedKategori
      .filter((g) => g.children.length > 0)
      .every((g) => !!expandedParentIds[g.root.id])

  const toggleParentExpand = (rootId: number) => {
    setExpandedParentIds((prev) => ({
      ...prev,
      [rootId]: !prev[rootId],
    }))
  }

  const toggleExpandAll = () => {
    if (allExpanded) {
      setExpandedParentIds({})
    } else {
      const next: Record<number, boolean> = {}
      groupedKategori.forEach((g) => {
        if (g.children.length > 0) next[g.root.id] = true
      })
      setExpandedParentIds(next)
    }
  }

  const rootKategoriOptions = React.useMemo(
    () =>
      kategoriList
        .filter((k) => k.parent_id == null && k.id !== editingItem?.id)
        .sort((a, b) =>
          (a.kode || '').localeCompare(b.kode || '', undefined, {
            numeric: true,
            sensitivity: 'base',
          })
        ),
    [kategoriList, editingItem?.id]
  )

  const editingHasChildren = React.useMemo(
    () =>
      modalType === 'kategori' &&
      Boolean(editingItem) &&
      kategoriList.some((c) => c.parent_id === editingItem.id),
    [modalType, editingItem, kategoriList]
  )

  const { data: klasifikasiList = [], isLoading: isKlasifikasiLoading } = useQuery({
    queryKey: ['master-klasifikasi-info'],
    placeholderData: keepPreviousData,
    refetchInterval: LIVE_POLL_NORMAL,
    queryFn: async () => {
      const res = await api.get<ApiResponse<any[]>>('/klasifikasi-informasi')
      return res.data.data
    },
  })

  // 2. Mutations
  const saveMutation = useMutation({
    mutationFn: async ({ endpoint, id, payload }: { endpoint: string; id?: number; payload: any }) => {
      if (id) {
        return await api.put(`${endpoint}/${id}`, payload)
      }
      return await api.post(endpoint, payload)
    },
    onSuccess: () => {
      toast.success('Data master aset berhasil disimpan.')
      invalidateSimrisDomains(queryClient, ['aset'])
      queryClient.invalidateQueries({ queryKey: ['master-sumber-aset'] })
      queryClient.invalidateQueries({ queryKey: ['master-kategori-aset'] })
      queryClient.invalidateQueries({ queryKey: ['master-klasifikasi-info'] })
      setModalType(null)
      resetForm()
    },
    onError: (err) => {
      toast.error(getApiErrorMessage(err, 'Gagal menghapus data master aset.'))
    },
  })

  const deleteMutation = useMutation({
    mutationFn: async ({ endpoint, id }: { endpoint: string; id: number }) => {
      return await api.delete(`${endpoint}/${id}`)
    },
    onSuccess: () => {
      toast.success('Data master aset berhasil dihapus.')
      invalidateSimrisDomains(queryClient, ['aset'])
      queryClient.invalidateQueries({ queryKey: ['master-sumber-aset'] })
      queryClient.invalidateQueries({ queryKey: ['master-kategori-aset'] })
      queryClient.invalidateQueries({ queryKey: ['master-klasifikasi-info'] })
    },
    onError: (err) => {
      toast.error(getApiErrorMessage(err, 'Gagal menghapus data master aset.'))
    },
  })

  const resetForm = () => {
    setFormNama('')
    setFormKode('')
    setFormDeskripsi('')
    setFormParentId('NONE')
    setEditingItem(null)
  }

  const handleOpenAdd = (type: 'sumber' | 'kategori' | 'klasifikasi') => {
    resetForm()
    setModalType(type)
  }

  const handleOpenEdit = (type: 'sumber' | 'kategori' | 'klasifikasi', item: any) => {
    resetForm()
    setEditingItem(item)
    setFormNama(item.nama || '')
    setFormKode(item.kode || '')
    setFormDeskripsi(item.deskripsi || '')
    setFormParentId(item.parent_id ? String(item.parent_id) : 'NONE')
    setModalType(type)
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!modalType) return

    let endpoint = ''
    let payload: any = { nama: formNama }

    if (modalType === 'sumber') {
      endpoint = '/sumber-aset'
      payload.kode = formKode
      payload.deskripsi = formDeskripsi || null
    } else if (modalType === 'kategori') {
      endpoint = '/kategori-aset'
      payload.kode = formKode
      payload.parent_id = formParentId !== 'NONE' ? Number(formParentId) : null
    } else if (modalType === 'klasifikasi') {
      endpoint = '/klasifikasi-informasi'
      payload.kode = formKode
      payload.deskripsi = formDeskripsi || null
    }

    saveMutation.mutate({
      endpoint,
      id: editingItem?.id,
      payload,
    })
  }

  return (
    <div className="space-y-6">
      {/* HEADER SECTION */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Layers className="w-5 h-5 text-[#88131B]" />
            <h2 className="text-xl font-bold tracking-tight text-slate-900">
              Referensi Aset
            </h2>
          </div>
          <p className="text-xs text-slate-500">
            Pengaturan standar Sumber Aset, Hierarki Kategori, dan Klasifikasi Informasi wewenang KASUB
          </p>
        </div>
      </div>

      {/* 3 TABS MASTER ASET */}
      <Tabs value={activeTab} onValueChange={(v: any) => setActiveTab(v)}>
        <TabsList className="bg-slate-100 p-1 rounded-xl">
          <TabsTrigger value="sumber" className="text-xs font-semibold gap-1.5">
            <Database className="w-3.5 h-3.5" />
            <span>Sumber Aset ({sumberList.length})</span>
          </TabsTrigger>
          <TabsTrigger value="kategori" className="text-xs font-semibold gap-1.5">
            <FolderTree className="w-3.5 h-3.5" />
            <span>Kategori Aset ({kategoriList.length})</span>
          </TabsTrigger>
          <TabsTrigger value="klasifikasi" className="text-xs font-semibold gap-1.5">
            <Shield className="w-3.5 h-3.5" />
            <span>Klasifikasi Informasi ({klasifikasiList.length})</span>
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: SUMBER ASET */}
        <TabsContent value="sumber" className="space-y-4 pt-2">
          <div className="flex justify-between items-center">
            <p className="text-xs text-slate-500">Sistem asal pengadaan atau database sinkronisasi aset.</p>
            {isKasub && (
              <Button size="sm" onClick={() => handleOpenAdd('sumber')} className="bg-[#88131B] text-white text-xs h-8 gap-1">
                <Plus className="w-3.5 h-3.5" /> Tambah Sumber
              </Button>
            )}
          </div>
          <Card className="border-slate-200 shadow-2xs overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-32">Kode</TableHead>
                  <TableHead>Nama Sumber Aset</TableHead>
                  <TableHead>Deskripsi</TableHead>
                  {isKasub && <TableHead className="w-28 text-right">Aksi</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {sumberList.map((s) => (
                  <TableRow key={s.id}>
                    <TableCell className="font-mono text-xs font-bold text-slate-800">{s.kode}</TableCell>
                    <TableCell className="text-xs font-semibold text-slate-900">{s.nama}</TableCell>
                    <TableCell className="text-xs text-slate-500">{s.deskripsi || '-'}</TableCell>
                    {isKasub && (
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button size="sm" variant="ghost" onClick={() => handleOpenEdit('sumber', s)} className="h-7 w-7 p-0 text-slate-500 hover:text-[#88131B]">
                            <Edit className="w-3.5 h-3.5" />
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => {
                            if (confirm(`Hapus sumber aset ${s.nama}?`)) deleteMutation.mutate({ endpoint: '/sumber-aset', id: s.id })
                          }} className="h-7 w-7 p-0 text-slate-400 hover:text-red-600">
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </TabsContent>

        {/* TAB 2: KATEGORI ASET (HIERARKI) */}
        <TabsContent value="kategori" className="space-y-4 pt-2">
          <div className="flex flex-wrap justify-between items-center gap-2">
            <p className="text-xs text-slate-500">Klasifikasi taksonomi aset informasi (maksimal 2 tingkat: Kategori Utama &rarr; Subkategori).</p>
            <div className="flex items-center gap-2">
              {hasAnyChildren && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={toggleExpandAll}
                  className="text-xs h-8 gap-1.5"
                >
                  {allExpanded ? (
                    <>
                      <ChevronDown className="w-3.5 h-3.5" />
                      <span>Tutup Semua</span>
                    </>
                  ) : (
                    <>
                      <ChevronRight className="w-3.5 h-3.5" />
                      <span>Buka Semua</span>
                    </>
                  )}
                </Button>
              )}
              {isKasub && (
                <Button size="sm" onClick={() => handleOpenAdd('kategori')} className="bg-[#88131B] text-white text-xs h-8 gap-1">
                  <Plus className="w-3.5 h-3.5" /> Tambah Kategori
                </Button>
              )}
            </div>
          </div>
          <Card className="border-slate-200 shadow-2xs overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-32">Kode</TableHead>
                  <TableHead>Nama Kategori Aset</TableHead>
                  <TableHead>Kategori Induk (Parent)</TableHead>
                  {isKasub && <TableHead className="w-28 text-right">Aksi</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {groupedKategori.map(({ root: k, children }) => {
                  const hasChildren = children.length > 0
                  const isExpanded = !!expandedParentIds[k.id]

                  return (
                    <React.Fragment key={k.id}>
                      <TableRow
                        onClick={() => {
                          if (hasChildren) toggleParentExpand(k.id)
                        }}
                        className={`bg-slate-50/40 ${hasChildren ? 'cursor-pointer hover:bg-slate-100/70' : ''}`}
                      >
                        <TableCell className="font-mono text-xs font-bold text-slate-800">
                          <div className="flex items-center gap-1.5">
                            {hasChildren ? (
                              <span className="inline-flex items-center justify-center w-4 h-4 text-slate-500">
                                {isExpanded ? (
                                  <ChevronDown className="w-3.5 h-3.5" />
                                ) : (
                                  <ChevronRight className="w-3.5 h-3.5" />
                                )}
                              </span>
                            ) : (
                              <span className="w-4" />
                            )}
                            <span>{k.kode}</span>
                          </div>
                        </TableCell>
                        <TableCell className="text-xs font-bold text-slate-900">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span>{k.nama}</span>
                            {hasChildren && (
                              <Badge variant="secondary" className="text-[10px] font-medium px-1.5 py-0">
                                {children.length} subkategori
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs text-slate-500">
                          <Badge variant="outline" className="text-[10px] font-medium text-slate-600">
                            Kategori Utama
                          </Badge>
                        </TableCell>
                        {isKasub && (
                          <TableCell className="text-right">
                            <div
                              className="flex items-center justify-end gap-1"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <Button size="sm" variant="ghost" onClick={() => handleOpenEdit('kategori', k)} className="h-7 w-7 p-0 text-slate-500 hover:text-[#88131B]">
                                <Edit className="w-3.5 h-3.5" />
                              </Button>
                              <Button size="sm" variant="ghost" onClick={() => {
                                if (confirm(`Hapus kategori aset ${k.nama}?`)) deleteMutation.mutate({ endpoint: '/kategori-aset', id: k.id })
                              }} className="h-7 w-7 p-0 text-slate-400 hover:text-red-600">
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            </div>
                          </TableCell>
                        )}
                      </TableRow>

                      {isExpanded &&
                        children.map((child) => (
                          <TableRow key={child.id}>
                            <TableCell className="font-mono text-xs font-semibold text-slate-700 pl-9">
                              {child.kode}
                            </TableCell>
                            <TableCell className="text-xs pl-6 font-medium text-slate-700">
                              <span className="text-slate-400 mr-1.5">└</span>
                              {child.nama}
                            </TableCell>
                            <TableCell className="text-xs text-slate-500">
                              {k.kode} — {k.nama}
                            </TableCell>
                            {isKasub && (
                              <TableCell className="text-right">
                                <div className="flex items-center justify-end gap-1">
                                  <Button size="sm" variant="ghost" onClick={() => handleOpenEdit('kategori', child)} className="h-7 w-7 p-0 text-slate-500 hover:text-[#88131B]">
                                    <Edit className="w-3.5 h-3.5" />
                                  </Button>
                                  <Button size="sm" variant="ghost" onClick={() => {
                                    if (confirm(`Hapus kategori aset ${child.nama}?`)) deleteMutation.mutate({ endpoint: '/kategori-aset', id: child.id })
                                  }} className="h-7 w-7 p-0 text-slate-400 hover:text-red-600">
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </Button>
                                </div>
                              </TableCell>
                            )}
                          </TableRow>
                        ))}
                    </React.Fragment>
                  )
                })}
              </TableBody>
            </Table>
          </Card>
        </TabsContent>

        {/* TAB 3: KLASIFIKASI INFORMASI */}
        <TabsContent value="klasifikasi" className="space-y-4 pt-2">
          <div className="flex justify-between items-center">
            <p className="text-xs text-slate-500">Derajat kerahasiaan informasi (Sangat Rahasia, Rahasia, Terbatas, Biasa).</p>
            {isKasub && (
              <Button size="sm" onClick={() => handleOpenAdd('klasifikasi')} className="bg-[#88131B] text-white text-xs h-8 gap-1">
                <Plus className="w-3.5 h-3.5" /> Tambah Klasifikasi
              </Button>
            )}
          </div>
          <Card className="border-slate-200 shadow-2xs overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-32">Kode</TableHead>
                  <TableHead>Klasifikasi Informasi</TableHead>
                  <TableHead>Deskripsi Kerahasiaan</TableHead>
                  {isKasub && <TableHead className="w-28 text-right">Aksi</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {klasifikasiList.map((kl) => (
                  <TableRow key={kl.id}>
                    <TableCell className="font-mono text-xs font-bold text-slate-800">{kl.kode}</TableCell>
                    <TableCell className="text-xs font-semibold text-slate-900">{kl.nama}</TableCell>
                    <TableCell className="text-xs text-slate-500">{kl.deskripsi || '-'}</TableCell>
                    {isKasub && (
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button size="sm" variant="ghost" onClick={() => handleOpenEdit('klasifikasi', kl)} className="h-7 w-7 p-0 text-slate-500 hover:text-[#88131B]">
                            <Edit className="w-3.5 h-3.5" />
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => {
                            if (confirm(`Hapus klasifikasi ${kl.nama}?`)) deleteMutation.mutate({ endpoint: '/klasifikasi-informasi', id: kl.id })
                          }} className="h-7 w-7 p-0 text-slate-400 hover:text-red-600">
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </TabsContent>
      </Tabs>

      {/* MODAL TAMBAH / EDIT MASTER ITEM */}
      <Dialog open={modalType !== null} onOpenChange={() => setModalType(null)}>
        <DialogContent className="sm:max-w-md rounded-2xl p-6">
          <DialogHeader className="space-y-1">
            <DialogTitle className="text-lg font-bold text-slate-900">
              {editingItem ? 'Edit' : 'Tambah'} Master {modalType?.toUpperCase()}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Isi atribut master aset acuan.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-3 pt-2 text-xs">
            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Kode Unik</label>
              <Input
                required
                placeholder={
                  modalType === 'kategori'
                    ? 'Contoh: KAT-1 atau KAT-1.1'
                    : modalType === 'sumber'
                    ? 'Contoh: BMN'
                    : 'Contoh: RAHASIA'
                }
                value={formKode}
                onChange={(e) => setFormKode(e.target.value.toUpperCase())}
                className="h-9 text-xs font-mono"
              />
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-700">
                {modalType === 'kategori'
                  ? 'Nama Kategori Aset'
                  : modalType === 'sumber'
                  ? 'Nama Sumber Aset'
                  : 'Nama Klasifikasi Informasi'}
              </label>
              <Input
                required
                placeholder={
                  modalType === 'kategori'
                    ? 'Contoh: Perangkat Keras / Server'
                    : modalType === 'sumber'
                    ? 'Contoh: SIMAK BMN / Pengadaan Internal'
                    : 'Contoh: Rahasia / Terbatas'
                }
                value={formNama}
                onChange={(e) => setFormNama(e.target.value)}
                className="h-9 text-xs"
              />
            </div>

            {modalType === 'kategori' && (
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">
                  Kategori Induk (Opsional — kosongkan untuk Kategori Utama)
                </label>
                <Select
                  value={formParentId}
                  onValueChange={setFormParentId}
                  disabled={editingHasChildren}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Pilih Kategori Utama" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NONE">Tanpa Induk (Kategori Utama)</SelectItem>
                    {rootKategoriOptions.map((k) => (
                      <SelectItem key={k.id} value={String(k.id)}>
                        {k.kode} — {k.nama}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {editingHasChildren && (
                  <p className="text-[11px] text-amber-700">
                    Kategori ini sudah memiliki subkategori sehingga harus tetap menjadi Kategori Utama.
                  </p>
                )}
              </div>
            )}

            {modalType !== 'kategori' && (
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">
                  Deskripsi / Keterangan {modalType === 'klasifikasi' ? '*' : ''}
                </label>
                <Input
                  required={modalType === 'klasifikasi'}
                  value={formDeskripsi}
                  onChange={(e) => setFormDeskripsi(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
            )}

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setModalType(null)}>Batal</Button>
              <Button type="submit" disabled={saveMutation.isPending} size="sm" className="bg-[#88131B] hover:bg-[#6E0E15] text-white">
                {saveMutation.isPending ? 'Menyimpan...' : 'Simpan'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
