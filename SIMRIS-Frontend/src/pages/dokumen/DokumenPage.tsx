import React, { useEffect, useRef, useState } from 'react'
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query'
import { LIVE_POLL_NORMAL, invalidateSimrisDomains } from '@/lib/realtime'
import { api, getApiErrorMessage, parseValidationErrors } from '@/lib/api'
import { canManageDokumen } from '@/lib/permissions'
import { downloadAuthenticatedFile } from '@/lib/download'
import { useAuth } from '@/context/AuthContext'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { PaginationBar } from '@/components/shared/PaginationBar'
import { TableRowsSkeleton } from '@/components/shared/PageSkeleton'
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
  FileText,
  Plus,
  Download,
  Eye,
  Pencil,
  Trash2,
  Loader2,
  Search,
  X,
  CheckCircle2,
  XCircle,
  ShieldCheck,
} from 'lucide-react'
import type { ApiResponse, PaginatedResponse, UnitOrganisasi } from '@/types/simris'
import { sortUnitsHierarchically, formatUnitOptionLabel } from '@/lib/unitSort'

const STANDARD_JENIS_DOKUMEN = [
  'SOP',
  'PEMINDAHAN_PEGAWAI',
  'BUKTI_KONDISI_ASET',
  'BUKTI_PENANGANAN',
  'KEBIJAKAN',
  'PEDOMAN',
  'LAINNYA',
]

const formatJenisDokumenLabel = (code: string) =>
  code === 'SOP'
    ? 'SOP'
    : code
        .toLowerCase()
        .split('_')
        .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
        .join(' ')

export const DokumenPage: React.FC = () => {
  const { session } = useAuth()
  const queryClient = useQueryClient()
  const role = session?.active_role
  const canUpload = canManageDokumen(role)
  const canExamine = role === 'SUPER_ADMIN' || role === 'KASATKER' || role === 'KABID'
  const ownedUnitId = session?.role_scope?.unit_id ?? null

  const [page, setPage] = useState(1)
  const [searchInput, setSearchInput] = useState<string>('')
  const [debouncedSearch, setDebouncedSearch] = useState<string>('')
  const [filterUnit, setFilterUnit] = useState<string>('ALL')
  const [filterJenis, setFilterJenis] = useState<string>('')
  const [filterStatus, setFilterStatus] = useState<string>('ALL')

  useEffect(() => {
    const timer = setTimeout(() => {
      const trimmed = searchInput.trim()
      setDebouncedSearch((prev) => {
        if (prev !== trimmed) {
          setPage(1)
        }
        return trimmed
      })
    }, 300)
    return () => clearTimeout(timer)
  }, [searchInput])

  // Upload Modal State
  const [isUploadOpen, setIsUploadOpen] = useState(false)
  const [formUnitId, setFormUnitId] = useState<string>('')
  const [formJudul, setFormJudul] = useState<string>('')
  const [formJenis, setFormJenis] = useState<string>('SOP')
  const [formFile, setFormFile] = useState<File | null>(null)
  const [formErrors, setFormErrors] = useState<Record<string, string>>({})
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  // Preview & Pemeriksaan Modal State
  const [previewDoc, setPreviewDoc] = useState<any | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [isPreviewLoading, setIsPreviewLoading] = useState(false)
  const [previewError, setPreviewError] = useState<string | null>(null)
  const [examineCatatan, setExamineCatatan] = useState('')

  // Edit Modal State
  const [editingDoc, setEditingDoc] = useState<any | null>(null)
  const [editJudul, setEditJudul] = useState('')
  const [editJenis, setEditJenis] = useState('')
  const [editFile, setEditFile] = useState<File | null>(null)
  const [editErrors, setEditErrors] = useState<Record<string, string>>({})
  const editFileInputRef = useRef<HTMLInputElement | null>(null)

  // Delete Confirmation State
  const [deletingDoc, setDeletingDoc] = useState<any | null>(null)

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl)
      }
    }
  }, [previewUrl])

  // 1. Fetch Units
  const { data: rawUnits = [] } = useQuery({
    queryKey: ['dokumen-units-list'],
    queryFn: async () => {
      const res = await api.get<ApiResponse<UnitOrganisasi[]>>('/unit-organisasi')
      return res.data.data
    },
  })

  const units = React.useMemo(() => sortUnitsHierarchically(rawUnits), [rawUnits])
  const selectableUnits = React.useMemo(() => {
    if (ownedUnitId) {
      const exactOwned = units.filter((u) => u.aktif && u.id === ownedUnitId)
      if (exactOwned.length > 0) return exactOwned
    }
    return units.filter(
      (u) => u.aktif && (u.jenis === 'SUBBIDANG' || u.jenis === 'SUBBAGIAN')
    )
  }, [units, ownedUnitId])

  useEffect(() => {
    if (!isUploadOpen || selectableUnits.length === 0) return

    const matchedRoleUnit = ownedUnitId
      ? selectableUnits.find((u) => u.id === ownedUnitId)
      : undefined

    if (!formUnitId || !selectableUnits.some((u) => String(u.id) === formUnitId)) {
      setFormUnitId(matchedRoleUnit ? String(matchedRoleUnit.id) : String(selectableUnits[0].id))
    }
  }, [isUploadOpen, selectableUnits, ownedUnitId, formUnitId])

  // 2. Fetch Dokumen List
  const { data: dokumenData, isLoading } = useQuery({
    queryKey: ['dokumen', { q: debouncedSearch, unit_id: filterUnit, jenis: filterJenis, status_pemeriksaan: filterStatus, page }],
    placeholderData: keepPreviousData,
    refetchInterval: LIVE_POLL_NORMAL,
    queryFn: async () => {
      const params: Record<string, any> = { page }
      if (debouncedSearch) params.q = debouncedSearch
      if (filterUnit !== 'ALL') params.unit_id = filterUnit
      if (filterJenis) params.jenis = filterJenis
      if (filterStatus !== 'ALL') params.status_pemeriksaan = filterStatus
      const res = await api.get<PaginatedResponse<any> & { jenis_options?: string[] }>('/dokumen', { params })
      return res.data
    },
  })

  const jenisOptions = React.useMemo(() => {
    const merged = new Set<string>([
      ...STANDARD_JENIS_DOKUMEN,
      ...((dokumenData?.jenis_options ?? []) as string[]),
    ])
    return Array.from(merged)
      .filter((j) => Boolean(j && j.trim()))
      .sort((a, b) => a.localeCompare(b))
  }, [dokumenData?.jenis_options])

  const hasActiveFilters = Boolean(searchInput.trim() || filterUnit !== 'ALL' || filterJenis || filterStatus !== 'ALL')

  const handleResetFilters = () => {
    setSearchInput('')
    setDebouncedSearch('')
    setFilterUnit('ALL')
    setFilterJenis('')
    setFilterStatus('ALL')
    setPage(1)
  }

  const extractDokumenErrorMessage = (err: any, fallback: string) => {
    const rawErrors = err?.response?.data?.errors
    const firstValidationError =
      rawErrors && typeof rawErrors === 'object'
        ? Object.values(rawErrors)
            .flat()
            .find((msg): msg is string => typeof msg === 'string' && msg.trim() !== '')
        : undefined
    const serverMessage =
      typeof err?.response?.data?.message === 'string' && err.response.data.message.trim() !== ''
        ? err.response.data.message.trim()
        : undefined

    return err?.response
      ? firstValidationError ||
          serverMessage ||
          getApiErrorMessage(err, `Permintaan gagal (HTTP ${err.response.status}).`)
      : fallback
  }

  // 3. Upload Mutation
  const uploadMutation = useMutation({
    mutationFn: async (formData: FormData) => {
      return await api.post('/dokumen', formData)
    },
    onSuccess: () => {
      toast.success('Dokumen privat berhasil diunggah.')
      invalidateSimrisDomains(queryClient, ['dokumen'])
      queryClient.invalidateQueries({ queryKey: ['dokumen'] })
      setIsUploadOpen(false)
      resetForm()
    },
    onError: (err: any) => {
      const valErrors = parseValidationErrors(err)
      setFormErrors(valErrors)
      toast.error(extractDokumenErrorMessage(err, 'Gagal mengunggah dokumen privat.'))
    },
  })

  // 4. Edit Mutation
  const updateMutation = useMutation({
    mutationFn: async ({ id, formData }: { id: number; formData: FormData }) => {
      return await api.post(`/dokumen/${id}`, formData)
    },
    onSuccess: () => {
      toast.success('Dokumen privat berhasil diperbarui.')
      invalidateSimrisDomains(queryClient, ['dokumen'])
      queryClient.invalidateQueries({ queryKey: ['dokumen'] })
      closeEditModal()
    },
    onError: (err: any) => {
      const valErrors = parseValidationErrors(err)
      setEditErrors(valErrors)
      toast.error(extractDokumenErrorMessage(err, 'Gagal memperbarui dokumen privat.'))
    },
  })

  // 5. Delete Mutation
  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      return await api.delete(`/dokumen/${id}`)
    },
    onSuccess: () => {
      toast.success('Dokumen privat berhasil dihapus.')
      invalidateSimrisDomains(queryClient, ['dokumen'])
      queryClient.invalidateQueries({ queryKey: ['dokumen'] })
      setDeletingDoc(null)
    },
    onError: (err: any) => {
      toast.error(extractDokumenErrorMessage(err, 'Gagal menghapus dokumen privat.'))
    },
  })

  // 5b. Examine Mutation (ACC / Tolak Dokumen)
  const examineMutation = useMutation({
    mutationFn: async ({
      id,
      status_pemeriksaan,
      catatan,
    }: {
      id: number
      status_pemeriksaan: 'DITERIMA' | 'DITOLAK'
      catatan?: string
    }) => {
      return await api.patch(`/dokumen/${id}/pemeriksaan`, {
        status_pemeriksaan,
        catatan: catatan?.trim() || undefined,
      })
    },
    onSuccess: (res, vars) => {
      toast.success(
        vars.status_pemeriksaan === 'DITERIMA'
          ? 'Dokumen berhasil diperiksa dan dinyatakan DITERIMA.'
          : 'Dokumen dinyatakan DITOLAK.'
      )
      invalidateSimrisDomains(queryClient, ['dokumen'])
      queryClient.invalidateQueries({ queryKey: ['dokumen'] })
      if (res?.data?.data) {
        setPreviewDoc(res.data.data)
      }
      setExamineCatatan('')
    },
    onError: (err: any) => {
      toast.error(extractDokumenErrorMessage(err, 'Gagal memperbarui status pemeriksaan dokumen.'))
    },
  })

  const handleOpenPreview = async (doc: any) => {
    setPreviewDoc(doc)
    setExamineCatatan('')
    setPreviewError(null)
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev)
      return null
    })
    setIsPreviewLoading(true)

    try {
      const res = await api.get(`/dokumen/${doc.id}/preview`, {
        responseType: 'blob',
      })
      const blob = new Blob([res.data], {
        type: doc.mime_type || res.headers['content-type'] || 'application/octet-stream',
      })
      setPreviewUrl(URL.createObjectURL(blob))
    } catch (err: any) {
      setPreviewError(extractDokumenErrorMessage(err, 'Gagal memuat pratinjau dokumen.'))
    } finally {
      setIsPreviewLoading(false)
    }
  }

  const closePreviewModal = () => {
    setPreviewDoc(null)
    setExamineCatatan('')
    setPreviewError(null)
    setIsPreviewLoading(false)
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev)
      return null
    })
  }

  const handleOpenEdit = (doc: any) => {
    setEditingDoc(doc)
    setEditJudul(doc.judul || '')
    setEditJenis(doc.jenis || 'SOP')
    setEditFile(null)
    setEditErrors({})
    if (editFileInputRef.current) editFileInputRef.current.value = ''
  }

  const closeEditModal = () => {
    setEditingDoc(null)
    setEditJudul('')
    setEditJenis('')
    setEditFile(null)
    setEditErrors({})
    if (editFileInputRef.current) editFileInputRef.current.value = ''
  }

  const handleSubmitEdit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingDoc || updateMutation.isPending) return

    setEditErrors({})
    if (!editJudul.trim()) {
      toast.error('Judul dokumen wajib diisi.')
      return
    }
    if (!editJenis.trim()) {
      toast.error('Jenis dokumen wajib diisi.')
      return
    }
    if (editFile && editFile.size > 10 * 1024 * 1024) {
      toast.error('Ukuran berkas melebihi batas maksimal 10 MB.')
      return
    }

    const fd = new FormData()
    fd.append('_method', 'PUT')
    fd.append('judul', editJudul.trim())
    fd.append('jenis', editJenis.trim())
    if (editFile) {
      fd.append('file', editFile)
    }
    updateMutation.mutate({ id: editingDoc.id, formData: fd })
  }

  const resetForm = () => {
    setFormUnitId('')
    setFormJudul('')
    setFormJenis('SOP')
    setFormFile(null)
    setFormErrors({})
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  const handleOpenUpload = () => {
    resetForm()
    const matchedRoleUnit = ownedUnitId
      ? selectableUnits.find((u) => u.id === ownedUnitId)
      : undefined

    if (matchedRoleUnit) {
      setFormUnitId(String(matchedRoleUnit.id))
    } else if (selectableUnits.length > 0) {
      setFormUnitId(String(selectableUnits[0].id))
    }
    setIsUploadOpen(true)
  }

  const handleSubmitUpload = (e: React.FormEvent) => {
    e.preventDefault()
    if (uploadMutation.isPending) return

    setFormErrors({})
    if (!formUnitId) {
      toast.error('Unit pemilik (Subbidang) wajib dipilih.')
      return
    }
    if (!formJudul.trim()) {
      toast.error('Judul dokumen wajib diisi.')
      return
    }
    if (!formJenis.trim()) {
      toast.error('Jenis dokumen wajib diisi.')
      return
    }
    if (!formFile) {
      toast.error('Berkas dokumen wajib dipilih.')
      return
    }
    if (formFile.size > 10 * 1024 * 1024) {
      toast.error('Ukuran berkas melebihi batas maksimal 10 MB.')
      return
    }

    const fd = new FormData()
    fd.append('unit_pemilik_id', formUnitId)
    fd.append('judul', formJudul.trim())
    fd.append('jenis', formJenis.trim())
    fd.append('file', formFile)
    uploadMutation.mutate(fd)
  }

  const formatFileSize = (bytes?: number) => {
    if (!bytes) return '-'
    if (bytes < 1024) return bytes + ' B'
    if (bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KB'
    return (bytes / 1048576).toFixed(2) + ' MB'
  }

  return (
    <div className="space-y-6">
      {/* HEADER SECTION */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <FileText className="w-5 h-5 text-[#88131B]" />
            <h2 className="text-xl font-bold tracking-tight text-slate-900">
              Dokumen Bukti Dukung
            </h2>
          </div>
          <p className="text-xs text-slate-500">
            Repositori penyimpanan SOP dan dokumen bukti verifikasi pengamanan unit kerja
          </p>
        </div>

        {canUpload && (
          <Button
            onClick={handleOpenUpload}
            className="bg-[#88131B] hover:bg-[#6E0E15] text-white h-9 px-3.5 text-xs font-semibold gap-1.5 shadow-xs"
          >
            <Plus className="w-4 h-4" />
            <span>Unggah Dokumen</span>
          </Button>
        )}
      </div>

      {/* FILTER BAR */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            placeholder="Cari judul dokumen atau kode..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="pl-9 h-9 text-xs"
          />
        </div>

        <div className="w-full sm:w-56">
          <Select value={filterUnit} onValueChange={(v) => { setFilterUnit(v); setPage(1) }}>
            <SelectTrigger className="h-9 text-xs"><SelectValue placeholder="Semua Unit Pemilik" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">Semua Unit Pemilik</SelectItem>
              {units.map((u) => (
                <SelectItem key={u.id} value={String(u.id)}>{formatUnitOptionLabel(u, false)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="w-full sm:w-56">
          <Select
            value={filterJenis || 'ALL'}
            onValueChange={(v) => {
              setFilterJenis(v === 'ALL' ? '' : v)
              setPage(1)
            }}
          >
            <SelectTrigger className="h-9 text-xs"><SelectValue placeholder="Semua Jenis Dokumen" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">Semua Jenis Dokumen</SelectItem>
              {jenisOptions.map((j) => (
                <SelectItem key={j} value={j}>{formatJenisDokumenLabel(j)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="w-full sm:w-52">
          <Select
            value={filterStatus}
            onValueChange={(v) => {
              setFilterStatus(v)
              setPage(1)
            }}
          >
            <SelectTrigger className="h-9 text-xs"><SelectValue placeholder="Semua Status Periksa" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">Semua Status Periksa</SelectItem>
              <SelectItem value="MENUNGGU_PEMERIKSAAN">Menunggu Pemeriksaan</SelectItem>
              <SelectItem value="DITERIMA">Diterima</SelectItem>
              <SelectItem value="DITOLAK">Ditolak</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {hasActiveFilters && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleResetFilters}
            className="h-9 px-3 text-xs text-slate-600 hover:text-[#88131B] gap-1 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
            <span>Reset Filter</span>
          </Button>
        )}
      </div>

      {/* TABEL DOKUMEN */}
      <Card className="border-slate-200 shadow-2xs overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-32">Kode</TableHead>
              <TableHead>Judul Dokumen</TableHead>
              <TableHead className="w-28">Jenis</TableHead>
              <TableHead className="w-44">Unit Pemilik</TableHead>
              <TableHead className="w-28">Ukuran</TableHead>
              <TableHead className="w-36">Status Periksa</TableHead>
              <TableHead className="w-40 text-right">Aksi</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRowsSkeleton columns={7} rows={6} />
            ) : dokumenData?.data && dokumenData.data.length > 0 ? (
              dokumenData.data.map((doc: any) => (
                <TableRow key={doc.id}>
                  <TableCell className="font-mono text-xs font-bold text-slate-800">{doc.kode}</TableCell>
                  <TableCell className="text-xs">
                    <div className="font-semibold text-slate-900">{doc.judul}</div>
                    <div className="text-[10px] text-slate-400">{doc.nama_file_asli}</div>
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className="text-[10px] font-mono">{doc.jenis}</Badge>
                  </TableCell>
                  <TableCell className="text-xs text-slate-600">{doc.unit_pemilik?.nama || '-'}</TableCell>
                  <TableCell className="text-xs font-mono tabular-nums text-slate-600">{formatFileSize(doc.ukuran_byte ?? doc.ukuran_file)}</TableCell>
                  <TableCell>
                    <Badge
                      variant={doc.status_pemeriksaan === 'DITERIMA' ? 'success' : doc.status_pemeriksaan === 'DITOLAK' ? 'destructive' : 'warning'}
                      className="text-[10px]"
                    >
                      {doc.status_pemeriksaan || 'DITERIMA'}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-1">
                      {canExamine && (
                        <Button
                          size="sm"
                          variant={doc.status_pemeriksaan === 'MENUNGGU_PEMERIKSAAN' ? 'outline' : 'ghost'}
                          onClick={() => handleOpenPreview(doc)}
                          className={
                            doc.status_pemeriksaan === 'MENUNGGU_PEMERIKSAAN'
                              ? 'h-7 px-2 text-[11px] gap-1 text-[#88131B] border-[#88131B]/30 hover:bg-rose-50'
                              : 'h-7 w-7 p-0 text-slate-500 hover:text-[#88131B]'
                          }
                          title="Periksa & Verifikasi Dokumen"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          {doc.status_pemeriksaan === 'MENUNGGU_PEMERIKSAAN' && <span>Periksa</span>}
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleOpenPreview(doc)}
                        className="h-7 w-7 p-0 text-slate-500 hover:text-slate-900"
                        title="Lihat / Baca Dokumen"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => downloadAuthenticatedFile(`/dokumen/${doc.id}/download`, doc.nama_file_asli || `Dokumen_${doc.id}.pdf`)}
                        className="h-7 w-7 p-0 text-slate-500 hover:text-[#88131B]"
                        title="Unduh Berkas Aman"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </Button>
                      {canUpload && ownedUnitId !== null && doc.unit_pemilik_id === ownedUnitId && (
                        <>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => handleOpenEdit(doc)}
                            className="h-7 w-7 p-0 text-slate-500 hover:text-[#88131B]"
                            title="Edit Dokumen"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setDeletingDoc(doc)}
                            className="h-7 w-7 p-0 text-slate-400 hover:text-red-600"
                            title="Hapus Dokumen"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={7} className="text-center py-8 text-xs text-slate-400">
                  Tidak ada berkas dokumen yang tersimpan.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
        <PaginationBar meta={dokumenData?.meta} onPageChange={setPage} disabled={isLoading} />
      </Card>

      {/* MODAL UNGGAH DOKUMEN (KASUB) */}
      <Dialog
        open={isUploadOpen}
        onOpenChange={(open) => {
          if (uploadMutation.isPending) return
          if (!open) {
            resetForm()
          }
          setIsUploadOpen(open)
        }}
      >
        <DialogContent className="sm:max-w-md rounded-2xl p-6">
          <DialogHeader className="space-y-1">
            <DialogTitle className="text-lg font-bold text-slate-900">
              Unggah Dokumen Privat
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Unggah dokumen resmi (PDF atau gambar, maksimal 10 MB).
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmitUpload} className="space-y-3.5 pt-2 text-xs">
            <div className="space-y-1">
              <label className="font-semibold text-slate-700">
                Unit Pemilik (Subbidang)
              </label>
              <Select value={formUnitId} onValueChange={setFormUnitId}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Pilih subbidang" />
                </SelectTrigger>
                <SelectContent>
                  {selectableUnits.map((u) => (
                    <SelectItem key={u.id} value={String(u.id)}>{formatUnitOptionLabel(u, true)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {formErrors.unit_pemilik_id && <p className="text-[11px] text-red-600">{formErrors.unit_pemilik_id}</p>}
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Judul Dokumen</label>
              <Input
                required
                placeholder="Contoh: Dokumen Standar Operasional Server 2026"
                value={formJudul}
                onChange={(e) => setFormJudul(e.target.value)}
                className="h-9 text-xs"
              />
              {formErrors.judul && <p className="text-[11px] text-red-600">{formErrors.judul}</p>}
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Jenis Dokumen</label>
              <Input
                required
                placeholder="Misal: SOP, BUKTI_DUKUNG, KEBIJAKAN"
                value={formJenis}
                onChange={(e) => setFormJenis(e.target.value.toUpperCase())}
                className="h-9 text-xs font-mono"
              />
              {formErrors.jenis && <p className="text-[11px] text-red-600">{formErrors.jenis}</p>}
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Pilih Berkas File (PDF/Gambar)</label>
              <Input
                ref={fileInputRef}
                type="file"
                required
                accept=".pdf,.jpg,.jpeg,.png,.webp"
                onChange={(e) => {
                  const selectedFile = e.target.files?.[0] ?? null
                  setFormFile(selectedFile)
                }}
                className="h-9 text-xs file:mr-3 file:py-1 file:px-2 file:rounded-md file:border-0 file:text-xs file:bg-slate-100"
              />
              {formFile && (
                <p className="text-[10px] text-slate-500 font-mono">
                  {formFile.name} ({formatFileSize(formFile.size)})
                </p>
              )}
              {formErrors.file && <p className="text-[11px] text-red-600">{formErrors.file}</p>}
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={uploadMutation.isPending}
                onClick={() => {
                  resetForm()
                  setIsUploadOpen(false)
                }}
              >
                Batal
              </Button>
              <Button type="submit" disabled={uploadMutation.isPending} size="sm" className="bg-[#88131B] hover:bg-[#6E0E15] text-white">
                {uploadMutation.isPending ? 'Mengunggah...' : 'Unggah Dokumen'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL PRATINJAU DOKUMEN PRIVAT (EYE) */}
      <Dialog open={!!previewDoc} onOpenChange={(open) => { if (!open) closePreviewModal() }}>
        <DialogContent className="sm:max-w-3xl rounded-2xl p-6 max-h-[90vh] overflow-y-auto">
          <DialogHeader className="space-y-1">
            <DialogTitle className="text-lg font-bold text-slate-900">
              Pratinjau Dokumen Privat
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500 font-mono">
              {previewDoc?.kode} &bull; {previewDoc?.nama_file_asli}
            </DialogDescription>
          </DialogHeader>

          {previewDoc && (
            <div className="space-y-4 pt-1 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <div>
                  <span className="text-[11px] text-slate-400 block">Judul Dokumen</span>
                  <span className="font-semibold text-slate-900">{previewDoc.judul}</span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-400 block">Jenis</span>
                  <span className="font-mono font-semibold text-slate-800">{previewDoc.jenis}</span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-400 block">Unit Pemilik</span>
                  <span className="font-semibold text-slate-800">{previewDoc.unit_pemilik?.nama || '-'}</span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-400 block">Ukuran</span>
                  <span className="font-mono text-slate-700">{formatFileSize(previewDoc.ukuran_byte ?? previewDoc.ukuran_file)}</span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-400 block">Status Pemeriksaan</span>
                  <span className="font-semibold text-slate-800">{previewDoc.status_pemeriksaan || '-'}</span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-400 block">Diunggah Pada</span>
                  <span className="text-slate-700">
                    {previewDoc.dibuat_pada ? new Date(previewDoc.dibuat_pada).toLocaleString('id-ID') : '-'}
                  </span>
                </div>
                <div className="col-span-2 sm:col-span-3 pt-1 border-t border-slate-200/80">
                  <span className="text-[11px] text-slate-400 block">Integritas Checksum (SHA-256)</span>
                  <span className="font-mono text-[11px] text-slate-700 break-all select-all">
                    {previewDoc.checksum_sha256 || '-'}
                  </span>
                </div>
              </div>

              {isPreviewLoading ? (
                <div className="h-[50vh] rounded-xl border bg-slate-50/70 p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <Skeleton className="h-5 w-48 rounded-lg" />
                    <Skeleton className="h-5 w-24 rounded-full" />
                  </div>
                  <Skeleton className="h-full w-full rounded-xl" />
                </div>
              ) : previewError ? (
                <div className="p-6 text-center rounded-xl border border-red-200 bg-red-50 text-red-700">
                  {previewError}
                </div>
              ) : previewUrl ? (
                previewDoc.mime_type?.includes('pdf') ||
                previewDoc.ekstensi?.toLowerCase() === 'pdf' ? (
                  <iframe
                    src={previewUrl}
                    title={previewDoc.judul}
                    className="h-[65vh] w-full rounded-xl border border-slate-200 bg-white"
                  />
                ) : (
                  <img
                    src={previewUrl}
                    alt={previewDoc.judul}
                    className="max-h-[65vh] mx-auto rounded-xl object-contain border border-slate-200 bg-slate-50"
                  />
                )
              ) : null}

              {canExamine && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-[#88131B]" />
                      <span className="text-xs font-bold text-slate-900">
                        Panel Pemeriksaan &amp; Verifikasi Dokumen
                      </span>
                    </div>
                    <Badge
                      variant={
                        previewDoc.status_pemeriksaan === 'DITERIMA'
                          ? 'success'
                          : previewDoc.status_pemeriksaan === 'DITOLAK'
                            ? 'destructive'
                            : 'warning'
                      }
                      className="text-[10px]"
                    >
                      {previewDoc.status_pemeriksaan || 'MENUNGGU_PEMERIKSAAN'}
                    </Badge>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-slate-700">
                      Catatan Pemeriksaan (Wajib diisi jika menolak)
                    </label>
                    <Input
                      placeholder="Contoh: Dokumen sesuai / berkas tidak terbaca..."
                      value={examineCatatan}
                      onChange={(e) => setExamineCatatan(e.target.value)}
                      className="h-9 text-xs bg-white"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={examineMutation.isPending}
                      onClick={() => {
                        if (!examineCatatan.trim()) {
                          toast.error('Catatan alasan wajib diisi jika dokumen ditolak.')
                          return
                        }
                        examineMutation.mutate({
                          id: previewDoc.id,
                          status_pemeriksaan: 'DITOLAK',
                          catatan: examineCatatan,
                        })
                      }}
                      className="h-8 text-xs text-red-700 border-red-200 hover:bg-red-50 gap-1.5"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      Tolak Dokumen
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={examineMutation.isPending}
                      onClick={() =>
                        examineMutation.mutate({
                          id: previewDoc.id,
                          status_pemeriksaan: 'DITERIMA',
                          catatan: examineCatatan,
                        })
                      }
                      className="h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {examineMutation.isPending ? 'Memproses...' : 'ACC / Terima Dokumen'}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}

          <DialogFooter className="pt-2">
            {previewDoc && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  downloadAuthenticatedFile(
                    `/dokumen/${previewDoc.id}/download`,
                    previewDoc.nama_file_asli || `Dokumen_${previewDoc.id}.pdf`
                  )
                }
                className="gap-1.5"
              >
                <Download className="w-3.5 h-3.5" /> Unduh
              </Button>
            )}
            <Button type="button" size="sm" onClick={closePreviewModal}>
              Tutup
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL EDIT DOKUMEN PRIVAT (KASUB) */}
      <Dialog
        open={!!editingDoc}
        onOpenChange={(open) => {
          if (updateMutation.isPending) return
          if (!open) closeEditModal()
        }}
      >
        <DialogContent className="sm:max-w-md rounded-2xl p-6">
          <DialogHeader className="space-y-1">
            <DialogTitle className="text-lg font-bold text-slate-900">
              Edit Dokumen Privat
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500 font-mono">
              {editingDoc?.kode} &bull; {editingDoc?.nama_file_asli}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmitEdit} className="space-y-3.5 pt-2 text-xs">
            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Judul Dokumen</label>
              <Input
                required
                value={editJudul}
                onChange={(e) => setEditJudul(e.target.value)}
                className="h-9 text-xs"
              />
              {editErrors.judul && <p className="text-[11px] text-red-600">{editErrors.judul}</p>}
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Jenis Dokumen</label>
              <Input
                required
                value={editJenis}
                onChange={(e) => setEditJenis(e.target.value.toUpperCase())}
                className="h-9 text-xs font-mono"
              />
              {editErrors.jenis && <p className="text-[11px] text-red-600">{editErrors.jenis}</p>}
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Ganti Berkas File (Opsional)</label>
              <Input
                ref={editFileInputRef}
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,.webp"
                onChange={(e) => setEditFile(e.target.files?.[0] ?? null)}
                className="h-9 text-xs file:mr-3 file:py-1 file:px-2 file:rounded-md file:border-0 file:text-xs file:bg-slate-100"
              />
              {editFile && (
                <p className="text-[10px] text-slate-500 font-mono">
                  {editFile.name} ({formatFileSize(editFile.size)})
                </p>
              )}
              {editErrors.file && <p className="text-[11px] text-red-600">{editErrors.file}</p>}
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={updateMutation.isPending}
                onClick={closeEditModal}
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

      {/* DIALOG KONFIRMASI HAPUS DOKUMEN (KASUB) */}
      <Dialog
        open={!!deletingDoc}
        onOpenChange={(open) => {
          if (deleteMutation.isPending) return
          if (!open) setDeletingDoc(null)
        }}
      >
        <DialogContent className="sm:max-w-md rounded-2xl p-6">
          <DialogHeader className="space-y-1">
            <DialogTitle className="text-lg font-bold text-slate-900">
              Hapus Dokumen Privat
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Apakah Anda yakin ingin menghapus dokumen{' '}
              <span className="font-semibold text-slate-800">{deletingDoc?.judul}</span>{' '}
              (<span className="font-mono">{deletingDoc?.kode}</span>)? Berkas fisik akan dihapus permanen.
            </DialogDescription>
          </DialogHeader>

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={deleteMutation.isPending}
              onClick={() => setDeletingDoc(null)}
            >
              Batal
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={deleteMutation.isPending}
              onClick={() => {
                if (deletingDoc) deleteMutation.mutate(deletingDoc.id)
              }}
              className="bg-red-600 hover:bg-red-700 text-white"
            >
              {deleteMutation.isPending ? 'Menghapus...' : 'Ya, Hapus'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
