import React, { useMemo, useState } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { api, parseValidationErrors } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import { LIVE_POLL_FAST, invalidateSimrisDomains } from '@/lib/realtime'
import { getRiskLevelStyle } from '@/lib/riskColor'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { RiskHeatmap } from '@/components/risk/RiskHeatmap'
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

  // 4. Fetch Evaluasi & Rekomendasi
  const { data: evaluasiData } = useQuery({
    queryKey: ['risiko-evaluasi', risikoId],
    enabled: !!risikoId,
    queryFn: async () => {
      const res = await api.get<ApiResponse<any>>(`/risiko/${risikoId}/evaluasi`)
      return res.data.data
    },
  })

  // 5. Fetch SOA (Statement of Applicability)
  const { data: soaList = [], isLoading: isSoaLoading } = useQuery({
    queryKey: ['risiko-soa', risikoId],
    enabled: !!risikoId,
    queryFn: async () => {
      const res = await api.get<ApiResponse<any[]>>(`/risiko/${risikoId}/soa`)
      return res.data.data
    },
  })

  // 6. Fetch Rencana Penanganan Asesmen
  const { data: rencanaList = [], isLoading: isRencanaLoading } = useQuery({
    queryKey: ['asesmen-rencana-penanganan', asesmenId],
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
    queryKey: ['dashboard-heatmap', asesmen?.unit_id, heatmapJenis],
    enabled: bentoMode === 'matriks',
    queryFn: async () => {
      const params: Record<string, any> = { jenis_penilaian: heatmapJenis }
      if (asesmen?.unit_id) params.unit_id = asesmen.unit_id
      const res = await api.get<ApiResponse<any>>('/dashboard/heatmap', { params })
      return res.data.data
    },
  })

  // 8. Fetch Kontrol Keamanan (Dropdown)
  const { data: kontrolKeamananList = [] } = useQuery({
    queryKey: ['kontrol-keamanan-dropdown'],
    enabled: kontrolModalOpen,
    queryFn: async () => {
      const res = await api.get<ApiResponse<any[]>>('/kontrol-keamanan', { params: { per_page: 100 } })
      return res.data.data
    },
  })

  // 9. Fetch Dokumen Unit (Dropdown)
  const { data: dokumenList = [] } = useQuery({
    queryKey: ['dokumen-unit-dropdown'],
    enabled: buktiModalOpen,
    queryFn: async () => {
      const res = await api.get<ApiResponse<any[]>>('/dokumen', { params: { per_page: 100 } })
      return res.data.data
    },
  })

  // Form Penilaian
  const [penilaianForm, setPenilaianForm] = useState({
    jenis_penilaian: 'INHEREN',
    alasan_kemungkinan: '',
    alasan_dampak: '',
    kesimpulan: '',
  })
  const [selectedK, setSelectedK] = useState<number | null>(null)
  const [selectedD, setSelectedD] = useState<number | null>(null)
  const { skalaKemungkinan, skalaDampak, selectedSkalaK, selectedSkalaD, selectedCell } = useMemo(() => {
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

    return {
      skalaKemungkinan: rawKemungkinan,
      skalaDampak: rawDampak,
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
      ? selectedCell?.skor ?? selectedK * selectedD
      : null
  const selectedRiskStyle = getRiskLevelStyle(selectedCell?.tingkat_risiko, selectedScore)

  // Form Keputusan
  const [keputusanForm, setKeputusanForm] = useState<{
    keputusan: 'TERIMA' | 'MODIFIKASI'
    alasan: string
    usulkan: boolean
  }>({
    keputusan: 'MODIFIKASI',
    alasan: '',
    usulkan: isStaff,
  })

  // Form Kontrol & Bukti
  const [selectedKontrolId, setSelectedKontrolId] = useState<string>('')
  const [keteranganKontrol, setKeteranganKontrol] = useState<string>('')
  const [buktiForm, setBuktiForm] = useState({
    aset_id: '',
    kondisi: 'BERFUNGSI_BAIK',
    keterangan: '',
    dokumen_id: '',
  })

  // Form Rencana Penanganan Baru
  const [rencanaForm, setRencanaForm] = useState({
    deskripsi_tindakan: '',
    kategori_penanganan: 'MITIGASI',
    target_selesai: '',
    pic_pegawai_id: '',
    pic_unit_id: '',
  })

  const [formErrors, setFormErrors] = useState<Record<string, string>>({})

  // Status kelayakan edit
  const statusAsesmen = asesmen?.status
  const isEditable = statusAsesmen === 'DRAFT' || statusAsesmen === 'DIKEMBALIKAN'

  // Filter Rencana Penanganan khusus untuk risiko ini
  const relatedRencana = React.useMemo(() => {
    if (!risikoId) return []
    return rencanaList.filter((rc: any) => Number(rc.risiko_id) === Number(risikoId))
  }, [rencanaList, risikoId])

  // Cari Inheren & Residual Penilaian
  const inherenPenilaian = penilaianList.find((p: any) => p.jenis_penilaian === 'INHEREN') || risiko?.penilaian_inheren
  const residualPenilaian = penilaianList.find((p: any) => p.jenis_penilaian === 'RESIDUAL') || risiko?.penilaian_residual

  // Chart Data: Kurva Perbandingan Inheren vs Residual
  const chartData = [
    {
      metric: 'Kemungkinan',
      Inheren: inherenPenilaian?.matriks?.skala_kemungkinan?.nilai ?? inherenPenilaian?.kemungkinan_skor ?? 0,
      Residual: residualPenilaian?.matriks?.skala_kemungkinan?.nilai ?? residualPenilaian?.kemungkinan_skor ?? 0,
    },
    {
      metric: 'Dampak',
      Inheren: inherenPenilaian?.matriks?.skala_dampak?.nilai ?? inherenPenilaian?.dampak_skor ?? 0,
      Residual: residualPenilaian?.matriks?.skala_dampak?.nilai ?? residualPenilaian?.dampak_skor ?? 0,
    },
    {
      metric: 'Skor Total',
      Inheren: inherenPenilaian?.matriks?.skor_risiko ?? inherenPenilaian?.skor_risiko ?? 0,
      Residual: residualPenilaian?.matriks?.skor_risiko ?? residualPenilaian?.skor_risiko ?? 0,
    },
  ]

  // Hitung selisih penurunan skor
  const skorInheren = inherenPenilaian?.matriks?.skor_risiko ?? 0
  const skorResidual = residualPenilaian?.matriks?.skor_risiko ?? 0
  const penurunanSkor = skorInheren > 0 && skorResidual > 0 ? skorInheren - skorResidual : 0

  // -------------------------------------------------------------
  // MUTATIONS
  // -------------------------------------------------------------
  const submitPenilaianMutation = useMutation({
    mutationFn: async (payload: any) => {
      return await api.post(`/risiko/${risikoId}/penilaian`, payload)
    },
    onSuccess: () => {
      toast.success('Penilaian risiko berhasil disimpan.')
      invalidateSimrisDomains(queryClient, ['asesmen', 'dashboard'])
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
      toast.error('Gagal menyimpan penilaian risiko.')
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
      toast.success(isStaff ? 'Usulan keputusan risiko berhasil diajukan.' : 'Keputusan risiko berhasil ditetapkan.')
      invalidateSimrisDomains(queryClient, ['asesmen', 'dashboard'])
      queryClient.invalidateQueries({ queryKey: ['risiko-detail', risikoId] })
      queryClient.invalidateQueries({ queryKey: ['risiko-evaluasi', risikoId] })
      setKeputusanModalOpen(false)
    },
    onError: (err) => {
      toast.error('Gagal memproses keputusan risiko.')
    },
  })

  const mapKontrolMutation = useMutation({
    mutationFn: async () => {
      return await api.post(`/risiko/${risikoId}/kontrol`, {
        kontrol_keamanan_id: Number(selectedKontrolId),
        keterangan: keteranganKontrol,
      })
    },
    onSuccess: () => {
      toast.success('Kontrol keamanan berhasil dipetakan ke SOA.')
      queryClient.invalidateQueries({ queryKey: ['risiko-soa', risikoId] })
      setKontrolModalOpen(false)
      setSelectedKontrolId('')
      setKeteranganKontrol('')
    },
    onError: () => {
      toast.error('Gagal memetakan kontrol keamanan.')
    },
  })

  const submitBuktiMutation = useMutation({
    mutationFn: async () => {
      return await api.post('/bukti-kondisi-aset', {
        risiko_id: Number(risikoId),
        aset_id: Number(buktiForm.aset_id),
        kondisi: buktiForm.kondisi,
        keterangan: buktiForm.keterangan,
        dokumen_id: buktiForm.dokumen_id ? Number(buktiForm.dokumen_id) : null,
      })
    },
    onSuccess: () => {
      toast.success('Bukti kondisi aset berhasil ditambahkan.')
      queryClient.invalidateQueries({ queryKey: ['risiko-detail', risikoId] })
      setBuktiModalOpen(false)
    },
    onError: () => {
      toast.error('Gagal menambahkan bukti kondisi aset.')
    },
  })

  const submitRencanaMutation = useMutation({
    mutationFn: async () => {
      return await api.post('/rencana-penanganan', {
        asesmen_id: Number(asesmenId),
        risiko_id: Number(risikoId),
        ...rencanaForm,
        pic_pegawai_id: rencanaForm.pic_pegawai_id ? Number(rencanaForm.pic_pegawai_id) : null,
        pic_unit_id: rencanaForm.pic_unit_id ? Number(rencanaForm.pic_unit_id) : null,
      })
    },
    onSuccess: () => {
      toast.success('Rencana penanganan baru berhasil dibuat.')
      queryClient.invalidateQueries({ queryKey: ['asesmen-rencana-penanganan', asesmenId] })
      invalidateSimrisDomains(queryClient, ['asesmen', 'rencana-penanganan'])
      setTambahRencanaModalOpen(false)
    },
    onError: () => {
      toast.error('Gagal membuat rencana penanganan.')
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

  // Aset teridentifikasi pertama untuk Bento Card 3
  const asetPertama = risiko.asets?.[0]
  const totalAset = risiko.asets?.length ?? 0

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
            <StatusBadge status={risiko.keputusan_risiko?.keputusan || 'PENDING'} />
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
            {risiko.kode}: {risiko.skenario}
          </h1>
          <p className="text-xs text-slate-500 max-w-4xl">
            Asesmen: <span className="font-semibold text-slate-700">{asesmen?.tujuan || `Asesmen #${asesmenId}`}</span> &bull; Unit: <span className="font-semibold text-slate-700">{asesmen?.unit?.nama || '-'}</span>
          </p>
        </div>

        {/* Quick Action Tombol Kapsul */}
        <div className="flex items-center gap-2">
          {isEditable && (
            <>
              <Button
                size="sm"
                variant="outline"
                onClick={openPenilaianModal}
                className="btn-pill-secondary text-xs h-9 px-4"
              >
                <Sliders className="w-3.5 h-3.5 mr-1.5 text-[#C59B27]" />
                + Input Penilaian
              </Button>
              <Button
                size="sm"
                onClick={() => setKeputusanModalOpen(true)}
                className="btn-pill-primary text-xs h-9 px-4"
              >
                <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />
                {isStaff ? 'Ajukan Usulan' : 'Tetapkan Keputusan'}
              </Button>
            </>
          )}
        </div>
      </div>

      {/* 2. BENTO GRID ATAS (8 Kolom Kiri vs 4 Kolom Kanan) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* KOLOM KIRI (lg:col-span-8): KARTU BENTO UTAMA DENGAN SEGMENTED PILL */}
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
                        <span className={`ml-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${getRiskLevelStyle(inherenPenilaian.matriks.tingkat_risiko, skorInheren).badgeClass}`}>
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
                        <span className={`ml-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${getRiskLevelStyle(residualPenilaian.matriks.tingkat_risiko, skorResidual).badgeClass}`}>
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
                  {isEditable && (
                    <Button
                      size="sm"
                      onClick={openPenilaianModal}
                      className="btn-pill-primary text-xs h-8"
                    >
                      + Input Penilaian Sekarang
                    </Button>
                  )}
                </div>
              ) : (
                <div className="h-64 w-full pt-2">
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
              )}
            </div>
          )}

          {/* KONTEN BENTO: MODE 2 - MATRIKS 5X5 */}
          {bentoMode === 'matriks' && (
            <div className="space-y-4">
              <RiskHeatmap
                matriks={heatmapData?.matriks || []}
                jenisPenilaian={heatmapJenis}
                onJenisChange={setHeatmapJenis}
              />
              <div className="flex items-center justify-between text-xs text-slate-500 px-2">
                <span>Posisi Sel Inheren: <strong>{inherenPenilaian?.matriks?.skala_kemungkinan?.kode || '-'}&times;{inherenPenilaian?.matriks?.skala_dampak?.kode || '-'}</strong></span>
                <span>Posisi Sel Residual: <strong>{residualPenilaian?.matriks?.skala_kemungkinan?.kode || '-'}&times;{residualPenilaian?.matriks?.skala_dampak?.kode || '-'}</strong></span>
              </div>
            </div>
          )}

          {/* KONTEN BENTO: MODE 3 - EVALUASI */}
          {bentoMode === 'evaluasi' && (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700">Rekomendasi Kebijakan Sistem:</span>
                  <Badge variant="outline" className="text-xs bg-white">
                    {evaluasiData?.rekomendasi_kebijakan || 'PERLU_MITIGASI'}
                  </Badge>
                </div>
                <p className="text-xs text-slate-600">
                  {evaluasiData?.keterangan || 'Risiko berada di atas selera risiko unit dan wajib dilakukan perlakuan mitigasi atau alih risiko.'}
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-white border border-slate-200 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900">Keputusan Saat Ini</span>
                  <StatusBadge status={risiko.keputusan_risiko?.keputusan || 'PENDING'} />
                </div>
                <p className="text-xs text-slate-600">
                  <strong>Alasan:</strong> {risiko.keputusan_risiko?.alasan || 'Belum ada keputusan formal yang dicatat.'}
                </p>
                {risiko.keputusan_risiko?.ditetapkan_oleh && (
                  <p className="text-[11px] text-slate-400">
                    Ditetapkan oleh: {risiko.keputusan_risiko.ditetapkan_oleh.nama} ({risiko.keputusan_risiko.tanggal_keputusan})
                  </p>
                )}
              </div>
            </div>
          )}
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
                {risiko.ancaman?.sumber_ancaman?.nama || 'Eksternal'}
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
            <p className="text-xs text-white/75 line-clamp-2">
              {risiko.kerentanan?.uraian || 'Kelemahan atau celah kontrol yang dapat dipicu oleh sumber ancaman.'}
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
              Bukti Kondisi Aset ({risiko.bukti_kondisi?.length ?? 0})
            </button>
          </div>

          {/* Header Kanan: 2 Tombol Kapsul Sesuai Tab & Role */}
          <div className="flex items-center gap-2">
            {bottomTab === 'soa' && isEditable && (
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

            {bottomTab === 'bukti' && isEditable && (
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

            {bottomTab === 'rencana' && isEditable && (
              <Button
                size="sm"
                onClick={() => setTambahRencanaModalOpen(true)}
                className="btn-pill-primary text-xs h-9 px-4"
              >
                <Plus className="w-3.5 h-3.5 mr-1" />
                Buat Penanganan
              </Button>
            )}
          </div>
        </div>

        {/* TABEL AIRY TAB 1: RENCANA PENANGANAN */}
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
                </TableRow>
              </TableHeader>
              <TableBody className="divide-y divide-slate-100">
                {relatedRencana.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-12 text-xs text-slate-400">
                      Belum ada rencana penanganan yang dikaitkan dengan risiko ini.
                    </TableCell>
                  </TableRow>
                ) : (
                  relatedRencana.map((rc: any) => (
                    <TableRow key={rc.id} className="hover:bg-slate-50/60 transition-colors">
                      <TableCell className="font-mono text-xs font-bold text-slate-800">
                        {rc.kode_penanganan || `#${rc.id}`}
                      </TableCell>
                      <TableCell className="text-xs font-medium text-slate-900 max-w-md">
                        {rc.deskripsi_tindakan}
                      </TableCell>
                      <TableCell className="text-xs text-slate-700">
                        <div className="flex items-center gap-2">
                          <span className="w-6 h-6 rounded-full bg-[#FDF2F3] text-[#7A0C12] text-[10px] font-bold flex items-center justify-center">
                            {(rc.pic_pegawai?.nama || 'U')[0]}
                          </span>
                          <span className="truncate">{rc.pic_pegawai?.nama || rc.pic_unit?.nama || '-'}</span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={rc.kategori_penanganan} />
                      </TableCell>
                      <TableCell className="text-xs text-slate-600 font-mono">
                        {rc.target_selesai || '-'}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
                          <span className={`w-2 h-2 rounded-full ${rc.status === 'SELESAI' ? 'bg-emerald-500' : 'bg-[#7A0C12]'}`} />
                          {rc.status === 'SELESAI' ? 'Selesai' : 'Sedang Berjalan'}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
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
                {soaList.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={4} className="text-center py-12 text-xs text-slate-400">
                      Belum ada pemetaan kontrol keamanan ke SOA untuk risiko ini.
                    </TableCell>
                  </TableRow>
                ) : (
                  soaList.map((soa: any) => (
                    <TableRow key={soa.id} className="hover:bg-slate-50/60 transition-colors">
                      <TableCell className="font-mono text-xs font-bold text-slate-800">
                        {soa.kontrol_keamanan?.kode || `#${soa.id}`}
                      </TableCell>
                      <TableCell className="text-xs font-medium text-slate-900">
                        {soa.kontrol_keamanan?.nama_kontrol}
                      </TableCell>
                      <TableCell className="text-xs text-slate-600">
                        {soa.keterangan || '-'}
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
                {(risiko.bukti_kondisi?.length ?? 0) === 0 ? (
                  <TableRow>
                    <TableCell colSpan={4} className="text-center py-12 text-xs text-slate-400">
                      Belum ada bukti kondisi fisik/logis aset yang diunggah.
                    </TableCell>
                  </TableRow>
                ) : (
                  risiko.bukti_kondisi.map((b: any) => (
                    <TableRow key={b.id} className="hover:bg-slate-50/60 transition-colors">
                      <TableCell className="font-mono text-xs font-bold text-slate-800">
                        #{b.id}
                      </TableCell>
                      <TableCell className="text-xs font-medium text-slate-900">
                        {b.aset?.nama_aset || '-'}
                      </TableCell>
                      <TableCell className="text-xs text-slate-700">
                        <span className="font-semibold text-slate-900">[{b.kondisi}]</span> {b.keterangan || '-'}
                      </TableCell>
                      <TableCell className="text-right">
                        {b.dokumen_id ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => downloadAuthenticatedFile(`/dokumen/${b.dokumen_id}/unduh`, `bukti-${b.id}`)}
                            className="h-8 text-xs text-[#7A0C12] hover:bg-[#FDF2F3] rounded-full"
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
                  <SelectItem value="RESIDUAL">Risiko Residual (Setelah Kontrol)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] gap-3 items-start">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700">Kemungkinan (K) *</label>
                  <div className="grid grid-cols-5 gap-1.5">
                    {[1, 2, 3, 4, 5].map((nilai) => {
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
                    <p className="text-[11px] text-slate-400">Pilih tingkat kemungkinan (1–5).</p>
                  )}
                </div>

                <div className="hidden sm:flex items-center justify-center pt-7 text-base font-bold text-slate-400">
                  &times;
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700">Dampak (D) *</label>
                  <div className="grid grid-cols-5 gap-1.5">
                    {[1, 2, 3, 4, 5].map((nilai) => {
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
                    <p className="text-[11px] text-slate-400">Pilih tingkat dampak (1–5).</p>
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
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">Alasan / Justifikasi Dampak</label>
              <Input
                placeholder="Penjelasan kerugian kerahasiaan, integritas, ketersediaan"
                value={penilaianForm.alasan_dampak}
                onChange={(e) => setPenilaianForm({ ...penilaianForm, alasan_dampak: e.target.value })}
                className="h-10 text-xs rounded-xl"
              />
            </div>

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
      {/* MODAL KEPUTUSAN RISIKO                                        */}
      {/* ------------------------------------------------------------- */}
      <Dialog open={keputusanModalOpen} onOpenChange={setKeputusanModalOpen}>
        <DialogContent className="sm:max-w-md rounded-3xl p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-slate-900">
              {isStaff ? 'Ajukan Usulan Keputusan Risiko' : 'Tetapkan Keputusan Risiko'}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Tentukan apakah risiko dapat Diterima atau Perlu Dimodifikasi / Mitigasi.
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={(e) => {
              e.preventDefault()
              submitKeputusanMutation.mutate(keputusanForm)
            }}
            className="space-y-4 pt-2"
          >
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">Keputusan Perlakuan</label>
              <Select
                value={keputusanForm.keputusan}
                onValueChange={(val: any) => setKeputusanForm({ ...keputusanForm, keputusan: val })}
              >
                <SelectTrigger className="h-10 text-xs rounded-xl">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  <SelectItem value="MODIFIKASI">MODIFIKASI (Perlu Mitigasi / Penanganan)</SelectItem>
                  <SelectItem value="TERIMA">TERIMA (Diterima Sesuai Selera Risiko)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">Alasan Pertimbangan</label>
              <Input
                required
                placeholder="Contoh: Skor residual telah di bawah ambang batas yang ditetapkan"
                value={keputusanForm.alasan}
                onChange={(e) => setKeputusanForm({ ...keputusanForm, alasan: e.target.value })}
                className="h-10 text-xs rounded-xl"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" onClick={() => setKeputusanModalOpen(false)} className="btn-pill-secondary text-xs">
                Batal
              </Button>
              <Button type="submit" disabled={submitKeputusanMutation.isPending} className="btn-pill-primary text-xs">
                {submitKeputusanMutation.isPending ? 'Memproses...' : isStaff ? 'Kirim Usulan' : 'Tetapkan Keputusan'}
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
                      {k.kode} - {k.nama_kontrol}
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
              <label className="text-xs font-semibold text-slate-700">Aset Terdampak</label>
              <Select
                value={buktiForm.aset_id}
                onValueChange={(val) => setBuktiForm({ ...buktiForm, aset_id: val })}
              >
                <SelectTrigger className="h-10 text-xs rounded-xl">
                  <SelectValue placeholder="Pilih aset terkait" />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  {risiko.asets?.map((a: any) => (
                    <SelectItem key={a.aset_id} value={String(a.aset_id)}>
                      {a.nama_aset_snapshot || a.kode_aset_snapshot}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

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
                  <SelectItem value="BERFUNGSI_BAIK">BERFUNGSI BAIK</SelectItem>
                  <SelectItem value="PERLU_PEMELIHARAAN">PERLU PEMELIHARAAN</SelectItem>
                  <SelectItem value="RUSAK_RINGAN">RUSAK RINGAN</SelectItem>
                  <SelectItem value="RUSAK_BERAT">RUSAK BERAT</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">Lampiran Dokumen Unit</label>
              <Select
                value={buktiForm.dokumen_id}
                onValueChange={(val) => setBuktiForm({ ...buktiForm, dokumen_id: val })}
              >
                <SelectTrigger className="h-10 text-xs rounded-xl">
                  <SelectValue placeholder="Pilih dokumen unit (opsional)" />
                </SelectTrigger>
                <SelectContent className="rounded-xl max-h-48">
                  {dokumenList.map((d: any) => (
                    <SelectItem key={d.id} value={String(d.id)}>
                      {d.judul}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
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
              <Button type="submit" disabled={submitBuktiMutation.isPending || !buktiForm.aset_id} className="btn-pill-primary text-xs">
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
    </div>
  )
}
export default RisikoDetailPage
