import React, { useState } from 'react'
import { useParams, useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query'
import { api, parseValidationErrors } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import { LIVE_POLL_FAST, invalidateSimrisDomains } from '@/lib/realtime'
import { getRiskLevelStyle } from '@/lib/riskColor'
import { extractPenilaianRisiko } from '@/lib/risikoNormalize'
import {
  getAsesmenReviewCycleState,
  canStaffCreateMitigationPlan,
  isKasubReviewReady,
} from '@/lib/reviewCycle'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { DetailPageSkeleton } from '@/components/shared/PageSkeleton'
import { RisikoDetailDrawer } from '@/pages/asesmen/RisikoDetailDrawer'
import { AsesmenProgressStepper } from '@/components/asesmen/AsesmenProgressStepper'
import { AsesmenReviewTimeline } from '@/components/asesmen/AsesmenReviewTimeline'
import { ReviewAsesmenModal, type ReviewKeputusan } from '@/components/asesmen/ReviewAsesmenModal'
import { RencanaProgresModal } from '@/components/asesmen/RencanaProgresModal'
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
  Send,
  RotateCcw,
  CheckCircle2,
  Clock,
  ArrowLeft,
  Building2,
  Calendar,
  Layers,
  User,
  AlertTriangle,
  ClipboardList,
  Edit2,
  History,
  FileText,
  UserCheck,
  ChevronRight,
  Sparkles,
  Download,
  FileSpreadsheet,
  Lock,
} from 'lucide-react'
import type { ApiResponse, AsesmenRisiko } from '@/types/simris'

interface AsesmenDetailPageProps {
  isStaffWorkspace?: boolean
  backPath?: string
  backLabel?: string
}

export const AsesmenDetailPage: React.FC<AsesmenDetailPageProps> = ({
  isStaffWorkspace = false,
  backPath,
  backLabel,
}) => {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const queryClient = useQueryClient()
  const { session } = useAuth()
  const role = session?.active_role || 'STAFF'
  const isStaff = role === 'STAFF'
  const cameFromAntrean = searchParams.get('from') === 'antrean'
  const resolvedBackPath =
    backPath || (isStaffWorkspace ? '/staff/asesmen' : cameFromAntrean ? '/asesmen/antrean-review' : '/asesmen')
  const resolvedBackLabel =
    backLabel ||
    (isStaffWorkspace
      ? 'Kembali ke Daftar Asesmen'
      : cameFromAntrean
        ? 'Kembali ke Antrean Review'
        : 'Kembali ke Koleksi Asesmen')

  // URL query ?tab=mitigasi compatibility with ActivePicConflictDialog
  const initialTab = searchParams.get('tab') === 'mitigasi' ? 'rencana' : 'risiko'
  const [activeTab, setActiveTab] = useState<'risiko' | 'rencana' | 'review' | 'metadata'>(initialTab)

  // Drawer Risiko Detail
  const [selectedRisikoId, setSelectedRisikoId] = useState<number | null>(null)

  // Modals
  const [submitModalOpen, setSubmitModalOpen] = useState(false)
  const [revisiModalOpen, setRevisiModalOpen] = useState(false)
  const [editScopeModalOpen, setEditScopeModalOpen] = useState(false)
  const [tambahRisikoModalOpen, setTambahRisikoModalOpen] = useState(false)
  const [tambahRencanaModalOpen, setTambahRencanaModalOpen] = useState(false)
  const [alihPicModalOpen, setAlihPicModalOpen] = useState(false)
  const [ubahKategoriModalOpen, setUbahKategoriModalOpen] = useState(false)
  const [directReviewModalOpen, setDirectReviewModalOpen] = useState(false)
  const [defaultReviewDecision, setDefaultReviewDecision] = useState<ReviewKeputusan>('DISETUJUI')
  const [progresModalRencanaId, setProgresModalRencanaId] = useState<number | null>(null)
  const [selectedRencana, setSelectedRencana] = useState<any>(null)
  const [isExportingPdf, setIsExportingPdf] = useState(false)
  const [isExportingXlsx, setIsExportingXlsx] = useState(false)

  const handleExportPdf = async () => {
    if (!id) return
    setIsExportingPdf(true)
    try {
      await downloadAuthenticatedFile(
        `/asesmen/${id}/export/pdf`,
        `Laporan_Penilaian_Risiko_${asesmen?.seri?.kode || 'ASESMEN'}_v${asesmen?.nomor_versi || 1}.pdf`
      )
    } finally {
      setIsExportingPdf(false)
    }
  }

  const handleExportXlsx = async () => {
    if (!id) return
    setIsExportingXlsx(true)
    try {
      await downloadAuthenticatedFile(
        `/asesmen/${id}/export/xlsx`,
        `Laporan_Penilaian_Risiko_${asesmen?.seri?.kode || 'ASESMEN'}_v${asesmen?.nomor_versi || 1}.xlsx`
      )
    } finally {
      setIsExportingXlsx(false)
    }
  }

  // 1. Fetch Detail Asesmen Utama
  const {
    data: asesmen,
    isLoading: isAsesmenLoading,
    refetch: refetchAsesmen,
  } = useQuery({
    queryKey: ['asesmen-detail', id],
    enabled: !!id,
    refetchInterval: LIVE_POLL_FAST,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const res = await api.get<ApiResponse<AsesmenRisiko>>(`/asesmen/${id}`)
      return res.data.data
    },
  })
  const asesmenVersiMetodeId = Number(asesmen?.versi_metode_id ?? asesmen?.versi_metode?.id)
  const validAsesmenVersiMetodeId =
    Number.isSafeInteger(asesmenVersiMetodeId) && asesmenVersiMetodeId > 0
      ? asesmenVersiMetodeId
      : undefined

  // 2. Fetch Daftar Risiko Asesmen
  const { data: risikoList = [], isLoading: isRisikoLoading } = useQuery({
    queryKey: ['asesmen-risiko-list', id],
    enabled: !!id && (activeTab === 'risiko' || submitModalOpen || tambahRencanaModalOpen),
    refetchInterval: LIVE_POLL_FAST,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const res = await api.get<ApiResponse<any[]>>(`/asesmen/${id}/risiko`)
      return res.data.data
    },
  })

  // 3. Fetch Daftar Rencana Penanganan
  const { data: rencanaList = [], isLoading: isRencanaLoading } = useQuery({
    queryKey: ['asesmen-rencana-list', id],
    enabled: !!id,
    refetchInterval: LIVE_POLL_FAST,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const res = await api.get<ApiResponse<any[]>>(`/asesmen/${id}/rencana-penanganan`)
      return res.data.data
    },
  })

  // 4. Fetch Dropdown Aset Unit (untuk Tambah Risiko)
  const { data: asetUnitList = [] } = useQuery({
    queryKey: ['aset-unit-dropdown', asesmen?.periode_id],
    enabled: tambahRisikoModalOpen,
    queryFn: async () => {
      const res = await api.get<ApiResponse<any[]>>('/aset', {
        params: {
          per_page: 100,
          ...(asesmen?.periode_id ? { periode_id: asesmen.periode_id } : {}),
        },
      })
      return res.data.data
    },
  })

  // 5. Fetch Dropdown Ancaman, Kerentanan, Sumber, & Pegawai
  const { data: ancamanList = [] } = useQuery({
    queryKey: ['ancaman-dropdown'],
    enabled: tambahRisikoModalOpen,
    queryFn: async () => {
      const res = await api.get<ApiResponse<any[]>>('/ancaman', { params: { per_page: 500 } })
      return res.data.data
    },
  })

  const { data: kerentananList = [] } = useQuery({
    queryKey: ['kerentanan-dropdown'],
    enabled: tambahRisikoModalOpen,
    queryFn: async () => {
      const res = await api.get<ApiResponse<any[]>>('/kerentanan')
      return res.data.data
    },
  })

  const { data: sumberAncamanList = [] } = useQuery({
    queryKey: ['sumber-ancaman-dropdown'],
    enabled: tambahRisikoModalOpen,
    queryFn: async () => {
      const res = await api.get<ApiResponse<any[]>>('/sumber-ancaman')
      return res.data.data
    },
  })

  const { data: pegawaiList = [] } = useQuery({
    queryKey: ['pegawai-dropdown'],
    enabled: tambahRisikoModalOpen || tambahRencanaModalOpen || alihPicModalOpen,
    queryFn: async () => {
      const res = await api.get<ApiResponse<any[]>>('/pegawai', { params: { per_page: 100 } })
      return res.data.data
    },
  })

  // Form Tambah Risiko
  const [risikoForm, setRisikoForm] = useState({
    aset_idx: '',
    ancaman_id: '',
    sumber_ancaman_ids: [] as number[],
    kerentanan_id: '',
    pemilik_risiko_id: '',
    kode: '',
    skenario: '',
    uraian_kerentanan: '',
    uraian_dampak: '',
    arah_dampak: true,
  })

  // Form Tambah Rencana Penanganan
  const [rencanaForm, setRencanaForm] = useState<{
    kode: string
    uraian: string
    pic_id: string
    target_selesai: string
    kategori_penanganan: string
    risiko_ids: number[]
  }>({
    kode: '',
    uraian: '',
    pic_id: '',
    target_selesai: '',
    kategori_penanganan: 'MITIGASI',
    risiko_ids: [],
  })

  // Form Edit Scope
  const [scopeForm, setScopeForm] = useState({ tujuan: '', ruang_lingkup: '' })

  // Form Alih PIC
  const [alihPicForm, setAlihPicForm] = useState({ pic_id: '' })

  // Form Ubah Kategori
  const [ubahKategoriForm, setUbahKategoriForm] = useState({ kategori_penanganan: 'MITIGASI' })

  const updateScopeMutation = useMutation({
    mutationFn: async (payload: typeof scopeForm) => {
      const res = await api.put(`/asesmen/${id}`, payload)
      return res.data
    },
    onSuccess: () => {
      toast.success('Tujuan dan ruang lingkup asesmen berhasil diperbarui.')
      setEditScopeModalOpen(false)
      invalidateSimrisDomains(queryClient, ['asesmen', 'dashboard'])
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Gagal memperbarui asesmen.')
    },
  })

  // Mutasi: Submit Asesmen
  const submitMutation = useMutation({
    mutationFn: async () => {
      const res = await api.post(`/asesmen/${id}/submit`)
      return res.data
    },
    onSuccess: () => {
      toast.success('Asesmen risiko berhasil diajukan untuk review.')
      setSubmitModalOpen(false)
      invalidateSimrisDomains(queryClient, ['asesmen', 'antrean-review', 'dashboard', 'log-audit'])
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Gagal mengajukan asesmen risiko.')
    },
  })

  // Mutasi: Revisi Asesmen (Versi Baru)
  const reviseMutation = useMutation({
    mutationFn: async () => {
      const res = await api.post(`/asesmen/${id}/revisi`)
      return res.data
    },
    onSuccess: (res) => {
      toast.success('Draf revisi versi baru berhasil dibuat.')
      setRevisiModalOpen(false)
      invalidateSimrisDomains(queryClient, ['asesmen', 'dashboard'])
      const newId = res?.data?.id
      if (newId) {
        navigate(isStaffWorkspace ? `/staff/asesmen/${newId}` : `/asesmen/${newId}`)
      }
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Gagal membuat revisi asesmen.')
    },
  })

  // Mutasi: Tambah Risiko Baru
  const createRisikoMutation = useMutation({
    mutationFn: async (payload: typeof risikoForm) => {
      if (!payload.sumber_ancaman_ids.length) {
        throw new Error('Pilih minimal satu sumber ancaman.')
      }
      const res = await api.post(`/asesmen/${id}/risiko`, {
        ...payload,
        aset_idx: Number(payload.aset_idx),
        ancaman_id: Number(payload.ancaman_id),
        sumber_ancaman_id: Number(payload.sumber_ancaman_ids[0]),
        sumber_ancaman_ids: payload.sumber_ancaman_ids,
        kerentanan_id: Number(payload.kerentanan_id),
        pemilik_risiko_id: Number(payload.pemilik_risiko_id),
        arah_dampak: Boolean(payload.arah_dampak),
      })
      return res.data
    },
    onSuccess: () => {
      toast.success('Risiko baru berhasil ditambahkan.')
      setTambahRisikoModalOpen(false)
      setRisikoForm({
        aset_idx: '',
        ancaman_id: '',
        sumber_ancaman_ids: [],
        kerentanan_id: '',
        pemilik_risiko_id: '',
        kode: '',
        skenario: '',
        uraian_kerentanan: '',
        uraian_dampak: '',
        arah_dampak: true,
      })
      invalidateSimrisDomains(queryClient, ['risiko', 'asesmen', 'dashboard'])
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || err.message || 'Gagal menambahkan risiko.')
    },
  })

  // Mutasi: Buat Rencana Penanganan
  const createRencanaMutation = useMutation({
    mutationFn: async (payload: typeof rencanaForm) => {
      const res = await api.post(`/asesmen/${id}/rencana-penanganan`, {
        ...payload,
        pic_id: Number(payload.pic_id),
      })
      return res.data
    },
    onSuccess: () => {
      toast.success('Rencana penanganan risiko berhasil dibuat.')
      setTambahRencanaModalOpen(false)
      setRencanaForm({
        kode: '',
        uraian: '',
        pic_id: '',
        target_selesai: '',
        kategori_penanganan: 'MITIGASI',
        risiko_ids: [],
      })
      invalidateSimrisDomains(queryClient, ['rencana-penanganan', 'asesmen', 'dashboard'])
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Gagal membuat rencana penanganan.')
    },
  })

  // Mutasi: Alihkan PIC
  const updatePicMutation = useMutation({
    mutationFn: async ({ rencanaId, picId }: { rencanaId: number; picId: number }) => {
      const res = await api.patch(`/rencana-penanganan/${rencanaId}/pic`, { pic_id: picId })
      return res.data
    },
    onSuccess: () => {
      toast.success('PIC rencana penanganan berhasil dialihkan.')
      setAlihPicModalOpen(false)
      setSelectedRencana(null)
      invalidateSimrisDomains(queryClient, ['rencana-penanganan', 'asesmen', 'dashboard'])
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Gagal mengalihkan PIC.')
    },
  })

  // Mutasi: Ubah Kategori Penanganan
  const updateKategoriMutation = useMutation({
    mutationFn: async ({ rencanaId, kategori }: { rencanaId: number; kategori: string }) => {
      const res = await api.patch(`/rencana-penanganan/${rencanaId}/kategori`, {
        kategori_penanganan: kategori,
      })
      return res.data
    },
    onSuccess: () => {
      toast.success('Kategori penanganan risiko berhasil diubah.')
      setUbahKategoriModalOpen(false)
      setSelectedRencana(null)
      invalidateSimrisDomains(queryClient, ['rencana-penanganan', 'asesmen', 'dashboard'])
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Gagal mengubah kategori.')
    },
  })

  if (isAsesmenLoading) {
    return <DetailPageSkeleton />
  }

  if (!asesmen) {
    return (
      <div className="text-center py-16">
        <p className="text-slate-500">Berkas asesmen tidak ditemukan.</p>
        <Button onClick={() => navigate(resolvedBackPath)} className="mt-4">
          Kembali
        </Button>
      </div>
    )
  }

  const isApproved = asesmen.status === 'DISAHKAN'
  const isCreator = asesmen.dibuat_oleh === session?.user?.id
  const isEditable =
    (isStaff || role === 'KASUB') &&
    isCreator &&
    ['DRAFT', 'DIKEMBALIKAN'].includes(asesmen.status)
  const reviewCycle = getAsesmenReviewCycleState(asesmen)
  const isKasubReviewEligible =
    role === 'KASUB' &&
    !isCreator &&
    isKasubReviewReady(asesmen, {
      risikoList: risikoList.length > 0 ? risikoList : undefined,
      rencanaList: rencanaList.length > 0 ? rencanaList : undefined,
    })
  const isKabidReviewEligible =
    role === 'KABID' && reviewCycle.isKabidTurn && !isCreator
  const isKasatkerReviewEligible =
    role === 'KASATKER' && reviewCycle.isKasatkerTurn && !isCreator
  const isReviewerEligible =
    role === 'KASUB'
      ? isKasubReviewEligible
      : role === 'KABID'
        ? isKabidReviewEligible
        : isKasatkerReviewEligible

  return (
    <div className={isStaffWorkspace ? 'w-full max-w-7xl mx-auto space-y-6' : 'w-full max-w-full space-y-6'}>
      {/* Back Button & Breadcrumb */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => navigate(resolvedBackPath)}
          className="text-slate-600 hover:text-slate-900 -ml-2 whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="w-4 h-4 mr-1.5" />
          {resolvedBackLabel}
        </Button>

        <div className="flex flex-wrap items-center gap-2">
          {/* Action: Edit Tujuan/Scope (Staff saat Draft/Dikembalikan) */}
          {isEditable && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setScopeForm({ tujuan: asesmen.tujuan, ruang_lingkup: asesmen.ruang_lingkup })
                setEditScopeModalOpen(true)
              }}
              className="text-xs text-slate-700 whitespace-nowrap shrink-0"
            >
              <Edit2 className="w-3.5 h-3.5 mr-1" />
              Edit Lingkup
            </Button>
          )}

          {/* Action: Submit Review (Staff saat Draft/Dikembalikan) */}
          {isEditable && (
            <Button
              size="sm"
              onClick={() => setSubmitModalOpen(true)}
              className="bg-[#88131B] hover:bg-[#701016] text-white text-xs shadow-xs whitespace-nowrap shrink-0"
            >
              <Send className="w-3.5 h-3.5 mr-1.5" />
              Ajukan Review (Submit)
            </Button>
          )}

          {/* Action: Buat Revisi / Penilaian Berkala (hanya pada periode AKTIF yang sama) */}
          {(isStaff || role === 'KASUB') && isCreator && isApproved && (
            asesmen.periode?.status === 'AKTIF' ? (
              <Button
                size="sm"
                onClick={() => setRevisiModalOpen(true)}
                className="bg-[#C59B27] hover:bg-[#A37E1C] text-slate-950 font-semibold text-xs shadow-xs whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
                Buat Penilaian Berkala (Revisi)
              </Button>
            ) : (
              <Badge variant="outline" className="text-[11px] bg-slate-100 text-slate-600 border-slate-300 px-2.5 py-1">
                Periode Selesai — Penilaian Berkala Ditutup
              </Badge>
            )
          )}

          {/* Action: Direct Review Modal for Leaders */}
          {isReviewerEligible && role === 'KASUB' && (
            <>
              <Button
                size="sm"
                onClick={() => {
                  setDefaultReviewDecision('DISETUJUI')
                  setDirectReviewModalOpen(true)
                }}
                className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs shadow-xs whitespace-nowrap shrink-0"
              >
                <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />
                Setujui &amp; Teruskan ke Kabid
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setDefaultReviewDecision('DIKEMBALIKAN')
                  setDirectReviewModalOpen(true)
                }}
                className="border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs shadow-xs whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
                Kembalikan ke Staff
              </Button>
            </>
          )}
          {isReviewerEligible && role !== 'KASUB' && (
            <>
              <Button
                size="sm"
                onClick={() => {
                  setDefaultReviewDecision('DISETUJUI')
                  setDirectReviewModalOpen(true)
                }}
                className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs shadow-xs whitespace-nowrap shrink-0"
              >
                <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />
                {role === 'KABID' ? 'Setujui & Teruskan ke Kasatker' : 'Setujui & Sahkan Asesmen'}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setDefaultReviewDecision('DIKEMBALIKAN')
                  setDirectReviewModalOpen(true)
                }}
                className="border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs shadow-xs whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
                Kembalikan / Tolak
              </Button>
            </>
          )}

          {/* Action: Export PDF & Excel */}
          <div className="flex flex-wrap items-center gap-2 border-l border-slate-200 pl-2 ml-1">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportPdf}
              disabled={isExportingPdf}
              className="rounded-full bg-white border-slate-200 hover:border-[#7A0C12] text-xs text-slate-700 shadow-2xs h-8 px-3 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5 mr-1 text-[#7A0C12]" />
              {isExportingPdf ? 'Mengunduh...' : 'Export PDF'}
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={handleExportXlsx}
              disabled={isExportingXlsx}
              className="rounded-full bg-white border-slate-200 hover:border-emerald-600 text-xs text-slate-700 shadow-2xs h-8 px-3 whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 mr-1 text-emerald-700" />
              {isExportingXlsx ? 'Mengunduh...' : 'Export Excel'}
            </Button>
          </div>
        </div>
      </div>

      {/* Read-Only Banner untuk user lain / versi terdahulu */}
      {!isEditable && !isReviewerEligible && (
        <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2.5 flex items-center gap-2.5 text-xs text-slate-600">
          <Lock className="w-4 h-4 text-slate-400 shrink-0" />
          <span>
            <strong>Mode Baca (Read-Only):</strong>{' '}
            {isApproved
              ? 'Asesmen ini telah disahkan dan log penilaiannya bersifat permanen (tidak dapat diubah).'
              : 'Draft dan log penilaian ini dapat dilihat oleh seluruh pengguna, namun hanya dapat diubah oleh pembuatnya saat berstatus DRAFT atau DIKEMBALIKAN.'}
          </span>
        </div>
      )}

      {/* Header Banner */}
      <Card className="border border-slate-200 bg-white shadow-2xs">
        <CardContent className="p-6 space-y-4">
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
            <div className="space-y-1 min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-semibold text-sm px-2.5 py-0.5 rounded bg-slate-100 text-slate-900 border border-slate-200">
                  {asesmen.seri?.nama || `Asesmen #${asesmen.seri_asesmen_id}`} (v{asesmen.nomor_versi})
                </span>
                <StatusBadge status={asesmen.status} />
                {asesmen.versi_sebelumnya_id && (
                  <button
                    type="button"
                    onClick={() =>
                      navigate(
                        isStaffWorkspace
                          ? `/staff/asesmen/${asesmen.versi_sebelumnya_id}`
                          : `/asesmen/${asesmen.versi_sebelumnya_id}`
                      )
                    }
                    className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 hover:bg-slate-100 px-2.5 py-0.5 text-[10px] font-medium text-slate-600 transition cursor-pointer"
                  >
                    Lihat Versi Sebelumnya (#{asesmen.versi_sebelumnya_id})
                  </button>
                )}
              </div>
              <h2 className="text-xl font-extrabold text-slate-900">
                {asesmen.seri?.nama || asesmen.tujuan}
              </h2>
              <p className="text-xs text-slate-600 max-w-3xl">
                <strong>Tujuan:</strong> {asesmen.tujuan}
              </p>
            </div>

            <div className="flex flex-wrap md:flex-col items-start md:items-end gap-1 text-xs text-slate-500 shrink-0">
              <span className="flex items-center gap-1 font-medium text-slate-700">
                <Building2 className="w-3.5 h-3.5 text-[#88131B]" />
                {asesmen.unit?.nama || `Unit #${asesmen.unit_id}`}
              </span>
              <span className="flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                {asesmen.periode?.nama_periode || `Periode #${asesmen.periode_id}`}
              </span>
              <span className="flex items-center gap-1 font-mono text-[11px]">
                <Layers className="w-3.5 h-3.5 text-slate-400" />
                {asesmen.versi_metode?.kode_versi || 'Metode Baku'}
              </span>
            </div>
          </div>

          {/* Visual Stepper Siklus Review */}
          <div className="pt-3 border-t border-slate-100">
            <AsesmenProgressStepper asesmen={asesmen} />
          </div>
        </CardContent>
      </Card>

      {/* Catatan & Pertimbangan Review Kasub (Khusus STAFF saat DIKEMBALIKAN atau sudah ada usulan/review Kasub) */}
      {isStaff && (() => {
        const allReviewsSorted = [...(asesmen.review || [])].sort(
          (a: any, b: any) => Number(b?.id ?? 0) - Number(a?.id ?? 0)
        )
        const latestOverallReview = allReviewsSorted[0]
        const latestKasubReview = allReviewsSorted.find((rev: any) => rev.tahap === 'KASUB')
        const latestRiskUsulan = risikoList
          .flatMap((r: any) => r.usulan_keputusan || [])
          .sort((a: any, b: any) => (b.id ?? 0) - (a.id ?? 0))[0]
        const showBanner = asesmen.status === 'DIKEMBALIKAN' || (asesmen.status === 'DRAFT' && (Boolean(latestRiskUsulan) || Boolean(latestKasubReview)))
        if (!showBanner) return null

        const isRejectedRevision = String(latestOverallReview?.keputusan ?? '').toUpperCase() === 'DIPENOLAKAN'
        const keputusanKasub = latestRiskUsulan?.keputusan || latestKasubReview?.keputusan || 'MODIFIKASI'
        const alasanKasub =
          latestRiskUsulan?.alasan ||
          latestOverallReview?.catatan ||
          latestKasubReview?.catatan ||
          'Silakan lengkapi Rencana Penanganan & Laporan Progres Mitigasi, lalu isi Penilaian Residual sebelum mengajukan kembali.'

        return (
          <Card className={isRejectedRevision ? 'border-rose-300 bg-rose-50/70 shadow-2xs' : 'border-amber-300 bg-amber-50/70 shadow-2xs'}>
            <CardContent className="p-4 sm:p-5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <AlertTriangle className={`w-4 h-4 shrink-0 ${isRejectedRevision ? 'text-rose-700' : 'text-amber-700'}`} />
                  <h3 className={`text-sm font-bold ${isRejectedRevision ? 'text-rose-950' : 'text-amber-950'}`}>
                    {isRejectedRevision ? 'Catatan Penolakan & Perbaikan Data' : 'Catatan & Pertimbangan Review Kasub'}
                  </h3>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge className="bg-[#7A0C12] text-white text-[11px] font-bold rounded-full">
                    Arahan Kasub: {keputusanKasub}
                  </Badge>
                  <Badge
                    variant="outline"
                    className={`text-[11px] rounded-full ${
                      isRejectedRevision
                        ? 'bg-white border-rose-300 text-rose-900'
                        : 'bg-white border-amber-300 text-amber-900'
                    }`}
                  >
                    {isRejectedRevision
                      ? 'Ditolak — Perbaiki Data Asesmen'
                      : 'Dikembalikan untuk Mitigasi — Buat Rencana, Lapor Progres, lalu Nilai Residual'}
                  </Badge>
                </div>
              </div>
              <div className="rounded-xl bg-white/80 border border-amber-200 px-3.5 py-2.5 text-xs text-slate-800 leading-relaxed">
                <span className="font-semibold text-amber-900">Alasan Pertimbangan / Arahan: </span>
                <span>{alasanKasub}</span>
              </div>
            </CardContent>
          </Card>
        )
      })()}

      {/* Panel Tinjauan Review Pimpinan (KASUB / KABID / KASATKER) */}
      {(role === 'KASUB' || role === 'KABID' || role === 'KASATKER') && !isCreator && (() => {
        const allReviewsSorted = [...(asesmen.review || [])].sort(
          (a: any, b: any) => Number(b?.id ?? 0) - Number(a?.id ?? 0)
        )
        const latestReview = allReviewsSorted[0]
        const stageSummary = isReviewerEligible
          ? `Berkas asesmen berada pada tahap telaah Anda (${role}). Silakan periksa Daftar Risiko, Rencana Penanganan & Bukti Mitigasi, lalu berikan keputusan review.`
          : asesmen.status === 'DISAHKAN'
            ? 'Asesmen ini telah disahkan oleh Kepala Satker.'
            : asesmen.status === 'DIKEMBALIKAN'
              ? 'Asesmen sedang dikembalikan ke Staff untuk melengkapi Rencana Penanganan, Progres Mitigasi, atau perbaikan data.'
              : asesmen.status === 'DRAFT'
                ? 'Asesmen masih dalam penyusunan Staff (belum diajukan untuk review).'
                : role === 'KABID' && asesmen.status === 'DIAJUKAN'
                  ? 'Asesmen sedang menunggu telaah dan persetujuan Kepala Subbidang (KASUB) sebelum diteruskan ke KABID.'
                  : role === 'KASATKER' && !reviewCycle.hasKabidApproved
                    ? 'Asesmen sedang dalam proses telaah berjenjang sebelum diteruskan ke Kepala Satker.'
                    : 'Asesmen telah selesai Anda telaah pada tahap ini.'

        return (
          <Card className={isReviewerEligible ? 'border-[#88131B]/30 bg-[#FDF2F3]/50 shadow-2xs' : 'border-slate-200 bg-slate-50/70 shadow-2xs'}>
            <CardContent className="p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <ShieldAlert className={`w-4 h-4 shrink-0 ${isReviewerEligible ? 'text-[#88131B]' : 'text-slate-500'}`} />
                    <h3 className="text-sm font-bold text-slate-900">
                      Tinjauan Review Berjenjang ({role})
                    </h3>
                    <Badge
                      className={`text-[11px] font-bold rounded-full ${
                        isReviewerEligible
                          ? 'bg-[#88131B] text-white'
                          : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {isReviewerEligible ? `Menunggu Keputusan ${role}` : `Status: ${asesmen.status}`}
                    </Badge>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">{stageSummary}</p>
                </div>

                {isReviewerEligible && (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setActiveTab('review')}
                      className="h-8 text-xs bg-white border-slate-300 text-slate-700 hover:bg-slate-50"
                    >
                      <History className="w-3.5 h-3.5 mr-1.5" />
                      Riwayat Review ({asesmen.review?.length ?? 0})
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => {
                        setDefaultReviewDecision('DISETUJUI')
                        setDirectReviewModalOpen(true)
                      }}
                      className="h-8 text-xs bg-[#88131B] hover:bg-[#701016] text-white"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />
                      Proses Review ({role})
                    </Button>
                  </div>
                )}
              </div>

              {latestReview && (
                <div className="rounded-xl bg-white/90 border border-slate-200 px-3.5 py-2.5 text-xs text-slate-700 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">
                      Review Terakhir: Tahap {latestReview.tahap} ({latestReview.keputusan})
                      {latestReview.reviewer?.pegawai?.nama || latestReview.reviewer?.username
                        ? ` oleh ${latestReview.reviewer?.pegawai?.nama || latestReview.reviewer?.username}`
                        : ''}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {latestReview.waktu ? new Date(latestReview.waktu).toLocaleString('id-ID') : '-'}
                    </span>
                  </div>
                  {latestReview.catatan && (
                    <p className="text-slate-600 leading-relaxed">{latestReview.catatan}</p>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        )
      })()}

      {/* Tabs Menu Navigation */}
      <div className="flex flex-wrap border-b border-slate-200 bg-white px-4 sm:px-5 rounded-t-xl shadow-2xs text-xs font-semibold overflow-x-auto">
        <button
          type="button"
          onClick={() => setActiveTab('risiko')}
          className={`py-3.5 px-4 border-b-2 transition-colors flex items-center gap-2 ${
            activeTab === 'risiko'
              ? 'border-[#88131B] text-[#88131B]'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <ShieldAlert className="w-4 h-4" />
          Daftar Risiko ({risikoList.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('rencana')}
          className={`py-3.5 px-4 border-b-2 transition-colors flex items-center gap-2 ${
            activeTab === 'rencana'
              ? 'border-[#88131B] text-[#88131B]'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <ClipboardList className="w-4 h-4" />
          Rencana Penanganan &amp; Mitigasi ({rencanaList.length > 0 ? rencanaList.length : (asesmen.rencana_penanganan_count ?? 0)})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('review')}
          className={`py-3.5 px-4 border-b-2 transition-colors flex items-center gap-2 ${
            activeTab === 'review'
              ? 'border-[#88131B] text-[#88131B]'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <History className="w-4 h-4" />
          Riwayat Review ({asesmen.review?.length ?? 0})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('metadata')}
          className={`py-3.5 px-4 border-b-2 transition-colors flex items-center gap-2 ${
            activeTab === 'metadata'
              ? 'border-[#88131B] text-[#88131B]'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <FileText className="w-4 h-4" />
          Informasi Umum
        </button>
      </div>

      {/* TAB 1: DAFTAR RISIKO */}
      {activeTab === 'risiko' && (
        <Card className="w-full max-w-full overflow-hidden border border-slate-200 shadow-2xs bg-white">
          <CardHeader className="py-3.5 px-5 border-b flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 text-left space-y-0">
            <div className="text-left">
              <CardTitle className="text-sm font-bold text-slate-900">
                Identifikasi &amp; Evaluasi Risiko Terdaftar
              </CardTitle>
              <CardDescription className="text-xs">
                Daftar skenario risiko keamanan informasi, skor inheren/residual, dan keputusan perlakuan.
              </CardDescription>
            </div>

            {isEditable ? (
              <Button
                size="sm"
                onClick={() => setTambahRisikoModalOpen(true)}
                className="bg-[#88131B] hover:bg-[#701016] text-white text-xs shrink-0"
              >
                <Plus className="w-3.5 h-3.5 mr-1" />
                Tambah Risiko
              </Button>
            ) : isApproved && (isStaff || (role === 'KASUB' && isCreator)) ? (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <span className="text-[11px] text-slate-500 italic">
                  Versi v{asesmen.nomor_versi} sudah disahkan &amp; terkunci.
                </span>
                <Button
                  size="sm"
                  onClick={() => setRevisiModalOpen(true)}
                  className="bg-[#C59B27] hover:bg-[#A37E1C] text-slate-950 font-semibold text-xs shadow-xs"
                >
                  <Plus className="w-3.5 h-3.5 mr-1" />
                  Tambah Risiko (Revisi v{Number(asesmen.nomor_versi || 1) + 1})
                </Button>
              </div>
            ) : (isStaff || (role === 'KASUB' && isCreator)) && ['DIAJUKAN', 'DIREVIU'].includes(asesmen.status) ? (
              <span className="text-[11px] text-slate-500 italic shrink-0">
                Daftar risiko terkunci selama proses review berjenjang.
              </span>
            ) : null}
          </CardHeader>

          <div className="w-full overflow-x-auto">
            <Table className="w-full border-collapse">
              <TableHeader className="bg-slate-50">
                <TableRow>
                  <TableHead className="w-[72px] px-3 py-3 text-xs font-bold whitespace-nowrap">Kode</TableHead>
                  <TableHead className="px-3 py-3 text-xs font-bold">Aset &amp; Skenario Risiko</TableHead>
                  <TableHead className="px-3 py-3 text-xs font-bold">Ancaman &amp; Kerentanan</TableHead>
                  <TableHead className="w-[105px] px-3 py-3 text-center text-xs font-bold whitespace-nowrap">Inheren</TableHead>
                  <TableHead className="w-[105px] px-3 py-3 text-center text-xs font-bold whitespace-nowrap">Residual</TableHead>
                  <TableHead className="w-[120px] px-3 py-3 text-center text-xs font-bold whitespace-nowrap">Keputusan</TableHead>
                  <TableHead className="w-[100px] px-3 py-3 text-right text-xs font-bold whitespace-nowrap">Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isRisikoLoading ? (
                  Array.from({ length: 3 }).map((_, i) => (
                    <TableRow key={i}><TableCell colSpan={7} className="px-4 py-4"><Skeleton className="h-6 w-full" /></TableCell></TableRow>
                  ))
                ) : risikoList.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-10 px-4 text-slate-400 text-xs">
                      Belum ada skenario risiko ditambahkan pada asesmen ini.
                    </TableCell>
                  </TableRow>
                ) : (
                  risikoList.map((r: any) => {
                    const firstAset = r.risiko_aset?.[0]
                    const rawKodeAset = firstAset?.kode_aset_snapshot || r.kode_aset_snapshot
                    const asetIdx = firstAset?.aset_idx ?? r.aset_idx
                    const validKodeAset =
                      rawKodeAset && String(rawKodeAset) !== '0'
                        ? String(rawKodeAset)
                        : asetIdx && Number(asetIdx) !== 0
                          ? `#${asetIdx}`
                          : null
                    const namaAset =
                      firstAset?.nama_aset_snapshot ||
                      r.nama_aset_snapshot ||
                      firstAset?.aset?.nama ||
                      (asetIdx ? `Aset #${asetIdx}` : 'Aset Terdampak')

                    const sumberList = r.sumber_ancaman_list?.length
                      ? r.sumber_ancaman_list
                      : r.sumber_ancaman
                        ? [r.sumber_ancaman]
                        : []

                    const normalizedPenilaian = extractPenilaianRisiko(r)
                    const inhData = normalizedPenilaian.inheren
                    const resData = normalizedPenilaian.residual
                    const inhMatriks = inhData?.raw?.matriks
                    const resMatriks = resData?.raw?.matriks
                    const latestUsulanRow = [...(r.usulan_keputusan ?? [])].sort(
                      (a: any, b: any) => Number(b?.id ?? 0) - Number(a?.id ?? 0)
                    )[0]
                    const keputusanLabel =
                      r.keputusan_risiko?.keputusan ||
                      (latestUsulanRow?.keputusan ? `Usulan: ${latestUsulanRow.keputusan}` : null) ||
                      (asesmen.status === 'DISAHKAN'
                        ? 'DISAHKAN'
                        : reviewCycle.hasKabidApproved
                          ? 'ACC Kabid → Kasatker'
                          : reviewCycle.hasKasubApproved
                            ? 'ACC Kasub → Kabid'
                            : 'PENDING')
                    const isTerima =
                      keputusanLabel === 'TERIMA' ||
                      keputusanLabel === 'Usulan: TERIMA' ||
                      keputusanLabel === 'DISAHKAN' ||
                      keputusanLabel.startsWith('ACC ')

                    return (
                      <TableRow key={r.id} className="hover:bg-slate-50/80 text-xs">
                        <TableCell className="align-top px-3 py-3.5 font-mono font-semibold text-slate-900 whitespace-nowrap">
                          {r.kode}
                        </TableCell>

                        <TableCell className="align-top px-3 py-3.5 min-w-[180px] max-w-[300px]">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {validKodeAset && (
                              <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 whitespace-nowrap shrink-0">
                                {validKodeAset}
                              </span>
                            )}
                            <span className="font-semibold text-slate-900 leading-snug">
                              {namaAset}
                            </span>
                          </div>
                          <p
                            className="mt-1.5 text-xs text-slate-600 leading-relaxed line-clamp-2"
                            title={r.skenario}
                          >
                            {r.skenario}
                          </p>
                        </TableCell>

                        <TableCell className="align-top px-3 py-3.5 min-w-[180px] max-w-[300px]">
                          <div className="space-y-2">
                            <div className="flex items-start gap-1.5">
                              {r.ancaman?.kode && (
                                <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 whitespace-nowrap shrink-0 mt-0.5">
                                  {r.ancaman.kode}
                                </span>
                              )}
                              <span className="text-xs font-medium text-slate-800 leading-snug">
                                {r.ancaman?.nama || '-'}
                              </span>
                            </div>

                            {sumberList.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-[11px] font-medium text-slate-500 whitespace-nowrap">
                                  Sumber:
                                </span>
                                {sumberList.map((sa: any) => (
                                  <span
                                    key={sa.id}
                                    title={`${sa.kode} — ${sa.nama}`}
                                    className="inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold border border-[#88131B]/30 bg-[#FDF2F3] text-[#7A0C12]"
                                  >
                                    {sa.kode}
                                  </span>
                                ))}
                              </div>
                            )}

                            <div className="flex items-start gap-1.5">
                              {r.kerentanan?.kode && (
                                <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 whitespace-nowrap shrink-0 mt-0.5">
                                  {r.kerentanan.kode}
                                </span>
                              )}
                              <span className="text-xs text-slate-600 leading-snug">
                                {r.kerentanan?.nama || '-'}
                              </span>
                            </div>
                          </div>
                        </TableCell>

                        <TableCell className="align-top px-4 py-4 w-[125px] text-center whitespace-nowrap">
                          {inhData ? (
                            <span
                              className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold border ${getRiskLevelStyle(inhData.tingkatRisiko, inhData.skor).badgeClass}`}
                            >
                              {inhData.skor > 0 ? `${inhData.skor} • ` : ''}
                              {inhData.tingkatRisiko?.nama || getRiskLevelStyle(inhData.tingkatRisiko, inhData.skor).label}
                            </span>
                          ) : (
                            <span className="inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium bg-slate-100 text-slate-500">
                              Belum dinilai
                            </span>
                          )}
                        </TableCell>

                        <TableCell className="align-top px-4 py-4 w-[125px] text-center whitespace-nowrap">
                          {resData ? (
                            <span
                              className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold border ${getRiskLevelStyle(resData.tingkatRisiko, resData.skor).badgeClass}`}
                            >
                              {resData.skor > 0 ? `${resData.skor} • ` : ''}
                              {resData.tingkatRisiko?.nama || getRiskLevelStyle(resData.tingkatRisiko, resData.skor).label}
                            </span>
                          ) : (
                            <span className="inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium bg-slate-100 text-slate-500">
                              Belum dinilai
                            </span>
                          )}
                        </TableCell>

                        <TableCell className="align-top px-4 py-4 w-[140px] text-center whitespace-nowrap">
                          <span
                            className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold text-white ${
                              isTerima
                                ? 'bg-emerald-600'
                                : keputusanLabel === 'PENDING'
                                  ? 'bg-slate-400'
                                  : 'bg-amber-600'
                            }`}
                          >
                            {keputusanLabel}
                          </span>
                        </TableCell>

                        <TableCell className="align-top px-4 py-4 w-[180px] text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                navigate(
                                  isStaffWorkspace
                                    ? `/staff/asesmen/${asesmen.id}/risiko/${r.id}`
                                    : `/asesmen/${asesmen.id}/risiko/${r.id}`
                                )
                              }
                              className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#7A0C12] hover:bg-[#7A0C12]/5 transition-colors cursor-pointer"
                            >
                              <span>{isStaffWorkspace ? 'Detail / Nilai' : 'Lihat & Telaah'}</span>
                              <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                            </button>
                            {isKasubReviewEligible && (
                              <button
                                type="button"
                                onClick={() => navigate(`/asesmen/${asesmen.id}/risiko/${r.id}/keputusan`)}
                                className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg bg-[#88131B] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#701016] transition-colors cursor-pointer"
                              >
                                Keputusan
                              </button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    )
                  })
                )}
              </TableBody>
            </Table>
          </div>
        </Card>
      )}

      {/* TAB 2: RENCANA PENANGANAN & MITIGASI */}
      {activeTab === 'rencana' && (
        <Card className="border border-slate-200 shadow-2xs bg-white">
          <CardHeader className="py-3 px-5 border-b flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-sm font-bold text-slate-900">
                Rencana Penanganan &amp; Mitigasi Risiko
              </CardTitle>
              <CardDescription className="text-xs">
                Strategi mitigasi (Hindari, Mitigasi, Alih/Bagi, Terima) serta penugasan PIC aktif unit.
              </CardDescription>
            </div>

            {(() => {
              const canCreateMitigasi = canStaffCreateMitigationPlan(asesmen, risikoList)
              if ((isStaff || (role === 'KASUB' && isCreator)) && canCreateMitigasi) {
                return (
                  <Button
                    size="sm"
                    onClick={() => setTambahRencanaModalOpen(true)}
                    className="bg-[#88131B] hover:bg-[#701016] text-white text-xs"
                  >
                    <Plus className="w-3.5 h-3.5 mr-1" />
                    Buat Rencana Penanganan
                  </Button>
                )
              }
              if ((isStaff || (role === 'KASUB' && isCreator)) && ['DRAFT', 'DIKEMBALIKAN'].includes(asesmen.status) && !canCreateMitigasi) {
                return (
                  <span className="text-[11px] text-slate-500 italic">
                    Tombol Buat Rencana Penanganan tersedia setelah direview Kasub dan dinyatakan perlu mitigasi.
                  </span>
                )
              }
              return null
            })()}
          </CardHeader>

          <div className="overflow-x-auto">
            <Table>
              <TableHeader className="bg-slate-50">
                <TableRow>
                  <TableHead className="w-24 text-xs font-bold">Kode</TableHead>
                  <TableHead className="text-xs font-bold">Uraian Rencana</TableHead>
                  <TableHead className="w-32 text-center text-xs font-bold">Kategori</TableHead>
                  <TableHead className="w-40 text-xs font-bold">PIC Ditugaskan</TableHead>
                  <TableHead className="w-32 text-xs font-bold">Target Selesai</TableHead>
                  <TableHead className="w-32 text-center text-xs font-bold">Status</TableHead>
                  <TableHead className="w-36 text-right text-xs font-bold">Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isRencanaLoading ? (
                  Array.from({ length: 3 }).map((_, i) => (
                    <TableRow key={i}><TableCell colSpan={7}><Skeleton className="h-6 w-full" /></TableCell></TableRow>
                  ))
                ) : rencanaList.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-10 text-slate-400 text-xs">
                      Belum ada rencana penanganan dibuat untuk asesmen ini.
                    </TableCell>
                  </TableRow>
                ) : (
                  rencanaList.map((renc: any) => {
                    const isClosed = renc.status === 'SELESAI'
                    const isOverdue = !isClosed && new Date(renc.target_selesai) < new Date()

                    return (
                      <TableRow key={renc.id} className="hover:bg-slate-50 text-xs">
                        <TableCell className="font-mono font-bold text-slate-900">{renc.kode}</TableCell>
                        <TableCell>
                          <div className="font-semibold text-slate-900">{renc.uraian}</div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            Menangani {renc.risiko?.length ?? 0} risiko &bull;{' '}
                            <span className="font-medium text-slate-700">
                              {renc.progres_count ?? (Array.isArray(renc.progres) ? renc.progres.length : 0)} laporan progres
                            </span>
                          </div>
                        </TableCell>
                        <TableCell className="text-center">
                          <Badge variant="outline" className="text-[10px] font-semibold">
                            {renc.kategori_penanganan}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-slate-800">
                          <div className="flex items-center gap-1.5">
                            <User className="w-3 h-3 text-slate-400" />
                            <span>{renc.pic?.nama || `Pegawai #${renc.pic_id}`}</span>
                          </div>
                        </TableCell>
                        <TableCell className={`tabular-nums ${isOverdue ? 'text-red-600 font-bold' : 'text-slate-700'}`}>
                          {renc.target_selesai?.slice(0, 10)}
                          {isOverdue && <span className="block text-[10px]">Overdue</span>}
                        </TableCell>
                        <TableCell className="text-center">
                          <StatusBadge status={renc.status} />
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setProgresModalRencanaId(renc.id)}
                              className="h-6 text-[11px] px-2 text-[#7A0C12] border-[#7A0C12]/30 hover:bg-[#FDF2F3]"
                            >
                              Progres &amp; Bukti
                            </Button>
                            {!isClosed && (isStaff || role === 'KASUB') && (
                              <>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => {
                                    setSelectedRencana(renc)
                                    setAlihPicForm({ pic_id: String(renc.pic_id) })
                                    setAlihPicModalOpen(true)
                                  }}
                                  className="h-6 text-[11px] px-2"
                                >
                                  Alih PIC
                                </Button>
                                {isStaff && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => {
                                      setSelectedRencana(renc)
                                      setUbahKategoriForm({ kategori_penanganan: renc.kategori_penanganan })
                                      setUbahKategoriModalOpen(true)
                                    }}
                                    className="h-6 text-[11px] px-2"
                                  >
                                    Ubah
                                  </Button>
                                )}
                              </>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    )
                  })
                )}
              </TableBody>
            </Table>
          </div>
        </Card>
      )}

      {/* TAB 3: RIWAYAT REVIEW */}
      {activeTab === 'review' && (
        <AsesmenReviewTimeline reviews={asesmen.review || []} />
      )}

      {/* TAB 4: METADATA & LINGKUP */}
      {activeTab === 'metadata' && (
        <Card className="border border-slate-200 shadow-2xs bg-white">
          <CardContent className="p-6 grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
            <div className="space-y-3">
              <h4 className="font-bold text-slate-900 uppercase tracking-wider text-[11px]">Informasi Umum</h4>
              <div><span className="text-slate-400">ID Berkas:</span> <p className="font-mono">{asesmen.id}</p></div>
              <div><span className="text-slate-400">Nomor Versi:</span> <p className="font-mono">v{asesmen.nomor_versi}</p></div>
              <div><span className="text-slate-400">Dibuat Oleh:</span> <p>{asesmen.pembuat?.username || '-'}</p></div>
              <div><span className="text-slate-400">Waktu Dibuat:</span> <p>{asesmen.dibuat_pada || '-'}</p></div>
            </div>

            <div className="space-y-3">
              <h4 className="font-bold text-slate-900 uppercase tracking-wider text-[11px]">Ruang Lingkup</h4>
              <div><span className="text-slate-400">Tujuan:</span> <p className="text-slate-700">{asesmen.tujuan}</p></div>
              <div><span className="text-slate-400">Ruang Lingkup:</span> <p className="text-slate-700">{asesmen.ruang_lingkup}</p></div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* DRAWER SUB-HALAMAN: DETAIL RISIKO LENGKAP */}
      {selectedRisikoId && (
        <RisikoDetailDrawer
          risikoId={selectedRisikoId}
          onClose={() => setSelectedRisikoId(null)}
          isEditable={isEditable}
          isStaff={isStaff}
          versiMetodeId={validAsesmenVersiMetodeId}
        />
      )}

      {/* MODAL: EDIT RUANG LINGKUP */}
      <Dialog open={editScopeModalOpen} onOpenChange={setEditScopeModalOpen}>
        <DialogContent className="sm:max-w-md bg-white">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              Edit Tujuan &amp; Ruang Lingkup Asesmen
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div>
              <label className="text-xs font-semibold text-slate-700">Tujuan *</label>
              <Input
                value={scopeForm.tujuan}
                onChange={(e) => setScopeForm((prev) => ({ ...prev, tujuan: e.target.value }))}
                className="mt-1 h-9 text-xs"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">Ruang Lingkup *</label>
              <Input
                value={scopeForm.ruang_lingkup}
                onChange={(e) => setScopeForm((prev) => ({ ...prev, ruang_lingkup: e.target.value }))}
                className="mt-1 h-9 text-xs"
              />
            </div>
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" size="sm" onClick={() => setEditScopeModalOpen(false)}>Batal</Button>
            <Button
              size="sm"
              onClick={() => updateScopeMutation.mutate(scopeForm)}
              disabled={updateScopeMutation.isPending || !scopeForm.tujuan || !scopeForm.ruang_lingkup}
              className="bg-[#88131B] text-white"
            >
              Simpan Perubahan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: SUBMIT REVIEW KONFIRMASI */}
      <Dialog open={submitModalOpen} onOpenChange={setSubmitModalOpen}>
        <DialogContent className="sm:max-w-md bg-white">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Send className="w-5 h-5 text-[#88131B]" />
              Ajukan Asesmen untuk Ditinjau
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-600 mt-1">
              Pengajuan akan mengunci mode edit dan mengirimkan berkas ke antrean review berjenjang pimpinan unit kerja.
            </DialogDescription>
          </DialogHeader>

          <div className="bg-slate-50 p-3 rounded-lg border border-slate-200 text-xs text-slate-600 space-y-1">
            <p className="font-semibold text-slate-800">Prasyarat Pengajuan:</p>
            <p>&bull; Minimal terdapat 1 risiko terdaftar (Saat ini: {risikoList.length} risiko).</p>
            <p>&bull; Setiap risiko wajib memiliki penilaian INHEREN (dan RESIDUAL apabila telah diisi) dari metode beku.</p>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" size="sm" onClick={() => setSubmitModalOpen(false)}>Batal</Button>
            <Button
              size="sm"
              onClick={() => submitMutation.mutate()}
              disabled={submitMutation.isPending || risikoList.length === 0}
              className="bg-[#88131B] text-white"
            >
              {submitMutation.isPending ? 'Mengajukan...' : 'Ya, Ajukan Review'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: REVISI ASESMEN KONFIRMASI */}
      <Dialog open={revisiModalOpen} onOpenChange={setRevisiModalOpen}>
        <DialogContent className="sm:max-w-md bg-white">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <RotateCcw className="w-5 h-5 text-[#C59B27]" />
              Buat Revisi Versi Baru Asesmen
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-600 mt-1">
              Tindakan ini akan membuat salinan draf versi berikutnya (v{asesmen.nomor_versi + 1}) dari berkas asesmen yang telah disahkan.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" size="sm" onClick={() => setRevisiModalOpen(false)}>Batal</Button>
            <Button
              size="sm"
              onClick={() => reviseMutation.mutate()}
              disabled={reviseMutation.isPending}
              className="bg-[#C59B27] text-slate-950 font-bold"
            >
              {reviseMutation.isPending ? 'Membuat Revisi...' : 'Buat Revisi Baru'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: TAMBAH RISIKO */}
      <Dialog open={tambahRisikoModalOpen} onOpenChange={setTambahRisikoModalOpen}>
        <DialogContent className="sm:max-w-lg bg-white">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              Tambah Identifikasi Risiko Baru
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="font-semibold text-slate-700">Kode Risiko *</label>
                <Input
                  placeholder="Misal: RSK-TIK-001"
                  value={risikoForm.kode}
                  onChange={(e) => setRisikoForm((prev) => ({ ...prev, kode: e.target.value.toUpperCase() }))}
                  className="mt-1 h-8 text-xs font-mono uppercase"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700">Aset Terdampak (Hybrid) *</label>
                <Select
                  value={risikoForm.aset_idx}
                  onValueChange={(val) => setRisikoForm((prev) => ({ ...prev, aset_idx: val }))}
                >
                  <SelectTrigger className="mt-1 h-8 text-xs">
                    <SelectValue placeholder="Pilih Aset..." />
                  </SelectTrigger>
                  <SelectContent className="max-h-48">
                    {asetUnitList.map((a: any) => (
                      <SelectItem
                        key={a.idx}
                        value={String(a.idx)}
                        disabled={Boolean(a.terkunci_periode_selesai)}
                      >
                        {a.kode_aset} — {a.nama}
                        {a.pic_aktif?.pegawai_nama ? ` (PIC: ${a.pic_aktif.pegawai_nama})` : ''}
                        {a.terkunci_periode_selesai
                          ? ` [Sudah dinilai di ${a.periode_selesai_nama || 'periode selesai'}]`
                          : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div>
              <label className="font-semibold text-slate-700">Skenario Risiko *</label>
              <textarea
                rows={2}
                value={risikoForm.skenario}
                onChange={(e) => setRisikoForm((prev) => ({ ...prev, skenario: e.target.value }))}
                placeholder="Uraikan bagaimana ancaman mengeksploitasi kerentanan pada aset..."
                className="mt-1 w-full text-xs p-2 border border-slate-300 rounded-md"
              />
            </div>

            <div className="space-y-2">
              <div>
                <label className="font-semibold text-slate-700">Ancaman *</label>
                <Select
                  value={risikoForm.ancaman_id}
                  onValueChange={(val) => {
                    const selAncaman = ancamanList.find((an: any) => String(an.id) === String(val))
                    const mappedSources: Array<{ id: number; kode: string; nama: string }> =
                      selAncaman?.sumber_ancaman ?? []
                    let autoIds = mappedSources
                      .map((sa) => Number(sa.id))
                      .filter((n) => !Number.isNaN(n))

                    if (autoIds.length === 0 && selAncaman?.deskripsi) {
                      const match = selAncaman.deskripsi.match(/\[Sumber:\s*([^\]]+)\]/)
                      if (match && match[1]) {
                        const codes = match[1].split(',').map((c: string) => c.trim().toUpperCase())
                        autoIds = sumberAncamanList
                          .filter((sa: any) => codes.includes(String(sa.kode).toUpperCase()))
                          .map((sa: any) => Number(sa.id))
                      }
                    }

                    setRisikoForm((prev) => ({
                      ...prev,
                      ancaman_id: val,
                      sumber_ancaman_ids: autoIds,
                    }))
                  }}
                >
                  <SelectTrigger className="mt-1 h-8 text-xs">
                    <SelectValue placeholder="Pilih Ancaman..." />
                  </SelectTrigger>
                  <SelectContent className="max-h-48">
                    {ancamanList.map((an: any) => (
                      <SelectItem key={an.id} value={String(an.id)}>
                        {an.kode} — {an.nama}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <label className="font-semibold text-slate-700">Sumber Ancaman *</label>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {sumberAncamanList.map((sa: any) => {
                    const saId = Number(sa.id)
                    const isSelected = risikoForm.sumber_ancaman_ids.includes(saId)
                    return (
                      <button
                        key={sa.id}
                        type="button"
                        onClick={() => {
                          setRisikoForm((prev) => ({
                            ...prev,
                            sumber_ancaman_ids: isSelected
                              ? prev.sumber_ancaman_ids.filter((idVal) => idVal !== saId)
                              : [...prev.sumber_ancaman_ids, saId],
                          }))
                        }}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
                          isSelected
                            ? 'bg-[#88131B] text-white border-[#88131B] shadow-2xs'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {isSelected && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                        <span>
                          {sa.kode} — {sa.nama}
                        </span>
                      </button>
                    )
                  })}
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  Terisi otomatis sesuai pemetaan ancaman di database.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="font-semibold text-slate-700">Kerentanan *</label>
                <Select
                  value={risikoForm.kerentanan_id}
                  onValueChange={(val) => setRisikoForm((prev) => ({ ...prev, kerentanan_id: val }))}
                >
                  <SelectTrigger className="mt-1 h-8 text-xs">
                    <SelectValue placeholder="Pilih Kerentanan..." />
                  </SelectTrigger>
                  <SelectContent className="max-h-48">
                    {kerentananList.map((kr: any) => (
                      <SelectItem key={kr.id} value={String(kr.id)}>
                        {kr.kode} — {kr.nama}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <label className="font-semibold text-slate-700">Pemilik Risiko (Pegawai) *</label>
                <Select
                  value={risikoForm.pemilik_risiko_id}
                  onValueChange={(val) => setRisikoForm((prev) => ({ ...prev, pemilik_risiko_id: val }))}
                >
                  <SelectTrigger className="mt-1 h-8 text-xs">
                    <SelectValue placeholder="Pilih Pegawai..." />
                  </SelectTrigger>
                  <SelectContent className="max-h-48">
                    {pegawaiList.map((pg: any) => (
                      <SelectItem key={pg.id} value={String(pg.id)}>
                        {pg.nama} ({pg.nip})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div>
              <label className="font-semibold text-slate-700">Uraian Kerentanan *</label>
              <Input
                value={risikoForm.uraian_kerentanan}
                onChange={(e) => setRisikoForm((prev) => ({ ...prev, uraian_kerentanan: e.target.value }))}
                placeholder="Rincian kelemahan pada sistem..."
                className="mt-1 h-8 text-xs"
              />
            </div>

            <div>
              <label className="font-semibold text-slate-700">Uraian Dampak *</label>
              <Input
                value={risikoForm.uraian_dampak}
                onChange={(e) => setRisikoForm((prev) => ({ ...prev, uraian_dampak: e.target.value }))}
                placeholder="Rincian dampak jika ancaman terealisasi..."
                className="mt-1 h-8 text-xs"
              />
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" size="sm" onClick={() => setTambahRisikoModalOpen(false)}>Batal</Button>
            <Button
              size="sm"
              onClick={() => createRisikoMutation.mutate(risikoForm)}
              disabled={
                createRisikoMutation.isPending ||
                !risikoForm.aset_idx ||
                !risikoForm.ancaman_id ||
                risikoForm.sumber_ancaman_ids.length === 0 ||
                !risikoForm.kerentanan_id ||
                !risikoForm.pemilik_risiko_id ||
                !risikoForm.kode.trim() ||
                !risikoForm.skenario.trim() ||
                !risikoForm.uraian_kerentanan.trim() ||
                !risikoForm.uraian_dampak.trim()
              }
              className="bg-[#88131B] text-white"
            >
              Simpan Risiko
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: TAMBAH RENCANA PENANGANAN */}
      <Dialog open={tambahRencanaModalOpen} onOpenChange={setTambahRencanaModalOpen}>
        <DialogContent className="sm:max-w-md bg-white">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              Buat Rencana Penanganan Risiko
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div>
              <label className="font-semibold text-slate-700">Kode Rencana *</label>
              <Input
                placeholder="Misal: RNC-2026-001"
                value={rencanaForm.kode}
                onChange={(e) => setRencanaForm((prev) => ({ ...prev, kode: e.target.value.toUpperCase() }))}
                className="mt-1 h-8 text-xs font-mono uppercase"
              />
            </div>

            <div>
              <label className="font-semibold text-slate-700">Uraian Mitigasi *</label>
              <textarea
                rows={2}
                value={rencanaForm.uraian}
                onChange={(e) => setRencanaForm((prev) => ({ ...prev, uraian: e.target.value }))}
                placeholder="Langkah teknis penanganan..."
                className="mt-1 w-full text-xs p-2 border border-slate-300 rounded-md"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="font-semibold text-slate-700">Kategori *</label>
                <Select
                  value={rencanaForm.kategori_penanganan}
                  onValueChange={(val) => setRencanaForm((prev) => ({ ...prev, kategori_penanganan: val }))}
                >
                  <SelectTrigger className="mt-1 h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="MITIGASI">MITIGASI</SelectItem>
                    <SelectItem value="HINDARI">HINDARI</SelectItem>
                    <SelectItem value="ALIH_BAGI">ALIH_BAGI</SelectItem>
                    <SelectItem value="TERIMA">TERIMA</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <label className="font-semibold text-slate-700">Target Selesai *</label>
                <Input
                  type="date"
                  value={rencanaForm.target_selesai}
                  onChange={(e) => setRencanaForm((prev) => ({ ...prev, target_selesai: e.target.value }))}
                  className="mt-1 h-8 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="font-semibold text-slate-700">PIC Pegawai Aktif *</label>
              <Select
                value={rencanaForm.pic_id}
                onValueChange={(val) => setRencanaForm((prev) => ({ ...prev, pic_id: val }))}
              >
                <SelectTrigger className="mt-1 h-8 text-xs">
                  <SelectValue placeholder="Pilih Pegawai..." />
                </SelectTrigger>
                <SelectContent className="max-h-48">
                  {pegawaiList.map((p: any) => (
                    <SelectItem key={p.id} value={String(p.id)}>
                      {p.nama} ({p.nip})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <label className="font-semibold text-slate-700 block mb-1">
                Pilih Risiko yang Ditangani * ({rencanaForm.risiko_ids.length} dipilih)
              </label>
              <div className="max-h-32 overflow-y-auto border border-slate-200 rounded p-2 space-y-1 bg-slate-50">
                {risikoList.map((r: any) => (
                  <label key={r.id} className="flex items-center gap-2 text-[11px] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={rencanaForm.risiko_ids.includes(r.id)}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setRencanaForm((prev) => ({ ...prev, risiko_ids: [...prev.risiko_ids, r.id] }))
                        } else {
                          setRencanaForm((prev) => ({
                            ...prev,
                            risiko_ids: prev.risiko_ids.filter((id) => id !== r.id),
                          }))
                        }
                      }}
                      className="rounded text-[#88131B]"
                    />
                    <span className="font-mono font-bold text-slate-800">{r.kode}</span>
                    <span className="truncate text-slate-600">{r.skenario}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" size="sm" onClick={() => setTambahRencanaModalOpen(false)}>Batal</Button>
            <Button
              size="sm"
              onClick={() => createRencanaMutation.mutate(rencanaForm)}
              disabled={
                createRencanaMutation.isPending ||
                !rencanaForm.kode ||
                !rencanaForm.uraian ||
                !rencanaForm.pic_id ||
                !rencanaForm.target_selesai ||
                rencanaForm.risiko_ids.length === 0
              }
              className="bg-[#88131B] text-white"
            >
              Simpan Rencana
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: ALIH PIC */}
      <Dialog open={alihPicModalOpen} onOpenChange={setAlihPicModalOpen}>
        <DialogContent className="sm:max-w-md bg-white">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              Alihkan PIC Rencana Penanganan
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2 text-xs">
            <p className="text-slate-600">
              Alihkan tanggung jawab pelaksanaan rencana <strong>{selectedRencana?.kode}</strong> kepada pegawai aktif lain.
            </p>
            <div>
              <label className="font-semibold text-slate-700">Pilih PIC Baru *</label>
              <Select
                value={alihPicForm.pic_id}
                onValueChange={(val) => setAlihPicForm({ pic_id: val })}
              >
                <SelectTrigger className="mt-1 h-9 text-xs">
                  <SelectValue placeholder="Pilih Pegawai..." />
                </SelectTrigger>
                <SelectContent className="max-h-48">
                  {pegawaiList.map((p: any) => (
                    <SelectItem key={p.id} value={String(p.id)}>
                      {p.nama} ({p.nip})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" size="sm" onClick={() => setAlihPicModalOpen(false)}>Batal</Button>
            <Button
              size="sm"
              onClick={() => {
                if (selectedRencana) {
                  updatePicMutation.mutate({
                    rencanaId: selectedRencana.id,
                    picId: Number(alihPicForm.pic_id),
                  })
                }
              }}
              disabled={updatePicMutation.isPending || !alihPicForm.pic_id}
              className="bg-[#88131B] text-white"
            >
              Alihkan PIC
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: UBAH KATEGORI */}
      <Dialog open={ubahKategoriModalOpen} onOpenChange={setUbahKategoriModalOpen}>
        <DialogContent className="sm:max-w-md bg-white">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              Ubah Kategori Penanganan
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2 text-xs">
            <div>
              <label className="font-semibold text-slate-700">Pilih Kategori Baru *</label>
              <Select
                value={ubahKategoriForm.kategori_penanganan}
                onValueChange={(val) => setUbahKategoriForm({ kategori_penanganan: val })}
              >
                <SelectTrigger className="mt-1 h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="MITIGASI">MITIGASI</SelectItem>
                  <SelectItem value="HINDARI">HINDARI</SelectItem>
                  <SelectItem value="ALIH_BAGI">ALIH_BAGI</SelectItem>
                  <SelectItem value="TERIMA">TERIMA</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" size="sm" onClick={() => setUbahKategoriModalOpen(false)}>Batal</Button>
            <Button
              size="sm"
              onClick={() => {
                if (selectedRencana) {
                  updateKategoriMutation.mutate({
                    rencanaId: selectedRencana.id,
                    kategori: ubahKategoriForm.kategori_penanganan,
                  })
                }
              }}
              disabled={updateKategoriMutation.isPending}
              className="bg-[#88131B] text-white"
            >
              Simpan Kategori
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {/* MODAL: DIRECT REVIEW PROSES UNTUK REVIEWER */}
      <ReviewAsesmenModal
        open={directReviewModalOpen}
        onOpenChange={setDirectReviewModalOpen}
        asesmenId={id}
        defaultKeputusan={defaultReviewDecision}
        titleContext={`Menelaah berkas ${asesmen?.seri?.kode || ''} v${asesmen?.nomor_versi ?? 1} dari unit ${asesmen?.unit?.nama || '-'}.`}
      />

      {/* MODAL: LIHAT PROGRES & BUKTI MITIGASI (UNTUK SEMUA ROLE) */}
      <RencanaProgresModal
        open={Boolean(progresModalRencanaId)}
        onOpenChange={(open) => {
          if (!open) setProgresModalRencanaId(null)
        }}
        rencanaId={progresModalRencanaId}
      />
    </div>
  )
}

export default AsesmenDetailPage
