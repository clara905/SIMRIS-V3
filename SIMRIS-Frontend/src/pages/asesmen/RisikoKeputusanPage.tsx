import React, { useEffect, useMemo, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { api, getApiErrorMessage } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import { invalidateSimrisDomains } from '@/lib/realtime'
import { getRiskLevelStyle } from '@/lib/riskColor'
import { extractPenilaianRisiko, findMatrixCell } from '@/lib/risikoNormalize'
import { getAsesmenReviewCycleState, isKasubReviewReady } from '@/lib/reviewCycle'
import type { ApiResponse } from '@/types/simris'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  ArrowLeft,
  CheckCircle2,
  ShieldAlert,
  Sliders,
  AlertTriangle,
  RotateCcw,
  TrendingDown,
  ClipboardList,
  FileCheck2,
} from 'lucide-react'
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
} from 'recharts'

interface RisikoKeputusanPageProps {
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

const MATRIX_ROWS = [5, 4, 3, 2, 1]
const MATRIX_COLS = [1, 2, 3, 4, 5]

function getMatrixCellColor(score: number): string {
  if (score <= 4) return 'bg-[#2E7D32] text-white border-[#256628]'
  if (score <= 12) return 'bg-[#FFC107] text-slate-900 border-[#E0A800]'
  return 'bg-[#D32F2F] text-white border-[#B71C1C]'
}

export const RisikoKeputusanPage: React.FC<RisikoKeputusanPageProps> = ({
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
  const isFinalOnlyReviewer = isKabid || isKasatker
  const canShowDecisionSection = isStaff || isKasub || isKabid || isKasatker

  const [penilaianForm, setPenilaianForm] = useState({
    jenis_penilaian: 'INHEREN',
    alasan_kemungkinan: '',
    alasan_dampak: '',
    kesimpulan: '',
  })
  const [selectedK, setSelectedK] = useState<number | null>(null)
  const [selectedD, setSelectedD] = useState<number | null>(null)

  const [keputusanForm, setKeputusanForm] = useState<{
    mode: 'USULAN' | 'FINAL'
    keputusan: 'TERIMA' | 'MODIFIKASI'
    alasan: string
    kembalikan_ke_staff: boolean
  }>({
    mode: isFinalOnlyReviewer ? 'FINAL' : 'USULAN',
    keputusan: 'MODIFIKASI',
    alasan: '',
    kembalikan_ke_staff: false,
  })

  useEffect(() => {
    if (isFinalOnlyReviewer) {
      setKeputusanForm((prev) =>
        prev.mode === 'FINAL' && !prev.kembalikan_ke_staff
          ? prev
          : { ...prev, mode: 'FINAL', kembalikan_ke_staff: false }
      )
    } else if (isStaff) {
      setKeputusanForm((prev) =>
        prev.mode === 'USULAN' && !prev.kembalikan_ke_staff
          ? prev
          : { ...prev, mode: 'USULAN', kembalikan_ke_staff: false }
      )
    }
  }, [isFinalOnlyReviewer, isStaff])

  // 1. Fetch Detail Asesmen
  const { data: asesmen } = useQuery({
    queryKey: ['asesmen-detail', asesmenId],
    enabled: !!asesmenId,
    queryFn: async () => {
      const res = await api.get<ApiResponse<any>>(`/asesmen/${asesmenId}`)
      return res.data.data
    },
  })

  // 2. Fetch Detail Risiko
  const { data: risiko, isLoading: risikoLoading } = useQuery({
    queryKey: ['risiko-detail', risikoId],
    enabled: !!risikoId,
    queryFn: async () => {
      const res = await api.get<ApiResponse<any>>(`/risiko/${risikoId}`)
      return res.data.data
    },
  })

  // 3. Fetch Penilaian Risiko
  const { data: penilaianListRaw } = useQuery({
    queryKey: ['risiko-penilaian', risikoId],
    enabled: !!risikoId,
    queryFn: async () => {
      const res = await api.get<ApiResponse<any[]>>(`/risiko/${risikoId}/penilaian`)
      return res.data.data
    },
  })
  const normalized = useMemo(
    () => extractPenilaianRisiko(risiko, penilaianListRaw),
    [risiko, penilaianListRaw]
  )
  const activePenilaian =
    penilaianForm.jenis_penilaian === 'INHEREN' ? normalized.inheren : normalized.residual

  // 4. Fetch Evaluasi Risiko
  const { data: evaluasi } = useQuery({
    queryKey: ['risiko-evaluasi', risikoId],
    enabled: !!risikoId,
    queryFn: async () => {
      try {
        const res = await api.get<ApiResponse<any>>(`/risiko/${risikoId}/evaluasi`)
        return res.data.data
      } catch {
        return null
      }
    },
  })

  // 4b. Fetch Rencana Penanganan & Kontrol SOA untuk pertimbangan Reviewer (Kasub/Kabid)
  const { data: rencanaRawList = [] } = useQuery({
    queryKey: ['asesmen-rencana-list', asesmenId],
    enabled: !!asesmenId,
    queryFn: async () => {
      try {
        const res = await api.get<ApiResponse<any[]>>(`/asesmen/${asesmenId}/rencana-penanganan`)
        return Array.isArray(res.data?.data) ? res.data.data : []
      } catch {
        return []
      }
    },
  })

  const relatedRencana = useMemo(() => {
    if (!risikoId) return []
    return rencanaRawList.filter(
      (rc: any) =>
        Number(rc.risiko_id) === Number(risikoId) ||
        (Array.isArray(rc.risiko) && rc.risiko.some((item: any) => Number(item.id) === Number(risikoId)))
    )
  }, [rencanaRawList, risikoId])

  const { data: soaList = [] } = useQuery({
    queryKey: ['risiko-soa', risikoId],
    enabled: !!risikoId,
    queryFn: async () => {
      try {
        const res = await api.get<ApiResponse<any>>(`/risiko/${risikoId}/soa`)
        const payload = res.data?.data ?? res.data
        if (Array.isArray(payload)) return payload
        if (Array.isArray(payload?.kontrol)) return payload.kontrol
        if (Array.isArray(payload?.items)) return payload.items
        return []
      } catch {
        return []
      }
    },
  })

  // 5. Fetch Versi Metode
  const requestedVersiMetodeId =
    getValidVersiId(asesmen?.versi_metode_id) ??
    getValidVersiId(risiko?.asesmen?.versi_metode_id) ??
    getValidVersiId(risiko?.asesmen?.versi_metode?.id) ??
    getValidVersiId(risiko?.versi_metode_id)

  const { data: versiMetodeList = [] } = useQuery({
    queryKey: ['metode-risiko'],
    enabled: !requestedVersiMetodeId,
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

  const activeK = activePenilaian?.kemungkinan ?? 0
  const activeD = activePenilaian?.dampak ?? 0
  const activeAlasanK = activePenilaian?.alasanKemungkinan ?? ''
  const activeAlasanD = activePenilaian?.alasanDampak ?? ''
  const activeKesimpulan = activePenilaian?.kesimpulan ?? ''
  const hasActivePenilaian = Boolean(activePenilaian)

  // Sinkronkan data penilaian Staff (INHEREN / RESIDUAL) ke form read-only saat data/switcher berubah
  useEffect(() => {
    if (hasActivePenilaian) {
      setSelectedK(activeK > 0 ? activeK : null)
      setSelectedD(activeD > 0 ? activeD : null)
      setPenilaianForm((prev) => ({
        ...prev,
        alasan_kemungkinan: activeAlasanK,
        alasan_dampak: activeAlasanD,
        kesimpulan: activeKesimpulan,
      }))
    } else {
      setSelectedK(null)
      setSelectedD(null)
      setPenilaianForm((prev) => ({
        ...prev,
        alasan_kemungkinan: '',
        alasan_dampak: '',
        kesimpulan: '',
      }))
    }
  }, [hasActivePenilaian, activeK, activeD, activeAlasanK, activeAlasanD, activeKesimpulan, penilaianForm.jenis_penilaian])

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
      selectedCell: findMatrixCell(rawMatriks, selectedK, selectedD),
    }
  }, [metodeConfig, selectedK, selectedD])

  const selectedScore =
    selectedK !== null && selectedD !== null
      ? selectedK * selectedD
      : null
  const selectedRiskStyle = getRiskLevelStyle(selectedCell?.tingkat_risiko, selectedScore)

  const inherenPenilaian = normalized.inheren?.raw
  const residualPenilaian = normalized.residual?.raw

  const inherenK = normalized.inheren?.kemungkinan ?? 0
  const inherenD = normalized.inheren?.dampak ?? 0
  const residualK = normalized.residual?.kemungkinan ?? 0
  const residualD = normalized.residual?.dampak ?? 0

  const skorInheren = normalized.inheren?.skor ?? 0
  const skorResidual = normalized.residual?.skor ?? 0

  const backDetailUrl = isStaffWorkspace
    ? `/staff/asesmen/${asesmenId}/risiko/${risikoId}`
    : `/asesmen/${asesmenId}/risiko/${risikoId}`

  // Pada halaman review/keputusan Kasub & Kabid, seluruh isian penilaian Bagian 1 wajib bersifat read-only
  const canInputPenilaian = false
  const statusAsesmen = asesmen?.status || risiko?.asesmen?.status
  const isCreator =
    (asesmen?.dibuat_oleh ?? risiko?.asesmen?.dibuat_oleh) === session?.user?.id
  const reviewCycle = useMemo(() => getAsesmenReviewCycleState(asesmen), [asesmen])
  const isKasubReviewStage =
    isKasub &&
    !isCreator &&
    isKasubReviewReady(asesmen ?? risiko?.asesmen, {
      rencanaList: rencanaRawList.length > 0 ? rencanaRawList : undefined,
      penilaianList: Array.isArray(penilaianListRaw) ? penilaianListRaw : undefined,
    })
  const isKabidReviewStage = isKabid && reviewCycle.isKabidTurn && !isCreator
  const isKasatkerReviewStage = isKasatker && reviewCycle.isKasatkerTurn && !isCreator
  const isStaffProposalStage = isStaff && ['DRAFT', 'DIKEMBALIKAN'].includes(statusAsesmen || '')
  const isActiveReviewerStage =
    isStaffProposalStage || isKasubReviewStage || isKabidReviewStage || isKasatkerReviewStage
  const hasFinalDecision = Boolean(risiko?.keputusan_risiko)
  const canSubmitFinalDecision =
    !isStaff && isActiveReviewerStage && skorInheren > 0 && skorResidual > 0 && !hasFinalDecision

  // Mutations
  const submitKeputusanMutation = useMutation({
    mutationFn: async (payload: {
      mode: 'USULAN' | 'FINAL'
      keputusan: 'TERIMA' | 'MODIFIKASI'
      alasan: string
      kembalikan_ke_staff: boolean
    }) => {
      // Sesuai DecisionWorkflowService.php & Probis Opsi 1 (Hal. 13):
      // STAFF mengajukan usulan_keputusan (usulkan: true); KASUB dapat usulan atau final;
      // KABID & KASATKER menetapkan keputusan_risiko final (usulkan: false).
      const isProposal = isStaff || (isKasub && payload.mode === 'USULAN')
      return await api.post(`/risiko/${risikoId}/keputusan`, {
        keputusan: payload.keputusan,
        alasan: payload.alasan,
        usulkan: isProposal,
        ...(isKasub && isProposal ? { kembalikan_ke_staff: payload.kembalikan_ke_staff } : {}),
      })
    },
    onSuccess: (_res, vars) => {
      const isFinalSubmitted = isFinalOnlyReviewer || (isKasub && vars.mode === 'FINAL')
      toast.success(
        isFinalSubmitted
          ? `Keputusan final (${vars.keputusan}) berhasil ditetapkan pada risiko ini.`
          : isKasub && (vars.kembalikan_ke_staff || (vars.keputusan === 'MODIFIKASI' && skorResidual === 0))
            ? 'Usulan keputusan disimpan dan asesmen dikembalikan ke Staff untuk mitigasi.'
            : 'Usulan keputusan risiko berhasil diajukan.'
      )
      invalidateSimrisDomains(queryClient, ['asesmen', 'antrean-review', 'dashboard', 'log-audit'])
      queryClient.invalidateQueries({ queryKey: ['notifikasi'] })
      queryClient.invalidateQueries({ queryKey: ['risiko-detail', risikoId] })
      queryClient.invalidateQueries({ queryKey: ['risiko-evaluasi', risikoId] })
      navigate(backDetailUrl)
    },
    onError: (err) => {
      toast.error(getApiErrorMessage(err, 'Gagal menyimpan keputusan risiko.'))
    },
  })

  if (risikoLoading) {
    return (
      <div className="py-20 text-center text-sm text-slate-500">
        Memuat halaman penilaian &amp; keputusan risiko...
      </div>
    )
  }

  if (!risiko) {
    return (
      <div className="py-20 text-center space-y-4">
        <p className="text-sm text-slate-500">Data risiko tidak ditemukan.</p>
        <Button onClick={() => navigate(backDetailUrl)} variant="outline" className="rounded-full text-xs">
          Kembali ke Detail Risiko
        </Button>
      </div>
    )
  }

  const risikoAsetList = risiko?.aset ?? risiko?.risiko_aset ?? risiko?.aset_terkait ?? []
  const firstAsetName =
    risikoAsetList[0]?.nama_aset_snapshot ||
    risikoAsetList[0]?.aset?.nama ||
    risikoAsetList[0]?.kode_aset_snapshot ||
    '-'
  const skenarioText =
    risiko.skenario || risiko.skenario_risiko || risiko.deskripsi_risiko || risiko.deskripsi || '-'

  return (
    <div className={isStaffWorkspace ? 'w-full max-w-7xl mx-auto space-y-6 pb-10' : 'w-full max-w-full space-y-6 pb-10'}>
      {/* BREADCRUMB & HEADER */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => navigate(backDetailUrl)}
            className="px-0 h-7 text-xs text-slate-500 hover:text-slate-900 hover:bg-transparent cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5 mr-1.5" />
            Kembali ke Detail Risiko
          </Button>
          <div className="flex flex-wrap items-center gap-2.5">
            <Badge className="bg-[#7A0C12] text-white font-mono text-xs px-2.5 py-0.5 rounded-full">
              {risiko.kode || risiko.kode_risiko || `R-${risiko.id}`}
            </Badge>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              {isFinalOnlyReviewer
                ? 'Penilaian & Penetapan Keputusan Risiko Final'
                : isStaff
                  ? 'Penilaian & Usulan Keputusan Risiko (Staff)'
                  : canShowDecisionSection
                    ? 'Penilaian & Keputusan Perlakuan Risiko'
                    : 'Input Penilaian Risiko'}
            </h1>
            <Badge variant="outline" className="text-[11px] bg-white text-slate-600 border-slate-200 rounded-full">
              Aset: {firstAsetName}
            </Badge>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* PANEL KIRI: RINGKASAN RISIKO & POSISI MATRIKS 5x5 */}
        <div className="lg:col-span-5 space-y-5">
          <Card className="border-slate-200/80 shadow-xs bg-white rounded-2xl">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-[#7A0C12]" />
                Ringkasan Skenario &amp; Skor Risiko
              </CardTitle>
              <CardDescription className="text-xs text-slate-500">
                Acuan penilaian inheren, residual, dan posisi matriks 5×5 saat ini.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5 space-y-1">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Skenario Risiko
                </p>
                <p className="text-xs text-slate-800 leading-relaxed font-medium">
                  {skenarioText}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-slate-200 p-3 bg-white">
                  <p className="text-[11px] text-slate-500 font-medium">Skor Inheren</p>
                  <p className="text-lg font-extrabold text-slate-900 mt-0.5 tabular-nums">
                    {skorInheren > 0 ? skorInheren : '-'}
                  </p>
                  {inherenPenilaian?.matriks?.tingkat_risiko && (
                    <Badge
                      variant="outline"
                      className={`mt-1 text-[10px] font-semibold border ${getRiskLevelStyle(inherenPenilaian.matriks.tingkat_risiko, skorInheren).badgeClass}`}
                    >
                      {inherenPenilaian.matriks.tingkat_risiko.nama || inherenPenilaian.matriks.tingkat_risiko.kode}
                    </Badge>
                  )}
                </div>

                <div className="rounded-xl border border-slate-200 p-3 bg-white">
                  <p className="text-[11px] text-slate-500 font-medium">Skor Residual</p>
                  <p className="text-lg font-extrabold text-slate-900 mt-0.5 tabular-nums">
                    {skorResidual > 0 ? skorResidual : '-'}
                  </p>
                  {residualPenilaian?.matriks?.tingkat_risiko && (
                    <Badge
                      variant="outline"
                      className={`mt-1 text-[10px] font-semibold border ${getRiskLevelStyle(residualPenilaian.matriks.tingkat_risiko, skorResidual).badgeClass}`}
                    >
                      {residualPenilaian.matriks.tingkat_risiko.nama || residualPenilaian.matriks.tingkat_risiko.kode}
                    </Badge>
                  )}
                </div>
              </div>

              {(evaluasi?.residual?.rekomendasi || evaluasi?.inheren?.rekomendasi || evaluasi?.rekomendasi_keputusan) && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900">
                  <span className="font-bold">Rekomendasi Evaluasi Sistem: </span>
                  <span>
                    {evaluasi?.residual?.rekomendasi ||
                      evaluasi?.inheren?.rekomendasi ||
                      evaluasi?.rekomendasi_keputusan}
                  </span>
                </div>
              )}

              {/* Kurva Skor Inheren vs Residual */}
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700">Kurva Skor (Inheren vs Residual)</span>
                  {skorInheren > 0 && skorResidual > 0 && skorInheren - skorResidual > 0 && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                      <TrendingDown className="w-3 h-3" />
                      -{skorInheren - skorResidual} poin
                    </span>
                  )}
                </div>
                <div className="h-44 w-full rounded-xl border border-slate-100 bg-slate-50/60 p-2">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart
                      data={[
                        { metric: 'Kemungkinan', Inheren: inherenK, Residual: residualK },
                        { metric: 'Dampak', Inheren: inherenD, Residual: residualD },
                        { metric: 'Skor Total', Inheren: skorInheren, Residual: skorResidual },
                      ]}
                      margin={{ top: 8, right: 12, left: -24, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                      <XAxis dataKey="metric" tick={{ fontSize: 10, fill: '#64748B' }} />
                      <YAxis tick={{ fontSize: 10, fill: '#64748B' }} />
                      <RechartsTooltip contentStyle={{ fontSize: '11px', borderRadius: '10px' }} />
                      <Line type="monotone" dataKey="Inheren" stroke="#DC2626" strokeWidth={2} strokeDasharray="4 4" dot={{ r: 3 }} />
                      <Line type="monotone" dataKey="Residual" stroke="#7A0C12" strokeWidth={2.5} dot={{ r: 3.5 }} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Mini Matriks 5x5 */}
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700">Posisi Matriks 5×5</span>
                  <span className="text-[11px] text-slate-500">I = Inheren • R = Residual</span>
                </div>
                <div className="grid grid-cols-5 gap-1">
                  {MATRIX_ROWS.map((row) =>
                    MATRIX_COLS.map((col) => {
                      const score = row * col
                      const hasInheren = inherenK === row && inherenD === col
                      const hasResidual = residualK === row && residualD === col
                      return (
                        <div
                          key={`${row}-${col}`}
                          className={`relative h-10 rounded-md border flex items-center justify-center text-xs font-bold tabular-nums ${getMatrixCellColor(score)}`}
                          title={`K=${row}, D=${col} (Skor ${score})`}
                        >
                          <span>{score}</span>
                          {(hasInheren || hasResidual) && (
                            <span className="absolute -top-1 -right-1 px-1 py-0.5 rounded bg-slate-900 text-white text-[9px] font-extrabold leading-none shadow">
                              {hasInheren && hasResidual ? 'I/R' : hasInheren ? 'I' : 'R'}
                            </span>
                          )}
                        </div>
                      )
                    })
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] text-slate-500">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[#2E7D32]" /> Low (1–4)
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[#FFC107]" /> Middle (5–12)
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[#D32F2F]" /> High (13–25)
                  </span>
                </div>
              </div>

              {/* Ringkasan Rencana Penanganan & Kontrol/SOA (Dasar Pertimbangan Reviewer) */}
              <div className="space-y-2.5 pt-2 border-t border-slate-100">
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-800 flex items-center gap-1.5">
                      <ClipboardList className="w-3.5 h-3.5 text-[#7A0C12]" />
                      Rencana Penanganan ({relatedRencana.length})
                    </span>
                  </div>
                  {relatedRencana.length === 0 ? (
                    <p className="text-[11px] text-slate-500 italic">
                      Belum ada rencana penanganan tertaut pada risiko ini.
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {relatedRencana.map((rc: any) => (
                        <div key={rc.id} className="rounded-lg bg-white border border-slate-200/70 px-2.5 py-2 text-[11px] space-y-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono font-bold text-slate-800">{rc.kode || `#${rc.id}`}</span>
                            <Badge variant="outline" className="text-[10px] py-0 px-1.5">
                              {rc.kategori_penanganan} &bull; {rc.status}
                            </Badge>
                          </div>
                          <p className="text-slate-700 leading-snug">{rc.uraian || '-'}</p>
                          <p className="text-[10px] text-slate-500">
                            PIC: <strong>{rc.pic?.nama || '-'}</strong> &bull; Target: {rc.target_selesai?.slice(0, 10) || '-'}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-800 flex items-center gap-1.5">
                      <FileCheck2 className="w-3.5 h-3.5 text-[#C59B27]" />
                      Kontrol &amp; SOA ({soaList.length})
                    </span>
                  </div>
                  {soaList.length === 0 ? (
                    <p className="text-[11px] text-slate-500 italic">
                      Belum ada pemetaan kontrol keamanan pada risiko ini.
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {soaList.map((soa: any, idx: number) => (
                        <div key={soa?.id ?? idx} className="rounded-lg bg-white border border-slate-200/70 px-2.5 py-2 text-[11px]">
                          <div className="font-semibold text-slate-800">
                            <span className="font-mono text-[#7A0C12] mr-1.5">
                              {soa?.kode || soa?.kontrol_keamanan?.kode || `#${idx + 1}`}
                            </span>
                            {soa?.nama || soa?.kontrol_keamanan?.nama || '-'}
                          </div>
                          {(soa?.uraian_penerapan || soa?.keterangan) && (
                            <p className="text-[10px] text-slate-500 mt-0.5 line-clamp-2">
                              {soa.uraian_penerapan || soa.keterangan}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* PANEL UTAMA: FORM PENILAIAN & KEPUTUSAN */}
        <div className="lg:col-span-7 space-y-6">
          {/* BAGIAN 1: FORM INPUT PENILAIAN */}
          <Card className="border-slate-200/80 shadow-xs bg-white rounded-2xl">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Sliders className="w-4 h-4 text-[#C59B27]" />
                Bagian 1 — Penilaian Skor (Inheren &amp; Residual)
              </CardTitle>
              <CardDescription className="text-xs text-slate-500">
                Data penilaian diinput oleh Staff (bersifat baca-saja pada halaman review).
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                }}
                className="space-y-4"
              >
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700">Jenis Penilaian</label>
                  <Select
                    value={penilaianForm.jenis_penilaian}
                    onValueChange={(val) => setPenilaianForm({ ...penilaianForm, jenis_penilaian: val })}
                  >
                    <SelectTrigger className="h-10 text-xs rounded-xl bg-white">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="rounded-xl">
                      <SelectItem value="INHEREN">Risiko Inheren (Sebelum Kontrol)</SelectItem>
                      <SelectItem value="RESIDUAL">Risiko Residual (Setelah Kontrol)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Kemungkinan */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700">Kemungkinan (L) *</label>
                    <div className="grid grid-cols-5 gap-1.5">
                      {[1, 2, 3, 4, 5].map((nilai) => {
                        const skala = skalaKemungkinan.find((item: any) => Number(item.nilai) === nilai)
                        const nama = skala?.nama ?? `Skala ${nilai}`
                        return (
                          <button
                            key={nilai}
                            type="button"
                            disabled={!canInputPenilaian}
                            onClick={() => setSelectedK(nilai)}
                            title={`${nilai} — ${nama}`}
                            className={`h-10 rounded-lg border text-sm font-bold tabular-nums transition-colors cursor-pointer disabled:opacity-50 ${
                              selectedK === nilai
                                ? 'bg-[#7A0C12] border-[#7A0C12] text-white'
                                : 'bg-white border-slate-300 text-slate-900 hover:border-[#7A0C12]'
                            }`}
                          >
                            {nilai}
                          </button>
                        )
                      })}
                    </div>
                    {selectedSkalaK && (
                      <p className="text-[11px] text-slate-500">
                        <span className="font-semibold text-slate-700">{selectedSkalaK.nama}</span>
                        {selectedSkalaK.deskripsi ? ` — ${selectedSkalaK.deskripsi}` : ''}
                      </p>
                    )}
                  </div>

                  {/* Dampak */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700">Dampak (C) *</label>
                    <div className="grid grid-cols-5 gap-1.5">
                      {[1, 2, 3, 4, 5].map((nilai) => {
                        const skala = skalaDampak.find((item: any) => Number(item.nilai) === nilai)
                        const nama = skala?.nama ?? `Skala ${nilai}`
                        return (
                          <button
                            key={nilai}
                            type="button"
                            disabled={!canInputPenilaian}
                            onClick={() => setSelectedD(nilai)}
                            title={`${nilai} — ${nama}`}
                            className={`h-10 rounded-lg border text-sm font-bold tabular-nums transition-colors cursor-pointer disabled:opacity-50 ${
                              selectedD === nilai
                                ? 'bg-[#7A0C12] border-[#7A0C12] text-white'
                                : 'bg-white border-slate-300 text-slate-900 hover:border-[#7A0C12]'
                            }`}
                          >
                            {nilai}
                          </button>
                        )
                      })}
                    </div>
                    {selectedSkalaD && (
                      <p className="text-[11px] text-slate-500">
                        <span className="font-semibold text-slate-700">{selectedSkalaD.nama}</span>
                        {selectedSkalaD.deskripsi ? ` — ${selectedSkalaD.deskripsi}` : ''}
                      </p>
                    )}
                  </div>
                </div>

                {selectedScore !== null && selectedK !== null && selectedD !== null && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 flex items-center justify-between gap-2 flex-wrap text-xs">
                    <span className="font-semibold text-slate-700">
                      Kalkulasi Skor ({selectedK} × {selectedD}) = {selectedScore}
                    </span>
                    <Badge
                      variant="outline"
                      className={`text-xs font-semibold border whitespace-nowrap ${selectedRiskStyle.badgeClass}`}
                    >
                      {selectedCell?.tingkat_risiko?.nama || selectedRiskStyle.label}
                    </Badge>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700">Alasan Kemungkinan</label>
                    <div className="min-h-[68px] rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs leading-relaxed text-slate-900 whitespace-pre-wrap break-words">
                      {penilaianForm.alasan_kemungkinan?.trim() ? (
                        penilaianForm.alasan_kemungkinan
                      ) : (
                        <span className="text-slate-400 italic">Belum diisi oleh Staff</span>
                      )}
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700">Alasan Dampak</label>
                    <div className="min-h-[68px] rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs leading-relaxed text-slate-900 whitespace-pre-wrap break-words">
                      {penilaianForm.alasan_dampak?.trim() ? (
                        penilaianForm.alasan_dampak
                      ) : (
                        <span className="text-slate-400 italic">Belum diisi oleh Staff</span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700">Kesimpulan Penilaian</label>
                  <div className="min-h-[76px] rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs leading-relaxed text-slate-900 whitespace-pre-wrap break-words">
                    {penilaianForm.kesimpulan?.trim() ? (
                      penilaianForm.kesimpulan
                    ) : (
                      <span className="text-slate-400 italic">Belum diisi oleh Staff</span>
                    )}
                  </div>
                </div>
              </form>
            </CardContent>
          </Card>

          {/* BAGIAN 2: KEPUTUSAN PERLAKUAN RISIKO (STAFF, KASUB, KABID & KASATKER) */}
          {canShowDecisionSection && (
            <Card className="border-[#7A0C12]/25 shadow-xs bg-white rounded-2xl">
              <CardHeader className="pb-3">
                <CardTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#7A0C12]" />
                  {isKasatker
                    ? 'Bagian 2 — Penetapan Keputusan Risiko Final (Kasatker)'
                    : isKabid
                      ? 'Bagian 2 — Penetapan Keputusan Risiko Final (Kabid)'
                      : isStaff
                        ? 'Bagian 2 — Usulan Keputusan Perlakuan Risiko (Staff)'
                        : 'Bagian 2 — Keputusan Perlakuan Risiko (Kasub)'}
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  {isKasatker
                    ? 'Tetapkan keputusan risiko final (TERIMA / MODIFIKASI) tingkat Satker setelah persetujuan Kabid berdasarkan hasil evaluasi, mitigasi, dan kontrol/SOA.'
                    : isKabid
                      ? 'Tetapkan keputusan risiko final (TERIMA / MODIFIKASI) pada lingkup Bidang berdasarkan hasil evaluasi, mitigasi, dan kontrol/SOA.'
                      : isStaff
                        ? 'Ajukan usulan perlakuan risiko (TERIMA / MODIFIKASI) sebagai bahan pertimbangan review berjenjang.'
                        : 'Tetapkan keputusan perlakuan risiko (TERIMA / MODIFIKASI) atau kirim usulan untuk mengembalikan asesmen ke Staff bila mitigasi diperlukan.'}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {/* Tampilkan Keputusan Final yang Sudah Tercatat (1:1 per ERD) */}
                {risiko?.keputusan_risiko && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-emerald-950">Keputusan Risiko Final Tercatat</span>
                      <Badge className="bg-emerald-700 text-white text-[11px] font-bold">
                        {risiko.keputusan_risiko.keputusan}
                      </Badge>
                    </div>
                    <p className="text-emerald-900 leading-relaxed">
                      <strong>Alasan:</strong> {risiko.keputusan_risiko.alasan || '-'}
                    </p>
                    {(risiko.keputusan_risiko.pemutus?.nama ||
                      risiko.keputusan_risiko.pembuat?.nama ||
                      risiko.keputusan_risiko.diputuskan_pada) && (
                      <p className="text-[11px] text-emerald-800/80">
                        Ditetapkan oleh:{' '}
                        {risiko.keputusan_risiko.pemutus?.nama ||
                          risiko.keputusan_risiko.pembuat?.nama ||
                          risiko.keputusan_risiko.pemutus?.username ||
                          '-'}
                        {risiko.keputusan_risiko.diputuskan_pada
                          ? ` • ${new Date(risiko.keputusan_risiko.diputuskan_pada).toLocaleString('id-ID')}`
                          : ''}
                      </p>
                    )}
                  </div>
                )}

                {!isActiveReviewerStage ? (
                  <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs text-slate-600">
                    <AlertTriangle className="w-4 h-4 shrink-0 text-slate-400" />
                    <span>
                      {isKasatker ? (
                        <>
                          Penetapan keputusan oleh Kasatker hanya tersedia saat asesmen berstatus <strong>DIREVIU</strong> setelah disetujui Kabid dan belum disahkan (status saat ini: <strong>{statusAsesmen || '-'}</strong>).
                        </>
                      ) : isKabid ? (
                        <>
                          Penetapan keputusan oleh Kabid hanya tersedia saat asesmen berstatus <strong>DIREVIU</strong> setelah disetujui Kasub dan belum disetujui Kabid pada siklus berjalan (status saat ini: <strong>{statusAsesmen || '-'}</strong>).
                        </>
                      ) : isStaff ? (
                        <>
                          Pengajuan usulan keputusan oleh Staff hanya tersedia saat asesmen berstatus <strong>DRAFT</strong> atau <strong>DIKEMBALIKAN</strong> (status saat ini: <strong>{statusAsesmen || '-'}</strong>).
                        </>
                      ) : (
                        <>
                          Penetapan / usulan keputusan oleh Kasub hanya tersedia ketika asesmen dari Staff berstatus <strong>DIAJUKAN</strong> atau setelah mitigasi &amp; penilaian residual selesai (status saat ini: <strong>{statusAsesmen || '-'}</strong>).
                        </>
                      )}
                    </span>
                  </div>
                ) : isFinalOnlyReviewer && hasFinalDecision ? (
                  <div className="flex justify-end pt-1">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => navigate(backDetailUrl)}
                      className="btn-pill-secondary text-xs"
                    >
                      Kembali ke Detail Risiko
                    </Button>
                  </div>
                ) : (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault()
                      submitKeputusanMutation.mutate(keputusanForm)
                    }}
                    className="space-y-4"
                  >
                    {/* Pilih Mode: Khusus KASUB (Usulan vs Final). KABID selalu menetapkan Keputusan Final (keputusan_risiko). */}
                    {isKasub && (
                      <div className="space-y-1.5">
                        <label className="text-xs font-semibold text-slate-700">Jenis Tindakan Keputusan *</label>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setKeputusanForm((prev) => ({ ...prev, mode: 'USULAN' }))
                            }
                            className={`rounded-xl border px-3 py-2.5 text-left transition-all cursor-pointer ${
                              keputusanForm.mode === 'USULAN'
                                ? 'border-[#7A0C12] bg-[#FDF2F3] text-[#7A0C12]'
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <div className="text-xs font-bold">Usulan Keputusan (Historis)</div>
                            <div className="text-[11px] opacity-80 mt-0.5">
                              Catat usulan / kembalikan ke Staff untuk mitigasi.
                            </div>
                          </button>

                          <button
                            type="button"
                            disabled={!canSubmitFinalDecision}
                            onClick={() =>
                              setKeputusanForm((prev) => ({
                                ...prev,
                                mode: 'FINAL',
                                kembalikan_ke_staff: false,
                              }))
                            }
                            className={`rounded-xl border px-3 py-2.5 text-left transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                              keputusanForm.mode === 'FINAL'
                                ? 'border-[#7A0C12] bg-[#FDF2F3] text-[#7A0C12]'
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <div className="text-xs font-bold">Keputusan Risiko Final (1:1)</div>
                            <div className="text-[11px] opacity-80 mt-0.5">
                              {hasFinalDecision
                                ? 'Keputusan final sudah tercatat.'
                                : skorResidual === 0
                                  ? 'Membutuhkan penilaian Inheren & Residual lengkap.'
                                  : 'Tetapkan keputusan final risiko di tabel keputusan_risiko.'}
                            </div>
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-slate-700">Keputusan Perlakuan *</label>
                      <Select
                        value={keputusanForm.keputusan}
                        onValueChange={(val: 'TERIMA' | 'MODIFIKASI') =>
                          setKeputusanForm({ ...keputusanForm, keputusan: val })
                        }
                      >
                        <SelectTrigger className="h-10 text-xs rounded-xl">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="rounded-xl">
                          <SelectItem value="TERIMA">TERIMA (Diterima Sesuai Selera Risiko)</SelectItem>
                          <SelectItem value="MODIFIKASI">MODIFIKASI (Perlu Rencana Penanganan / Mitigasi)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-slate-700">Alasan Pertimbangan *</label>
                      <textarea
                        required
                        rows={3}
                        placeholder={
                          isKasatker
                            ? 'Tuliskan dasar pertimbangan penetapan keputusan risiko tingkat Satker...'
                            : isKabid
                              ? 'Tuliskan dasar pertimbangan penetapan keputusan risiko tingkat Bidang...'
                              : isStaff
                                ? 'Tuliskan alasan usulan perlakuan risiko berdasarkan hasil penilaian...'
                                : 'Tuliskan dasar pertimbangan keputusan atau instruksi mitigasi untuk Staff...'
                        }
                        value={keputusanForm.alasan}
                        onChange={(e) => setKeputusanForm({ ...keputusanForm, alasan: e.target.value })}
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#7A0C12]/20"
                      />
                    </div>

                    {isKasub && keputusanForm.mode === 'USULAN' && (
                      <label className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={keputusanForm.kembalikan_ke_staff}
                          onChange={(e) =>
                            setKeputusanForm({ ...keputusanForm, kembalikan_ke_staff: e.target.checked })
                          }
                          className="mt-0.5 h-4 w-4 rounded border-amber-400 text-[#7A0C12] focus:ring-[#7A0C12]"
                        />
                        <div className="space-y-0.5 text-xs">
                          <span className="font-bold text-amber-900 flex items-center gap-1.5">
                            <RotateCcw className="w-3.5 h-3.5" />
                            Kembalikan ke Staff untuk Input Mitigasi
                          </span>
                          <p className="text-[11px] text-amber-800/90 leading-relaxed">
                            Jika asesmen berstatus Diajukan oleh Staff, mencentang opsi ini akan mengembalikan status asesmen ke Staff disertai catatan di atas agar rencana penanganan dilengkapi.
                          </p>
                        </div>
                      </label>
                    )}

                    {skorInheren === 0 ? (
                      <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        <span>Penilaian Inheren oleh Staff wajib tersedia sebelum mengirim keputusan.</span>
                      </div>
                    ) : skorResidual === 0 ? (
                      <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs text-amber-800">
                        <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
                        <span>
                          {isFinalOnlyReviewer
                            ? 'Penetapan keputusan final (keputusan_risiko) memerlukan penilaian Inheren dan Residual yang lengkap.'
                            : isStaff
                              ? 'Anda tetap dapat mengajukan Usulan Keputusan berdasarkan penilaian Inheren saat ini.'
                              : 'Penilaian Residual belum diisi. Anda tetap dapat mengirim Usulan Keputusan untuk mengembalikan ke Staff agar mitigasi dilengkapi.'}
                        </span>
                      </div>
                    ) : null}

                    <div className="flex justify-end gap-2 pt-2">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => navigate(backDetailUrl)}
                        className="btn-pill-secondary text-xs"
                      >
                        Batal
                      </Button>
                      <Button
                        type="submit"
                        disabled={
                          submitKeputusanMutation.isPending ||
                          skorInheren === 0 ||
                          ((isFinalOnlyReviewer || (isKasub && keputusanForm.mode === 'FINAL')) && !canSubmitFinalDecision)
                        }
                        className="btn-pill-primary text-xs px-5"
                      >
                        {submitKeputusanMutation.isPending
                          ? 'Menyimpan Keputusan...'
                          : isFinalOnlyReviewer || (isKasub && keputusanForm.mode === 'FINAL')
                            ? 'Tetapkan Keputusan Final'
                            : 'Kirim Usulan Keputusan'}
                      </Button>
                    </div>
                  </form>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  )
}
