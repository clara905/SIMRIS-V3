import React, { useMemo, useState } from 'react'
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query'
import axios from 'axios'
import { useAuth } from '@/context/AuthContext'
import { api, getApiErrorMessage, parseValidationErrors } from '@/lib/api'
import { downloadAuthenticatedFile } from '@/lib/download'
import { LIVE_POLL_FAST, invalidateSimrisDomains } from '@/lib/realtime'
import { extractMatrixAxes, getSpbeMatrixScore, getSpbeScoreLevel } from '@/lib/spbeMatrix'
import { StatusBadge } from '@/components/shared/StatusBadge'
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
import {
  ShieldAlert,
  Plus,
  ArrowRight,
  Download,
  CheckCircle2,
  AlertOctagon,
  FileText,
  Sliders,
  CheckSquare,
  FileCheck,
  Building2,
  Calendar,
  Layers,
  Sparkles,
  X,
  Upload,
} from 'lucide-react'
import type { ApiResponse } from '@/types/simris'

interface RisikoDetailDrawerProps {
  risikoId: number | null
  onClose: () => void
  isEditable: boolean
  isStaff: boolean
  versiMetodeId?: number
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
  const candidates = [raw, response?.data, responseData?.data]
  return candidates.find(isVersiMetodeConfig)
}

function extractVersiMetodeList(raw: unknown): any[] {
  const response = raw && typeof raw === 'object' ? (raw as Record<string, any>) : undefined
  const responseData =
    response?.data && typeof response.data === 'object'
      ? (response.data as Record<string, any>)
      : undefined
  const candidates = [raw, response?.data, responseData?.data]
  return candidates.find(Array.isArray) ?? []
}

function getValidVersiId(value: unknown): number | undefined {
  if (value === null || value === undefined || value === '') return undefined
  const id = Number(value)
  return Number.isSafeInteger(id) && id > 0 ? id : undefined
}

export const RisikoDetailDrawer: React.FC<RisikoDetailDrawerProps> = ({
  risikoId,
  onClose,
  isEditable,
  isStaff,
  versiMetodeId,
}) => {
  const queryClient = useQueryClient()
  const [activeTab, setActiveTab] = useState<'aset' | 'penilaian' | 'evaluasi' | 'soa'>('aset')

  // Modal States
  const [penilaianModalOpen, setPenilaianModalOpen] = useState(false)
  const [keputusanModalOpen, setKeputusanModalOpen] = useState(false)
  const [kontrolModalOpen, setKontrolModalOpen] = useState(false)
  const [buktiModalOpen, setBuktiModalOpen] = useState(false)

  // 1. Fetch Detail Risiko Lengkap
  const { data: risiko, isLoading: isRisikoLoading } = useQuery({
    queryKey: ['risiko-detail', risikoId],
    enabled: !!risikoId,
    queryFn: async () => {
      const res = await api.get<ApiResponse<any>>(`/risiko/${risikoId}`)
      return res.data.data
    },
  })

  // 2. Fetch Penilaian Risiko
  const { data: penilaianList = [], isLoading: isPenilaianLoading } = useQuery({
    queryKey: ['risiko-penilaian', risikoId],
    enabled: !!risikoId && activeTab === 'penilaian',
    queryFn: async () => {
      const res = await api.get<ApiResponse<any[]>>(`/risiko/${risikoId}/penilaian`)
      return res.data.data
    },
  })

  // 3. Fetch Evaluasi & Rekomendasi (hanya jika INHEREN dan RESIDUAL sudah tersedia)
  const hasInherenPenilaian = penilaianList.some((p: any) => p.jenis_penilaian === 'INHEREN')
  const hasResidualPenilaian = penilaianList.some((p: any) => p.jenis_penilaian === 'RESIDUAL')

  const { data: evaluasiData } = useQuery({
    queryKey: ['risiko-evaluasi', risikoId],
    enabled: Boolean(risikoId && activeTab === 'evaluasi' && hasInherenPenilaian && hasResidualPenilaian),
    retry: false,
    queryFn: async () => {
      const res = await api.get<ApiResponse<any>>(`/risiko/${risikoId}/evaluasi`)
      return res.data.data
    },
  })

  // 4. Fetch SOA (Statement of Applicability)
  const { data: soaList = [], isLoading: isSoaLoading } = useQuery({
    queryKey: ['risiko-soa', risikoId],
    enabled: !!risikoId && activeTab === 'soa',
    queryFn: async () => {
      const res = await api.get<ApiResponse<any[]>>(`/risiko/${risikoId}/soa`)
      return res.data.data
    },
  })

  // 5. Fetch Kontrol Keamanan (Untuk Modal Map Kontrol)
  const { data: kontrolKeamananList = [] } = useQuery({
    queryKey: ['kontrol-keamanan-dropdown'],
    enabled: kontrolModalOpen,
    queryFn: async () => {
      const res = await api.get<ApiResponse<any[]>>('/kontrol-keamanan', { params: { per_page: 100 } })
      return res.data.data
    },
  })

  // 6. Fetch Dokumen Unit (Untuk Modal Bukti Kondisi Aset)
  const { data: dokumenList = [] } = useQuery({
    queryKey: ['dokumen-unit-dropdown'],
    enabled: buktiModalOpen,
    queryFn: async () => {
      const res = await api.get<ApiResponse<any[]>>('/dokumen', { params: { per_page: 100 } })
      return res.data.data
    },
  })

  // 7. Fetch Detail Versi Metode (Untuk Skala Matriks)
  const requestedVersiMetodeId =
    getValidVersiId(versiMetodeId) ??
    getValidVersiId(risiko?.asesmen?.versi_metode_id) ??
    getValidVersiId(risiko?.asesmen?.versi_metode?.id)

  const {
    data: versiMetodeList = [],
    isLoading: isVersiMetodeListLoading,
    isError: isVersiMetodeListError,
    error: versiMetodeListError,
  } = useQuery({
    queryKey: ['metode-risiko'],
    enabled: penilaianModalOpen && !requestedVersiMetodeId,
    queryFn: async () => {
      const res = await api.get('/metode-risiko')
      return extractVersiMetodeList(res)
    },
  })
  const effectiveVersiId =
    requestedVersiMetodeId ??
    getValidVersiId(
      versiMetodeList.find(
        (versi: any) =>
          versi.dibekukan ||
          ['AKTIF', 'BEKU'].includes(String(versi.status ?? '').toUpperCase())
      )?.id
    )

  const {
    data: metodeConfig,
    isLoading: isMetodeConfigLoading,
    isError: isMetodeConfigError,
    error: metodeConfigError,
  } = useQuery({
    queryKey: ['metode-risiko-config', effectiveVersiId],
    enabled: !!effectiveVersiId && penilaianModalOpen,
    queryFn: async () => {
      const res = await api.get<ApiResponse<any>>(`/metode-risiko/${effectiveVersiId}`)
      return extractVersiMetode(res)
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

  const {
    skalaKemungkinan,
    skalaDampak,
    tingkatRisikoList,
    matriksList,
    axes,
    selectedKemungkinan,
    selectedDampak,
    matchedMatriksCell,
  } = useMemo(() => {
    const rawKemungkinan: any[] = [...(Array.isArray(metodeConfig?.skala_kemungkinan)
      ? metodeConfig.skala_kemungkinan
      : [])].sort(
      (a, b) => Number(a.nilai) - Number(b.nilai)
    )
    const rawDampak: any[] = [...(Array.isArray(metodeConfig?.skala_dampak)
      ? metodeConfig.skala_dampak
      : [])].sort(
      (a, b) => Number(a.nilai) - Number(b.nilai)
    )
    const rawTingkat: any[] = Array.isArray(metodeConfig?.tingkat_risiko)
      ? metodeConfig.tingkat_risiko
      : []
    const rawMatriks: any[] = Array.isArray(metodeConfig?.matriks_risiko)
      ? metodeConfig.matriks_risiko
      : Array.isArray(metodeConfig?.matriks)
        ? metodeConfig.matriks
        : []

    const kById = new Map<number, any>(rawKemungkinan.map((k) => [Number(k.id), k]))
    const dById = new Map<number, any>(rawDampak.map((d) => [Number(d.id), d]))
    const tById = new Map<number, any>(rawTingkat.map((t) => [Number(t.id), t]))

    const normMatriks = rawMatriks.map((cell) => {
      const kId = Number(cell.kemungkinan?.id ?? cell.skala_kemungkinan_id ?? cell.kemungkinan_id)
      const dId = Number(cell.dampak?.id ?? cell.skala_dampak_id ?? cell.dampak_id)
      const tId = Number(cell.tingkat_risiko?.id ?? cell.tingkat_risiko_id)
      const kemungkinan = cell.kemungkinan && typeof cell.kemungkinan === 'object'
        ? { ...kById.get(kId), ...cell.kemungkinan }
        : kById.get(kId)
      const dampak = cell.dampak && typeof cell.dampak === 'object'
        ? { ...dById.get(dId), ...cell.dampak }
        : dById.get(dId)
      return {
        ...cell,
        kemungkinan,
        dampak,
        nilai_kemungkinan: Number(cell.nilai_kemungkinan ?? kemungkinan?.nilai),
        nilai_dampak: Number(cell.nilai_dampak ?? dampak?.nilai),
        tingkat_risiko: cell.tingkat_risiko && typeof cell.tingkat_risiko === 'object'
          ? { ...tById.get(tId), ...cell.tingkat_risiko }
          : tById.get(tId),
      }
    })

    const selK = selectedK === null
      ? null
      : rawKemungkinan.find((item) => Number(item.nilai) === selectedK) ?? null
    const selD = selectedD === null
      ? null
      : rawDampak.find((item) => Number(item.nilai) === selectedD) ?? null
    const matched =
      selectedK !== null && selectedD !== null
        ? normMatriks.find((m) =>
            Number(m.nilai_kemungkinan ?? m.kemungkinan?.nilai) === selectedK &&
            Number(m.nilai_dampak ?? m.dampak?.nilai) === selectedD
          ) ?? null
        : null

    return {
      skalaKemungkinan: rawKemungkinan,
      skalaDampak: rawDampak,
      tingkatRisikoList: rawTingkat,
      matriksList: normMatriks,
      axes: extractMatrixAxes(rawKemungkinan, rawDampak, normMatriks),
      selectedKemungkinan: selK,
      selectedDampak: selD,
      matchedMatriksCell: matched,
    }
  }, [metodeConfig, selectedK, selectedD])

  const handleSelectKemungkinan = (value: number) => setSelectedK(value)
  const handleSelectDampak = (value: number) => setSelectedD(value)

  // Form Keputusan
  const { session } = useAuth()
  const activeRole = session?.active_role || 'STAFF'
  const isKasubRole = activeRole === 'KASUB'
  const canSubmitDecisionInDrawer = activeRole === 'KASUB'

  const [keputusanForm, setKeputusanForm] = useState<{
    keputusan: 'TERIMA' | 'MODIFIKASI'
    alasan: string
    usulkan: boolean
  }>({
    keputusan: 'MODIFIKASI',
    alasan: '',
    usulkan: false,
  })

  // Form Kontrol
  const [kontrolForm, setKontrolForm] = useState({
    kontrol_id: '',
    uraian_penerapan: '',
  })

  // Form Bukti
  const [buktiForm, setBuktiForm] = useState({
    file: null as File | null,
    keterangan: '',
  })

  // Mutasi: Input Penilaian
  const createPenilaianMutation = useMutation({
    mutationFn: async (payload: typeof penilaianForm) => {
      const res = await api.post(`/risiko/${risikoId}/penilaian`, {
        jenis_penilaian: payload.jenis_penilaian,
        nilai_kemungkinan: selectedK,
        nilai_dampak: selectedD,
        ...(matchedMatriksCell?.id ? { matriks_id: matchedMatriksCell.id } : {}),
        alasan_kemungkinan: payload.alasan_kemungkinan,
        alasan_dampak: payload.alasan_dampak,
        kesimpulan: payload.kesimpulan,
      })
      return res.data
    },
    onSuccess: () => {
      toast.success('Penilaian risiko berhasil disimpan.')
      setPenilaianModalOpen(false)
      invalidateSimrisDomains(queryClient, ['risiko', 'asesmen', 'dashboard'])
    },
    onError: (err: unknown) => {
      toast.error(getApiErrorMessage(err, 'Gagal menyimpan penilaian risiko.'))
    },
  })

  // Mutasi: Keputusan Risiko
  const createKeputusanMutation = useMutation({
    mutationFn: async (payload: typeof keputusanForm) => {
      const res = await api.post(`/risiko/${risikoId}/keputusan`, payload)
      return res.data
    },
    onSuccess: (_, vars) => {
      toast.success(
        vars.usulkan
          ? 'Usulan keputusan risiko berhasil diajukan.'
          : 'Keputusan risiko final berhasil ditetapkan.'
      )
      setKeputusanModalOpen(false)
      invalidateSimrisDomains(queryClient, ['risiko', 'asesmen', 'dashboard'])
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Gagal memproses keputusan risiko.')
    },
  })

  // Mutasi: Map Kontrol
  const mapKontrolMutation = useMutation({
    mutationFn: async (payload: typeof kontrolForm) => {
      const res = await api.post(`/risiko/${risikoId}/kontrol`, {
        kontrol_id: Number(payload.kontrol_id),
        uraian_penerapan: payload.uraian_penerapan,
      })
      return res.data
    },
    onSuccess: () => {
      toast.success('Kontrol keamanan berhasil dipetakan ke risiko.')
      setKontrolModalOpen(false)
      setKontrolForm({ kontrol_id: '', uraian_penerapan: '' })
      invalidateSimrisDomains(queryClient, ['risiko', 'asesmen'])
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Gagal memetakan kontrol keamanan.')
    },
  })

  // Mutasi: Bukti Kondisi Aset
  const addBuktiMutation = useMutation({
    mutationFn: async (payload: typeof buktiForm) => {
      const fd = new FormData()
      if (payload.file) {
        fd.append('bukti[0][file]', payload.file)
      }
      fd.append('bukti[0][keterangan]', payload.keterangan)

      const res = await api.post(`/risiko/${risikoId}/bukti-kondisi-aset`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      return res.data
    },
    onSuccess: () => {
      toast.success('Bukti kondisi aset berhasil diunggah.')
      setBuktiModalOpen(false)
      setBuktiForm({ file: null, keterangan: '' })
      invalidateSimrisDomains(queryClient, ['risiko'])
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Gagal mengunggah bukti kondisi aset.')
    },
  })

  if (!risikoId) return null

  // Cek penilaian inheren & residual yang sudah ada
  const hasInheren = penilaianList.some((p: any) => p.jenis_penilaian === 'INHEREN')
  const hasResidual = penilaianList.some((p: any) => p.jenis_penilaian === 'RESIDUAL')

  return (
    <div className="fixed inset-y-0 right-0 z-50 w-full max-w-3xl bg-white shadow-2xl border-l border-slate-200 flex flex-col transform transition-transform duration-300">
      {/* Drawer Header */}
      <div className="p-5 border-b border-slate-200 bg-slate-50/70 flex items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-[#88131B] text-white">
              {risiko?.kode || 'RISIKO'}
            </span>
            <span className="text-xs text-slate-500">
              Arah Dampak: <strong>{risiko?.arah_dampak ? 'Negatif (Kerugian)' : 'Positif'}</strong>
            </span>
          </div>
          <h2 className="text-base font-bold text-slate-900 mt-1 line-clamp-1">
            {risiko?.skenario || 'Memuat rincian risiko...'}
          </h2>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-200"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Drawer Navigation Tabs */}
      <div className="flex border-b border-slate-200 px-5 bg-white text-xs font-semibold text-slate-600">
        <button
          type="button"
          onClick={() => setActiveTab('aset')}
          className={`py-3 px-3 border-b-2 transition-colors flex items-center gap-1.5 ${
            activeTab === 'aset'
              ? 'border-[#88131B] text-[#88131B]'
              : 'border-transparent hover:text-slate-900'
          }`}
        >
          <Building2 className="w-3.5 h-3.5" />
          Aset &amp; Bukti Kondisi
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('penilaian')}
          className={`py-3 px-3 border-b-2 transition-colors flex items-center gap-1.5 ${
            activeTab === 'penilaian'
              ? 'border-[#88131B] text-[#88131B]'
              : 'border-transparent hover:text-slate-900'
          }`}
        >
          <Sliders className="w-3.5 h-3.5" />
          Penilaian Inheren / Residual
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('evaluasi')}
          className={`py-3 px-3 border-b-2 transition-colors flex items-center gap-1.5 ${
            activeTab === 'evaluasi'
              ? 'border-[#88131B] text-[#88131B]'
              : 'border-transparent hover:text-slate-900'
          }`}
        >
          <CheckSquare className="w-3.5 h-3.5" />
          Evaluasi &amp; Keputusan
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('soa')}
          className={`py-3 px-3 border-b-2 transition-colors flex items-center gap-1.5 ${
            activeTab === 'soa'
              ? 'border-[#88131B] text-[#88131B]'
              : 'border-transparent hover:text-slate-900'
          }`}
        >
          <FileCheck className="w-3.5 h-3.5" />
          Kontrol &amp; SOA
        </button>
      </div>

      {/* Drawer Content Body */}
      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        {isRisikoLoading ? (
          <div className="space-y-4">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-40 w-full" />
          </div>
        ) : (
          <>
            {/* SEKSI 1: ASET TERDAMPAK & BUKTI KONDISI */}
            {activeTab === 'aset' && (
              <div className="space-y-6">
                <Card className="border border-slate-200 shadow-2xs">
                  <CardHeader className="py-3 px-4 bg-slate-50/80 border-b">
                    <CardTitle className="text-xs font-bold text-slate-900">
                      Identifikasi Ancaman, Sumber Ancaman &amp; Kerentanan
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="p-4 space-y-3 text-xs">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <span className="text-slate-400">Ancaman:</span>
                        <p className="font-semibold text-slate-800">
                          {risiko?.ancaman ? `${risiko.ancaman.kode} — ${risiko.ancaman.nama}` : '-'}
                        </p>
                      </div>
                      <div>
                        <span className="text-slate-400">Kerentanan:</span>
                        <p className="font-semibold text-slate-800">
                          {risiko?.kerentanan ? `${risiko.kerentanan.kode} — ${risiko.kerentanan.nama}` : '-'}
                        </p>
                      </div>
                    </div>
                    <div>
                      <span className="text-slate-400">Sumber Ancaman:</span>
                      {(() => {
                        const sumberList = risiko?.sumber_ancaman_list?.length
                          ? risiko.sumber_ancaman_list
                          : risiko?.sumber_ancaman
                            ? [risiko.sumber_ancaman]
                            : []
                        if (!sumberList.length) {
                          return <p className="text-slate-500 mt-1">-</p>
                        }
                        return (
                          <div className="flex flex-wrap gap-1.5 mt-1.5">
                            {sumberList.map((sa: { id: number; kode: string; nama: string }) => (
                              <Badge
                                key={sa.id}
                                variant="outline"
                                className="px-2.5 py-0.5 text-[11px] font-semibold border-[#88131B]/30 bg-[#FDF2F3] text-[#7A0C12]"
                              >
                                {sa.kode} — {sa.nama}
                              </Badge>
                            ))}
                          </div>
                        )
                      })()}
                    </div>
                  </CardContent>
                </Card>

                <Card className="border border-slate-200 shadow-2xs">
                  <CardHeader className="py-3 px-4 bg-slate-50/80 border-b">
                    <CardTitle className="text-xs font-bold text-slate-900">
                      Snapshot Aset Terdampak (7 Parameter Baku)
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="p-4 grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <span className="text-slate-400">Kode Aset:</span>
                      <p className="font-mono font-bold text-slate-800">{risiko?.kode_aset_snapshot || '-'}</p>
                    </div>
                    <div>
                      <span className="text-slate-400">Nama Aset:</span>
                      <p className="font-semibold text-slate-800">{risiko?.nama_aset_snapshot || '-'}</p>
                    </div>
                    <div>
                      <span className="text-slate-400">Kategori Aset:</span>
                      <p className="text-slate-700">{risiko?.kategori_snapshot || '-'}</p>
                    </div>
                    <div>
                      <span className="text-slate-400">Klasifikasi Informasi:</span>
                      <p className="text-slate-700 font-semibold">{risiko?.klasifikasi_snapshot || '-'}</p>
                    </div>
                    <div>
                      <span className="text-slate-400">Unit Pemilik:</span>
                      <p className="text-slate-700">{risiko?.unit_pemilik_snapshot || '-'}</p>
                    </div>
                    <div>
                      <span className="text-slate-400">Lokasi Penempatan:</span>
                      <p className="text-slate-700">{risiko?.lokasi_snapshot || '-'}</p>
                    </div>
                    <div className="col-span-2">
                      <span className="text-slate-400">Kondisi Fisik Terkini:</span>
                      <p className="font-bold text-[#88131B]">{risiko?.kondisi_snapshot || '-'}</p>
                    </div>
                  </CardContent>
                </Card>

                {/* Seksi Bukti Kondisi Aset */}
                <Card className="border border-slate-200 shadow-2xs">
                  <CardHeader className="py-3 px-4 bg-slate-50/80 border-b flex flex-row items-center justify-between">
                    <div>
                      <CardTitle className="text-xs font-bold text-slate-900">
                        Berkas Bukti Kondisi Aset
                      </CardTitle>
                      <CardDescription className="text-[11px]">
                        Foto fisik, log insiden, atau dokumen kondisi aset saat penilaian.
                      </CardDescription>
                    </div>
                    {isEditable && (
                      <Button
                        size="sm"
                        onClick={() => setBuktiModalOpen(true)}
                        className="h-7 text-xs bg-[#88131B] text-white"
                      >
                        <Plus className="w-3 h-3 mr-1" /> Unggah Bukti
                      </Button>
                    )}
                  </CardHeader>
                  <CardContent className="p-4">
                    {(!risiko?.bukti_kondisi_aset || risiko.bukti_kondisi_aset.length === 0) ? (
                      <p className="text-xs text-slate-400 italic text-center py-4">
                        Belum ada berkas bukti kondisi aset dilampirkan.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {risiko.bukti_kondisi_aset.map((b: any) => (
                          <div
                            key={b.id}
                            className="flex items-center justify-between p-2.5 rounded-lg border border-slate-100 bg-slate-50/50 text-xs"
                          >
                            <div>
                              <p className="font-medium text-slate-800">{b.keterangan || 'Lampiran Bukti'}</p>
                              <p className="text-[10px] text-slate-400 mt-0.5">
                                Diunggah pada: {b.created_at?.slice(0, 10) || '-'}
                              </p>
                            </div>
                            {b.dokumen_id && (
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => downloadAuthenticatedFile(`/dokumen/${b.dokumen_id}/download`, `Bukti-${b.id}`)}
                                className="h-7 text-xs text-[#88131B]"
                              >
                                <Download className="w-3.5 h-3.5 mr-1" /> Unduh
                              </Button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>
            )}

            {/* SEKSI 2: PENILAIAN RISIKO (INHEREN VS RESIDUAL) */}
            {activeTab === 'penilaian' && (
              <div className="space-y-6">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Evaluasi Tingkat Risiko (Inheren vs Residual)
                  </h3>
                  {isEditable && (!hasInheren || !hasResidual) && (
                    <Button
                      size="sm"
                      onClick={() => {
                        setSelectedK(null)
                        setSelectedD(null)
                        setPenilaianForm({
                          jenis_penilaian: !hasInheren ? 'INHEREN' : 'RESIDUAL',
                          alasan_kemungkinan: '',
                          alasan_dampak: '',
                          kesimpulan: '',
                        })
                        setPenilaianModalOpen(true)
                      }}
                      className="h-7 text-xs bg-[#88131B] text-white"
                    >
                      <Plus className="w-3 h-3 mr-1" />
                      Input Penilaian {!hasInheren ? 'Inheren' : 'Residual'}
                    </Button>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Kartu Inheren */}
                  <Card className="border border-slate-200">
                    <CardHeader className="py-2.5 px-4 bg-slate-50 border-b">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-800">1. Penilaian Inheren</span>
                        <Badge variant="outline" className="text-[10px] bg-slate-100">Sebelum Kontrol</Badge>
                      </div>
                    </CardHeader>
                    <CardContent className="p-4 space-y-2 text-xs">
                      {(() => {
                        const inh = penilaianList.find((p: any) => p.jenis_penilaian === 'INHEREN')
                        if (!inh) return <p className="text-slate-400 italic py-4 text-center">Belum dinilai</p>

                        return (
                          <>
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-slate-500">Kalkulasi &amp; Tingkat:</span>
                              <div className="flex items-center gap-1.5 font-bold flex-wrap justify-end">
                                <span className="tabular-nums text-xs text-slate-800">
                                  K{inh.matriks?.kemungkinan?.nilai ?? '-'} &times; D{inh.matriks?.dampak?.nilai ?? '-'} = Skor {inh.matriks?.skor ?? '-'}
                                </span>
                                {inh.matriks?.tingkat_risiko ? (
                                  <Badge className={`text-[10px] font-semibold border whitespace-nowrap ${getSpbeScoreLevel(inh.matriks.skor, inh.matriks.tingkat_risiko).badgeClass}`}>
                                    {inh.matriks.tingkat_risiko.nama}
                                  </Badge>
                                ) : (
                                  <Badge className="text-[10px] bg-[#88131B] text-white whitespace-nowrap">
                                    Tingkat
                                  </Badge>
                                )}
                              </div>
                            </div>
                            <div>
                              <span className="text-slate-500">Alasan Kemungkinan:</span>
                              <p className="text-slate-700 mt-0.5">{inh.alasan_kemungkinan}</p>
                            </div>
                            <div>
                              <span className="text-slate-500">Alasan Dampak:</span>
                              <p className="text-slate-700 mt-0.5">{inh.alasan_dampak}</p>
                            </div>
                            <div>
                              <span className="text-slate-500">Kesimpulan Evaluasi:</span>
                              <p className="text-slate-800 font-medium mt-0.5">{inh.kesimpulan}</p>
                            </div>
                          </>
                        )
                      })()}
                    </CardContent>
                  </Card>

                  {/* Kartu Residual */}
                  <Card className="border border-slate-200">
                    <CardHeader className="py-2.5 px-4 bg-slate-50 border-b">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-800">2. Penilaian Residual</span>
                        <Badge variant="outline" className="text-[10px] bg-emerald-50 text-emerald-800">Sesudah Kontrol</Badge>
                      </div>
                    </CardHeader>
                    <CardContent className="p-4 space-y-2 text-xs">
                      {(() => {
                        const res = penilaianList.find((p: any) => p.jenis_penilaian === 'RESIDUAL')
                        if (!res) return <p className="text-slate-400 italic py-4 text-center">Belum dinilai</p>

                        return (
                          <>
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-slate-500">Kalkulasi &amp; Tingkat:</span>
                              <div className="flex items-center gap-1.5 font-bold flex-wrap justify-end">
                                <span className="tabular-nums text-xs text-slate-800">
                                  K{res.matriks?.kemungkinan?.nilai ?? '-'} &times; D{res.matriks?.dampak?.nilai ?? '-'} = Skor {res.matriks?.skor ?? '-'}
                                </span>
                                {res.matriks?.tingkat_risiko ? (
                                  <Badge className={`text-[10px] font-semibold border whitespace-nowrap ${getSpbeScoreLevel(res.matriks.skor, res.matriks.tingkat_risiko).badgeClass}`}>
                                    {res.matriks.tingkat_risiko.nama}
                                  </Badge>
                                ) : (
                                  <Badge className="text-[10px] bg-emerald-700 text-white whitespace-nowrap">
                                    Tingkat
                                  </Badge>
                                )}
                              </div>
                            </div>
                            <div>
                              <span className="text-slate-500">Alasan Kemungkinan:</span>
                              <p className="text-slate-700 mt-0.5">{res.alasan_kemungkinan}</p>
                            </div>
                            <div>
                              <span className="text-slate-500">Alasan Dampak:</span>
                              <p className="text-slate-700 mt-0.5">{res.alasan_dampak}</p>
                            </div>
                            <div>
                              <span className="text-slate-500">Kesimpulan Evaluasi:</span>
                              <p className="text-slate-800 font-medium mt-0.5">{res.kesimpulan}</p>
                            </div>
                          </>
                        )
                      })()}
                    </CardContent>
                  </Card>
                </div>
              </div>
            )}

            {/* SEKSI 3: EVALUASI & KEPUTUSAN RISIKO */}
            {activeTab === 'evaluasi' && (
              <div className="space-y-6">
                {/* Rekomendasi Matriks */}
                <div className="p-4 rounded-xl border border-amber-200 bg-amber-50/50 flex items-start justify-between gap-4">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800">
                      Rekomendasi Matriks Evaluasi Risiko
                    </span>
                    <h4 className="text-base font-extrabold text-slate-900 mt-0.5">
                      Rekomendasi Keputusan:{' '}
                      <span className="text-[#88131B]">
                        {evaluasiData?.rekomendasi_keputusan || 'MODIFIKASI'}
                      </span>
                    </h4>
                    <p className="text-xs text-slate-600 mt-1">
                      Berdasarkan pemetaan skor residual pada matriks ISO 27005 metode aktif.
                    </p>
                  </div>

                  {canSubmitDecisionInDrawer && !isEditable && (
                    <Button
                      size="sm"
                      onClick={() => setKeputusanModalOpen(true)}
                      className="bg-[#88131B] text-white text-xs shrink-0"
                    >
                      Tetapkan Keputusan Risiko
                    </Button>
                  )}
                </div>

                {/* Status Keputusan Saat Ini */}
                <Card className="border border-slate-200 shadow-2xs">
                  <CardHeader className="py-3 px-4 bg-slate-50 border-b">
                    <CardTitle className="text-xs font-bold text-slate-900">
                      Keputusan Akhir Risiko
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="p-4 space-y-2 text-xs">
                    {risiko?.keputusan_risiko ? (
                      <div>
                        <Badge
                          className={`text-xs px-2.5 py-1 ${
                            risiko.keputusan_risiko.keputusan === 'TERIMA'
                              ? 'bg-emerald-700 text-white'
                              : 'bg-[#88131B] text-white'
                          }`}
                        >
                          Keputusan: {risiko.keputusan_risiko.keputusan}
                        </Badge>
                        <p className="text-slate-700 mt-2">
                          <strong>Alasan:</strong> {risiko.keputusan_risiko.alasan}
                        </p>
                      </div>
                    ) : (
                      <p className="text-slate-400 italic">
                        Belum ada keputusan risiko final yang ditetapkan oleh penelaah.
                      </p>
                    )}
                  </CardContent>
                </Card>
              </div>
            )}

            {/* SEKSI 4: KONTROL KEAMANAN & SOA */}
            {activeTab === 'soa' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="text-xs font-bold text-slate-900">
                      Statement of Applicability (SOA) Risiko Ini
                    </h4>
                    <p className="text-[11px] text-slate-500">
                      Daftar kontrol keamanan acuan dan dukungan SOP aktif penanganan ancaman.
                    </p>
                  </div>
                  {isEditable && (
                    <Button
                      size="sm"
                      onClick={() => setKontrolModalOpen(true)}
                      className="h-7 text-xs bg-[#88131B] text-white"
                    >
                      <Plus className="w-3 h-3 mr-1" /> Petakan Kontrol
                    </Button>
                  )}
                </div>

                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <Table>
                    <TableHeader className="bg-slate-50">
                      <TableRow>
                        <TableHead className="w-28 text-xs font-bold">Kode Kontrol</TableHead>
                        <TableHead className="text-xs font-bold">Nama Kontrol</TableHead>
                        <TableHead className="text-xs font-bold">Uraian Penerapan</TableHead>
                        <TableHead className="text-xs font-bold">Dukungan SOP</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {isSoaLoading ? (
                        <TableRow><TableCell colSpan={4}><Skeleton className="h-20 w-full" /></TableCell></TableRow>
                      ) : soaList.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={4} className="text-center py-8 text-slate-400 text-xs">
                            Belum ada kontrol keamanan yang dipetakan pada risiko ini.
                          </TableCell>
                        </TableRow>
                      ) : (
                        soaList.map((s: any) => (
                          <TableRow key={s.id} className="text-xs">
                            <TableCell className="font-mono font-bold">{s.kontrol?.kode_kontrol || '-'}</TableCell>
                            <TableCell className="font-medium text-slate-900">{s.kontrol?.nama || '-'}</TableCell>
                            <TableCell className="text-slate-600">{s.uraian_penerapan || '-'}</TableCell>
                            <TableCell className="text-slate-500">
                              {s.kontrol?.sop_terkait?.length > 0
                                ? s.kontrol.sop_terkait.map((sop: any) => sop.judul).join(', ')
                                : 'Tidak ada SOP'}
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* MODAL: INPUT PENILAIAN */}
      <Dialog open={penilaianModalOpen} onOpenChange={setPenilaianModalOpen}>
        <DialogContent className="sm:max-w-lg bg-white">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              Input Penilaian Risiko ({penilaianForm.jenis_penilaian})
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Pilih level Kemungkinan (K) dan Dampak (D) untuk menghitung skor dan tingkat risiko otomatis.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            {(isVersiMetodeListLoading || isMetodeConfigLoading) && (
              <p role="status" className="text-xs text-slate-500">
                Memuat konfigurasi matriks risiko...
              </p>
            )}
            {(isVersiMetodeListError || isMetodeConfigError) && (
              <div role="alert" className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                {(() => {
                  const error = isMetodeConfigError ? metodeConfigError : versiMetodeListError
                  const status = axios.isAxiosError(error) ? error.response?.status : undefined
                  const message = getApiErrorMessage(error, 'Gagal memuat konfigurasi matriks risiko.')
                  return status ? `HTTP ${status}: ${message}` : message
                })()}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] gap-3 items-start">
              {/* Pemilih Kemungkinan (K) */}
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
                    const isActive = selectedK === nilai
                    return (
                      <button
                        key={nilai}
                        type="button"
                        onClick={() => handleSelectKemungkinan(nilai)}
                        title={`${nilai} — ${nama}${skala?.deskripsi ? `: ${skala.deskripsi}` : ''}`}
                        aria-label={`Kemungkinan ${nilai}: ${nama}`}
                        className={`h-10 min-h-[40px] w-full flex items-center justify-center rounded-lg border text-sm font-bold leading-none tabular-nums transition-colors cursor-pointer ${
                          isActive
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
                      K{selectedK} — {selectedKemungkinan?.nama ?? `Skala Kemungkinan ${selectedK}`}
                    </p>
                    {selectedKemungkinan?.deskripsi && (
                      <p className="text-slate-500 mt-0.5">{selectedKemungkinan.deskripsi}</p>
                    )}
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-400">Pilih tingkat kemungkinan (1–{axes.kMax}).</p>
                )}
              </div>

              <div className="hidden sm:flex items-center justify-center pt-7 text-base font-bold text-slate-400">
                &times;
              </div>

              {/* Pemilih Dampak (D) */}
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
                    const isActive = selectedD === nilai
                    return (
                      <button
                        key={nilai}
                        type="button"
                        onClick={() => handleSelectDampak(nilai)}
                        title={`${nilai} — ${nama}${skala?.deskripsi ? `: ${skala.deskripsi}` : ''}`}
                        aria-label={`Dampak ${nilai}: ${nama}`}
                        className={`h-10 min-h-[40px] w-full flex items-center justify-center rounded-lg border text-sm font-bold leading-none tabular-nums transition-colors cursor-pointer ${
                          isActive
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
                      D{selectedD} — {selectedDampak?.nama ?? `Skala Dampak ${selectedD}`}
                    </p>
                    {selectedDampak?.deskripsi && (
                      <p className="text-slate-500 mt-0.5">{selectedDampak.deskripsi}</p>
                    )}
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-400">Pilih tingkat dampak (1–{axes.dMax}).</p>
                )}
              </div>
            </div>

            {/* Kartu Hasil Kalkulasi Live */}
            {selectedK !== null && selectedD !== null ? (
              <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs font-bold text-slate-900">
                    K{selectedK} ({selectedKemungkinan?.nama ?? `Skala Kemungkinan ${selectedK}`}) &times; D{selectedD} ({selectedDampak?.nama ?? `Skala Dampak ${selectedD}`}) = Skor {getSpbeMatrixScore(selectedK, selectedD, matriksList, axes.kMax, axes.dMax)}
                  </span>
                  {(() => {
                    const score = getSpbeMatrixScore(selectedK, selectedD, matriksList, axes.kMax, axes.dMax)
                    const riskStyle = getSpbeScoreLevel(
                      score,
                      matchedMatriksCell?.tingkat_risiko,
                      axes.maxScore,
                      tingkatRisikoList.length || undefined
                    )
                    return (
                      <Badge variant="outline" className={`text-xs font-semibold border whitespace-nowrap ${riskStyle.badgeClass}`}>
                        {matchedMatriksCell?.tingkat_risiko?.nama || riskStyle.label}
                      </Badge>
                    )
                  })()}
                </div>
                {matchedMatriksCell?.rekomendasi_keputusan && (
                  <p className="text-[11px] text-slate-600">
                    Rekomendasi keputusan: <strong className="text-slate-800">{matchedMatriksCell.rekomendasi_keputusan}</strong>
                  </p>
                )}
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/40 p-3 text-center text-[11px] text-slate-400">
                Pilih Kemungkinan (K) dan Dampak (D) untuk melihat hasil kalkulasi skor &amp; tingkat risiko.
              </div>
            )}

            <div>
              <label className="text-xs font-semibold text-slate-700">Alasan Kemungkinan *</label>
              <textarea
                rows={2}
                value={penilaianForm.alasan_kemungkinan}
                onChange={(e) => setPenilaianForm((prev) => ({ ...prev, alasan_kemungkinan: e.target.value }))}
                placeholder="Pertimbangan frekuensi atau kemudahan eksploitasi..."
                className="mt-1 w-full text-xs p-2 border border-slate-300 rounded-md"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700">Alasan Dampak *</label>
              <textarea
                rows={2}
                value={penilaianForm.alasan_dampak}
                onChange={(e) => setPenilaianForm((prev) => ({ ...prev, alasan_dampak: e.target.value }))}
                placeholder="Pertimbangan kerugian operasional, finansial, atau reputasi..."
                className="mt-1 w-full text-xs p-2 border border-slate-300 rounded-md"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700">Kesimpulan Evaluasi *</label>
              <Input
                value={penilaianForm.kesimpulan}
                onChange={(e) => setPenilaianForm((prev) => ({ ...prev, kesimpulan: e.target.value }))}
                placeholder="Ringkasan hasil evaluasi risiko..."
                className="mt-1 h-9 text-xs"
              />
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" size="sm" onClick={() => setPenilaianModalOpen(false)}>
              Batal
            </Button>
            <Button
              size="sm"
              onClick={() => createPenilaianMutation.mutate(penilaianForm)}
              disabled={
                createPenilaianMutation.isPending ||
                selectedK === null ||
                selectedD === null ||
                !penilaianForm.alasan_kemungkinan ||
                !penilaianForm.alasan_dampak ||
                !penilaianForm.kesimpulan
              }
              className="bg-[#88131B] text-white"
            >
              Simpan Penilaian
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: KEPUTUSAN RISIKO */}
      <Dialog open={keputusanModalOpen} onOpenChange={setKeputusanModalOpen}>
        <DialogContent className="sm:max-w-md bg-white">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              Tetapkan Keputusan Risiko
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div>
              <label className="text-xs font-semibold text-slate-700">Keputusan *</label>
              <Select
                value={keputusanForm.keputusan}
                onValueChange={(val: any) => setKeputusanForm((prev) => ({ ...prev, keputusan: val }))}
              >
                <SelectTrigger className="mt-1 h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="MODIFIKASI">MODIFIKASI (Perlu Tindakan Mitigasi)</SelectItem>
                  <SelectItem value="TERIMA">TERIMA (Risiko Masuk Toleransi)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {isKasubRole && (
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="usulkanCheckbox"
                  checked={keputusanForm.usulkan}
                  onChange={(e) => setKeputusanForm((prev) => ({ ...prev, usulkan: e.target.checked }))}
                  className="rounded text-[#88131B]"
                />
                <label htmlFor="usulkanCheckbox" className="text-xs text-slate-700 font-medium cursor-pointer">
                  Hanya simpan sebagai usulan Kasub (bukan penetapan final)
                </label>
              </div>
            )}

            <div>
              <label className="text-xs font-semibold text-slate-700">Alasan Keputusan *</label>
              <textarea
                rows={3}
                value={keputusanForm.alasan}
                onChange={(e) => setKeputusanForm((prev) => ({ ...prev, alasan: e.target.value }))}
                placeholder="Dasar pertimbangan perlakuan risiko..."
                className="mt-1 w-full text-xs p-2 border border-slate-300 rounded-md"
              />
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" size="sm" onClick={() => setKeputusanModalOpen(false)}>
              Batal
            </Button>
            <Button
              size="sm"
              onClick={() => createKeputusanMutation.mutate(keputusanForm)}
              disabled={createKeputusanMutation.isPending || !keputusanForm.alasan}
              className="bg-[#88131B] text-white"
            >
              Kirim
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: PETAKAN KONTROL */}
      <Dialog open={kontrolModalOpen} onOpenChange={setKontrolModalOpen}>
        <DialogContent className="sm:max-w-md bg-white">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              Petakan Kontrol Keamanan ke Risiko
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <label className="text-xs font-semibold text-slate-700">Pilih Kontrol Keamanan *</label>
              <Select
                value={kontrolForm.kontrol_id}
                onValueChange={(val) => setKontrolForm((prev) => ({ ...prev, kontrol_id: val }))}
              >
                <SelectTrigger className="mt-1 h-9 text-xs">
                  <SelectValue placeholder="Pilih Kontrol..." />
                </SelectTrigger>
                <SelectContent className="max-h-56">
                  {kontrolKeamananList.map((k: any) => (
                    <SelectItem key={k.id} value={String(k.id)}>
                      {k.kode_kontrol} — {k.nama}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">Uraian Penerapan *</label>
              <textarea
                rows={3}
                value={kontrolForm.uraian_penerapan}
                onChange={(e) => setKontrolForm((prev) => ({ ...prev, uraian_penerapan: e.target.value }))}
                placeholder="Bagaimana kontrol ini memitigasi kerentanan atau ancaman..."
                className="mt-1 w-full text-xs p-2 border border-slate-300 rounded-md"
              />
            </div>
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" size="sm" onClick={() => setKontrolModalOpen(false)}>Batal</Button>
            <Button
              size="sm"
              onClick={() => mapKontrolMutation.mutate(kontrolForm)}
              disabled={mapKontrolMutation.isPending || !kontrolForm.kontrol_id || !kontrolForm.uraian_penerapan}
              className="bg-[#88131B] text-white"
            >
              Simpan Kontrol
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: UNGGAH BUKTI KONDISI */}
      <Dialog open={buktiModalOpen} onOpenChange={setBuktiModalOpen}>
        <DialogContent className="sm:max-w-md bg-white">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              Unggah Bukti Kondisi Aset
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <label className="text-xs font-semibold text-slate-700">Pilih Berkas Bukti (Gambar / PDF) *</label>
              <input
                type="file"
                accept=".jpg,.jpeg,.png,.webp,.pdf"
                onChange={(e) => {
                  const file = e.target.files?.[0] || null
                  setBuktiForm((prev) => ({ ...prev, file }))
                }}
                className="mt-1 block w-full text-xs text-slate-500 file:mr-2 file:py-1 file:px-2 file:rounded file:border-0 file:text-xs file:bg-slate-100 file:text-slate-700 hover:file:bg-slate-200"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">Keterangan Bukti *</label>
              <Input
                value={buktiForm.keterangan}
                onChange={(e) => setBuktiForm((prev) => ({ ...prev, keterangan: e.target.value }))}
                placeholder="Contoh: Tangkapan layar celah patch server database..."
                className="mt-1 h-9 text-xs"
              />
            </div>
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" size="sm" onClick={() => setBuktiModalOpen(false)}>Batal</Button>
            <Button
              size="sm"
              onClick={() => addBuktiMutation.mutate(buktiForm)}
              disabled={addBuktiMutation.isPending || !buktiForm.file || !buktiForm.keterangan}
              className="bg-[#88131B] text-white"
            >
              Unggah Bukti
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default RisikoDetailDrawer
