import React, { useEffect, useRef, useState } from 'react'
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query'
import { LIVE_POLL_NORMAL, LIVE_POLL_FAST, invalidateSimrisDomains } from '@/lib/realtime'
import { api, getApiErrorMessage, parseConflictError, parseValidationErrors } from '@/lib/api'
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
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { toast } from 'sonner'
import {
  Database,
  Plus,
  Search,
  Filter,
  Eye,
  Edit,
  Trash2,
  Lock,
  UserPlus,
  Clock,
  ShieldCheck,
  AlertCircle,
  Calendar,
  Layers,
  Image as ImageIcon,
  Video as VideoIcon,
  X,
  RefreshCw,
} from 'lucide-react'
import type {
  ApiResponse,
  PaginatedResponse,
  Aset,
  AsetKondisi,
  AsetStatus,
  UnitOrganisasi,
} from '@/types/simris'
import { sortUnitsHierarchically, formatUnitOptionLabel } from '@/lib/unitSort'
import { sortKategoriTwoLevel, formatKategoriOptionLabel } from '@/lib/kategoriSort'

const KONDISI_LIST: AsetKondisi[] = ['BAIK', 'RUSAK_RINGAN', 'RUSAK_BERAT']
const STATUS_LIST: AsetStatus[] = ['AKTIF', 'NONAKTIF', 'DIHAPUS']

export const AsetPage: React.FC = () => {
  const { session } = useAuth()
  const queryClient = useQueryClient()
  const role = session?.active_role || 'STAFF'
  const isKasub = role === 'KASUB'
  const canSyncInventaris = role === 'KASUB' || role === 'SUPER_ADMIN'

  // Filter & Pagination State
  const [page, setPage] = useState(1)
  const [searchQuery, setSearchQuery] = useState('')
  const [filterKategori, setFilterKategori] = useState<string>('ALL')
  const [filterKondisi, setFilterKondisi] = useState<string>('ALL')
  const [filterStatus, setFilterStatus] = useState<string>('ALL')

  // Drawer Detail & Penugasan State
  const [selectedAsetIdx, setSelectedAsetIdx] = useState<number | null>(null)
  const [isDetailOpen, setIsDetailOpen] = useState(false)
  const [detailTab, setDetailTab] = useState<'info' | 'penugasan'>('info')

  // Modal State
  const [isCreateOpen, setIsCreateOpen] = useState(false)
  const [isEditOpen, setIsEditOpen] = useState(false)
  const [editingAset, setEditingAset] = useState<any | null>(null)

  // Penugasan Form State
  const [isAssignOpen, setIsAssignOpen] = useState(false)
  const [assignPegawaiId, setAssignPegawaiId] = useState<string>('')
  const [assignTanggungJawab, setAssignTanggungJawab] = useState<string>('PENGELOLA')
  const [assignMulai, setAssignMulai] = useState<string>('')
  const [assignSelesai, setAssignSelesai] = useState<string>('')

  // Form Aset State
  const [formSumberId, setFormSumberId] = useState<string>('')
  const [formExternalId, setFormExternalId] = useState<string>('')
  const [formUnitPemilikId, setFormUnitPemilikId] = useState<string>('')
  const [formKategoriId, setFormKategoriId] = useState<string>('')
  const [formKlasifikasiId, setFormKlasifikasiId] = useState<string>('')
  const [formNama, setFormNama] = useState<string>('')
  const [formDeskripsi, setFormDeskripsi] = useState<string>('')
  const [formMerk, setFormMerk] = useState<string>('')
  const [formNomorSeri, setFormNomorSeri] = useState<string>('')
  const [formJumlah, setFormJumlah] = useState<number>(1)
  const [formKondisi, setFormKondisi] = useState<AsetKondisi>('BAIK')
  const [formLokasi, setFormLokasi] = useState<string>('')
  const [formTanggalPengadaan, setFormTanggalPengadaan] = useState<string>('')
  const [formStatus, setFormStatus] = useState<AsetStatus>('AKTIF')
  const [formErrors, setFormErrors] = useState<Record<string, string>>({})
  const [formBuktiFile, setFormBuktiFile] = useState<File | null>(null)
  const [formBuktiPreviewUrl, setFormBuktiPreviewUrl] = useState<string | null>(null)
  const [formBuktiPreviewTipe, setFormBuktiPreviewTipe] = useState<'image' | 'video' | null>(null)
  const [formBuktiNama, setFormBuktiNama] = useState<string | null>(null)
  const [formBuktiSize, setFormBuktiSize] = useState<number | null>(null)
  const [hapusBuktiKondisi, setHapusBuktiKondisi] = useState<boolean>(false)
  const [previewMediaAset, setPreviewMediaAset] = useState<any | null>(null)
  const createFileInputRef = useRef<HTMLInputElement | null>(null)
  const editFileInputRef = useRef<HTMLInputElement | null>(null)

  // 1. Fetch Masters for Dropdown
  const { data: sumberList = [] } = useQuery({
    queryKey: ['aset-sumber-list'],
    queryFn: async () => {
      const res = await api.get<ApiResponse<any[]>>('/sumber-aset')
      return res.data.data
    },
  })

  const { data: kategoriList = [] } = useQuery({
    queryKey: ['aset-kategori-list'],
    queryFn: async () => {
      const res = await api.get<ApiResponse<any[]>>('/kategori-aset')
      return res.data.data
    },
  })

  const sortedKategoriList = React.useMemo(
    () => sortKategoriTwoLevel(kategoriList),
    [kategoriList]
  )

  const { data: klasifikasiList = [] } = useQuery({
    queryKey: ['aset-klasifikasi-list'],
    queryFn: async () => {
      const res = await api.get<ApiResponse<any[]>>('/klasifikasi-informasi')
      return res.data.data
    },
  })

  const { data: rawUnitsList = [] } = useQuery({
    queryKey: ['aset-units-list'],
    queryFn: async () => {
      const res = await api.get<ApiResponse<UnitOrganisasi[]>>('/unit-organisasi')
      return res.data.data
    },
  })

  const unitsList = React.useMemo(() => sortUnitsHierarchically(rawUnitsList), [rawUnitsList])
  const subbidangUnits = React.useMemo(() => {
    const allowed = unitsList.filter((u) => u.aktif && (u.jenis === 'SUBBIDANG' || u.jenis === 'SUBBAGIAN'))
    if (role === 'KASUB' && session?.role_scope?.unit_id) {
      const own = allowed.filter((u) => u.id === session.role_scope?.unit_id)
      if (own.length > 0) return own
    }
    return allowed
  }, [unitsList, role, session?.role_scope?.unit_id])

  useEffect(() => {
    if (!isCreateOpen) return

    if (!formSumberId && sumberList.length > 0) {
      setFormSumberId(String(sumberList[0].id))
    }
    if (!formKategoriId && sortedKategoriList.length > 0) {
      setFormKategoriId(String(sortedKategoriList[0].item.id))
    }
    if (!formKlasifikasiId && klasifikasiList.length > 0) {
      setFormKlasifikasiId(String(klasifikasiList[0].id))
    }

    if (subbidangUnits.length === 0) return

    const roleUnitId = session?.role_scope?.unit_id
    const matchedRoleUnit = roleUnitId
      ? subbidangUnits.find((u) => u.id === roleUnitId)
      : undefined

    if (!formUnitPemilikId || !subbidangUnits.some((u) => String(u.id) === formUnitPemilikId)) {
      setFormUnitPemilikId(matchedRoleUnit ? String(matchedRoleUnit.id) : String(subbidangUnits[0].id))
    }
  }, [
    isCreateOpen,
    sumberList,
    sortedKategoriList,
    klasifikasiList,
    subbidangUnits,
    session?.role_scope?.unit_id,
    formSumberId,
    formKategoriId,
    formKlasifikasiId,
    formUnitPemilikId,
  ])

  useEffect(() => {
    return () => {
      if (formBuktiPreviewUrl && formBuktiPreviewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(formBuktiPreviewUrl)
      }
    }
  }, [formBuktiPreviewUrl])

  // 2. Fetch Aset List
  const { data: asetData, isLoading } = useQuery({
    queryKey: ['aset-list', page, searchQuery, filterKategori, filterKondisi, filterStatus],
    placeholderData: keepPreviousData,
    refetchInterval: LIVE_POLL_NORMAL,
    queryFn: async () => {
      const params: Record<string, any> = { page }
      if (searchQuery) params.q = searchQuery
      if (filterKategori !== 'ALL') params.kategori_id = filterKategori
      if (filterKondisi !== 'ALL') params.kondisi = filterKondisi
      if (filterStatus !== 'ALL') params.status = filterStatus
      const res = await api.get<PaginatedResponse<any>>('/aset', { params })
      return res.data
    },
  })

  // 3. Fetch Detail Aset (idx)
  const { data: detailAset, isLoading: isDetailLoading } = useQuery({
    queryKey: ['aset-detail', selectedAsetIdx],
    enabled: selectedAsetIdx !== null,
    queryFn: async () => {
      const res = await api.get<ApiResponse<any>>(`/aset/${selectedAsetIdx}`)
      return res.data.data
    },
  })

  // 4. Fetch Penugasan Aset (idx)
  const { data: penugasanList = [], isLoading: isPenugasanLoading } = useQuery({
    queryKey: ['aset-penugasan', selectedAsetIdx],
    enabled: selectedAsetIdx !== null && detailTab === 'penugasan',
    queryFn: async () => {
      const res = await api.get<ApiResponse<any>>(`/aset/${selectedAsetIdx}/penugasan`)
      return res.data.data
    },
  })

  // 5. Fetch Pegawai for Assignment
  const { data: pegawaiList = [] } = useQuery({
    queryKey: ['pegawai-for-assign'],
    enabled: isAssignOpen,
    queryFn: async () => {
      const res = await api.get<PaginatedResponse<any>>('/pegawai', { params: { per_page: 100, aktif: 1 } })
      return res.data.data || []
    },
  })

  const parseServerErrorPayload = (err: any): { message?: string; errors?: Record<string, string[] | string>; rawText?: string } | null => {
    const data = err?.response?.data
    if (!data) return null
    if (typeof data === 'object') return data
    if (typeof data === 'string') {
      const trimmed = data.trim()
      const jsonStart = trimmed.lastIndexOf('{"')
      if (jsonStart !== -1) {
        try {
          const parsed = JSON.parse(trimmed.slice(jsonStart))
          if (parsed && typeof parsed === 'object') {
            return { ...parsed, rawText: trimmed }
          }
        } catch {
          // ignore malformed trailing json
        }
      }
      return { rawText: trimmed }
    }
    return null
  }

  const extractValidationErrors = (err: any): Record<string, string> => {
    const parsed = parseValidationErrors(err)
    if (Object.keys(parsed).length > 0) return parsed

    const payload = parseServerErrorPayload(err)
    if (payload?.errors && typeof payload.errors === 'object') {
      const result: Record<string, string> = {}
      for (const [field, messages] of Object.entries(payload.errors)) {
        if (Array.isArray(messages) && typeof messages[0] === 'string') {
          result[field] = messages[0]
        } else if (typeof messages === 'string' && messages.trim() !== '') {
          result[field] = messages
        }
      }
      return result
    }

    return {}
  }

  const extractMutationErrorMessage = (err: any, fallback: string) => {
    const payload = parseServerErrorPayload(err)
    const rawErrors = payload?.errors
    const firstErr =
      rawErrors && typeof rawErrors === 'object'
        ? Object.values(rawErrors)
            .flat()
            .find((msg): msg is string => typeof msg === 'string' && msg.trim() !== '')
        : undefined
    const serverMsg =
      typeof payload?.message === 'string' && payload.message.trim() !== ''
        ? payload.message.trim()
        : undefined

    if (firstErr) return firstErr
    if (serverMsg) return serverMsg

    if (payload?.rawText) {
      if (payload.rawText.includes('unable to create a temporary file') || payload.rawText.includes('File upload error')) {
        return 'Server gagal membuat file sementara untuk unggahan. Pastikan folder temp PHP/server aktif dan restart backend.'
      }
      if (payload.rawText.includes('POST Content-Length') || payload.rawText.includes('exceeds the limit')) {
        return 'Ukuran total data unggahan melebihi batas server PHP.'
      }
    }

    return getApiErrorMessage(err, fallback)
  }

  // 6. Mutations
  const syncInventarisMutation = useMutation({
    mutationFn: async () => {
      const res = await api.post('/aset/sync-inventaris')
      return res.data
    },
    onSuccess: (res: any) => {
      toast.success(res?.message || 'Sinkronisasi inventaris berhasil.')
      invalidateSimrisDomains(queryClient, ['aset', 'dashboard'])
    },
    onError: (err: any) => {
      toast.error(getApiErrorMessage(err, 'Gagal menyinkronkan data dari inventaris.'))
    },
  })

  const createMutation = useMutation({
    mutationFn: async (formData: FormData) => {
      return await api.post('/aset', formData)
    },
    onSuccess: () => {
      toast.success('Aset informasi baru berhasil ditambahkan.')
      invalidateSimrisDomains(queryClient, ['aset', 'dashboard'])
      setIsCreateOpen(false)
      resetForm()
    },
    onError: (err) => {
      const valErrors = extractValidationErrors(err)
      setFormErrors(valErrors)
      toast.error(extractMutationErrorMessage(err, 'Gagal menambahkan aset informasi.'))
    },
  })

  const updateMutation = useMutation({
    mutationFn: async ({ idx, formData }: { idx: number; formData: FormData }) => {
      return await api.post(`/aset/${idx}`, formData)
    },
    onSuccess: () => {
      toast.success('Perubahan aset informasi berhasil disimpan.')
      invalidateSimrisDomains(queryClient, ['aset', 'dashboard'])
      setIsEditOpen(false)
      resetForm()
    },
    onError: (err) => {
      const valErrors = extractValidationErrors(err)
      setFormErrors(valErrors)
      toast.error(extractMutationErrorMessage(err, 'Gagal menyimpan perubahan aset.'))
    },
  })

  const deleteMutation = useMutation({
    mutationFn: async (idx: number) => {
      return await api.delete(`/aset/${idx}`)
    },
    onSuccess: () => {
      toast.success('Aset berhasil dihapus.')
      invalidateSimrisDomains(queryClient, ['aset', 'dashboard'])
      setIsDetailOpen(false)
    },
    onError: (err) => {
      const conflict = parseConflictError(err)
      toast.error(conflict.message)
    },
  })

  const assignMutation = useMutation({
    mutationFn: async ({ idx, payload }: { idx: number; payload: any }) => {
      return await api.post(`/aset/${idx}/penugasan`, payload)
    },
    onSuccess: () => {
      toast.success('Penugasan aset kepada pegawai berhasil dicatat.')
      invalidateSimrisDomains(queryClient, ['aset'])
      setIsAssignOpen(false)
      setAssignPegawaiId('')
    },
    onError: (err) => {
      const conflict = parseConflictError(err)
      toast.error(conflict.message)
    },
  })

  const endAssignMutation = useMutation({
    mutationFn: async ({ penugasanId, tanggalSelesai }: { penugasanId: number; tanggalSelesai: string }) => {
      return await api.patch(`/penugasan-aset/${penugasanId}/akhiri`, { tanggal_selesai: tanggalSelesai })
    },
    onSuccess: () => {
      toast.success('Penugasan aset telah diakhiri.')
      invalidateSimrisDomains(queryClient, ['aset'])
    },
    onError: (err) => {
      const conflict = parseConflictError(err)
      toast.error(conflict.message)
    },
  })

  const resetForm = () => {
    setFormSumberId('')
    setFormExternalId('')
    setFormUnitPemilikId('')
    setFormKategoriId('')
    setFormKlasifikasiId('')
    setFormNama('')
    setFormDeskripsi('')
    setFormMerk('')
    setFormNomorSeri('')
    setFormJumlah(1)
    setFormKondisi('BAIK')
    setFormLokasi('')
    setFormTanggalPengadaan('')
    setFormStatus('AKTIF')
    setFormErrors({})
    setFormBuktiFile(null)
    setFormBuktiPreviewUrl(null)
    setFormBuktiPreviewTipe(null)
    setFormBuktiNama(null)
    setFormBuktiSize(null)
    setHapusBuktiKondisi(false)
    if (createFileInputRef.current) createFileInputRef.current.value = ''
    if (editFileInputRef.current) editFileInputRef.current.value = ''
    setEditingAset(null)
  }

  const formatMediaSize = (bytes?: number | null) => {
    if (!bytes) return ''
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`
    return `${(bytes / 1048576).toFixed(2)} MB`
  }

  const handleBuktiFileChange = (
    e: React.ChangeEvent<HTMLInputElement>,
    inputRef: React.RefObject<HTMLInputElement | null>
  ) => {
    const file = e.target.files?.[0] ?? null
    if (!file) return

    if (file.size > 50 * 1024 * 1024) {
      toast.error('Ukuran bukti foto/video maksimal 50 MB.')
      if (inputRef.current) inputRef.current.value = ''
      return
    }

    const isVideo =
      file.type.startsWith('video/') || /\.(mp4|webm|mov)$/i.test(file.name)
    setFormBuktiFile(file)
    setFormBuktiPreviewUrl(URL.createObjectURL(file))
    setFormBuktiPreviewTipe(isVideo ? 'video' : 'image')
    setFormBuktiNama(file.name)
    setFormBuktiSize(file.size)
    setHapusBuktiKondisi(false)
  }

  const handleRemoveBukti = (inputRef: React.RefObject<HTMLInputElement | null>) => {
    setFormBuktiFile(null)
    setFormBuktiPreviewUrl(null)
    setFormBuktiPreviewTipe(null)
    setFormBuktiNama(null)
    setFormBuktiSize(null)
    setHapusBuktiKondisi(true)
    if (inputRef.current) inputRef.current.value = ''
  }

  const renderBuktiKondisiField = (inputRef: React.RefObject<HTMLInputElement | null>) => (
    <div className="space-y-1.5">
      <label className="font-semibold text-slate-700">
        Bukti Kondisi Aset (Foto / Video &mdash; Opsional)
      </label>
      <Input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime"
        onChange={(e) => handleBuktiFileChange(e, inputRef)}
        className="h-9 text-xs file:mr-3 file:py-1 file:px-2 file:rounded-md file:border-0 file:text-xs file:bg-slate-100"
      />
      <p className="text-[11px] text-slate-400">
        Format JPG, PNG, WEBP, MP4, WEBM, atau MOV (maksimal 50 MB).
      </p>

      {formBuktiPreviewUrl && (
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 space-y-2">
          {formBuktiPreviewTipe === 'video' ? (
            <video
              src={formBuktiPreviewUrl}
              controls
              className="max-h-48 w-full rounded-xl bg-black"
            />
          ) : (
            <img
              src={formBuktiPreviewUrl}
              alt={formBuktiNama || 'Bukti Kondisi Aset'}
              className="max-h-48 w-full rounded-xl object-cover border border-slate-200"
            />
          )}

          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-mono text-slate-600 truncate">
              {formBuktiNama || 'Bukti terlampir'}
              {formBuktiSize ? ` (${formatMediaSize(formBuktiSize)})` : ''}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => handleRemoveBukti(inputRef)}
              className="h-7 px-2 text-[11px] text-red-600 border-red-200 hover:bg-red-50 shrink-0 gap-1"
            >
              <X className="w-3 h-3" />
              Hapus Bukti
            </Button>
          </div>
        </div>
      )}

      {formErrors.bukti_kondisi && (
        <p className="text-[11px] text-red-600">{formErrors.bukti_kondisi}</p>
      )}
    </div>
  )

  const handleOpenCreate = () => {
    resetForm()
    if (sumberList.length > 0) setFormSumberId(String(sumberList[0].id))
    if (sortedKategoriList.length > 0) setFormKategoriId(String(sortedKategoriList[0].item.id))
    if (klasifikasiList.length > 0) setFormKlasifikasiId(String(klasifikasiList[0].id))
    const roleUnitId = session?.role_scope?.unit_id
    const matchedRoleUnit = roleUnitId
      ? subbidangUnits.find((u) => u.id === roleUnitId)
      : undefined
    if (matchedRoleUnit) {
      setFormUnitPemilikId(String(matchedRoleUnit.id))
    } else if (subbidangUnits.length > 0) {
      setFormUnitPemilikId(String(subbidangUnits[0].id))
    }
    setFormTanggalPengadaan(new Date().toISOString().split('T')[0])
    setIsCreateOpen(true)
  }

  const handleOpenEdit = (a: any) => {
    resetForm()
    setEditingAset(a)
    setFormSumberId(String(a.sumber_id))
    setFormExternalId(a.external_id || '')
    setFormUnitPemilikId(String(a.unit_pemilik_id))
    setFormKategoriId(String(a.kategori_id))
    setFormKlasifikasiId(String(a.klasifikasi_informasi_id))
    setFormNama(a.nama)
    setFormDeskripsi(a.deskripsi || '')
    setFormMerk(a.merk || '')
    setFormNomorSeri(a.nomor_seri || '')
    setFormJumlah(a.jumlah || 1)
    setFormKondisi(a.kondisi || 'BAIK')
    setFormLokasi(a.lokasi || '')
    setFormTanggalPengadaan(a.tanggal_pengadaan ? a.tanggal_pengadaan.split('T')[0] : '')
    setFormStatus(a.status || 'AKTIF')
    if (a.bukti_kondisi_url) {
      setFormBuktiPreviewUrl(a.bukti_kondisi_url)
      setFormBuktiPreviewTipe(a.bukti_kondisi_tipe || null)
      setFormBuktiNama(a.bukti_kondisi_nama || null)
      setFormBuktiSize(null)
    }
    setIsEditOpen(true)
  }

  const handleSubmitCreate = (e: React.FormEvent) => {
    e.preventDefault()
    if (createMutation.isPending) return
    if (formBuktiFile && formBuktiFile.size > 50 * 1024 * 1024) {
      toast.error('Ukuran bukti foto/video maksimal 50 MB.')
      return
    }

    const trimmedNama = formNama.trim()
    const trimmedDeskripsi = formDeskripsi.trim()
    const trimmedMerk = formMerk.trim()
    const trimmedLokasi = formLokasi.trim()
    const trimmedSeri = formNomorSeri.trim()

    const localErrors: Record<string, string> = {}
    if (!trimmedNama) localErrors.nama = 'Nama aset wajib diisi.'
    else if (trimmedNama.length > 255) localErrors.nama = 'Nama aset maksimal 255 karakter.'
    if (!trimmedDeskripsi) localErrors.deskripsi = 'Deskripsi aset wajib diisi.'
    if (!formSumberId) localErrors.sumber_id = 'Sumber aset wajib dipilih.'
    if (!formKategoriId) localErrors.kategori_id = 'Kategori aset wajib dipilih.'
    if (!formKlasifikasiId) localErrors.klasifikasi_informasi_id = 'Klasifikasi informasi wajib dipilih.'
    if (!formUnitPemilikId) localErrors.unit_pemilik_id = 'Unit pemilik aset wajib dipilih.'
    if (!trimmedMerk) localErrors.merk = 'Merk / tipe wajib diisi.'
    else if (trimmedMerk.length > 150) localErrors.merk = 'Merk / tipe maksimal 150 karakter.'
    if (!trimmedLokasi) localErrors.lokasi = 'Lokasi penempatan wajib diisi.'
    else if (trimmedLokasi.length > 255) localErrors.lokasi = 'Lokasi penempatan maksimal 255 karakter.'

    if (Object.keys(localErrors).length > 0) {
      setFormErrors(localErrors)
      toast.error(Object.values(localErrors)[0])
      return
    }

    setFormErrors({})

    const fd = new FormData()
    fd.append('sumber_id', formSumberId)
    if (formExternalId) fd.append('external_id', formExternalId)
    fd.append('unit_pemilik_id', formUnitPemilikId)
    fd.append('kategori_id', formKategoriId)
    fd.append('klasifikasi_informasi_id', formKlasifikasiId)
    fd.append('nama', trimmedNama)
    fd.append('deskripsi', trimmedDeskripsi)
    fd.append('merk', trimmedMerk)
    if (trimmedSeri) fd.append('nomor_seri', trimmedSeri)
    fd.append('jumlah', String(Math.max(1, Number(formJumlah) || 1)))
    fd.append('kondisi', formKondisi)
    fd.append('lokasi', trimmedLokasi)
    fd.append('tanggal_pengadaan', formTanggalPengadaan)
    fd.append('status', formStatus || 'AKTIF')
    if (formBuktiFile) {
      fd.append('bukti_kondisi', formBuktiFile)
    }

    createMutation.mutate(fd)
  }

  const handleSubmitEdit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingAset || updateMutation.isPending) return
    if (formBuktiFile && formBuktiFile.size > 50 * 1024 * 1024) {
      toast.error('Ukuran bukti foto/video maksimal 50 MB.')
      return
    }
    setFormErrors({})

    const isExternal = editingAset.external_id !== null
    const fd = new FormData()
    fd.append('_method', 'PUT')
    fd.append('kategori_id', formKategoriId)
    fd.append('klasifikasi_informasi_id', formKlasifikasiId)
    fd.append('status', formStatus)

    if (!isExternal) {
      fd.append('sumber_id', formSumberId)
      if (formExternalId) fd.append('external_id', formExternalId)
      fd.append('nama', formNama)
      fd.append('deskripsi', formDeskripsi)
      fd.append('merk', formMerk)
      if (formNomorSeri) fd.append('nomor_seri', formNomorSeri)
      fd.append('jumlah', String(formJumlah))
      fd.append('kondisi', formKondisi)
      fd.append('lokasi', formLokasi)
      fd.append('tanggal_pengadaan', formTanggalPengadaan)
    }

    if (formBuktiFile) {
      fd.append('bukti_kondisi', formBuktiFile)
    } else if (hapusBuktiKondisi) {
      fd.append('hapus_bukti_kondisi', '1')
    }

    updateMutation.mutate({ idx: editingAset.idx, formData: fd })
  }

  const handleOpenAssign = () => {
    setAssignMulai(new Date().toISOString().split('T')[0])
    setAssignSelesai('')
    setIsAssignOpen(true)
  }

  const handleSubmitAssign = (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedAsetIdx || !assignPegawaiId) return
    assignMutation.mutate({
      idx: selectedAsetIdx,
      payload: {
        pegawai_id: Number(assignPegawaiId),
        jenis_tanggung_jawab: assignTanggungJawab,
        mulai: assignMulai,
        selesai: assignSelesai || null,
      },
    })
  }

  return (
    <div className="space-y-6">
      {/* HEADER SECTION */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Database className="w-5 h-5 text-[#88131B]" />
            <h2 className="text-xl font-bold tracking-tight text-slate-900">
              Inventaris Aset Informasi
            </h2>
          </div>
          <p className="text-xs text-slate-500">
            Katalog aset hybrid (sumber internal &amp; eksternal tersinkronisasi) dengan pengawasan penugasan personel
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canSyncInventaris && (
            <Button
              variant="outline"
              onClick={() => syncInventarisMutation.mutate()}
              disabled={syncInventarisMutation.isPending}
              className="h-9 px-3.5 text-xs font-semibold gap-1.5 border-slate-200 hover:border-[#88131B] hover:text-[#88131B] bg-white shadow-2xs"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncInventarisMutation.isPending ? 'animate-spin' : ''}`} />
              <span>{syncInventarisMutation.isPending ? 'Menyinkronkan...' : 'Sinkronisasi Inventaris'}</span>
            </Button>
          )}
          {isKasub && (
            <Button
              onClick={handleOpenCreate}
              className="bg-[#88131B] hover:bg-[#6E0E15] text-white h-9 px-3.5 text-xs font-semibold gap-1.5 shadow-xs"
            >
              <Plus className="w-4 h-4" />
              <span>Tambah Aset</span>
            </Button>
          )}
        </div>
      </div>

      {/* FILTER BAR */}
      <div className="flex flex-col sm:flex-row gap-3 bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            placeholder="Cari IDX, nama aset, merk, atau nomor seri..."
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value)
              setPage(1)
            }}
            className="pl-9 h-9 text-xs"
          />
        </div>

        <div className="w-44">
          <Select
            value={filterKategori}
            onValueChange={(val) => {
              setFilterKategori(val)
              setPage(1)
            }}
          >
            <SelectTrigger className="h-9 text-xs">
              <SelectValue placeholder="Kategori" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">Semua Kategori</SelectItem>
              {sortedKategoriList.map(({ item: k, isChild }) => (
                <SelectItem key={k.id} value={String(k.id)}>
                  {formatKategoriOptionLabel(k, isChild)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="w-36">
          <Select
            value={filterKondisi}
            onValueChange={(val) => {
              setFilterKondisi(val)
              setPage(1)
            }}
          >
            <SelectTrigger className="h-9 text-xs">
              <SelectValue placeholder="Kondisi" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">Semua Kondisi</SelectItem>
              {KONDISI_LIST.map((k) => (
                <SelectItem key={k} value={k}>
                  {k}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="w-36">
          <Select
            value={filterStatus}
            onValueChange={(val) => {
              setFilterStatus(val)
              setPage(1)
            }}
          >
            <SelectTrigger className="h-9 text-xs">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">Semua Status</SelectItem>
              {STATUS_LIST.map((s) => (
                <SelectItem key={s} value={s}>
                  {s}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* TABEL ASET */}
      <Card className="border-slate-200 shadow-2xs overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-24">IDX</TableHead>
              <TableHead>Nama Aset &amp; Kategori</TableHead>
              <TableHead className="w-40">PIC Aset</TableHead>
              <TableHead className="w-32">Sumber</TableHead>
              <TableHead className="w-32">Klasifikasi</TableHead>
              <TableHead className="w-28">Kondisi</TableHead>
              <TableHead className="w-24">Status</TableHead>
              <TableHead className="w-32 text-right">Aksi</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRowsSkeleton columns={8} rows={6} />
            ) : asetData?.data && asetData.data.length > 0 ? (
              asetData.data.map((aset: any) => {
                const isExternal = aset.external_id !== null
                return (
                  <TableRow key={aset.idx}>
                    <TableCell className="font-mono tabular-nums text-xs font-bold text-slate-800">
                      {aset.idx}
                    </TableCell>
                    <TableCell className="text-xs">
                      <div className="font-semibold text-slate-900">{aset.nama}</div>
                      <div className="text-[11px] text-slate-400">
                        {aset.kategori?.nama || 'Tanpa Kategori'} &bull; Merk: {aset.merk || '-'}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Satker: {aset.unit_pemilik?.parent_unit?.nama || aset.unit_pemilik?.nama || '-'}
                      </div>
                    </TableCell>
                    <TableCell className="text-xs">
                      {aset.pic_aktif?.pegawai_nama ? (
                        <div className="space-y-0.5">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#FDF2F3] text-[#7A0C12] border border-[#7A0C12]/15">
                            {aset.pic_aktif.pegawai_nama}
                          </span>
                          {aset.pic_aktif.pegawai_nip && (
                            <div className="text-[10px] font-mono text-slate-400">
                              {aset.pic_aktif.pegawai_nip}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400 italic">Belum ditetapkan</span>
                      )}
                    </TableCell>
                    <TableCell>
                      {isExternal ? (
                        <Badge variant="accent" className="text-[10px] bg-[#FCF8E8] text-[#855B09] border-[#E5C96B] font-semibold gap-1">
                          <Lock className="w-2.5 h-2.5" /> Tersinkronisasi
                        </Badge>
                      ) : (
                        <Badge variant="secondary" className="text-[10px] text-slate-600 font-medium">
                          Internal
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="text-[10px] font-mono">
                        {aset.klasifikasi_informasi?.nama || 'BIASA'}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col items-start gap-1">
                        <span className={`text-[11px] font-semibold ${aset.kondisi === 'BAIK' ? 'text-green-700' : 'text-amber-700'}`}>
                          {aset.kondisi}
                        </span>
                        {aset.bukti_kondisi_url && (
                          <button
                            type="button"
                            onClick={() => setPreviewMediaAset(aset)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-[#88131B] hover:bg-[#FDF2F3] transition cursor-pointer"
                          >
                            {aset.bukti_kondisi_tipe === 'video' ? (
                              <>
                                <VideoIcon className="w-2.5 h-2.5" />
                                <span>Lihat Video</span>
                              </>
                            ) : (
                              <>
                                <ImageIcon className="w-2.5 h-2.5" />
                                <span>Lihat Foto</span>
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={aset.status} />
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setSelectedAsetIdx(aset.idx)
                            setIsDetailOpen(true)
                          }}
                          className="h-7 w-7 p-0 text-slate-500 hover:text-slate-900"
                          title="Lihat Rincian & Penugasan"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </Button>

                        {isKasub && (
                          <>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => handleOpenEdit(aset)}
                              className="h-7 w-7 p-0 text-slate-500 hover:text-[#88131B]"
                              title="Edit Aset"
                            >
                              <Edit className="w-3.5 h-3.5" />
                            </Button>

                            {!isExternal && (
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => {
                                  if (confirm(`Hapus aset ${aset.nama} (#${aset.idx})?`)) {
                                    deleteMutation.mutate(aset.idx)
                                  }
                                }}
                                className="h-7 w-7 p-0 text-slate-400 hover:text-red-600"
                                title="Hapus Aset"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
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
                <TableCell colSpan={7} className="text-center py-8 text-xs text-slate-400">
                  Tidak ada aset informasi yang ditemukan.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
        <PaginationBar meta={asetData?.meta} onPageChange={setPage} disabled={isLoading} />
      </Card>

      {/* DRAWER DETAIL & PENUGASAN ASET (idx) */}
      <Sheet open={isDetailOpen} onOpenChange={setIsDetailOpen}>
        <SheetContent className="w-full sm:max-w-lg p-6 overflow-y-auto">
          <SheetHeader className="space-y-1 pb-4 border-b border-slate-100">
            <SheetTitle className="text-lg font-bold text-slate-900">
              Rincian Aset #{detailAset?.idx}
            </SheetTitle>
          </SheetHeader>

          {isDetailLoading ? (
            <div className="space-y-4 pt-4">
              <Skeleton className="h-28 w-full rounded-xl" />
              <Skeleton className="h-48 w-full rounded-xl" />
            </div>
          ) : detailAset ? (
            <div className="space-y-5 pt-4">
              {detailAset.external_id && (
                <div className="p-3 rounded-xl bg-[#FCF8E8] border border-[#E5C96B] flex items-start gap-2.5 text-xs text-[#855B09]">
                  <Lock className="w-4 h-4 text-accent shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold">Aset Hasil Sinkronisasi Eksternal</span>
                    <p className="text-[11px] text-[#6C4B08] mt-0.5">
                      Atribut fisik dikunci otomatis dari sistem induk. ID Eksternal: <code>{detailAset.external_id}</code>
                    </p>
                  </div>
                </div>
              )}

              <Tabs value={detailTab} onValueChange={(v: any) => setDetailTab(v)}>
                <TabsList className="bg-slate-100 p-1 rounded-xl">
                  <TabsTrigger value="info" className="text-xs font-semibold">Informasi Teknis</TabsTrigger>
                  <TabsTrigger value="penugasan" className="text-xs font-semibold">Penugasan Personel</TabsTrigger>
                </TabsList>

                {/* TAB INFO TEKNIS */}
                <TabsContent value="info" className="space-y-4 pt-3 text-xs">
                  <div className="p-4 rounded-xl bg-slate-50 border space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-mono tabular-nums font-bold text-slate-800">IDX #{detailAset.idx}</span>
                      <StatusBadge status={detailAset.status} />
                    </div>
                    <h3 className="font-extrabold text-sm text-slate-900">{detailAset.nama}</h3>
                    <p className="text-slate-600 leading-relaxed">{detailAset.deskripsi}</p>
                  </div>

                  <div className="grid grid-cols-2 gap-3 p-4 rounded-xl border text-xs">
                    <div>
                      <span className="text-slate-400 block text-[11px]">Kategori:</span>
                      <span className="font-semibold text-slate-800">{detailAset.kategori?.nama || '-'}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[11px]">Klasifikasi Informasi:</span>
                      <span className="font-semibold text-slate-800">{detailAset.klasifikasi_informasi?.nama || '-'}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[11px]">Merk &amp; Tipe:</span>
                      <span className="font-semibold text-slate-800">{detailAset.merk}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[11px]">Nomor Seri:</span>
                      <span className="font-mono text-slate-800">{detailAset.nomor_seri || '-'}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[11px]">Jumlah &amp; Kondisi:</span>
                      <span className="font-semibold text-slate-800">{detailAset.jumlah} unit ({detailAset.kondisi})</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[11px]">Lokasi Penempatan:</span>
                      <span className="font-semibold text-slate-800">{detailAset.lokasi}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[11px]">Satker / Unit Pemilik:</span>
                      <span className="font-semibold text-slate-800">
                        {detailAset.unit_pemilik?.parent_unit?.nama || detailAset.unit_pemilik?.nama || '-'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[11px]">PIC Aset Aktif (1 Aset 1 PIC):</span>
                      <span className="font-semibold text-[#7A0C12]">
                        {detailAset.pic_aktif?.pegawai_nama || 'Belum ditetapkan'}
                      </span>
                    </div>
                  </div>

                  {detailAset.bukti_kondisi_url && (
                    <div className="p-3.5 rounded-xl border bg-slate-50/70 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-800">Bukti Kondisi Aset</span>
                        <span className="text-[11px] font-mono text-slate-500 truncate max-w-[220px]">
                          {detailAset.bukti_kondisi_nama || '-'}
                        </span>
                      </div>
                      {detailAset.bukti_kondisi_tipe === 'video' ? (
                        <video
                          src={detailAset.bukti_kondisi_url}
                          controls
                          className="max-h-64 w-full rounded-xl bg-black"
                        />
                      ) : (
                        <img
                          src={detailAset.bukti_kondisi_url}
                          alt={detailAset.bukti_kondisi_nama || detailAset.nama}
                          className="max-h-64 w-full rounded-xl object-cover border border-slate-200"
                        />
                      )}
                    </div>
                  )}
                </TabsContent>

                {/* TAB PENUGASAN PERSONEL */}
                <TabsContent value="penugasan" className="space-y-4 pt-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-800">Personel Penanggung Jawab</span>
                    {isKasub && (
                      <Button
                        size="sm"
                        onClick={handleOpenAssign}
                        className="bg-[#88131B] hover:bg-[#6E0E15] text-white text-xs h-7 gap-1"
                      >
                        <UserPlus className="w-3.5 h-3.5" /> Tugaskan
                      </Button>
                    )}
                  </div>

                  {isPenugasanLoading ? (
                    <Skeleton className="h-28 w-full rounded-xl" />
                  ) : penugasanList && penugasanList.length > 0 ? (
                    <div className="space-y-2.5">
                      {penugasanList.map((p: any) => (
                        <div key={p.id} className="p-3 rounded-xl border bg-slate-50 flex items-center justify-between text-xs">
                          <div className="space-y-0.5">
                            <div className="font-bold text-slate-900">{p.pegawai?.nama || 'Pegawai'}</div>
                            <div className="text-[11px] text-slate-500">Peran: {p.jenis_tanggung_jawab}</div>
                            <div className="text-[10px] text-slate-400 font-mono">
                              Mulai: {p.mulai} {p.selesai ? `s.d. ${p.selesai}` : '(Aktif)'}
                            </div>
                          </div>

                          {isKasub && !p.selesai && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                const tgl = prompt('Masukkan tanggal selesai penugasan (YYYY-MM-DD):', new Date().toISOString().split('T')[0])
                                if (tgl) endAssignMutation.mutate({ penugasanId: p.id, tanggalSelesai: tgl })
                              }}
                              className="h-7 text-xs text-red-600 border-red-200 hover:bg-red-50"
                            >
                              Akhiri
                            </Button>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="p-6 text-center text-slate-400 italic border rounded-xl">
                      Belum ada penugasan pegawai pada aset ini.
                    </div>
                  )}
                </TabsContent>
              </Tabs>
            </div>
          ) : null}
        </SheetContent>
      </Sheet>

      {/* MODAL TAMBAH ASET */}
      <Dialog
        open={isCreateOpen}
        onOpenChange={(open) => {
          if (createMutation.isPending) return
          if (!open) resetForm()
          setIsCreateOpen(open)
        }}
      >
        <DialogContent className="sm:max-w-xl rounded-2xl p-6 max-h-[85vh] overflow-y-auto">
          <DialogHeader className="space-y-1">
            <DialogTitle className="text-lg font-bold text-slate-900">
              Tambah Aset Informasi
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Lengkapi spesifikasi aset baru yang dikelola langsung oleh unit Subbidang Anda.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmitCreate} className="space-y-3 pt-2 text-xs">
            {Object.keys(formErrors).length > 0 && (
              <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 space-y-0.5">
                {Object.entries(formErrors).map(([field, msg]) => (
                  <p key={field} className="text-[11px]">{msg}</p>
                ))}
              </div>
            )}

            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Nama Aset</label>
              <Input
                required
                maxLength={255}
                placeholder="Nama perangkat atau sistem"
                value={formNama}
                onChange={(e) => setFormNama(e.target.value)}
                className="h-9 text-xs"
              />
              {formErrors.nama && (
                <p className="text-[11px] text-red-600">{formErrors.nama}</p>
              )}
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Deskripsi Aset</label>
              <textarea
                required
                rows={2}
                value={formDeskripsi}
                onChange={(e) => setFormDeskripsi(e.target.value)}
                className="w-full rounded-xl border border-slate-200 p-2 text-xs focus:outline-none focus:border-[#88131B]"
              />
              {formErrors.deskripsi && (
                <p className="text-[11px] text-red-600">{formErrors.deskripsi}</p>
              )}
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Sumber Aset</label>
                <Select value={formSumberId} onValueChange={setFormSumberId}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {sumberList.map((s) => (
                      <SelectItem key={s.id} value={String(s.id)}>{s.nama}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Kategori</label>
                <Select value={formKategoriId} onValueChange={setFormKategoriId}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {sortedKategoriList.map(({ item: k, isChild }) => (
                      <SelectItem key={k.id} value={String(k.id)}>
                        {formatKategoriOptionLabel(k, isChild)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Klasifikasi Info</label>
                <Select value={formKlasifikasiId} onValueChange={setFormKlasifikasiId}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {klasifikasiList.map((kl) => (
                      <SelectItem key={kl.id} value={String(kl.id)}>{kl.nama}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Merk / Tipe</label>
                <Input required value={formMerk} onChange={(e) => setFormMerk(e.target.value)} className="h-9 text-xs" />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Nomor Seri</label>
                <Input
                  type="text"
                  maxLength={255}
                  placeholder="Contoh: SN-2026-ABC"
                  value={formNomorSeri}
                  onChange={(e) => setFormNomorSeri(e.target.value)}
                  className="h-9 text-xs font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Jumlah Unit</label>
                <Input type="number" min={1} required value={formJumlah} onChange={(e) => setFormJumlah(Number(e.target.value))} className="h-9 text-xs" />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Kondisi</label>
                <Select value={formKondisi} onValueChange={(v: any) => setFormKondisi(v)}>
                  <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {KONDISI_LIST.map((k) => (<SelectItem key={k} value={k}>{k}</SelectItem>))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Lokasi Penempatan</label>
                <Input required value={formLokasi} onChange={(e) => setFormLokasi(e.target.value)} className="h-9 text-xs" />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Tgl Pengadaan</label>
                <Input type="date" required value={formTanggalPengadaan} onChange={(e) => setFormTanggalPengadaan(e.target.value)} className="h-9 text-xs" />
              </div>
            </div>

            {renderBuktiKondisiField(createFileInputRef)}

            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Unit Pemilik (Subbidang)</label>
              <Select value={formUnitPemilikId} onValueChange={setFormUnitPemilikId}>
                <SelectTrigger className="h-9 text-xs"><SelectValue placeholder="Pilih unit pemilik" /></SelectTrigger>
                <SelectContent>
                  {subbidangUnits.map((u) => (<SelectItem key={u.id} value={String(u.id)}>{formatUnitOptionLabel(u, true)}</SelectItem>))}
                </SelectContent>
              </Select>
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setIsCreateOpen(false)}>Batal</Button>
              <Button type="submit" disabled={createMutation.isPending} size="sm" className="bg-[#88131B] hover:bg-[#6E0E15] text-white">
                {createMutation.isPending ? 'Menyimpan...' : 'Simpan Aset'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL EDIT ASET (PUT /aset/{idx}) */}
      <Dialog
        open={isEditOpen}
        onOpenChange={(open) => {
          if (updateMutation.isPending) return
          if (!open) resetForm()
          setIsEditOpen(open)
        }}
      >
        <DialogContent className="sm:max-w-lg rounded-2xl p-6 max-h-[85vh] overflow-y-auto">
          <DialogHeader className="space-y-1">
            <DialogTitle className="text-lg font-bold text-slate-900">
              Edit Aset Informasi
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Perbarui atribut aset inventaris #{editingAset?.idx}.
            </DialogDescription>
          </DialogHeader>

          {editingAset?.external_id && (
            <div className="p-3 rounded-xl bg-[#FCF8E8] border border-[#E5C96B] flex items-center gap-2 text-xs text-[#855B09]">
              <Lock className="w-4 h-4 shrink-0" />
              <span>Aset hasil sinkronisasi eksternal — atribut fisik terkunci otomatis.</span>
            </div>
          )}

          <form onSubmit={handleSubmitEdit} className="space-y-3 pt-2 text-xs">
            {Object.keys(formErrors).length > 0 && (
              <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 space-y-0.5">
                {Object.entries(formErrors).map(([field, msg]) => (
                  <p key={field} className="text-[11px]">{msg}</p>
                ))}
              </div>
            )}

            <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 border border-slate-200">
              <span className="text-slate-500 font-semibold">IDX Aset</span>
              <span className="font-mono tabular-nums font-bold text-slate-900">#{editingAset?.idx}</span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Kategori</label>
                <Select value={formKategoriId} onValueChange={setFormKategoriId}>
                  <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {kategoriList.map((k) => (<SelectItem key={k.id} value={String(k.id)}>{k.nama}</SelectItem>))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Klasifikasi Info</label>
                <Select value={formKlasifikasiId} onValueChange={setFormKlasifikasiId}>
                  <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {klasifikasiList.map((kl) => (<SelectItem key={kl.id} value={String(kl.id)}>{kl.nama}</SelectItem>))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Status Operasional</label>
              <Select value={formStatus} onValueChange={(v: any) => setFormStatus(v)}>
                <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(editingAset?.external_id
                    ? STATUS_LIST.filter((s) => s !== 'DIHAPUS')
                    : STATUS_LIST
                  ).map((s) => (<SelectItem key={s} value={s}>{s}</SelectItem>))}
                </SelectContent>
              </Select>
            </div>

            {/* Field Fisik Aset Internal */}
            {!editingAset?.external_id && (
              <>
                <div className="space-y-1">
                  <label className="font-semibold text-slate-700">Nama Aset</label>
                  <Input required maxLength={255} value={formNama} onChange={(e) => setFormNama(e.target.value)} className="h-9 text-xs" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="font-semibold text-slate-700">Merk / Tipe</label>
                    <Input required maxLength={150} value={formMerk} onChange={(e) => setFormMerk(e.target.value)} className="h-9 text-xs" />
                  </div>
                  <div className="space-y-1">
                    <label className="font-semibold text-slate-700">Nomor Seri</label>
                    <Input
                      type="text"
                      maxLength={255}
                      placeholder="Contoh: SN-2026-ABC"
                      value={formNomorSeri}
                      onChange={(e) => setFormNomorSeri(e.target.value)}
                      className="h-9 text-xs font-mono"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="font-semibold text-slate-700">Kondisi</label>
                    <Select value={formKondisi} onValueChange={(v: any) => setFormKondisi(v)}>
                      <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {KONDISI_LIST.map((k) => (<SelectItem key={k} value={k}>{k}</SelectItem>))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <label className="font-semibold text-slate-700">Lokasi</label>
                    <Input required maxLength={255} value={formLokasi} onChange={(e) => setFormLokasi(e.target.value)} className="h-9 text-xs" />
                  </div>
                </div>
              </>
            )}

            {renderBuktiKondisiField(editFileInputRef)}

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setIsEditOpen(false)}>Batal</Button>
              <Button type="submit" disabled={updateMutation.isPending} size="sm" className="bg-[#88131B] hover:bg-[#6E0E15] text-white">
                {updateMutation.isPending ? 'Menyimpan...' : 'Simpan Perubahan'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL TUGASKAN ASET KE PEGAWAI */}
      <Dialog open={isAssignOpen} onOpenChange={setIsAssignOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl p-6">
          <DialogHeader className="space-y-1">
            <DialogTitle className="text-lg font-bold text-slate-900">
              Tugaskan Aset Kepada Pegawai
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Pilih personel aparatur sebagai pemegang atau pengelola tanggung jawab aset ini.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmitAssign} className="space-y-3 pt-2 text-xs">
            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Pilih Pegawai</label>
              <Select value={assignPegawaiId} onValueChange={setAssignPegawaiId}>
                <SelectTrigger className="h-9 text-xs"><SelectValue placeholder="Pilih pegawai unit" /></SelectTrigger>
                <SelectContent>
                  {pegawaiList.map((p) => (
                    <SelectItem key={p.id} value={String(p.id)}>{p.nama} (NIP: {p.nip})</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Jenis Tanggung Jawab</label>
              <Input
                required
                placeholder="Misal: PENGELOLA, PENGGUNA, PEMEGANG"
                value={assignTanggungJawab}
                onChange={(e) => setAssignTanggungJawab(e.target.value.toUpperCase())}
                className="h-9 text-xs font-mono"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Tanggal Mulai</label>
                <Input type="date" required value={assignMulai} onChange={(e) => setAssignMulai(e.target.value)} className="h-9 text-xs" />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Tanggal Selesai (Opsional)</label>
                <Input type="date" value={assignSelesai} onChange={(e) => setAssignSelesai(e.target.value)} className="h-9 text-xs" />
              </div>
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setIsAssignOpen(false)}>Batal</Button>
              <Button type="submit" disabled={assignMutation.isPending || !assignPegawaiId} size="sm" className="bg-[#88131B] hover:bg-[#6E0E15] text-white">
                {assignMutation.isPending ? 'Menyimpan...' : 'Tetapkan Penugasan'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL PRATINJAU BUKTI FOTO / VIDEO ASET */}
      <Dialog open={!!previewMediaAset} onOpenChange={(open) => { if (!open) setPreviewMediaAset(null) }}>
        <DialogContent className="sm:max-w-xl rounded-2xl p-6">
          <DialogHeader className="space-y-1">
            <DialogTitle className="text-base font-bold text-slate-900">
              Bukti Kondisi Aset &mdash; {previewMediaAset?.nama}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500 font-mono tabular-nums">
              IDX #{previewMediaAset?.idx} &bull; {previewMediaAset?.bukti_kondisi_nama || 'Lampiran Kondisi'}
            </DialogDescription>
          </DialogHeader>

          {previewMediaAset?.bukti_kondisi_url && (
            <div className="pt-2">
              {previewMediaAset?.bukti_kondisi_tipe === 'video' ? (
                <video
                  src={previewMediaAset.bukti_kondisi_url}
                  controls
                  autoPlay
                  className="max-h-[65vh] w-full rounded-xl bg-black"
                />
              ) : (
                <img
                  src={previewMediaAset.bukti_kondisi_url}
                  alt={previewMediaAset.bukti_kondisi_nama || previewMediaAset.nama}
                  className="max-h-[65vh] w-full rounded-xl object-contain bg-slate-50 border border-slate-200"
                />
              )}
            </div>
          )}

          <DialogFooter className="pt-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setPreviewMediaAset(null)}>
              Tutup
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
