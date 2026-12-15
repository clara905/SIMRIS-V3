import React, { useMemo, useState } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { api, getApiErrorMessage, parseValidationErrors } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import { LIVE_POLL_FAST, invalidateSimrisDomains } from '@/lib/realtime'
import { extractMatrixAxes, getSpbeMatrixScore, getSpbeScoreLevel } from '@/lib/spbeMatrix'
import { extractPenilaianRisiko } from '@/lib/risikoNormalize'
import {
  getAsesmenReviewCycleState,
  hasKasubMitigationGuidance,
  canStaffCreateMitigationPlan,
  isKasubReviewReady,
} from '@/lib/reviewCycle'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { RiskHeatmap } from '@/components/risk/RiskHeatmap'
import { RencanaProgresModal } from '@/components/asesmen/RencanaProgresModal'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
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
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts'
import {
  ArrowLeft,
  AlertTriangle,
  ShieldAlert,
  Server,
  Plus,
  FileCheck2,
  Upload,
  Download,
  CheckCircle2,
  Sparkles,
  Layers,
  Calendar,
  User,
  Sliders,
  TrendingDown,
  Info,
  Send,
} from 'lucide-react'
import type { ApiResponse } from '@/types/simris'
import { downloadAuthenticatedFile } from '@/lib/download'

interface RisikoDetailPageProps {
  isStaffWorkspace?: boolean
}

type VersiMetodeConfig = Record<string, any>

function isVersiMetodeConfig(value: unknown): value is VersiMetodeConfig {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  return ['skala_kemungkinan', 'matriks_risiko', 'matriks'].some((key) => key in value)
}

function extractVersiMetode(raw: unknown): VersiMetodeConfig | undefined {
  const response = raw && typeof raw === 'object' ? (raw as Record<string, any>) : undefined
  const responseData =
    response?.data && typeof response.data === 'object'
      ? (response.data as Record<string, any>)
      : undefined
  return [raw, response?.data, responseData?.data].find(isVersiMetodeConfig)
}

function extractVersiMetodeList(raw: unknown): any[] {
  const response = raw && typeof raw === 'object' ? (raw as Record<string, any>) : undefined
  const responseData =
    response?.data && typeof response.data === 'object'
      ? (response.data as Record<string, any>)
      : undefined
  return [raw, response?.data, responseData?.data].find(Array.isArray) ?? []
}

function getValidVersiId(value: unknown): number | undefined {
  if (value === null || value === undefined || value === '') return undefined
  const id = Number(value)
  return Number.isSafeInteger(id) && id > 0 ? id : undefined
}

export const RisikoDetailPage: React.FC<RisikoDetailPageProps> = ({
  isStaffWorkspace = false,
}) => {
  const { id: asesmenId, risikoId } = useParams<{ id: string; risikoId: string }>()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { session } = useAuth()
  const role = session?.active_role || 'STAFF'
  const isStaff = role === 'STAFF'
  const isKasub = role === 'KASUB'
  const isKabid = role === 'KABID'
  const isKasatker = role === 'KASATKER'
  const penilaianPageUrl = isStaffWorkspace
    ? `/staff/asesmen/${asesmenId}/risiko/${risikoId}/penilaian`
    : `/asesmen/${asesmenId}/risiko/${risikoId}/penilaian`
  const keputusanPageUrl = isStaffWorkspace
    ? `/staff/asesmen/${asesmenId}/risiko/${risikoId}/keputusan`
    : `/asesmen/${asesmenId}/risiko/${risikoId}/keputusan`

  // Bento Mode Toggle (Kurva Skor | Matriks 5x5 | Evaluasi)
  const [bentoMode, setBentoMode] = useState<'kurva' | 'matriks' | 'evaluasi'>('kurva')

  // Bottom Tabs (Rencana Penanganan | Kontrol & SOA | Bukti Kondisi Aset)
  const [bottomTab, setBottomTab] = useState<'rencana' | 'soa' | 'bukti'>('rencana')

  // Modals State
  const [penilaianModalOpen, setPenilaianModalOpen] = useState(false)
  const [keputusanModalOpen, setKeputusanModalOpen] = useState(false)
  const [kontrolModalOpen, setKontrolModalOpen] = useState(false)
  const [buktiModalOpen, setBuktiModalOpen] = useState(false)
  const [tambahRencanaModalOpen, setTambahRencanaModalOpen] = useState(false)
  const [progresModalRencanaId, setProgresModalRencanaId] = useState<number | null>(null)

  // 1. Fetch Detail Asesmen (untuk metadata & periode)
  const { data: asesmen } = useQuery({
    queryKey: ['asesmen-detail', asesmenId],
    enabled: !!asesmenId,
    queryFn: async () => {
      const res = await api.get<ApiResponse<any>>(`/asesmen/${asesmenId}`)
      return res.data.data
    },
  })

  // 2. Fetch Detail Risiko Aktual
  const { data: risiko, isLoading: isRisikoLoading } = useQuery({
    queryKey: ['risiko-detail', risikoId],
    enabled: !!risikoId,
    refetchInterval: LIVE_POLL_FAST,
    queryFn: async () => {
      const res = await api.get<ApiResponse<any>>(`/risiko/${risikoId}`)
      return res.data.data
    },
  })

  // 3. Fetch Penilaian Risiko (Inheren & Residual)
  const { data: penilaianList = [], isLoading: isPenilaianLoading } = useQuery({
    queryKey: ['risiko-penilaian', risikoId],
    enabled: !!risikoId,
    queryFn: async () => {
      const res = await api.get<ApiResponse<any[]>>(`/risiko/${risikoId}/penilaian`)
      return res.data.data
    },
  })

  // 4. Fetch Evaluasi & Rekomendasi (hanya jika penilaian INHEREN dan RESIDUAL sudah tersedia)
  const hasInherenPenilaian = penilaianList.some((p: any) => p.jenis_penilaian === 'INHEREN')
  const hasResidualPenilaian = penilaianList.some((p: any) => p.jenis_penilaian === 'RESIDUAL')
  const canFetchEvaluasi = Boolean(risikoId && hasInherenPenilaian && hasResidualPenilaian)

  const { data: evaluasiData } = useQuery({
    queryKey: ['risiko-evaluasi', risikoId],
    enabled: canFetchEvaluasi,
    retry: false,
    queryFn: async () => {
      const res = await api.get<ApiResponse<any>>(`/risiko/${risikoId}/evaluasi`)
      return res.data.data
    },
  })

  // 5. Fetch SOA (Statement of Applicability)
  const {
    data: soaRaw,
    isLoading: isSoaLoading,
    isError: isSoaError,
  } = useQuery({
    queryKey: ['risiko-soa', risikoId],
    enabled: !!risikoId,
    queryFn: async () => {
      const res = await api.get<ApiResponse<any>>(`/risiko/${risikoId}/soa`)
      const payload = res.data?.data ?? res.data
      if (Array.isArray(payload)) return payload
      if (Array.isArray(payload?.kontrol)) return payload.kontrol
      if (Array.isArray(payload?.data)) return payload.data
      return []
    },
  })
  const soaList: any[] = Array.isArray(soaRaw) ? soaRaw : []

  // 6. Fetch Rencana Penanganan Asesmen (gunakan key seragam dengan realtime.ts)
  const { data: rencanaList = [], isLoading: isRencanaLoading } = useQuery({
    queryKey: ['asesmen-rencana-list', asesmenId],
    enabled: !!asesmenId,
    queryFn: async () => {
      const res = await api.get<ApiResponse<any[]>>(`/asesmen/${asesmenId}/rencana-penanganan`)
      return res.data.data
    },
  })

  // 7. Fetch Detail Versi Metode (Untuk Skala Matriks)
  const requestedVersiMetodeId =
    getValidVersiId(asesmen?.versi_metode_id) ??
    getValidVersiId(risiko?.asesmen?.versi_metode_id) ??
    getValidVersiId(risiko?.asesmen?.versi_metode?.id) ??
    getValidVersiId(risiko?.versi_metode_id)
  const { data: versiMetodeList = [] } = useQuery({
    queryKey: ['metode-risiko'],
    enabled: penilaianModalOpen && !requestedVersiMetodeId,
    queryFn: async () => {
      const res = await api.get('/metode-risiko')
      return extractVersiMetodeList(res.data?.data ?? res.data)
    },
  })
  const effectiveVersiId =
    requestedVersiMetodeId ??
    getValidVersiId(
      versiMetodeList.find(
        (versi: any) =>
          versi.dibekukan === true ||
          versi.dibekukan === 1 ||
          ['AKTIF', 'BEKU'].includes(String(versi.status ?? '').toUpperCase())
      )?.id
    )
  const { data: metodeConfig } = useQuery({
    queryKey: ['metode-risiko-config', effectiveVersiId],
    enabled: !!effectiveVersiId,
    queryFn: async () => {
      const res = await api.get<ApiResponse<any>>(`/metode-risiko/${effectiveVersiId}`)
      return extractVersiMetode(res.data?.data ?? res.data)
    },
  })

  // 7b. Fetch Heatmap Data jika mode Matriks aktif
  const [heatmapJenis, setHeatmapJenis] = useState<'INHEREN' | 'RESIDUAL'>('RESIDUAL')
  const { data: heatmapData } = useQuery({
    queryKey: ['dashboard-heatmap', asesmen?.unit_id, asesmen?.versi_metode_id, heatmapJenis],
    enabled: bentoMode === 'matriks',
    queryFn: async () => {
      const params: Record<string, any> = { jenis_penilaian: heatmapJenis }
      if (asesmen?.unit_id) params.unit_id = asesmen.unit_id
      if (asesmen?.versi_metode_id) params.versi_metode_id = asesmen.versi_metode_id
      const res = await api.get<ApiResponse<any>>('/dashboard/heatmap', { params })
      return res.data.data
    },
  })

  // 8. Fetch Kontrol Keamanan (Dropdown)
  const { data: kontrolKeamananRaw = [] } = useQuery({
    queryKey: ['kontrol-keamanan-dropdown'],
    enabled: kontrolModalOpen,
    queryFn: async () => {
      const res = await api.get<ApiResponse<any>>('/kontrol-keamanan', { params: { per_page: 100 } })
      const payload = res.data?.data ?? res.data
      if (Array.isArray(payload)) return payload
      if (Array.isArray(payload?.data)) return payload.data
      return []
    },
  })
  const kontrolKeamananList: any[] = Array.isArray(kontrolKeamananRaw) ? kontrolKeamananRaw : []

  // 9. Fetch Dokumen Unit (Dropdown)
  const { data: dokumenRaw = [] } = useQuery({
    queryKey: ['dokumen-unit-dropdown'],
    enabled: buktiModalOpen,
    queryFn: async () => {
      const res = await api.get<ApiResponse<any>>('/dokumen', { params: { per_page: 100 } })
      const payload = res.data?.data ?? res.data
      if (Array.isArray(payload)) return payload
      if (Array.isArray(payload?.data)) return payload.data
      return []
    },
  })
  const dokumenList: any[] = Array.isArray(dokumenRaw) ? dokumenRaw : []

  // Form Penilaian
  const [penilaianForm, setPenilaianForm] = useState({
    jenis_penilaian: 'INHEREN',
    alasan_kemungkinan: '',
    alasan_dampak: '',
    kesimpulan: '',
  })
  const [selectedK, setSelectedK] = useState<number | null>(null)
  const [selectedD, setSelectedD] = useState<number | null>(null)
  const { skalaKemungkinan, skalaDampak, matriksList, tingkatRisikoList, axes, selectedSkalaK, selectedSkalaD, selectedCell } = useMemo(() => {
    const rawKemungkinan = Array.isArray(metodeConfig?.skala_kemungkinan)
      ? metodeConfig.skala_kemungkinan
      : []
    const rawDampak = Array.isArray(metodeConfig?.skala_dampak)
      ? metodeConfig.skala_dampak
      : []
    const rawMatriks = Array.isArray(metodeConfig?.matriks_risiko)
      ? metodeConfig.matriks_risiko
      : Array.isArray(metodeConfig?.matriks)
        ? metodeConfig.matriks
        : []
    const rawTingkat = Array.isArray(metodeConfig?.tingkat_risiko)
      ? metodeConfig.tingkat_risiko
      : []

    return {
      skalaKemungkinan: rawKemungkinan,
      skalaDampak: rawDampak,
      matriksList: rawMatriks,
      tingkatRisikoList: rawTingkat,
      axes: extractMatrixAxes(rawKemungkinan, rawDampak, rawMatriks),
      selectedSkalaK:
        selectedK === null
          ? null
          : rawKemungkinan.find((item: any) => Number(item.nilai) === selectedK) ?? null,
      selectedSkalaD:
        selectedD === null
          ? null
          : rawDampak.find((item: any) => Number(item.nilai) === selectedD) ?? null,
      selectedCell:
        selectedK === null || selectedD === null
          ? null
          : rawMatriks.find(
              (cell: any) =>
                Number(cell.nilai_kemungkinan ?? cell.kemungkinan?.nilai) === selectedK &&
                Number(cell.nilai_dampak ?? cell.dampak?.nilai) === selectedD
            ) ?? null,
    }
  }, [metodeConfig, selectedK, selectedD])
  const selectedScore =
    selectedK !== null && selectedD !== null
      ? getSpbeMatrixScore(selectedK, selectedD, matriksList, axes.kMax, axes.dMax)
      : null
  const selectedRiskStyle = getSpbeScoreLevel(
    selectedScore,
    selectedCell?.tingkat_risiko,
    axes.maxScore,
    tingkatRisikoList.length || undefined
  )

  // Form Keputusan
  const [keputusanForm, setKeputusanForm] = useState<{
    keputusan: 'TERIMA' | 'MODIFIKASI'
    alasan: string
    usulkan: boolean
  }>({
    keputusan: 'MODIFIKASI',
    alasan: '',
    usulkan: isKasub,
  })

  // Form Kontrol & Bukti
  const [selectedKontrolId, setSelectedKontrolId] = useState<string>('')
  const [keteranganKontrol, setKeteranganKontrol] = useState<string>('')
  const [buktiForm, setBuktiForm] = useState({
    aset_id: '',
    kondisi: 'BAIK',
    keterangan: '',
    dokumen_id: '',
  })
  const [buktiFile, setBuktiFile] = useState<File | null>(null)

  // Form Rencana Penanganan Baru
  const [rencanaForm, setRencanaForm] = useState({
    kode: '',
    deskripsi_tindakan: '',
    kategori_penanganan: 'MITIGASI',
    target_selesai: '',
    pic_pegawai_id: '',
    pic_unit_id: '',
  })

  const [formErrors, setFormErrors] = useState<Record<string, string>>({})

  // Status kelayakan edit & tahap review Kabid
  const effectiveAsesmen = asesmen ?? risiko?.asesmen
  const statusAsesmen = effectiveAsesmen?.status
  const isEditable = statusAsesmen === 'DRAFT' || statusAsesmen === 'DIKEMBALIKAN'
  const reviewCycle = React.useMemo(() => getAsesmenReviewCycleState(effectiveAsesmen), [effectiveAsesmen])
  const isCreatorAsesmen =
    (asesmen?.dibuat_oleh ?? risiko?.asesmen?.dibuat_oleh) === session?.user?.id
  const isKasubReviewStage = React.useMemo(
    () =>
      isKasub &&
      !isCreatorAsesmen &&
      isKasubReviewReady(effectiveAsesmen, {
        rencanaList: rencanaList.length > 0 ? rencanaList : undefined,
        penilaianList: penilaianList.length > 0 ? penilaianList : undefined,
      }),
    [isKasub, isCreatorAsesmen, effectiveAsesmen, rencanaList, penilaianList]
  )
  const isKabidReviewStage =
    isKabid &&
    reviewCycle.isKabidTurn &&
    !isCreatorAsesmen
  const isKasatkerReviewStage =
    isKasatker &&
    reviewCycle.isKasatkerTurn &&
    !isCreatorAsesmen
  const hasKasubMitigasiArahan = React.useMemo(
    () => hasKasubMitigationGuidance(effectiveAsesmen, risiko),
    [effectiveAsesmen, risiko]
  )
  const canCreateRencanaPenanganan = React.useMemo(
    () => canStaffCreateMitigationPlan(effectiveAsesmen, risiko, penilaianList),
    [effectiveAsesmen, risiko, penilaianList]
  )

  // Filter Rencana Penanganan khusus untuk risiko ini
  const relatedRencana = React.useMemo(() => {
    if (!risikoId) return []
    return rencanaList.filter(
      (rc: any) =>
        Number(rc.risiko_id) === Number(risikoId) ||
        (Array.isArray(rc.risiko) && rc.risiko.some((item: any) => Number(item.id) === Number(risikoId)))
    )
  }, [rencanaList, risikoId])
  const hasProgressReport = useMemo(
    () =>
      relatedRencana.some(
        (rc: any) =>
          Number(rc?.progres_count ?? (Array.isArray(rc?.progres) ? rc.progres.length : 0)) > 0
      ),
    [relatedRencana]
  )

  // Cari Inheren & Residual Penilaian via helper normalisasi
  const normalizedRisiko = React.useMemo(
    () => extractPenilaianRisiko(risiko, penilaianList),
    [risiko, penilaianList]
  )
  const inherenNorm = normalizedRisiko.inheren
  const residualNorm = normalizedRisiko.residual
  const inherenPenilaian = inherenNorm?.raw
  const residualPenilaian = residualNorm?.raw

  // Chart Data: Kurva Perbandingan Inheren vs Residual
  const chartData = [
    {
      metric: 'Kemungkinan',
      Inheren: inherenNorm?.kemungkinan ?? 0,
      Residual: residualNorm?.kemungkinan ?? 0,
    },
    {
      metric: 'Dampak',
      Inheren: inherenNorm?.dampak ?? 0,
      Residual: residualNorm?.dampak ?? 0,
    },
    {
      metric: 'Skor Total',
      Inheren: inherenNorm?.skor ?? 0,
      Residual: residualNorm?.skor ?? 0,
    },
  ]

  // Hitung selisih penurunan skor
  const skorInheren = inherenNorm?.skor ?? 0
  const skorResidual = residualNorm?.skor ?? 0
  const penurunanSkor = skorInheren > 0 && skorResidual > 0 ? skorInheren - skorResidual : 0

  // -------------------------------------------------------------
  // MUTATIONS
  // -------------------------------------------------------------
  const submitPenilaianMutation = useMutation({
    mutationFn: async (payload: any) => {
      const res = await api.post(`/risiko/${risikoId}/penilaian`, payload)
      return { res }
    },
    onSuccess: () => {
      toast.success('Penilaian risiko berhasil disimpan.')
      invalidateSimrisDomains(queryClient, ['asesmen', 'antrean-review', 'dashboard'])
      queryClient.invalidateQueries({ queryKey: ['asesmen-detail', asesmenId] })
      queryClient.invalidateQueries({ queryKey: ['antrean-review'] })
      queryClient.invalidateQueries({ queryKey: ['notifikasi'] })
      queryClient.invalidateQueries({ queryKey: ['risiko-penilaian', risikoId] })
      queryClient.invalidateQueries({ queryKey: ['risiko-detail', risikoId] })
      queryClient.invalidateQueries({ queryKey: ['risiko-evaluasi', risikoId] })
      setPenilaianModalOpen(false)
      setSelectedK(null)
      setSelectedD(null)
      setPenilaianForm({
        jenis_penilaian: 'INHEREN',
        alasan_kemungkinan: '',
        alasan_dampak: '',
        kesimpulan: '',
      })
    },
    onError: (err) => {
      const valErrors = parseValidationErrors(err)
      setFormErrors(valErrors)
      toast.error(getApiErrorMessage(err, 'Gagal menyimpan penilaian risiko.'))
    },
  })
  const openPenilaianModal = () => {
    setSelectedK(null)
    setSelectedD(null)
    setPenilaianForm({
      jenis_penilaian: 'INHEREN',
      alasan_kemungkinan: '',
      alasan_dampak: '',
      kesimpulan: '',
    })
    setFormErrors({})
    setPenilaianModalOpen(true)
  }

  const submitKeputusanMutation = useMutation({
    mutationFn: async (payload: any) => {
      return await api.post(`/risiko/${risikoId}/keputusan`, payload)
    },
    onSuccess: () => {
      toast.success(isKasub ? 'Usulan keputusan risiko berhasil diajukan.' : 'Keputusan risiko berhasil ditetapkan.')
      invalidateSimrisDomains(queryClient, ['asesmen', 'dashboard'])
      queryClient.invalidateQueries({ queryKey: ['risiko-detail', risikoId] })
      queryClient.invalidateQueries({ queryKey: ['risiko-evaluasi', risikoId] })
      setKeputusanModalOpen(false)
    },
    onError: (err) => {
      toast.error(getApiErrorMessage(err, 'Gagal memproses keputusan risiko.'))
    },
  })

  const submitAsesmenMutation = useMutation({
    mutationFn: async () => {
      return await api.post(`/asesmen/${asesmenId}/submit`)
    },
    onSuccess: () => {
      toast.success(
        isKasub && isCreatorAsesmen
          ? 'Asesmen mandiri berhasil diajukan ke Kabid.'
          : 'Asesmen berhasil diajukan untuk review Kasub.'
      )
      invalidateSimrisDomains(queryClient, ['asesmen', 'antrean-review', 'dashboard', 'log-audit'])
      queryClient.invalidateQueries({ queryKey: ['asesmen-detail', asesmenId] })
      queryClient.invalidateQueries({ queryKey: ['risiko-detail', risikoId] })
      queryClient.invalidateQueries({ queryKey: ['antrean-review'] })
      queryClient.invalidateQueries({ queryKey: ['notifikasi'] })
    },
    onError: (err) => {
      toast.error(getApiErrorMessage(err, 'Gagal mengajukan review asesmen.'))
    },
  })

  const mapKontrolMutation = useMutation({
    mutationFn: async () => {
      return await api.post(`/risiko/${risikoId}/kontrol`, {
        kontrol_id: Number(selectedKontrolId),
        uraian_penerapan: keteranganKontrol.trim() || 'Diterapkan sesuai kontrol keamanan unit.',
      })
    },
    onSuccess: () => {
      toast.success('Kontrol keamanan berhasil dipetakan ke SOA.')
      queryClient.invalidateQueries({ queryKey: ['risiko-soa', risikoId] })
      setKontrolModalOpen(false)
      setSelectedKontrolId('')
      setKeteranganKontrol('')
    },
    onError: (err) => {
      toast.error(getApiErrorMessage(err, 'Gagal memetakan kontrol keamanan.'))
    },
  })

  const submitBuktiMutation = useMutation({
    mutationFn: async () => {
      if (!buktiFile) {
        throw new Error('Silakan pilih file bukti kondisi aset terlebih dahulu.')
      }
      const fd = new FormData()
      fd.append('bukti[0][file]', buktiFile)
      fd.append(
        'bukti[0][keterangan]',
        buktiForm.keterangan.trim() || `[${buktiForm.kondisi}] Bukti kondisi aset`
      )
      return await api.post(`/risiko/${risikoId}/bukti-kondisi-aset`, fd)
    },
    onSuccess: () => {
      toast.success('Bukti kondisi aset berhasil ditambahkan.')
      queryClient.invalidateQueries({ queryKey: ['risiko-detail', risikoId] })
      setBuktiModalOpen(false)
      setBuktiFile(null)
    },
    onError: (err: any) => {
      toast.error(err?.message && !err?.response ? err.message : getApiErrorMessage(err, 'Gagal menambahkan bukti kondisi aset.'))
    },
  })

  const submitRencanaMutation = useMutation({
    mutationFn: async () => {
      const picId = Number(rencanaForm.pic_pegawai_id || session?.pegawai?.id || 0)
      return await api.post(`/asesmen/${asesmenId}/rencana-penanganan`, {
        kode: rencanaForm.kode.trim() || `RP-${risikoId}-${Date.now().toString().slice(-3)}`,
        uraian: rencanaForm.deskripsi_tindakan,
        kategori_penanganan: rencanaForm.kategori_penanganan,
        target_selesai: rencanaForm.target_selesai,
        pic_id: picId,
        risiko_ids: [Number(risikoId)],
      })
    },
    onSuccess: () => {
      toast.success(
        skorResidual === 0
          ? 'Rencana penanganan berhasil dibuat. Silakan lanjutkan ke Input Penilaian Residual.'
          : 'Rencana penanganan baru berhasil dibuat.'
      )
      queryClient.invalidateQueries({ queryKey: ['asesmen-rencana-list', asesmenId] })
      queryClient.invalidateQueries({ queryKey: ['asesmen-rencana-penanganan', asesmenId] })
      invalidateSimrisDomains(queryClient, ['asesmen', 'rencana-penanganan'])
      setTambahRencanaModalOpen(false)
      setRencanaForm({
        kode: '',
        deskripsi_tindakan: '',
        kategori_penanganan: 'MITIGASI',
        target_selesai: '',
        pic_pegawai_id: '',
        pic_unit_id: '',
      })
    },
    onError: (err) => {
      toast.error(getApiErrorMessage(err, 'Gagal membuat rencana penanganan.'))
    },
  })

  const backUrl = isStaffWorkspace ? `/staff/asesmen/${asesmenId}` : `/asesmen/${asesmenId}`

  if (isRisikoLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-64 rounded-full" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <Skeleton className="lg:col-span-8 h-96 rounded-3xl" />
          <div className="lg:col-span-4 space-y-4">
            <Skeleton className="h-28 rounded-3xl" />
            <Skeleton className="h-28 rounded-3xl" />
            <Skeleton className="h-28 rounded-3xl" />
          </div>
        </div>
      </div>
    )
  }

  if (!risiko) {
    return (
      <div className="bento-card p-12 text-center space-y-4">
        <AlertTriangle className="w-10 h-10 text-amber-500 mx-auto" />
        <h3 className="text-base font-bold text-slate-800">Data Risiko Tidak Ditemukan</h3>
        <p className="text-xs text-slate-500">Skenario risiko #{risikoId} tidak terdaftar pada asesmen #{asesmenId}.</p>
        <Button onClick={() => navigate(backUrl)} className="btn-pill-primary text-xs">
          Kembali ke Asesmen
        </Button>
      </div>
    )
  }

  // Aset teridentifikasi pertama untuk header, card deskripsi, & Bento Card 3
  const rawBukti = risiko.bukti_kondisi_aset ?? risiko.bukti_kondisi
  const buktiList: any[] = Array.isArray(rawBukti) ? rawBukti : []
  const risikoAsetList: any[] = Array.isArray(risiko.risiko_aset)
    ? risiko.risiko_aset
    : Array.isArray(risiko.asets)
    ? risiko.asets
    : []
  const asetPertama = risikoAsetList[0]
  const totalAset = risikoAsetList.length
  const asetTitle =
    asetPertama?.nama_aset_snapshot ||
    asetPertama?.aset?.nama ||
    asetPertama?.aset?.nama_aset ||
    asetPertama?.nama_aset ||
    asetPertama?.nama ||
    risiko?.aset?.nama_aset ||
    risiko?.aset?.nama ||
    risiko?.nama_aset ||
    risiko?.aset_nama ||
    'Aset Terkait'
  const skenarioText = (risiko.skenario || risiko.deskripsi_risiko || risiko.pernyataan_risiko || '').trim()
  // Sinkronisasi keputusan & review berjenjang (Kasub -> Kabid -> Kasatker)
  const usulanSorted = [...(risiko.usulan_keputusan ?? [])].sort(
    (a: any, b: any) => Number(b?.id ?? 0) - Number(a?.id ?? 0)
  )
  const latestUsulan = usulanSorted[0] ?? null
  const allReviews: any[] = Array.isArray(effectiveAsesmen?.review)
    ? effectiveAsesmen.review
    : Array.isArray(effectiveAsesmen?.review_asesmen)
      ? effectiveAsesmen.review_asesmen
      : []
  const cycleReviews = reviewCycle.currentCycleReviews
  const getLatestReviewByStage = (tahap: string, source: any[] = allReviews) => {
    const filtered = source
      .filter((rev: any) => String(rev?.tahap ?? '').toUpperCase() === tahap)
      .sort((a: any, b: any) => Number(b?.id ?? 0) - Number(a?.id ?? 0))
    return filtered[0] ?? null
  }
  const latestKasubReview = getLatestReviewByStage('KASUB', cycleReviews.length > 0 ? cycleReviews : allReviews)
  const latestKabidReview = getLatestReviewByStage('KABID', cycleReviews)
  const latestKasatkerReview = getLatestReviewByStage('KASATKER', cycleReviews)

  const latestReviewObj = [...allReviews].sort(
    (a: any, b: any) => Number(b?.id ?? 0) - Number(a?.id ?? 0)
  )[0]
  const isRejectedDataRevision =
    String(latestReviewObj?.keputusan ?? '').toUpperCase() === 'DIPENOLAKAN'

  const effectiveKeputusanStatus =
    risiko.keputusan_risiko?.keputusan ||
    latestUsulan?.keputusan ||
    (reviewCycle.hasKasatkerApproved || statusAsesmen === 'DISAHKAN'
      ? 'DISAHKAN'
      : reviewCycle.hasKabidApproved || reviewCycle.hasKasubApproved
        ? 'DISETUJUI'
        : latestKasubReview?.keputusan || 'PENDING')

  const headerTitle =
    totalAset > 1
      ? `${risiko.kode}: ${asetTitle} (+${totalAset - 1} Aset)`
      : `${risiko.kode}: ${asetTitle}`

  return (
    <div className="space-y-6">
      {/* 1. HEADER JUDUL BESAR & NAVIGASI KEMBALI */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => navigate(backUrl)}
              className="h-8 px-2.5 rounded-full text-slate-500 hover:text-slate-900 hover:bg-white border border-transparent hover:border-slate-200"
            >
              <ArrowLeft className="w-4 h-4 mr-1" /> Kembali
            </Button>
            <span className="text-xs text-slate-400">/</span>
            <span className="font-mono text-xs font-bold text-[#7A0C12]">{risiko.kode}</span>
            <StatusBadge status={effectiveKeputusanStatus} />
            {statusAsesmen && (
              <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500">
                <span className="hidden sm:inline">&bull; Asesmen:</span>
                <StatusBadge status={statusAsesmen} />
              </span>
            )}
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
            {headerTitle}
          </h1>
          <p className="text-xs text-slate-500 max-w-4xl">
            Asesmen: <span className="font-semibold text-slate-700">{asesmen?.tujuan || `Asesmen #${asesmenId}`}</span> &bull; Unit: <span className="font-semibold text-slate-700">{asesmen?.unit?.nama || '-'}</span>
          </p>
        </div>

        {/* Quick Action Tombol Kapsul */}
        <div className="flex flex-wrap items-center gap-2">
          {(isStaff || (isKasub && isCreatorAsesmen)) && isEditable && (
            <>
              {skorInheren > 0 && relatedRencana.length > 0 && hasProgressReport && skorResidual === 0 && (
                <Button
                  size="sm"
                  onClick={() => navigate(`${penilaianPageUrl}?jenis=RESIDUAL`)}
                  className="btn-pill-primary text-xs h-9 px-4"
                >
                  <Sliders className="w-3.5 h-3.5 mr-1.5" />
                  Input Penilaian Residual
                </Button>
              )}
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  navigate(
                    skorInheren > 0 && (skorResidual > 0 || relatedRencana.length > 0 || statusAsesmen === 'DIKEMBALIKAN')
                      ? `${penilaianPageUrl}?jenis=INHEREN`
                      : penilaianPageUrl
                  )
                }
                className="btn-pill-secondary text-xs h-9 px-4"
              >
                <Sliders className="w-3.5 h-3.5 mr-1.5 text-[#C59B27]" />
                {skorInheren > 0
                  ? skorResidual > 0 || relatedRencana.length > 0 || statusAsesmen === 'DIKEMBALIKAN'
                    ? 'Lihat Penilaian Inheren'
                    : 'Edit Penilaian'
                  : 'Input Penilaian'}
              </Button>
              {(isStaff || (isKasub && isCreatorAsesmen)) && skorInheren > 0 && (
                <Button
                  size="sm"
                  disabled={submitAsesmenMutation.isPending}
                  onClick={() => submitAsesmenMutation.mutate()}
                  className="btn-pill-primary text-xs h-9 px-4"
                >
                  <Send className="w-3.5 h-3.5 mr-1.5" />
                  {submitAsesmenMutation.isPending
                    ? 'Mengajukan...'
                    : isKasub
                      ? 'Ajukan ke Kabid'
                      : 'Ajukan Review ke Kasub'}
                </Button>
              )}
            </>
          )}
          {isKasubReviewStage && (
            <Button
              size="sm"
              onClick={() => navigate(keputusanPageUrl)}
              className="btn-pill-primary text-xs h-9 px-4"
            >
              <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />
              Keputusan Perlakuan Risiko
            </Button>
          )}
        </div>
      </div>

      {/* 1B. CARD CATATAN & PERTIMBANGAN REVIEW KASUB (KHUSUS STAFF SAAT DRAFT / DIKEMBALIKAN) */}
      {isStaff && ['DRAFT', 'DIKEMBALIKAN'].includes(statusAsesmen || '') && hasKasubMitigasiArahan && (() => {
        const latestUsulan = [...(risiko?.usulan_keputusan ?? [])].sort((a: any, b: any) => (b.id ?? 0) - (a.id ?? 0))[0]
        const kasubReviews = (effectiveAsesmen?.review ?? []).filter((rev: any) => rev.tahap === 'KASUB')
        const lastKasubReview = kasubReviews[kasubReviews.length - 1]
        const keputusanKasub =
          latestUsulan?.keputusan ||
          risiko?.keputusan_risiko?.keputusan ||
          lastKasubReview?.keputusan ||
          'MODIFIKASI'
        const alasanKasub =
          latestUsulan?.alasan ||
          risiko?.keputusan_risiko?.alasan ||
          lastKasubReview?.catatan ||
          'Silakan tambahkan Rencana Penanganan pada tab di bawah, lalu perbarui Penilaian Residual sebelum mengajukan ulang.'

        const isAllApproved =
          statusAsesmen === 'DISAHKAN' ||
          (reviewCycle.hasKasubApproved && reviewCycle.hasKabidApproved && reviewCycle.hasKasatkerApproved)
        const hasResidualAndMitigasi = skorResidual > 0 && relatedRencana.length > 0
        const ctaJenis = isAllApproved && !hasResidualAndMitigasi ? 'INHEREN' : 'RESIDUAL'
        const ctaLabel = isAllApproved
          ? 'Lihat Penilaian'
          : isRejectedDataRevision
            ? 'Perbarui Penilaian'
            : 'Input Penilaian Residual'

        return (
          <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                <p className="text-sm font-bold text-amber-950">
                  Catatan &amp; Pertimbangan Review Kasub
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge className="bg-[#7A0C12] text-white text-[11px] font-bold rounded-full">
                  Arahan Kasub: {keputusanKasub}
                </Badge>
                <Badge
                  variant="outline"
                  className={`text-[11px] rounded-full ${
                    isRejectedDataRevision
                      ? 'bg-rose-50 border-rose-300 text-rose-900'
                      : 'bg-white border-amber-300 text-amber-900'
                  }`}
                >
                  {isRejectedDataRevision
                    ? 'Ditolak — Perbaiki Data Risiko / Penilaian'
                    : 'Dikembalikan untuk Mitigasi — Buat Rencana, Lapor Progres, lalu Nilai Residual'}
                </Badge>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex-1 min-w-[240px] rounded-xl bg-white/85 border border-amber-200 px-3.5 py-2.5 text-xs text-slate-800 leading-relaxed">
                <span className="font-semibold text-amber-900">Alasan Pertimbangan / Arahan Mitigasi: </span>
                <span>{alasanKasub}</span>
              </div>
              {relatedRencana.length > 0 && !hasProgressReport ? (
                <Button
                  size="sm"
                  onClick={() => navigate('/staff/mitigasi')}
                  className="bg-[#7A0C12] hover:bg-[#5E080D] text-white text-xs rounded-full px-4 h-9 shrink-0 cursor-pointer"
                >
                  <Sliders className="w-3.5 h-3.5 mr-1.5 text-[#E8C96A]" />
                  Laporkan Progres Mitigasi
                </Button>
              ) : (
                <Button
                  size="sm"
                  onClick={() => navigate(`${penilaianPageUrl}?jenis=${ctaJenis}`)}
                  className="bg-[#7A0C12] hover:bg-[#5E080D] text-white text-xs rounded-full px-4 h-9 shrink-0 cursor-pointer"
                >
                  <Sliders className="w-3.5 h-3.5 mr-1.5 text-[#E8C96A]" />
                  {ctaLabel}
                </Button>
              )}
            </div>
          </div>
        )
      })()}

      {/* 1B. CARD DESKRIPSI & SKENARIO RISIKO */}
      <div className="bg-white border border-slate-200/80 rounded-xl p-5 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Deskripsi &amp; Skenario Risiko
          </span>
          {totalAset > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {risikoAsetList.slice(0, 3).map((a: any) => (
                <Badge
                  key={a.aset_id ?? a.id}
                  variant="outline"
                  className="text-[11px] font-medium bg-slate-50 text-slate-700 border-slate-200 rounded-full"
                >
                  {a.nama_aset_snapshot || a.aset?.nama || a.kode_aset_snapshot || 'Aset'}
                </Badge>
              ))}
              {totalAset > 3 && (
                <Badge variant="outline" className="text-[11px] bg-slate-50 text-slate-500 border-slate-200 rounded-full">
                  +{totalAset - 3} lainnya
                </Badge>
              )}
            </div>
          )}
        </div>
        <p className="text-sm text-slate-700 leading-relaxed">
          {skenarioText || 'Belum ada deskripsi skenario risiko yang dicatat.'}
        </p>
      </div>

      {/* 2. BENTO GRID ATAS (8 Kolom Kiri vs 4 Kolom Kanan) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* KOLOM KIRI (lg:col-span-8): KARTU BENTO UTAMA */}
        <div className="lg:col-span-8 bento-card p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-base font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#C59B27]" />
                Profil &amp; Analisis Risiko
              </h2>
              <p className="text-xs text-slate-500">
                Visualisasi dinamika tingkat kemungkinan, dampak, dan evaluasi perlakuan.
              </p>
            </div>

            {/* Segmented Pill Toggle 3 Mode */}
            <div className="flex items-center p-1 bg-slate-100 rounded-full border border-slate-200/70 shadow-inner">
              <button
                type="button"
                onClick={() => setBentoMode('kurva')}
                className={`px-3.5 py-1 text-xs font-semibold rounded-full transition-all cursor-pointer ${
                  bentoMode === 'kurva'
                    ? 'bg-[#7A0C12] text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-950'
                }`}
              >
                Kurva Skor
              </button>
              <button
                type="button"
                onClick={() => setBentoMode('matriks')}
                className={`px-3.5 py-1 text-xs font-semibold rounded-full transition-all cursor-pointer ${
                  bentoMode === 'matriks'
                    ? 'bg-[#7A0C12] text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-950'
                }`}
              >
                Matriks 5&times;5
              </button>
              <button
                type="button"
                onClick={() => setBentoMode('evaluasi')}
                className={`px-3.5 py-1 text-xs font-semibold rounded-full transition-all cursor-pointer ${
                  bentoMode === 'evaluasi'
                    ? 'bg-[#7A0C12] text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-950'
                }`}
              >
                Evaluasi
              </button>
            </div>
          </div>

          {/* KONTEN BENTO: MODE 1 - KURVA SKOR (RECHARTS SMOOTH) */}
          {bentoMode === 'kurva' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 bg-slate-50/70 rounded-2xl border border-slate-100 text-xs">
                <div className="flex items-center gap-4">
                  <div className="flex items-center gap-2">
                    <span className="w-3 h-1 bg-[#DC2626] border-b border-dashed border-[#DC2626]" />
                    <span className="text-slate-600">
                      Inheren: <strong>{skorInheren || '-'}</strong>
                      {inherenPenilaian?.matriks?.tingkat_risiko && (
                        <span className={`ml-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${getSpbeScoreLevel(skorInheren, inherenPenilaian.matriks.tingkat_risiko).badgeClass}`}>
                          {inherenPenilaian.matriks.tingkat_risiko.nama}
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="w-3 h-1.5 rounded-full bg-[#7A0C12]" />
                    <span className="text-slate-600">
                      Residual: <strong>{skorResidual || '-'}</strong>
                      {residualPenilaian?.matriks?.tingkat_risiko && (
                        <span className={`ml-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${getSpbeScoreLevel(skorResidual, residualPenilaian.matriks.tingkat_risiko).badgeClass}`}>
                          {residualPenilaian.matriks.tingkat_risiko.nama}
                        </span>
                      )}
                    </span>
                  </div>
                </div>
                {penurunanSkor > 0 && (
                  <div className="flex items-center gap-1.5 text-emerald-700 bg-emerald-50 px-3 py-1 rounded-full font-semibold border border-emerald-200">
                    <TrendingDown className="w-3.5 h-3.5" />
                    Penurunan Skor: -{penurunanSkor} poin
                  </div>
                )}
              </div>

              {skorInheren === 0 && skorResidual === 0 ? (
                <div className="py-16 text-center space-y-3 bg-slate-50/50 rounded-2xl border border-dashed border-slate-200">
                  <Sliders className="w-8 h-8 text-slate-300 mx-auto" />
                  <p className="text-xs text-slate-500">Penilaian Inheren dan Residual belum diinputkan.</p>
                  {(isStaff || (isKasub && (asesmen?.dibuat_oleh ?? risiko?.asesmen?.dibuat_oleh) === session?.user?.id)) && isEditable && (
                    <Button
                      size="sm"
                      onClick={() => navigate(penilaianPageUrl)}
                      className="btn-pill-primary text-xs h-8"
                    >
                      Input Penilaian Sekarang
                    </Button>
                  )}
                </div>
              ) : (
                <div className="space-y-3 pt-2">
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={chartData} margin={{ top: 10, right: 20, left: -20, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                        <XAxis dataKey="metric" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                        <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#FFFFFF',
                            borderRadius: '16px',
                            border: '1px solid #E2E8F0',
                            boxShadow: '0 4px 12px rgba(0,0,0,0.06)',
                            fontSize: '12px',
                          }}
                        />
                        <Line
                          type="monotone"
                          dataKey="Inheren"
                          stroke="#DC2626"
                          strokeWidth={2}
                          strokeDasharray="5 5"
                          dot={{ r: 4, stroke: '#DC2626', strokeWidth: 2, fill: '#FFFFFF' }}
                          activeDot={{ r: 6 }}
                        />
                        <Line
                          type="monotone"
                          dataKey="Residual"
                          stroke="#7A0C12"
                          strokeWidth={2.5}
                          dot={{ r: 4, stroke: '#C59B27', strokeWidth: 2, fill: '#FFFFFF' }}
                          activeDot={{ r: 6 }}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                  {skorInheren > 0 && skorResidual === 0 && (
                    relatedRencana.length > 0 && hasProgressReport ? (
                      <div className="flex flex-wrap items-center justify-between gap-2.5 text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5">
                        <span className="leading-relaxed">
                          <strong>{relatedRencana.length} rencana mitigasi</strong> dan <strong>laporan progres</strong> sudah tercatat. Silakan lakukan <strong>Penilaian Residual</strong> untuk menghitung skor risiko pasca-mitigasi.
                        </span>
                        {(isStaff || (isKasub && (asesmen?.dibuat_oleh ?? risiko?.asesmen?.dibuat_oleh) === session?.user?.id)) && isEditable && (
                          <Button
                            size="sm"
                            onClick={() => navigate(`${penilaianPageUrl}?jenis=RESIDUAL`)}
                            className="btn-pill-primary text-xs h-8 px-3.5 shrink-0"
                          >
                            <Sliders className="w-3.5 h-3.5 mr-1.5" />
                            Input Penilaian Residual
                          </Button>
                        )}
                      </div>
                    ) : relatedRencana.length > 0 && !hasProgressReport ? (
                      <div className="flex flex-wrap items-center justify-between gap-2.5 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5">
                        <span className="leading-relaxed">
                          Rencana penanganan sudah dibuat. Silakan catat <strong>Laporan Progres Mitigasi</strong> (beserta dokumen bukti) terlebih dahulu sebelum mengisi <strong>Penilaian Residual</strong>.
                        </span>
                        {isStaff && isEditable && (
                          <Button
                            size="sm"
                            onClick={() => navigate('/staff/mitigasi')}
                            className="btn-pill-primary text-xs h-8 px-3.5 shrink-0"
                          >
                            Laporkan Progres Mitigasi
                          </Button>
                        )}
                      </div>
                    ) : (
                      <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5">
                        Tahap selanjutnya: setelah review Kasub, buat Rencana Penanganan dan Laporan Progres Mitigasi sebelum menilai Residual.
                      </p>
                    )
                  )}
                  {isStaff && isEditable && skorInheren > 0 && skorResidual > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-2.5 text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5">
                      <span className="leading-relaxed">
                        <strong>Penilaian Inheren &amp; Residual sudah lengkap.</strong> Lanjutkan ke Detail Asesmen lalu klik <strong>Ajukan Review (Submit)</strong> agar Kasub dapat meninjau dan menetapkan keputusan risiko.
                      </span>
                      <Button
                        size="sm"
                        onClick={() => navigate(backUrl)}
                        className="btn-pill-primary text-xs h-8 px-3.5 shrink-0"
                      >
                        Ke Detail Asesmen (Ajukan Review)
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* KONTEN BENTO: MODE 2 - MATRIKS 5X5 */}
          {bentoMode === 'matriks' && (() => {
            const activePenilaian = heatmapJenis === 'RESIDUAL' ? residualPenilaian : inherenPenilaian
            const activeK = Number(activePenilaian?.matriks?.kemungkinan?.nilai ?? activePenilaian?.matriks?.skala_kemungkinan?.nilai ?? 0)
            const activeD = Number(activePenilaian?.matriks?.dampak?.nilai ?? activePenilaian?.matriks?.skala_dampak?.nilai ?? 0)
            const activePos = activeK > 0 && activeD > 0 ? { kemungkinan: activeK, dampak: activeD, label: heatmapJenis } : null

            return (
              <div className="space-y-4">
                <RiskHeatmap
                  matriks={heatmapData?.grid ?? heatmapData?.matriks ?? []}
                  jenisPenilaian={heatmapJenis}
                  onJenisChange={setHeatmapJenis}
                  mode="matrix"
                  activePosition={activePos}
                />
                <div className="flex items-center justify-between text-xs text-slate-500 px-2">
                  <span>Posisi Sel Inheren: <strong>{inherenPenilaian?.matriks?.skala_kemungkinan?.kode || '-'}&times;{inherenPenilaian?.matriks?.skala_dampak?.kode || '-'}</strong></span>
                  <span>Posisi Sel Residual: <strong>{residualPenilaian?.matriks?.skala_kemungkinan?.kode || '-'}&times;{residualPenilaian?.matriks?.skala_dampak?.kode || '-'}</strong></span>
                </div>
              </div>
            )
          })()}

          {/* KONTEN BENTO: MODE 3 - EVALUASI */}
          {bentoMode === 'evaluasi' && (() => {
            const kasubDecisionLabel =
              risiko.keputusan_risiko?.keputusan ||
              latestUsulan?.keputusan ||
              (latestKasubReview?.keputusan === 'DISETUJUI'
                ? 'DISETUJUI'
                : latestKasubReview?.keputusan || null)
            const kasubReviewerName =
              latestKasubReview?.reviewer?.pegawai?.nama ||
              latestKasubReview?.reviewer?.nama ||
              latestKasubReview?.reviewer?.username ||
              latestUsulan?.pengusul?.pegawai?.nama ||
              latestUsulan?.pengusul?.username ||
              null
            const hasKasubDecision = Boolean(kasubDecisionLabel)
            const matrixFallbackRec =
              evaluasiData?.residual?.rekomendasi ||
              evaluasiData?.inheren?.rekomendasi ||
              evaluasiData?.rekomendasi_kebijakan ||
              null

            const currentDecisionAlasan =
              risiko.keputusan_risiko?.alasan ||
              latestUsulan?.alasan ||
              (latestKasubReview?.keputusan === 'DISETUJUI'
                ? `Disetujui oleh Kasub${kasubReviewerName ? ` (${kasubReviewerName})` : ''} dengan catatan: "${latestKasubReview.catatan || '-'}". Diteruskan ke tahap Review Kabid.`
                : latestKasubReview?.catatan) ||
              'Belum ada keputusan formal yang dicatat.'

            const currentDecisionActor =
              risiko.keputusan_risiko?.pemutus?.pegawai?.nama ||
              risiko.keputusan_risiko?.pemutus?.nama ||
              risiko.keputusan_risiko?.pembuat?.nama ||
              risiko.keputusan_risiko?.ditetapkan_oleh?.nama ||
              risiko.keputusan_risiko?.pemutus?.username ||
              latestUsulan?.pengusul?.pegawai?.nama ||
              latestUsulan?.pengusul?.username ||
              kasubReviewerName

            const currentDecisionTime =
              risiko.keputusan_risiko?.diputuskan_pada ||
              risiko.keputusan_risiko?.tanggal_keputusan ||
              latestUsulan?.diusulkan_pada ||
              latestKasubReview?.waktu

            return (
            <div className="space-y-4">
              {/* Kartu 1: Rekomendasi Kebijakan mengikuti Keputusan Kasub */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-700">
                    {hasKasubDecision ? 'Rekomendasi Kebijakan (Keputusan Kasub):' : 'Rekomendasi Kebijakan:'}
                  </span>
                  {hasKasubDecision ? (
                    <StatusBadge status={kasubDecisionLabel!} />
                  ) : (
                    <Badge variant="outline" className="text-xs bg-white">
                      {matrixFallbackRec || 'MENUNGGU_KASUB'}
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {hasKasubDecision ? (
                    <>
                      Mengikuti keputusan <strong>Kasub{kasubReviewerName ? ` (${kasubReviewerName})` : ''}</strong>
                      {latestUsulan?.alasan
                        ? `: "${latestUsulan.alasan}".`
                        : latestKasubReview?.catatan
                          ? `: "${latestKasubReview.catatan}".`
                          : '.'}
                      {matrixFallbackRec && (
                        <span className="text-slate-400 ml-1">
                          (Referensi matriks awal: {matrixFallbackRec})
                        </span>
                      )}
                    </>
                  ) : (
                    'Menunggu keputusan/arahan dari Kasub. Rekomendasi kebijakan akan otomatis mengikuti keputusan Kasub setelah penelaahan.'
                  )}
                </p>
              </div>

              {/* Kartu 2: Keputusan Saat Ini */}
              <div className="p-4 rounded-2xl bg-white border border-slate-200 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900">Keputusan Saat Ini</span>
                  <StatusBadge status={effectiveKeputusanStatus} />
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  <strong>Alasan:</strong> {currentDecisionAlasan}
                </p>
                {(currentDecisionActor || currentDecisionTime) && (
                  <p className="text-[11px] text-slate-400">
                    {risiko.keputusan_risiko
                      ? 'Ditetapkan oleh'
                      : latestUsulan
                        ? 'Diusulkan oleh'
                        : 'Ditelaah oleh'}
                    : {currentDecisionActor || '-'}
                    {currentDecisionTime ? ` (${new Date(currentDecisionTime).toLocaleString('id-ID')})` : ''}
                  </p>
                )}
              </div>

              {/* Kartu 3: Progres Review Berjenjang (Kasub -> Kabid -> Kasatker) */}
              <div className="p-4 rounded-2xl bg-white border border-slate-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900">Alur Review Berjenjang</span>
                  <span className="text-[11px] font-medium text-slate-500">
                    {reviewCycle.hasKasatkerApproved || statusAsesmen === 'DISAHKAN'
                      ? 'Selesai (Disahkan Kasatker)'
                      : reviewCycle.isKasatkerTurn
                        ? 'Menunggu Pengesahan Kasatker'
                        : reviewCycle.isKabidTurn
                          ? 'Diteruskan ke Antrean Review Kabid'
                          : isKasubReviewStage
                            ? 'Menunggu Review Kasub'
                            : statusAsesmen === 'DIKEMBALIKAN'
                              ? isRejectedDataRevision
                                ? 'Ditolak untuk Perbaikan Data'
                                : 'Dikembalikan untuk Mitigasi & Residual'
                              : 'Tahap Penyusunan Staff'}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[11px]">
                  <div
                    className={`rounded-xl border px-3 py-2.5 space-y-0.5 ${
                      reviewCycle.hasKasubApproved
                        ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                        : isKasubReviewStage
                          ? 'border-amber-300 bg-amber-50/70 text-amber-900'
                          : 'border-slate-200 bg-slate-50 text-slate-500'
                    }`}
                  >
                    <div className="font-bold">1. Review Kasub</div>
                    <div>
                      {reviewCycle.hasKasubApproved
                        ? `Disetujui (${kasubReviewerName || 'Kasub'})`
                        : isKasubReviewStage
                          ? 'Menunggu telaah Kasub'
                          : 'Belum diajukan'}
                    </div>
                  </div>
                  <div
                    className={`rounded-xl border px-3 py-2.5 space-y-0.5 ${
                      reviewCycle.hasKabidApproved
                        ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                        : reviewCycle.isKabidTurn
                          ? 'border-amber-300 bg-amber-50/70 text-amber-900'
                          : 'border-slate-200 bg-slate-50 text-slate-500'
                    }`}
                  >
                    <div className="font-bold">2. Review Kabid</div>
                    <div>
                      {reviewCycle.hasKabidApproved
                        ? `Disetujui (${latestKabidReview?.reviewer?.pegawai?.nama || latestKabidReview?.reviewer?.username || 'Kabid'})`
                        : reviewCycle.isKabidTurn
                          ? 'Menunggu telaah Kabid'
                          : 'Menunggu ACC Kasub'}
                    </div>
                  </div>
                  <div
                    className={`rounded-xl border px-3 py-2.5 space-y-0.5 ${
                      reviewCycle.hasKasatkerApproved || statusAsesmen === 'DISAHKAN'
                        ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                        : reviewCycle.isKasatkerTurn
                          ? 'border-amber-300 bg-amber-50/70 text-amber-900'
                          : 'border-slate-200 bg-slate-50 text-slate-500'
                    }`}
                  >
                    <div className="font-bold">3. Pengesahan Kasatker</div>
                    <div>
                      {reviewCycle.hasKasatkerApproved || statusAsesmen === 'DISAHKAN'
                        ? `Disahkan (${latestKasatkerReview?.reviewer?.pegawai?.nama || latestKasatkerReview?.reviewer?.username || 'Kasatker'})`
                        : reviewCycle.isKasatkerTurn
                          ? 'Menunggu pengesahan Kasatker'
                          : 'Menunggu ACC Kabid'}
                    </div>
                  </div>
                </div>
              </div>

              {isKasub &&
                (asesmen?.dibuat_oleh ?? risiko?.asesmen?.dibuat_oleh) !== session?.user?.id &&
                (isKasubReviewStage ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-emerald-50 border border-emerald-200">
                    <div className="space-y-0.5 text-xs text-emerald-950">
                      <p className="font-bold">Siap Ditelaah &amp; Diberikan Keputusan oleh Kasub</p>
                      <p className="text-emerald-800">
                        {skorResidual > 0
                          ? 'Mitigasi dan Penilaian Residual dari Staff sudah tersedia. Klik tombol di samping untuk memberikan keputusan perlakuan risiko pasca-mitigasi.'
                          : 'Asesmen telah diajukan oleh Staff. Klik tombol di samping untuk memberikan usulan atau keputusan perlakuan risiko.'}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      onClick={() => navigate(keputusanPageUrl)}
                      className="btn-pill-primary text-xs h-9 px-4 shrink-0"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />
                      Keputusan Perlakuan Risiko
                    </Button>
                  </div>
                ) : ['DRAFT', 'DIKEMBALIKAN'].includes(statusAsesmen || '') ? (
                  <div className="flex items-start gap-2.5 p-4 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                    <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <p className="leading-relaxed">
                      Asesmen ini masih berstatus{' '}
                      <strong>{statusAsesmen === 'DRAFT' ? 'Draft' : 'Dikembalikan'}</strong> pada sisi Staff (belum diajukan).
                      Tombol <strong>Keputusan Perlakuan Risiko</strong> dan aksi review Kasub akan muncul otomatis setelah Staff menekan{' '}
                      <strong>Ajukan Review (Submit)</strong> di halaman Detail Asesmen atau menyelesaikan <strong>Penilaian Residual</strong>.
                    </p>
                  </div>
                ) : null)}

              {isKabidReviewStage && (
                <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-blue-50/70 border border-blue-200">
                  <div className="space-y-0.5 text-xs text-blue-950">
                    <p className="font-bold">Tahap Telaah Bidang (Kabid — Baca &amp; Review Asesmen)</p>
                    <p className="text-blue-900">
                      Penetapan keputusan perlakuan risiko hanya dilakukan oleh Kasubid. Sebagai Kabid, Anda menelaah penilaian, rencana mitigasi, laporan progres &amp; bukti, lalu memberikan keputusan review pada halaman Detail Asesmen / Antrean Review.
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => navigate(backUrl)}
                    className="btn-pill-secondary text-xs h-9 px-4 shrink-0"
                  >
                    Tinjau &amp; Review Asesmen
                  </Button>
                </div>
              )}

              {isKasatkerReviewStage && (
                <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-blue-50/70 border border-blue-200">
                  <div className="space-y-0.5 text-xs text-blue-950">
                    <p className="font-bold">Tahap Pengesahan Satker (Kasatker — Baca &amp; Sahkan Asesmen)</p>
                    <p className="text-blue-900">
                      Penetapan keputusan perlakuan risiko hanya dilakukan oleh Kasubid. Sebagai Kasatker, Anda menelaah seluruh hasil kerja serta melakukan pengesahan asesmen pada halaman Detail Asesmen / Antrean Review.
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => navigate(backUrl)}
                    className="btn-pill-secondary text-xs h-9 px-4 shrink-0"
                  >
                    Tinjau &amp; Sahkan Asesmen
                  </Button>
                </div>
              )}
            </div>
            )
          })()}
        </div>

        {/* KOLOM KANAN (lg:col-span-4): 3 KARTU BENTO TERTUMPUK */}
        <div className="lg:col-span-4 flex flex-col gap-4">
          {/* KARTU 1: ANCAMAN (Soft Emas #FDF8E8) */}
          <div className="bg-[#FDF8E8] border border-[#E5C96B]/60 rounded-3xl p-5 shadow-2xs space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-[#B0861A]" />
                <span className="text-[11px] font-extrabold tracking-wider text-[#8F6B10] uppercase">
                  Ancaman
                </span>
              </div>
              <span className="bg-white text-slate-700 rounded-full px-3 py-0.5 text-[11px] font-semibold border border-[#E5C96B]/50 shadow-2xs">
                {risiko.sumber_ancaman?.nama || risiko.ancaman?.sumber_ancaman?.nama || 'Belum ditentukan'}
              </span>
            </div>
            <h3 className="text-base font-bold text-slate-900 leading-snug pt-1">
              {risiko.ancaman?.nama || 'Ancaman Keamanan Spesifik'}
            </h3>
            <p className="text-xs text-slate-600 line-clamp-2">
              {risiko.ancaman?.deskripsi || 'Skenario eksploitasi ancaman terhadap kelemahan sistem dan aset terkait.'}
            </p>
          </div>

          {/* KARTU 2: KERENTANAN (Deep Maroon Gradient) */}
          <div className="bg-gradient-to-br from-[#5C080D] to-[#3B0408] text-white rounded-3xl p-5 shadow-sm space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 text-[#E8C96A]" />
                <span className="text-[11px] font-extrabold tracking-wider text-[#E8C96A] uppercase">
                  Kerentanan
                </span>
              </div>
              <span className="bg-white/10 border border-[#C59B27]/40 text-[#F7E3A1] rounded-full px-3 py-0.5 text-[11px] font-semibold">
                Skor: {skorInheren || '-'}
              </span>
            </div>
            <h3 className="text-base font-bold text-white leading-snug pt-1">
              {risiko.kerentanan?.nama || 'Kerentanan Konfigurasi'}
            </h3>
            <p className="text-xs text-white/75 leading-relaxed whitespace-pre-line">
              {risiko.uraian_kerentanan || risiko.kerentanan?.deskripsi || risiko.kerentanan?.uraian || 'Kelemahan atau celah kontrol yang dapat dipicu oleh sumber ancaman.'}
            </p>
          </div>

          {/* KARTU 3: ASET TERDAMPAK (Soft Rose #FDF2F3) */}
          <div className="bg-[#FDF2F3] border border-[#88131B]/15 rounded-3xl p-5 shadow-2xs space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Server className="w-4 h-4 text-[#7A0C12]" />
                <span className="text-[11px] font-extrabold tracking-wider text-[#7A0C12] uppercase">
                  Aset Terdampak
                </span>
              </div>
              <span className="bg-white text-[#7A0C12] rounded-full px-3 py-0.5 text-[11px] font-semibold border border-[#7A0C12]/20 shadow-2xs">
                {totalAset > 1 ? `+${totalAset} Aset` : asetPertama?.klasifikasi_snapshot || 'Tercatat'}
              </span>
            </div>
            <h3 className="text-base font-bold text-slate-900 leading-snug pt-1 truncate">
              {asetPertama?.nama_aset_snapshot || 'Aset Utama Unit'}
            </h3>
            <p className="text-xs text-slate-600 truncate">
              {asetPertama?.kode_aset_snapshot || '-'} &bull; {asetPertama?.lokasi_snapshot || 'Pusdatin'} ({asetPertama?.kondisi_snapshot || 'BAIK'})
            </p>
          </div>
        </div>
      </div>

      {/* 3. KARTU BAWAH FULL-WIDTH: TABEL AIRY MODERN */}
      <div className="bento-card p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          {/* Header Kiri & Tab Pill */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setBottomTab('rencana')}
              className={`px-4 py-2 text-xs font-semibold rounded-full transition-all cursor-pointer ${
                bottomTab === 'rencana'
                  ? 'bg-[#7A0C12] text-white shadow-xs'
                  : 'bg-white text-slate-600 hover:text-slate-900 border border-slate-200'
              }`}
            >
              Rencana Penanganan ({relatedRencana.length})
            </button>
            <button
              type="button"
              onClick={() => setBottomTab('soa')}
              className={`px-4 py-2 text-xs font-semibold rounded-full transition-all cursor-pointer ${
                bottomTab === 'soa'
                  ? 'bg-[#7A0C12] text-white shadow-xs'
                  : 'bg-white text-slate-600 hover:text-slate-900 border border-slate-200'
              }`}
            >
              Kontrol &amp; SOA ({soaList.length})
            </button>
            <button
              type="button"
              onClick={() => setBottomTab('bukti')}
              className={`px-4 py-2 text-xs font-semibold rounded-full transition-all cursor-pointer ${
                bottomTab === 'bukti'
                  ? 'bg-[#7A0C12] text-white shadow-xs'
                  : 'bg-white text-slate-600 hover:text-slate-900 border border-slate-200'
              }`}
            >
              Bukti Kondisi Aset ({buktiList.length})
            </button>
          </div>

          {/* Header Kanan: Tombol Kapsul Sesuai Tab & Role (Whitelist Ketat) */}
          <div className="flex items-center gap-2">
            {bottomTab === 'soa' && isEditable && (isStaff || (isKasub && isCreatorAsesmen)) && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setKontrolModalOpen(true)}
                className="btn-pill-secondary text-xs h-9 px-4"
              >
                <FileCheck2 className="w-3.5 h-3.5 mr-1.5 text-[#C59B27]" />
                Petakan Kontrol
              </Button>
            )}

            {bottomTab === 'bukti' && isEditable && (isStaff || (isKasub && isCreatorAsesmen)) && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setBuktiModalOpen(true)}
                className="btn-pill-secondary text-xs h-9 px-4"
              >
                <Upload className="w-3.5 h-3.5 mr-1.5 text-[#C59B27]" />
                Unggah Bukti
              </Button>
            )}

            {bottomTab === 'rencana' && (isStaff || (isKasub && isCreatorAsesmen)) && canCreateRencanaPenanganan && (
              <Button
                size="sm"
                onClick={() => setTambahRencanaModalOpen(true)}
                className="btn-pill-primary text-xs h-9 px-4"
              >
                <Plus className="w-3.5 h-3.5 mr-1" />
                Buat Penanganan
              </Button>
            )}
            {bottomTab === 'rencana' && (isStaff || (isKasub && isCreatorAsesmen)) && ['DRAFT', 'DIKEMBALIKAN'].includes(statusAsesmen || '') && !canCreateRencanaPenanganan && (
              <span className="text-[11px] text-slate-500 italic">
                Tombol Buat Penanganan tersedia setelah direview Kasub dan dinyatakan perlu mitigasi.
              </span>
            )}
          </div>
        </div>

        {/* TAB 1: RENCANA PENANGANAN */}
        {bottomTab === 'rencana' && (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="border-b border-slate-100 hover:bg-transparent">
                  <TableHead className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold w-24">Kode</TableHead>
                  <TableHead className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Tindakan Mitigasi</TableHead>
                  <TableHead className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold w-48">PIC / Penanggung Jawab</TableHead>
                  <TableHead className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold w-28">Kategori</TableHead>
                  <TableHead className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold w-32">Target Selesai</TableHead>
                  <TableHead className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold w-36">Status</TableHead>
                  <TableHead className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold w-40 text-right">Progres &amp; Bukti</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="divide-y divide-slate-100">
                {relatedRencana.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-12 text-xs text-slate-400">
                      Belum ada rencana penanganan yang dikaitkan dengan risiko ini.
                    </TableCell>
                  </TableRow>
                ) : (
                  relatedRencana.map((rc: any) => {
                    const progresCount = Number(
                      rc?.progres_count ?? (Array.isArray(rc?.progres) ? rc.progres.length : 0)
                    )
                    return (
                    <TableRow key={rc.id} className="hover:bg-slate-50/60 transition-colors">
                      <TableCell className="font-mono text-xs font-bold text-slate-800">
                        {rc.kode || rc.kode_penanganan || `#${rc.id}`}
                      </TableCell>
                      <TableCell className="text-xs font-medium text-slate-900 max-w-md">
                        {rc.uraian || rc.deskripsi_tindakan || '-'}
                      </TableCell>
                      <TableCell className="text-xs text-slate-700">
                        <div className="flex items-center gap-2">
                          <span className="w-6 h-6 rounded-full bg-[#FDF2F3] text-[#7A0C12] text-[10px] font-bold flex items-center justify-center">
                            {(rc.pic?.nama || rc.pic_pegawai?.nama || 'U')[0]}
                          </span>
                          <span className="truncate">{rc.pic?.nama || rc.pic_pegawai?.nama || rc.pic_unit?.nama || '-'}</span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={rc.kategori_penanganan} />
                      </TableCell>
                      <TableCell className="text-xs text-slate-600 font-mono whitespace-nowrap">
                        {rc.target_selesai ? String(rc.target_selesai).slice(0, 10) : '-'}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
                          <span className={`w-2 h-2 rounded-full ${rc.status === 'SELESAI' ? 'bg-emerald-500' : 'bg-[#7A0C12]'}`} />
                          {rc.status === 'SELESAI' ? 'Selesai' : 'Sedang Berjalan'}
                        </div>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setProgresModalRencanaId(rc.id)}
                          className="h-7 text-[11px] rounded-full px-3"
                        >
                          Lihat Progres ({progresCount})
                        </Button>
                      </TableCell>
                    </TableRow>
                    )
                  })
                )}
              </TableBody>
            </Table>
          </div>
        )}

        {/* TABEL AIRY TAB 2: KONTROL & SOA */}
        {bottomTab === 'soa' && (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="border-b border-slate-100 hover:bg-transparent">
                  <TableHead className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold w-24">Kode</TableHead>
                  <TableHead className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Nama Kontrol Keamanan</TableHead>
                  <TableHead className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Keterangan Aplikasi</TableHead>
                  <TableHead className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold w-28 text-center">Status SOA</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="divide-y divide-slate-100">
                {isSoaLoading ? (
                  Array.from({ length: 3 }).map((_, idx) => (
                    <TableRow key={idx}>
                      <TableCell colSpan={4} className="py-4">
                        <Skeleton className="h-6 w-full" />
                      </TableCell>
                    </TableRow>
                  ))
                ) : isSoaError ? (
                  <TableRow>
                    <TableCell colSpan={4} className="text-center py-12 text-xs text-rose-600">
                      Gagal memuat data Kontrol &amp; SOA. Silakan coba segarkan halaman.
                    </TableCell>
                  </TableRow>
                ) : soaList.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={4} className="text-center py-12 text-xs text-slate-400">
                      Belum ada pemetaan kontrol keamanan ke SOA untuk risiko ini.
                    </TableCell>
                  </TableRow>
                ) : (
                  soaList.map((soa: any, idx: number) => (
                    <TableRow key={soa?.id ?? idx} className="hover:bg-slate-50/60 transition-colors">
                      <TableCell className="font-mono text-xs font-bold text-slate-800">
                        {soa?.kode || soa?.kontrol_keamanan?.kode || `#${soa?.id ?? idx + 1}`}
                      </TableCell>
                      <TableCell className="text-xs font-medium text-slate-900">
                        <div>{soa?.nama || soa?.kontrol_keamanan?.nama_kontrol || soa?.kontrol_keamanan?.nama || '-'}</div>
                        {(soa?.sop_kode || soa?.sop_judul) && (
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            SOP: {soa?.sop_kode ? `${soa.sop_kode} — ` : ''}{soa?.sop_judul || ''}{soa?.nomor_versi ? ` (v${soa.nomor_versi})` : ''}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="text-xs text-slate-600">
                        {soa?.uraian_penerapan || soa?.keterangan || soa?.deskripsi || '-'}
                      </TableCell>
                      <TableCell className="text-center">
                        <span className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          Berlaku (SOA)
                        </span>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        )}

        {/* TABEL AIRY TAB 3: BUKTI KONDISI ASET */}
        {bottomTab === 'bukti' && (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="border-b border-slate-100 hover:bg-transparent">
                  <TableHead className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold w-24">ID</TableHead>
                  <TableHead className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Aset Terkait</TableHead>
                  <TableHead className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Kondisi &amp; Keterangan</TableHead>
                  <TableHead className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold w-36 text-right">Lampiran</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="divide-y divide-slate-100">
                {isRisikoLoading ? (
                  Array.from({ length: 3 }).map((_, idx) => (
                    <TableRow key={idx}>
                      <TableCell colSpan={4} className="py-4">
                        <Skeleton className="h-6 w-full" />
                      </TableCell>
                    </TableRow>
                  ))
                ) : buktiList.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={4} className="text-center py-12 text-xs text-slate-400">
                      Belum ada bukti kondisi fisik/logis aset yang diunggah.
                    </TableCell>
                  </TableRow>
                ) : (
                  buktiList.map((b: any, idx: number) => (
                    <TableRow key={b?.id ?? idx} className="hover:bg-slate-50/60 transition-colors">
                      <TableCell className="font-mono text-xs font-bold text-slate-800">
                        #{b?.id ?? idx + 1}
                      </TableCell>
                      <TableCell className="text-xs font-medium text-slate-900">
                        {b?.aset?.nama_aset || b?.aset?.nama || b?.dokumen?.judul || asetPertama?.nama_aset_snapshot || '-'}
                      </TableCell>
                      <TableCell className="text-xs text-slate-700">
                        {b?.kondisi && <span className="font-semibold text-slate-900 mr-1">[{b.kondisi}]</span>}
                        {b?.keterangan || '-'}
                      </TableCell>
                      <TableCell className="text-right">
                        {b?.dokumen_id ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => downloadAuthenticatedFile(`/dokumen/${b.dokumen_id}/download`, `bukti-${b.id}`)}
                            className="h-8 text-xs text-[#7A0C12] hover:bg-[#FDF2F3] rounded-full cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5 mr-1" /> Unduh
                          </Button>
                        ) : (
                          <span className="text-xs text-slate-400">-</span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        )}
      </div>

      {/* ------------------------------------------------------------- */}
      {/* MODAL INPUT PENILAIAN RISIKO                                  */}
      {/* ------------------------------------------------------------- */}
      <Dialog open={penilaianModalOpen} onOpenChange={setPenilaianModalOpen}>
        <DialogContent className="sm:max-w-lg rounded-3xl p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-slate-900">
              Input Penilaian Risiko
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Pilih tingkat kemungkinan dan dampak berdasarkan skala metode aktif.
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (selectedK === null || selectedD === null) {
                toast.error('Pilih tingkat kemungkinan dan dampak terlebih dahulu.')
                return
              }
              submitPenilaianMutation.mutate({
                jenis_penilaian: penilaianForm.jenis_penilaian,
                nilai_kemungkinan: selectedK,
                nilai_dampak: selectedD,
                ...(selectedCell?.id ? { matriks_id: selectedCell.id } : {}),
                alasan_kemungkinan: penilaianForm.alasan_kemungkinan,
                alasan_dampak: penilaianForm.alasan_dampak,
                kesimpulan: penilaianForm.kesimpulan,
              })
            }}
            className="space-y-4 pt-2"
          >
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">Jenis Penilaian</label>
              <Select
                value={penilaianForm.jenis_penilaian}
                onValueChange={(val) => setPenilaianForm({ ...penilaianForm, jenis_penilaian: val })}
              >
                <SelectTrigger className="h-10 text-xs rounded-xl">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  <SelectItem value="INHEREN">Risiko Inheren (Sebelum Kontrol)</SelectItem>
                  <SelectItem
                    value="RESIDUAL"
                    disabled={isStaff && (!relatedRencana.length || !hasProgressReport)}
                  >
                    Risiko Residual (Setelah Rencana &amp; Progres Mitigasi)
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] gap-3 items-start">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700">Kemungkinan (K) *</label>
                  <div
                    className="grid gap-1.5"
                    style={{
                      gridTemplateColumns: `repeat(${axes.kValuesAsc.length}, minmax(0, 1fr))`,
                    }}
                  >
                    {axes.kValuesAsc.map((nilai) => {
                      const skala = skalaKemungkinan.find((item: any) => Number(item.nilai) === nilai)
                      const nama = skala?.nama ?? `Skala Kemungkinan ${nilai}`
                      return (
                        <button
                          key={nilai}
                          type="button"
                          onClick={() => setSelectedK(nilai)}
                          title={`${nilai} — ${nama}${skala?.deskripsi ? `: ${skala.deskripsi}` : ''}`}
                          aria-label={`Kemungkinan ${nilai}: ${nama}`}
                          className={`h-10 min-h-[40px] w-full flex items-center justify-center rounded-lg border text-sm font-bold leading-none tabular-nums transition-colors cursor-pointer ${
                            selectedK === nilai
                              ? 'bg-[#7A0C12] border-[#7A0C12] text-white'
                              : 'bg-white border-slate-300 text-slate-900 hover:border-[#7A0C12]'
                          }`}
                        >
                          <span>{nilai}</span>
                        </button>
                      )
                    })}
                  </div>
                  {selectedK !== null ? (
                    <div className="rounded-md bg-slate-50 border border-slate-200 px-2.5 py-1.5 text-[11px]">
                      <p className="font-semibold text-slate-800">
                        K{selectedK} — {selectedSkalaK?.nama ?? `Skala Kemungkinan ${selectedK}`}
                      </p>
                      {selectedSkalaK?.deskripsi && (
                        <p className="text-slate-500 mt-0.5">{selectedSkalaK.deskripsi}</p>
                      )}
                    </div>
                  ) : (
                    <p className="text-[11px] text-slate-400">Pilih tingkat kemungkinan (1–{axes.kMax}).</p>
                  )}
                </div>

                <div className="hidden sm:flex items-center justify-center pt-7 text-base font-bold text-slate-400">
                  &times;
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700">Dampak (D) *</label>
                  <div
                    className="grid gap-1.5"
                    style={{
                      gridTemplateColumns: `repeat(${axes.dValuesAsc.length}, minmax(0, 1fr))`,
                    }}
                  >
                    {axes.dValuesAsc.map((nilai) => {
                      const skala = skalaDampak.find((item: any) => Number(item.nilai) === nilai)
                      const nama = skala?.nama ?? `Skala Dampak ${nilai}`
                      return (
                        <button
                          key={nilai}
                          type="button"
                          onClick={() => setSelectedD(nilai)}
                          title={`${nilai} — ${nama}${skala?.deskripsi ? `: ${skala.deskripsi}` : ''}`}
                          aria-label={`Dampak ${nilai}: ${nama}`}
                          className={`h-10 min-h-[40px] w-full flex items-center justify-center rounded-lg border text-sm font-bold leading-none tabular-nums transition-colors cursor-pointer ${
                            selectedD === nilai
                              ? 'bg-[#7A0C12] border-[#7A0C12] text-white'
                              : 'bg-white border-slate-300 text-slate-900 hover:border-[#7A0C12]'
                          }`}
                        >
                          <span>{nilai}</span>
                        </button>
                      )
                    })}
                  </div>
                  {selectedD !== null ? (
                    <div className="rounded-md bg-slate-50 border border-slate-200 px-2.5 py-1.5 text-[11px]">
                      <p className="font-semibold text-slate-800">
                        D{selectedD} — {selectedSkalaD?.nama ?? `Skala Dampak ${selectedD}`}
                      </p>
                      {selectedSkalaD?.deskripsi && (
                        <p className="text-slate-500 mt-0.5">{selectedSkalaD.deskripsi}</p>
                      )}
                    </div>
                  ) : (
                    <p className="text-[11px] text-slate-400">Pilih tingkat dampak (1–{axes.dMax}).</p>
                  )}
                </div>
              </div>

              {selectedScore !== null && selectedK !== null && selectedD !== null && (
                <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-xs font-bold text-slate-900">
                      K{selectedK} ({selectedSkalaK?.nama ?? `Skala Kemungkinan ${selectedK}`}) &times; D{selectedD} ({selectedSkalaD?.nama ?? `Skala Dampak ${selectedD}`}) = Skor {selectedScore}
                    </span>
                    <Badge
                      variant="outline"
                      className={`text-xs font-semibold border whitespace-nowrap ${selectedRiskStyle.badgeClass}`}
                    >
                      {selectedCell?.tingkat_risiko?.nama || selectedRiskStyle.label}
                    </Badge>
                  </div>
                  {selectedCell?.rekomendasi_keputusan && (
                    <p className="text-[11px] text-slate-600">
                      Rekomendasi keputusan: <strong className="text-slate-800">{selectedCell.rekomendasi_keputusan}</strong>
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">Alasan / Justifikasi Kemungkinan</label>
              <Input
                placeholder="Penjelasan frekuensi atau peluang eksploitasi"
                value={penilaianForm.alasan_kemungkinan}
                onChange={(e) => setPenilaianForm({ ...penilaianForm, alasan_kemungkinan: e.target.value })}
                className="h-10 text-xs rounded-xl"
              />
              {formErrors.alasan_kemungkinan && (
                <p className="text-[11px] text-red-600">{formErrors.alasan_kemungkinan}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">Alasan / Justifikasi Dampak</label>
              <Input
                placeholder="Penjelasan kerugian kerahasiaan, integritas, ketersediaan"
                value={penilaianForm.alasan_dampak}
                onChange={(e) => setPenilaianForm({ ...penilaianForm, alasan_dampak: e.target.value })}
                className="h-10 text-xs rounded-xl"
              />
              {formErrors.alasan_dampak && (
                <p className="text-[11px] text-red-600">{formErrors.alasan_dampak}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">Kesimpulan Penilaian</label>
              <Input
                placeholder="Ringkasan kesimpulan hasil penilaian risiko"
                value={penilaianForm.kesimpulan}
                onChange={(e) => setPenilaianForm({ ...penilaianForm, kesimpulan: e.target.value })}
                className="h-10 text-xs rounded-xl"
              />
              {formErrors.kesimpulan && (
                <p className="text-[11px] text-red-600">{formErrors.kesimpulan}</p>
              )}
            </div>

            {(formErrors.jenis_penilaian || formErrors.matriks_id) && (
              <p className="text-[11px] text-red-600">
                {formErrors.jenis_penilaian || formErrors.matriks_id}
              </p>
            )}

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" onClick={() => setPenilaianModalOpen(false)} className="btn-pill-secondary text-xs">
                Batal
              </Button>
              <Button
                type="submit"
                disabled={submitPenilaianMutation.isPending || selectedK === null || selectedD === null}
                className="btn-pill-primary text-xs"
              >
                {submitPenilaianMutation.isPending ? 'Menyimpan...' : 'Simpan Penilaian'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ------------------------------------------------------------- */}
      {/* MODAL PETAKAN KONTROL KE SOA                                  */}
      {/* ------------------------------------------------------------- */}
      <Dialog open={kontrolModalOpen} onOpenChange={setKontrolModalOpen}>
        <DialogContent className="sm:max-w-md rounded-3xl p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-slate-900">
              Petakan Kontrol Keamanan (SOA)
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Tautkan kontrol keamanan ISO 27001 untuk memitigasi risiko ini.
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={(e) => {
              e.preventDefault()
              mapKontrolMutation.mutate()
            }}
            className="space-y-4 pt-2"
          >
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">Kontrol Keamanan</label>
              <Select value={selectedKontrolId} onValueChange={setSelectedKontrolId}>
                <SelectTrigger className="h-10 text-xs rounded-xl">
                  <SelectValue placeholder="Pilih kontrol keamanan" />
                </SelectTrigger>
                <SelectContent className="rounded-xl max-h-56">
                  {kontrolKeamananList.map((k: any) => (
                    <SelectItem key={k.id} value={String(k.id)}>
                      {k.kode} - {k.nama || k.nama_kontrol || '-'}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">Keterangan Penerapan</label>
              <Input
                placeholder="Penjelasan konfigurasi atau SOP pengamanan"
                value={keteranganKontrol}
                onChange={(e) => setKeteranganKontrol(e.target.value)}
                className="h-10 text-xs rounded-xl"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" onClick={() => setKontrolModalOpen(false)} className="btn-pill-secondary text-xs">
                Batal
              </Button>
              <Button type="submit" disabled={mapKontrolMutation.isPending || !selectedKontrolId} className="btn-pill-primary text-xs">
                {mapKontrolMutation.isPending ? 'Menyimpan...' : 'Tautkan Kontrol'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ------------------------------------------------------------- */}
      {/* MODAL UNGGAH BUKTI KONDISI ASET                               */}
      {/* ------------------------------------------------------------- */}
      <Dialog open={buktiModalOpen} onOpenChange={setBuktiModalOpen}>
        <DialogContent className="sm:max-w-md rounded-3xl p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-slate-900">
              Unggah Bukti Kondisi Aset
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Catat kondisi faktual aset saat asesmen risiko dilakukan.
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={(e) => {
              e.preventDefault()
              submitBuktiMutation.mutate()
            }}
            className="space-y-4 pt-2"
          >
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">Kondisi Faktual</label>
              <Select
                value={buktiForm.kondisi}
                onValueChange={(val) => setBuktiForm({ ...buktiForm, kondisi: val })}
              >
                <SelectTrigger className="h-10 text-xs rounded-xl">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  <SelectItem value="BAIK">BAIK</SelectItem>
                  <SelectItem value="RUSAK_RINGAN">RUSAK RINGAN</SelectItem>
                  <SelectItem value="RUSAK_BERAT">RUSAK BERAT</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">File Lampiran Bukti (JPG/PNG/WEBP/PDF) *</label>
              <Input
                type="file"
                accept=".jpg,.jpeg,.png,.webp,.pdf"
                onChange={(e) => setBuktiFile(e.target.files?.[0] ?? null)}
                className="h-10 text-xs rounded-xl cursor-pointer"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">Catatan Kondisi</label>
              <Input
                placeholder="Keterangan tambahan kondisi aset"
                value={buktiForm.keterangan}
                onChange={(e) => setBuktiForm({ ...buktiForm, keterangan: e.target.value })}
                className="h-10 text-xs rounded-xl"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" onClick={() => setBuktiModalOpen(false)} className="btn-pill-secondary text-xs">
                Batal
              </Button>
              <Button type="submit" disabled={submitBuktiMutation.isPending || !buktiFile} className="btn-pill-primary text-xs">
                {submitBuktiMutation.isPending ? 'Menyimpan...' : 'Simpan Bukti'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ------------------------------------------------------------- */}
      {/* MODAL BUAT RENCANA PENANGANAN                                 */}
      {/* ------------------------------------------------------------- */}
      <Dialog open={tambahRencanaModalOpen} onOpenChange={setTambahRencanaModalOpen}>
        <DialogContent className="sm:max-w-md rounded-3xl p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-slate-900">
              Buat Rencana Penanganan Risiko
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Tetapkan tindakan mitigasi, target penyelesaian, dan penanggung jawab.
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={(e) => {
              e.preventDefault()
              submitRencanaMutation.mutate()
            }}
            className="space-y-4 pt-2"
          >
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">Tindakan Mitigasi</label>
              <Input
                required
                placeholder="Contoh: Penerapan firewall rule baru & patching berkala"
                value={rencanaForm.deskripsi_tindakan}
                onChange={(e) => setRencanaForm({ ...rencanaForm, deskripsi_tindakan: e.target.value })}
                className="h-10 text-xs rounded-xl"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">Kategori Penanganan</label>
              <Select
                value={rencanaForm.kategori_penanganan}
                onValueChange={(val) => setRencanaForm({ ...rencanaForm, kategori_penanganan: val })}
              >
                <SelectTrigger className="h-10 text-xs rounded-xl">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  <SelectItem value="MITIGASI">Mitigasi</SelectItem>
                  <SelectItem value="ALIH_BAGI">Alih / Bagi</SelectItem>
                  <SelectItem value="HINDARI">Hindari</SelectItem>
                  <SelectItem value="TERIMA">Terima</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">Target Selesai</label>
              <Input
                type="date"
                required
                value={rencanaForm.target_selesai}
                onChange={(e) => setRencanaForm({ ...rencanaForm, target_selesai: e.target.value })}
                className="h-10 text-xs rounded-xl"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" onClick={() => setTambahRencanaModalOpen(false)} className="btn-pill-secondary text-xs">
                Batal
              </Button>
              <Button type="submit" disabled={submitRencanaMutation.isPending} className="btn-pill-primary text-xs">
                {submitRencanaMutation.isPending ? 'Menyimpan...' : 'Simpan Penanganan'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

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
export default RisikoDetailPage
