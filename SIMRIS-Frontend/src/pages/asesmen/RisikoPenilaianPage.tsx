import React, { useEffect, useMemo, useState } from 'react'
import { useParams, useNavigate, useLocation, useSearchParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { api, getApiErrorMessage, parseValidationErrors } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import { LIVE_POLL_FAST, invalidateSimrisDomains } from '@/lib/realtime'
import { DetailPageSkeleton } from '@/components/shared/PageSkeleton'
import { SpbeMatrixGrid } from '@/components/risk/SpbeMatrixGrid'
import { extractMatrixAxes, getSpbeMatrixScore, getSpbeScoreLevel } from '@/lib/spbeMatrix'
import { extractPenilaianRisiko, findMatrixCell } from '@/lib/risikoNormalize'
import { hasMatrixMitigationRecommendation } from '@/lib/reviewCycle'
import type { ApiResponse } from '@/types/simris'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  ArrowLeft,
  ShieldAlert,
  Sliders,
  ClipboardList,
  AlertTriangle,
} from 'lucide-react'

interface RisikoPenilaianPageProps {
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



export const RisikoPenilaianPage: React.FC<RisikoPenilaianPageProps> = ({
  isStaffWorkspace = false,
}) => {
  const { id: asesmenId, risikoId } = useParams<{ id: string; risikoId: string }>()
  const navigate = useNavigate()
  const location = useLocation()
  const queryClient = useQueryClient()
  const { session } = useAuth()

  const isKasubSelfFlow = location.pathname.startsWith('/kasub/pengajuan-risiko')
  const [searchParams] = useSearchParams()
  const initialJenis = searchParams.get('jenis') === 'RESIDUAL' ? 'RESIDUAL' : 'INHEREN'

  const role = session?.active_role || 'STAFF'
  const isStaff = role === 'STAFF'
  const isKasub = role === 'KASUB'

  const [formErrors, setFormErrors] = useState<Record<string, string>>({})
  const [penilaianForm, setPenilaianForm] = useState({
    jenis_penilaian: initialJenis,
    alasan_kemungkinan: '',
    alasan_dampak: '',
    kesimpulan: '',
  })
  const [selectedK, setSelectedK] = useState<number | null>(null)
  const [selectedD, setSelectedD] = useState<number | null>(null)

  const { data: asesmen } = useQuery({
    queryKey: ['asesmen-detail', asesmenId],
    enabled: !!asesmenId,
    refetchInterval: LIVE_POLL_FAST,
    queryFn: async () => {
      const res = await api.get<ApiResponse<any>>(`/asesmen/${asesmenId}`)
      return res.data.data
    },
  })

  const { data: risiko, isLoading: risikoLoading } = useQuery({
    queryKey: ['risiko-detail', risikoId],
    enabled: !!risikoId,
    refetchInterval: LIVE_POLL_FAST,
    queryFn: async () => {
      const res = await api.get<ApiResponse<any>>(`/risiko/${risikoId}`)
      return res.data.data
    },
  })

  const { data: penilaianListRaw } = useQuery({
    queryKey: ['risiko-penilaian', risikoId],
    enabled: !!risikoId,
    refetchInterval: LIVE_POLL_FAST,
    queryFn: async () => {
      const res = await api.get<ApiResponse<any[]>>(`/risiko/${risikoId}/penilaian`)
      return res.data.data
    },
  })

  const { data: rencanaRawList = [] } = useQuery({
    queryKey: ['asesmen-rencana-list', asesmenId],
    enabled: !!asesmenId,
    refetchInterval: LIVE_POLL_FAST,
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

  useEffect(() => {
    const queryJenis = searchParams.get('jenis')
    if (queryJenis === 'RESIDUAL' || queryJenis === 'INHEREN') {
      setPenilaianForm((prev) =>
        prev.jenis_penilaian === queryJenis ? prev : { ...prev, jenis_penilaian: queryJenis }
      )
    }
  }, [searchParams])

  const normalized = useMemo(
    () => extractPenilaianRisiko(risiko, penilaianListRaw),
    [risiko, penilaianListRaw]
  )
  const existingForSelectedJenis =
    penilaianForm.jenis_penilaian === 'INHEREN' ? normalized.inheren : normalized.residual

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

  const existK = existingForSelectedJenis?.kemungkinan ?? 0
  const existD = existingForSelectedJenis?.dampak ?? 0
  const existAlasanK = existingForSelectedJenis?.alasanKemungkinan ?? ''
  const existAlasanD = existingForSelectedJenis?.alasanDampak ?? ''
  const existKesimpulan = existingForSelectedJenis?.kesimpulan ?? ''
  const hasExisting = Boolean(existingForSelectedJenis)

  // Sinkronkan form ketika data penilaian atau jenis penilaian berubah
  useEffect(() => {
    if (hasExisting) {
      setSelectedK(existK > 0 ? existK : null)
      setSelectedD(existD > 0 ? existD : null)
      setPenilaianForm((prev) => ({
        ...prev,
        alasan_kemungkinan: existAlasanK,
        alasan_dampak: existAlasanD,
        kesimpulan: existKesimpulan,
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
  }, [hasExisting, existK, existD, existAlasanK, existAlasanD, existKesimpulan, penilaianForm.jenis_penilaian])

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
      selectedCell: findMatrixCell(rawMatriks, selectedK, selectedD),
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

  const inherenPenilaian = normalized.inheren?.raw
  const residualPenilaian = normalized.residual?.raw

  const inherenK = normalized.inheren?.kemungkinan ?? 0
  const inherenD = normalized.inheren?.dampak ?? 0
  const residualK = normalized.residual?.kemungkinan ?? 0
  const residualD = normalized.residual?.dampak ?? 0

  const skorInheren = normalized.inheren?.skor ?? 0
  const skorResidual = normalized.residual?.skor ?? 0

  const backDetailUrl = isKasubSelfFlow
    ? `/kasub/pengajuan-risiko/${asesmenId}`
    : isStaffWorkspace
      ? `/staff/asesmen/${asesmenId}/risiko/${risikoId}`
      : `/asesmen/${asesmenId}/risiko/${risikoId}`

  const statusAsesmen = asesmen?.status || risiko?.asesmen?.status || 'DRAFT'
  const isCreator = (asesmen?.dibuat_oleh ?? risiko?.asesmen?.dibuat_oleh) === session?.user?.id
  const allReviews: any[] = Array.isArray(asesmen?.review)
    ? asesmen.review
    : Array.isArray(risiko?.asesmen?.review)
      ? risiko.asesmen.review
      : []
  const latestReviewDecision = [...allReviews]
    .sort((a: any, b: any) => Number(b?.id ?? 0) - Number(a?.id ?? 0))[0]
    ?.keputusan?.toUpperCase?.()
  const isRejectedForDataRevision = latestReviewDecision === 'DIPENOLAKAN'

  const hasProgressReport = useMemo(
    () =>
      relatedRencana.some(
        (rc: any) =>
          Number(rc?.progres_count ?? (Array.isArray(rc?.progres) ? rc.progres.length : 0)) > 0
      ),
    [relatedRencana]
  )

  const isInherenLocked =
    penilaianForm.jenis_penilaian === 'INHEREN' &&
    skorInheren > 0 &&
    !isRejectedForDataRevision &&
    (skorResidual > 0 || relatedRencana.length > 0 || statusAsesmen === 'DIKEMBALIKAN')

  const inherenNeedsMitigation = useMemo(
    () => hasMatrixMitigationRecommendation(risiko, penilaianListRaw),
    [risiko, penilaianListRaw]
  )

  // Staff hanya dapat mengisi RESIDUAL setelah:
  // 1) Penilaian INHEREN ada, 2) Rencana Penanganan dibuat (setelah review/arahan Kasub),
  // 3) Laporan Progres Mitigasi sudah dicatat.
  const isResidualBlockedByMissingInheren =
    isStaff && penilaianForm.jenis_penilaian === 'RESIDUAL' && skorInheren === 0
  const isResidualBlockedByMissingMitigation =
    isStaff &&
    penilaianForm.jenis_penilaian === 'RESIDUAL' &&
    skorInheren > 0 &&
    relatedRencana.length === 0
  const isResidualBlockedByMissingProgress =
    isStaff &&
    penilaianForm.jenis_penilaian === 'RESIDUAL' &&
    skorInheren > 0 &&
    relatedRencana.length > 0 &&
    !hasProgressReport

  const isResidualBlocked =
    isResidualBlockedByMissingInheren ||
    isResidualBlockedByMissingMitigation ||
    isResidualBlockedByMissingProgress

  const canInputPenilaian =
    (isStaff || (isKasub && isCreator)) &&
    ['DRAFT', 'DIKEMBALIKAN'].includes(statusAsesmen) &&
    !isInherenLocked &&
    !isResidualBlocked

  const submitPenilaianMutation = useMutation({
    mutationFn: async (payload: any) => {
      const res = await api.post(`/risiko/${risikoId}/penilaian`, payload)
      return { res }
    },
    onSuccess: async () => {
      toast.success(
        penilaianForm.jenis_penilaian === 'RESIDUAL'
          ? 'Penilaian risiko residual berhasil disimpan. Klik "Ajukan Review" di detail asesmen jika seluruh risiko sudah lengkap.'
          : 'Penilaian risiko berhasil disimpan.'
      )
      setFormErrors({})
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['asesmen'] }),
        queryClient.invalidateQueries({ queryKey: ['asesmen-detail', asesmenId] }),
        queryClient.invalidateQueries({ queryKey: ['asesmen-risiko', asesmenId] }),
        queryClient.invalidateQueries({ queryKey: ['risiko'] }),
        queryClient.invalidateQueries({ queryKey: ['risiko-detail', risikoId] }),
        queryClient.invalidateQueries({ queryKey: ['risiko-penilaian', risikoId] }),
        queryClient.invalidateQueries({ queryKey: ['risiko-evaluasi', risikoId] }),
        queryClient.invalidateQueries({ queryKey: ['penilaian'] }),
        queryClient.invalidateQueries({ queryKey: ['antrean-review'] }),
        queryClient.invalidateQueries({ queryKey: ['notifikasi'] }),
        invalidateSimrisDomains(queryClient, ['asesmen', 'antrean-review', 'dashboard']),
      ])
      navigate(
        isKasubSelfFlow
          ? `/kasub/pengajuan-risiko/${asesmenId}`
          : backDetailUrl,
        { replace: true }
      )
    },
    onError: (err) => {
      setFormErrors(parseValidationErrors(err))
      toast.error(getApiErrorMessage(err, 'Gagal menyimpan penilaian risiko.'))
    },
  })

  if (risikoLoading) {
    return <DetailPageSkeleton />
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
              Input Penilaian Risiko (Mandiri)
            </h1>
            <Badge variant="outline" className="text-[11px] bg-white text-slate-600 border-slate-200 rounded-full">
              Aset: {firstAsetName}
            </Badge>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* PANEL KIRI: RINGKASAN RISIKO & MATRIKS 5x5 */}
        <div className="lg:col-span-5 space-y-5">
          <Card className="border-slate-200/80 shadow-xs bg-white rounded-2xl">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-[#7A0C12]" />
                Ringkasan Skenario &amp; Skor Risiko
              </CardTitle>
              <CardDescription className="text-xs text-slate-500">
                Acuan penilaian inheren, residual, dan posisi matriks {axes.kMax}&times;{axes.dMax} saat ini.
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
                      className={`mt-1 text-[10px] font-semibold border ${getSpbeScoreLevel(skorInheren, inherenPenilaian.matriks.tingkat_risiko).badgeClass}`}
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
                      className={`mt-1 text-[10px] font-semibold border ${getSpbeScoreLevel(skorResidual, residualPenilaian.matriks.tingkat_risiko).badgeClass}`}
                    >
                      {residualPenilaian.matriks.tingkat_risiko.nama || residualPenilaian.matriks.tingkat_risiko.kode}
                    </Badge>
                  )}
                </div>
              </div>

              {/* Matriks Risiko Fleksibel */}
              <SpbeMatrixGrid
                matriksList={matriksList}
                skalaKemungkinan={skalaKemungkinan}
                skalaDampak={skalaDampak}
                tingkatRisikoList={tingkatRisikoList}
                inherenK={inherenK}
                inherenD={inherenD}
                residualK={residualK}
                residualD={residualD}
                selectedK={selectedK}
                selectedD={selectedD}
                interactive={canInputPenilaian}
                onSelectCell={(k, d) => {
                  setSelectedK(k)
                  setSelectedD(d)
                }}
              />
            </CardContent>
          </Card>
        </div>

        {/* PANEL UTAMA: FORM INPUT PENILAIAN */}
        <div className="lg:col-span-7">
          <Card className="border-slate-200/80 shadow-xs bg-white rounded-2xl">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Sliders className="w-4 h-4 text-[#C59B27]" />
                Penilaian Skor (Inheren &amp; Residual)
              </CardTitle>
              <CardDescription className="text-xs text-slate-500">
                {canInputPenilaian
                  ? 'Pilih tingkat Kemungkinan (L) dan Dampak (C) berdasarkan skala metode aktif.'
                  : isInherenLocked
                    ? 'Penilaian Inheren sudah terkunci (baca-saja) karena asesmen sudah masuk tahap mitigasi / penilaian residual.'
                    : 'Asesmen berstatus non-draft atau dibuat oleh unit lain sehingga input skor bersifat baca-saja.'}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  if (!canInputPenilaian) return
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
                className="space-y-4"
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
                      <SelectItem value="RESIDUAL">Risiko Residual (Setelah Kontrol / Mitigasi)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {penilaianForm.jenis_penilaian === 'RESIDUAL' && (
                  isResidualBlockedByMissingInheren ? (
                    <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <span>
                        Tahap 1: Lengkapi terlebih dahulu <strong>Penilaian Inheren</strong> lalu ajukan review ke Kasub.
                      </span>
                    </div>
                  ) : isResidualBlockedByMissingMitigation ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                      <div className="flex items-start gap-2 flex-1 min-w-[200px]">
                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                        <span>
                          Tahap 2: Setelah review Kasub, buat <strong>Rencana Penanganan / Mitigasi</strong> terlebih dahulu pada halaman Detail Risiko sebelum menilai Residual.
                        </span>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => navigate(backDetailUrl)}
                        className="h-8 text-xs rounded-full bg-white border-amber-300 text-amber-900 hover:bg-amber-100 shrink-0"
                      >
                        Buat Rencana Penanganan
                      </Button>
                    </div>
                  ) : isResidualBlockedByMissingProgress ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                      <div className="flex items-start gap-2 flex-1 min-w-[200px]">
                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                        <span>
                          Tahap 3: Rencana penanganan sudah dibuat. Silakan catat <strong>Laporan Progres Mitigasi</strong> (beserta dokumen buktinya) terlebih dahulu sebelum mengisi <strong>Penilaian Residual</strong>.
                        </span>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => navigate('/staff/mitigasi')}
                        className="h-8 text-xs rounded-full bg-white border-amber-300 text-amber-900 hover:bg-amber-100 shrink-0"
                      >
                        Laporkan Progres Mitigasi
                      </Button>
                    </div>
                  ) : relatedRencana.length > 0 ? (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 space-y-1.5 text-xs">
                      <div className="flex items-center gap-1.5 font-bold text-emerald-950">
                        <ClipboardList className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                        <span>Acuan Tindakan &amp; Progres Mitigasi ({relatedRencana.length} rencana)</span>
                      </div>
                      <div className="space-y-1">
                        {relatedRencana.map((rc: any) => (
                          <div key={rc.id} className="text-[11px] text-emerald-900 bg-white/80 rounded-lg px-2.5 py-1.5 border border-emerald-200/70">
                            <span className="font-mono font-bold mr-1.5">{rc.kode || `#${rc.id}`}</span>
                            <span>{rc.uraian || '-'}</span>
                            <span className="text-emerald-700 ml-1.5">
                              ({rc.kategori_penanganan} • {rc.progres_count ?? rc.progres?.length ?? 0} progres)
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Kemungkinan */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700">Kemungkinan (L) *</label>
                    <div
                      className="grid gap-1.5"
                      style={{
                        gridTemplateColumns: `repeat(${axes.kValuesAsc.length}, minmax(0, 1fr))`,
                      }}
                    >
                      {axes.kValuesAsc.map((nilai) => {
                        const skala = skalaKemungkinan.find((item: any) => Number(item.nilai) === nilai)
                        const nama = skala?.nama ?? `Skala ${nilai}`
                        return (
                          <button
                            key={nilai}
                            type="button"
                            disabled={!canInputPenilaian}
                            onClick={() => setSelectedK(nilai)}
                            title={`${nilai} — ${nama}`}
                            className={`h-10 rounded-lg border text-sm font-bold tabular-nums transition-colors cursor-pointer disabled:opacity-70 ${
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
                    <div
                      className="grid gap-1.5"
                      style={{
                        gridTemplateColumns: `repeat(${axes.dValuesAsc.length}, minmax(0, 1fr))`,
                      }}
                    >
                      {axes.dValuesAsc.map((nilai) => {
                        const skala = skalaDampak.find((item: any) => Number(item.nilai) === nilai)
                        const nama = skala?.nama ?? `Skala ${nilai}`
                        return (
                          <button
                            key={nilai}
                            type="button"
                            disabled={!canInputPenilaian}
                            onClick={() => setSelectedD(nilai)}
                            title={`${nilai} — ${nama}`}
                            className={`h-10 rounded-lg border text-sm font-bold tabular-nums transition-colors cursor-pointer disabled:opacity-70 ${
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
                      Skor Matriks {axes.kValuesAsc.length}×{axes.dValuesAsc.length} (K={selectedK}, D={selectedD}) = {selectedScore}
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
                    <label className="text-xs font-semibold text-slate-700">Alasan Kemungkinan *</label>
                    <Input
                      required
                      disabled={!canInputPenilaian}
                      placeholder="Dasar pertimbangan tingkat kemungkinan..."
                      value={penilaianForm.alasan_kemungkinan}
                      onChange={(e) => setPenilaianForm({ ...penilaianForm, alasan_kemungkinan: e.target.value })}
                      className="h-10 text-xs rounded-xl"
                    />
                    {formErrors.alasan_kemungkinan && (
                      <p className="text-[11px] text-rose-600">{formErrors.alasan_kemungkinan}</p>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700">Alasan Dampak *</label>
                    <Input
                      required
                      disabled={!canInputPenilaian}
                      placeholder="Dasar pertimbangan dampak risiko..."
                      value={penilaianForm.alasan_dampak}
                      onChange={(e) => setPenilaianForm({ ...penilaianForm, alasan_dampak: e.target.value })}
                      className="h-10 text-xs rounded-xl"
                    />
                    {formErrors.alasan_dampak && (
                      <p className="text-[11px] text-rose-600">{formErrors.alasan_dampak}</p>
                    )}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700">Kesimpulan Penilaian *</label>
                  <Input
                    required
                    disabled={!canInputPenilaian}
                    placeholder="Ringkasan kesimpulan evaluasi risiko..."
                    value={penilaianForm.kesimpulan}
                    onChange={(e) => setPenilaianForm({ ...penilaianForm, kesimpulan: e.target.value })}
                    className="h-10 text-xs rounded-xl"
                  />
                </div>

                {canInputPenilaian && (
                  <div className="flex justify-end gap-2 pt-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => navigate(backDetailUrl)}
                      className="btn-pill-secondary text-xs"
                    >
                      Kembali
                    </Button>
                      <Button
                        type="submit"
                        disabled={submitPenilaianMutation.isPending || isResidualBlockedByMissingMitigation}
                        className="btn-pill-primary text-xs px-5"
                      >
                      {submitPenilaianMutation.isPending
                        ? 'Menyimpan...'
                        : existingForSelectedJenis
                          ? 'Perbarui Penilaian'
                          : 'Simpan Penilaian'}
                    </Button>
                  </div>
                )}
              </form>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
