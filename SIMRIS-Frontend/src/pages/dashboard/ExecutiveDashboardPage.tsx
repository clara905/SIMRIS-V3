import React, { useState } from 'react'
import { useQuery, keepPreviousData } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { api } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import { LIVE_POLL_FAST, LIVE_POLL_NORMAL } from '@/lib/realtime'
import { RiskHeatmap } from '@/components/risk/RiskHeatmap'
import { summarizeThreeTierCounts, getRiskLevelStyle, type RiskTierCode } from '@/lib/riskColor'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { sortUnitsHierarchically, formatUnitOptionLabel } from '@/lib/unitSort'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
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
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip as RechartsTooltip,
  Legend as RechartsLegend,
  PieChart,
  Pie,
  Cell,
} from 'recharts'
import type {
  ApiResponse,
  PaginatedResponse,
  DashboardSummaryData,
  HeatmapData,
  HeatmapMatriksCell,
  JenisPenilaianRisiko,
  UnitOrganisasi,
  PeriodePenilaian,
} from '@/types/simris'
import {
  ShieldAlert,
  Database,
  ClipboardList,
  AlertOctagon,
  RefreshCw,
  ArrowRight,
  UserCheck,
  Inbox,
  Clock,
  Layers,
  BarChart3,
  Calendar,
  Building2,
  FileCheck2,
  Activity,
  FileText,
  AlertTriangle,
  Users,
} from 'lucide-react'

export const ExecutiveDashboardPage: React.FC = () => {
  const { session } = useAuth()
  const role = session?.active_role || 'SUPER_ADMIN'
  const isSuperAdmin = role === 'SUPER_ADMIN'
  const isAdminSatker = role === 'ADMIN_SATKER'
  const isKasub = role === 'KASUB'
  const activeUnitName = session?.role_scope?.unit_nama
  const isGovernanceEligible = isSuperAdmin || isAdminSatker

  // Filter Bar State
  const [selectedUnit, setSelectedUnit] = useState<string>('ALL')
  const [selectedPeriode, setSelectedPeriode] = useState<string>('ALL')
  const [jenisPenilaian, setJenisPenilaian] = useState<JenisPenilaianRisiko>('RESIDUAL')
  const [selectedRiskTier, setSelectedRiskTier] = useState<RiskTierCode | null>(null)
  const [selectedHeatmapCell, setSelectedHeatmapCell] = useState<HeatmapMatriksCell | null>(null)

  // Multi-Dashboard Perspective Tabs
  const [activeTab, setActiveTab] = useState<'eksekutif' | 'analitik' | 'aset_mitigasi' | 'tata_kelola'>('eksekutif')

  // 1. Fetch Units for Filter (Terisolasi Sesuai Role)
  const { data: unitsData = [] } = useQuery({
    queryKey: ['filter-units'],
    queryFn: async () => {
      const res = await api.get<ApiResponse<UnitOrganisasi[]>>('/unit-organisasi')
      return res.data.data
    },
  })

  // 2. Fetch Periode for Filter
  const { data: periodeData = [] } = useQuery({
    queryKey: ['filter-periode'],
    queryFn: async () => {
      const res = await api.get<ApiResponse<PeriodePenilaian[]>>('/periode-penilaian')
      return res.data.data
    },
  })

  // 3. Fetch Dashboard Summary (Dipanggil untuk semua tab sebagai fondasi KPI)
  const {
    data: summaryData,
    isLoading: isSummaryLoading,
    refetch: refetchSummary,
    isRefetching: isSummaryRefetching,
    dataUpdatedAt,
  } = useQuery({
    queryKey: ['dashboard-summary', selectedUnit, selectedPeriode],
    refetchInterval: LIVE_POLL_FAST,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const params: Record<string, string> = {}
      if (selectedUnit !== 'ALL') params.unit_id = selectedUnit
      if (selectedPeriode !== 'ALL') params.periode_id = selectedPeriode
      const res = await api.get<ApiResponse<DashboardSummaryData>>('/dashboard/summary', { params })
      return res.data.data
    },
  })

  // 4. Fetch Heatmap Data (Tab Eksekutif)
  const {
    data: heatmapData,
    isLoading: isHeatmapLoading,
    refetch: refetchHeatmap,
  } = useQuery({
    queryKey: ['dashboard-heatmap', selectedUnit, selectedPeriode, jenisPenilaian],
    enabled: activeTab === 'eksekutif',
    refetchInterval: LIVE_POLL_FAST,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const params: Record<string, string> = { jenis_penilaian: jenisPenilaian }
      if (selectedUnit !== 'ALL') params.unit_id = selectedUnit
      if (selectedPeriode !== 'ALL') params.periode_id = selectedPeriode
      const res = await api.get<ApiResponse<HeatmapData>>('/dashboard/heatmap', { params })
      return res.data.data
    },
  })

  // 5. Fetch Asesmen Terbaru (Tab Eksekutif & Tab Analitik)
  const { data: asesmenList = [] } = useQuery({
    queryKey: ['dashboard-asesmen-terbaru', selectedUnit, selectedPeriode],
    enabled: activeTab === 'eksekutif' || activeTab === 'analitik',
    refetchInterval: LIVE_POLL_FAST,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const params: Record<string, any> = { per_page: 5 }
      if (selectedUnit !== 'ALL') params.unit_id = selectedUnit
      if (selectedPeriode !== 'ALL') params.periode_id = selectedPeriode
      const res = await api.get<PaginatedResponse<any>>('/asesmen', { params })
      return res.data.data || []
    },
  })

  // 6. Fetch Log Audit Terbaru (Khusus SUPER_ADMIN)
  const { data: logAuditList = [] } = useQuery({
    queryKey: ['dashboard-log-audit-terbaru'],
    enabled: isSuperAdmin && (activeTab === 'eksekutif' || activeTab === 'tata_kelola'),
    refetchInterval: LIVE_POLL_FAST,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const res = await api.get<PaginatedResponse<any>>('/log-audit', { params: { per_page: 5 } })
      return res.data.data || []
    },
  })

  // 7. Fetch Aset Terbaru (Tab Aset & Mitigasi)
  const { data: asetSummaryData = [] } = useQuery({
    queryKey: ['dashboard-aset-recent', selectedUnit],
    enabled: activeTab === 'aset_mitigasi',
    refetchInterval: LIVE_POLL_NORMAL,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const params: Record<string, any> = { per_page: 5 }
      if (selectedUnit !== 'ALL') params.unit_id = selectedUnit
      const res = await api.get<PaginatedResponse<any>>('/aset', { params })
      return res.data.data || []
    },
  })

  // 8. Fetch Pengguna List untuk Tab Tata Kelola
  const { data: usersCountData } = useQuery({
    queryKey: ['dashboard-users-count'],
    enabled: isGovernanceEligible && activeTab === 'tata_kelola',
    refetchInterval: LIVE_POLL_NORMAL,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const res = await api.get<PaginatedResponse<any>>('/administrasi/pengguna', { params: { per_page: 50 } })
      return res.data
    },
  })

  const handleRefresh = () => {
    refetchSummary()
    if (activeTab === 'eksekutif') refetchHeatmap()
  }

  const inherenTierCounts = summarizeThreeTierCounts(summaryData?.ringkasan_risiko?.inheren)
  const residualTierCounts = summarizeThreeTierCounts(summaryData?.ringkasan_risiko?.residual)

  // Data Grouped Bar Chart Risiko: Inheren vs Residual (3 Tingkatan: High, Middle, Low)
  const risikoChartData = [
    {
      level: 'High',
      Inheren: inherenTierCounts.high,
      Residual: residualTierCounts.high,
    },
    {
      level: 'Middle',
      Inheren: inherenTierCounts.middle,
      Residual: residualTierCounts.middle,
    },
    {
      level: 'Low',
      Inheren: inherenTierCounts.low,
      Residual: residualTierCounts.low,
    },
  ]

  // Data Donut Chart Status Asesmen
  const asesmenStatusData = [
    { name: 'Draft', value: summaryData?.ringkasan_asesmen?.DRAFT ?? 0, color: '#94A3B8' },
    { name: 'Diajukan', value: summaryData?.ringkasan_asesmen?.DIAJUKAN ?? 0, color: '#C59B27' },
    { name: 'Direviu', value: summaryData?.ringkasan_asesmen?.DIREVIU ?? 0, color: '#F97316' },
    { name: 'Dikembalikan', value: summaryData?.ringkasan_asesmen?.DIKEMBALIKAN ?? 0, color: '#EF4444' },
    { name: 'Disahkan', value: summaryData?.ringkasan_asesmen?.DISAHKAN ?? 0, color: '#16A34A' },
  ].filter((item) => item.value > 0)

  // Data Bar Chart Klasifikasi Aset
  const asetKlasifikasiData = (summaryData?.ringkasan_aset?.per_klasifikasi || []).map((k) => ({
    name: k.nama,
    jumlah: k.jumlah,
  }))

  const activePeriode = periodeData.find((p) => p.status === 'AKTIF')

  return (
    <div className="space-y-6">
      {/* ------------------------------------------------------------- */}
      {/* TOP HEADER & FILTER BAR                                       */}
      {/* ------------------------------------------------------------- */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white p-6 rounded-xl border border-slate-200/80 shadow-xs">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900">
              {isKasub ? 'Dashboard Subbidang / Seksi' : 'Dashboard Eksekutif SIMRIS'}
            </h2>
            {isKasub && activeUnitName ? (
              <Badge className="bg-rose-50 text-[#7A0C12] border border-rose-200 font-semibold text-xs px-2.5 py-0.5 rounded-full gap-1.5">
                <Building2 className="w-3 h-3" />
                {activeUnitName}
              </Badge>
            ) : (
              <span className="h-2 w-2 rounded-full bg-[#C59B27]" />
            )}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {isKasub
              ? 'Ringkasan profil risiko Subbidang, antrean review asesmen, progres mitigasi, dan distribusi Low / Middle / High'
              : 'Pusat monitoring profil risiko keamanan informasi, status mitigasi, dan tata kelola unit'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Unit Filter */}
          <div className="w-56">
            <Select value={selectedUnit} onValueChange={setSelectedUnit}>
              <SelectTrigger className="h-10 text-xs rounded-full bg-slate-50 border-slate-200">
                <SelectValue placeholder="Semua Unit Organisasi" />
              </SelectTrigger>
              <SelectContent className="rounded-2xl">
                <SelectItem value="ALL">Semua Unit Kerja</SelectItem>
                {sortUnitsHierarchically(unitsData).map((u) => (
                  <SelectItem key={u.id} value={String(u.id)}>
                    {formatUnitOptionLabel(u, false)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Periode Filter */}
          <div className="w-44">
            <Select value={selectedPeriode} onValueChange={setSelectedPeriode}>
              <SelectTrigger className="h-10 text-xs rounded-full bg-slate-50 border-slate-200">
                <SelectValue placeholder="Semua Periode" />
              </SelectTrigger>
              <SelectContent className="rounded-2xl">
                <SelectItem value="ALL">Semua Periode</SelectItem>
                {periodeData.map((p) => (
                  <SelectItem key={p.id} value={String(p.id)}>
                    {p.nama} ({p.tahun})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Live Sync Status & Manual Trigger */}
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-slate-400 tabular-nums">
              Sync: {dataUpdatedAt ? new Date(dataUpdatedAt).toLocaleTimeString('id-ID') : 'Live'}
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={handleRefresh}
              disabled={isSummaryRefetching}
              className="h-10 px-3.5 text-xs text-slate-600 hover:text-slate-900 rounded-full cursor-pointer bg-white border-slate-200 shadow-2xs"
              title="Segarkan data seketika"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSummaryRefetching ? 'animate-spin text-[#88131B]' : ''}`} />
            </Button>
          </div>
        </div>
      </div>

      {/* ------------------------------------------------------------- */}
      {/* SEGMENTED TAB SWITCHER (4 PERSPEKTIF MULTI-DASHBOARD)         */}
      {/* ------------------------------------------------------------- */}
      <div className="flex items-center gap-1.5 p-1 rounded-full bg-slate-200/50 border border-slate-200/60 overflow-x-auto shadow-inner w-fit">
        <button
          type="button"
          onClick={() => setActiveTab('eksekutif')}
          className={`flex items-center gap-2 px-5 py-2 rounded-full text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
            activeTab === 'eksekutif'
              ? 'bg-[#7A0C12] text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-950 hover:bg-white/60'
          }`}
        >
          <Activity className="w-3.5 h-3.5" />
          <span>Ringkasan Eksekutif</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('analitik')}
          className={`flex items-center gap-2 px-5 py-2 rounded-full text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
            activeTab === 'analitik'
              ? 'bg-[#7A0C12] text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-950 hover:bg-white/60'
          }`}
        >
          <BarChart3 className="w-3.5 h-3.5" />
          <span>Analitik Risiko &amp; Asesmen</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('aset_mitigasi')}
          className={`flex items-center gap-2 px-5 py-2 rounded-full text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
            activeTab === 'aset_mitigasi'
              ? 'bg-[#7A0C12] text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-950 hover:bg-white/60'
          }`}
        >
          <Database className="w-3.5 h-3.5" />
          <span>Aset, SOP &amp; Mitigasi</span>
        </button>

        {isGovernanceEligible && (
          <button
            type="button"
            onClick={() => setActiveTab('tata_kelola')}
            className={`flex items-center gap-2 px-5 py-2 rounded-full text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
              activeTab === 'tata_kelola'
                ? 'bg-[#7A0C12] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-950 hover:bg-white/60'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            <span>Tata Kelola &amp; Organisasi</span>
          </button>
        )}
      </div>

      {/* ------------------------------------------------------------- */}
      {/* HERO KPI ROW (4 KARTU BENTO MODERN)                           */}
      {/* ------------------------------------------------------------- */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* KPI 1: Aset Aktif */}
        <Card className="rounded-3xl border border-slate-200/60 shadow-[0_2px_12px_-4px_rgba(15,23,42,0.05)] bg-white relative overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-1 bg-[#7A0C12]" />
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Aset Informasi Aktif
            </CardTitle>
            <div className="p-2 rounded-2xl bg-[#FDF2F3] text-[#7A0C12]">
              <Database className="w-4 h-4" />
            </div>
          </CardHeader>
          <CardContent className="space-y-1">
            {isSummaryLoading ? (
              <Skeleton className="h-8 w-20 rounded-full" />
            ) : (
              <div className="text-3xl font-extrabold text-slate-900 tabular-nums">
                {summaryData?.ringkasan_aset?.total_aktif ?? 0}
              </div>
            )}
            <p className="text-[11px] text-slate-500 truncate">
              {summaryData?.ringkasan_aset?.per_klasifikasi?.length ?? 0} kategori klasifikasi informasi
            </p>
          </CardContent>
        </Card>

        {/* KPI 2: Siklus Asesmen */}
        <Card className="rounded-3xl border border-slate-200/60 shadow-[0_2px_12px_-4px_rgba(15,23,42,0.05)] bg-white relative overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-1 bg-[#C59B27]" />
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Siklus Asesmen
            </CardTitle>
            <div className="p-2 rounded-2xl bg-[#FCF8E8] text-[#855B09]">
              <ShieldAlert className="w-4 h-4 text-[#C59B27]" />
            </div>
          </CardHeader>
          <CardContent className="space-y-1">
            {isSummaryLoading ? (
              <Skeleton className="h-8 w-20 rounded-full" />
            ) : (
              <div className="text-3xl font-extrabold text-slate-900 tabular-nums">
                {summaryData?.ringkasan_asesmen?.total ?? 0}
                <span className="text-xs font-normal text-slate-500 ml-1.5">berkas</span>
              </div>
            )}
            <div className="flex items-center gap-1.5 text-[11px]">
              <span className="text-amber-700 font-semibold">{summaryData?.ringkasan_asesmen?.DIAJUKAN ?? 0} diajukan</span>
              <span className="text-slate-300">&bull;</span>
              <span className="text-green-700 font-semibold">{summaryData?.ringkasan_asesmen?.DISAHKAN ?? 0} sah</span>
            </div>
          </CardContent>
        </Card>

        {/* KPI 3: Profil Risiko Temuan */}
        <Card className="rounded-3xl border border-slate-200/60 shadow-[0_2px_12px_-4px_rgba(15,23,42,0.05)] bg-white relative overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-1 bg-[#F97316]" />
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Total Risiko Temuan
            </CardTitle>
            <div className="p-2 rounded-2xl bg-orange-50 text-orange-600">
              <AlertOctagon className="w-4 h-4" />
            </div>
          </CardHeader>
          <CardContent className="space-y-1">
            {isSummaryLoading ? (
              <Skeleton className="h-8 w-20 rounded-full" />
            ) : (
              <div className="text-3xl font-extrabold text-slate-900 tabular-nums">
                {summaryData?.ringkasan_risiko?.total ?? 0}
                <span className="text-xs font-normal text-slate-500 ml-1.5">item</span>
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2 text-[11px] pt-1">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 font-semibold tabular-nums">
                High: {residualTierCounts.high}
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 font-semibold tabular-nums">
                Middle: {residualTierCounts.middle}
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold tabular-nums">
                Low: {residualTierCounts.low}
              </span>
            </div>
          </CardContent>
        </Card>

        {/* KPI 4: Mitigasi Selesai */}
        <Card className="rounded-3xl border border-slate-200/60 shadow-[0_2px_12px_-4px_rgba(15,23,42,0.05)] bg-white relative overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-1 bg-emerald-600" />
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Progres Mitigasi
            </CardTitle>
            <div className="p-2 rounded-2xl bg-emerald-50 text-emerald-700">
              <ClipboardList className="w-4 h-4" />
            </div>
          </CardHeader>
          <CardContent className="space-y-2">
            {isSummaryLoading ? (
              <Skeleton className="h-8 w-20 rounded-full" />
            ) : (
              <div className="text-3xl font-extrabold text-slate-900 tabular-nums">
                {summaryData?.ringkasan_mitigasi?.persentase_selesai ?? 0}%
              </div>
            )}
            <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
              <div
                className="bg-[#7A0C12] h-1.5 rounded-full transition-all"
                style={{ width: `${Math.min(summaryData?.ringkasan_mitigasi?.persentase_selesai ?? 0, 100)}%` }}
              />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* ------------------------------------------------------------- */}
      {/* TAB 1: RINGKASAN EKSEKUTIF                                    */}
      {/* ------------------------------------------------------------- */}
      {activeTab === 'eksekutif' && (
        <div className="space-y-6">
          {/* Baris Utama 2 Kolom: Heatmap (7/12) vs Antrean & Chart Bar (5/12) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Kolom Kiri: Heatmap 5x5 */}
            <div className="lg:col-span-7">
              <Card className="rounded-xl border border-slate-200/80 shadow-xs bg-white h-full">
                <CardContent className="p-6 space-y-4">
                  {isHeatmapLoading ? (
                    <div className="space-y-3">
                      <Skeleton className="h-6 w-48 rounded-full" />
                      <Skeleton className="h-64 w-full rounded-2xl" />
                    </div>
                  ) : (
                    <>
                      <RiskHeatmap
                        matriks={heatmapData?.matriks || []}
                        jenisPenilaian={jenisPenilaian}
                        onJenisChange={(jenis) => {
                          setJenisPenilaian(jenis)
                          setSelectedHeatmapCell(null)
                        }}
                        selectedTier={selectedRiskTier}
                        selectedCell={
                          selectedHeatmapCell
                            ? {
                                kemungkinan: selectedHeatmapCell.kemungkinan?.nilai ?? 0,
                                dampak: selectedHeatmapCell.dampak?.nilai ?? 0,
                              }
                            : null
                        }
                        onCellClick={(cell) => {
                          const isSame =
                            selectedHeatmapCell?.kemungkinan?.nilai === cell.kemungkinan?.nilai &&
                            selectedHeatmapCell?.dampak?.nilai === cell.dampak?.nilai
                          setSelectedHeatmapCell(isSame ? null : cell)
                          setSelectedRiskTier(isSame ? null : getRiskLevelStyle(cell.tingkat_risiko, cell.skor).tier)
                        }}
                        onTierClick={(tier) => {
                          setSelectedRiskTier(tier)
                          setSelectedHeatmapCell(null)
                        }}
                      />

                      {(selectedRiskTier || selectedHeatmapCell) && (
                        <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200/80 text-xs">
                          <div className="flex flex-wrap items-center gap-2 text-slate-700">
                            <span className="font-semibold">Filter Aktif:</span>
                            {selectedHeatmapCell ? (
                              <span>
                                Sel K{selectedHeatmapCell.kemungkinan?.nilai} &times; D{selectedHeatmapCell.dampak?.nilai} (Skor {selectedHeatmapCell.skor}) &bull;{' '}
                                <strong>{selectedHeatmapCell.jumlah_risiko} risiko</strong>
                              </span>
                            ) : (
                              <span>
                                Tingkat <strong>{selectedRiskTier}</strong> ({jenisPenilaian})
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            <Link
                              to="/asesmen"
                              className="font-semibold text-[#7A0C12] hover:underline inline-flex items-center gap-1"
                            >
                              Lihat Asesmen <ArrowRight className="w-3 h-3" />
                            </Link>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedRiskTier(null)
                                setSelectedHeatmapCell(null)
                              }}
                              className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-600 hover:text-slate-900 cursor-pointer"
                            >
                              Reset
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Kolom Kanan: Antrean Tindakan + Bar Chart Perbandingan */}
            <div className="lg:col-span-5 space-y-5">
              {/* Card 1: Antrean Tindakan Diperlukan */}
              <Card className="rounded-3xl border border-slate-200/60 shadow-[0_2px_12px_-4px_rgba(15,23,42,0.05)] bg-white">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <Clock className="w-4 h-4 text-[#7A0C12]" />
                    <span>Antrean Tindakan Diperlukan</span>
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2.5">
                  {(role === 'KASUB' || role === 'KABID' || role === 'KASATKER') && (
                    <Link
                      to="/asesmen/antrean-review"
                      className="flex items-center justify-between p-3.5 rounded-2xl border border-slate-100 hover:border-[#7A0C12]/40 hover:bg-[#FDF2F3]/40 transition group"
                    >
                      <div className="flex items-center gap-3">
                        <div className="p-2 rounded-xl bg-[#FDF2F3] text-[#7A0C12]">
                          <Inbox className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="text-xs font-bold text-slate-900 group-hover:text-[#7A0C12]">
                            Review Asesmen Risiko
                          </div>
                          <div className="text-[11px] text-slate-500">Tahap wewenang {role}</div>
                        </div>
                      </div>
                      <Badge variant="default" className="bg-[#7A0C12] text-xs font-bold tabular-nums rounded-full px-2.5">
                        {summaryData?.antrean_tindakan?.asesmen_menunggu_review ?? 0}
                      </Badge>
                    </Link>
                  )}

                  {isGovernanceEligible && (
                    <Link
                      to="/administrasi/pengguna"
                      className="flex items-center justify-between p-3.5 rounded-2xl border border-slate-100 hover:border-[#7A0C12]/40 hover:bg-[#FDF2F3]/40 transition group"
                    >
                      <div className="flex items-center gap-3">
                        <div className="p-2 rounded-xl bg-[#FCF8E8] text-[#855B09]">
                          <UserCheck className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="text-xs font-bold text-slate-900 group-hover:text-[#7A0C12]">
                            Pengajuan Akun Baru
                          </div>
                          <div className="text-[11px] text-slate-500">Menunggu persetujuan</div>
                        </div>
                      </div>
                      <Badge variant="accent" className="text-xs font-bold tabular-nums rounded-full px-2.5">
                        {summaryData?.antrean_tindakan?.pengajuan_akun_menunggu ?? 0}
                      </Badge>
                    </Link>
                  )}

                  {isAdminSatker && (
                    <Link
                      to="/mutasi"
                      className="flex items-center justify-between p-3 rounded-xl border border-slate-200 hover:border-[#88131B]/50 hover:bg-[#FDF2F3]/40 transition group"
                    >
                      <div className="flex items-center gap-2.5">
                        <div className="p-2 rounded-lg bg-blue-50 text-blue-700">
                          <Layers className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="text-xs font-bold text-slate-800 group-hover:text-[#88131B]">
                            Mutasi Masuk Satker
                          </div>
                          <div className="text-[11px] text-slate-500">Permohonan pemindahan</div>
                        </div>
                      </div>
                      <Badge variant="outline" className="text-xs font-bold tabular-nums">
                        {summaryData?.antrean_tindakan?.pengajuan_pemindahan_menunggu ?? 0}
                      </Badge>
                    </Link>
                  )}
                </CardContent>
              </Card>

              {/* Card 2: Grouped Bar Chart Inheren vs Residual */}
              <Card className="border-slate-200 shadow-2xs">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-bold text-slate-900">
                    Perbandingan Risiko: Inheren vs Residual
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Efektivitas kontrol menurunkan derajat risiko
                  </CardDescription>
                </CardHeader>
                <CardContent className="h-56 pt-2">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={risikoChartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                      <XAxis dataKey="level" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                      <RechartsTooltip contentStyle={{ fontSize: 12, borderRadius: 8 }} />
                      <RechartsLegend wrapperStyle={{ fontSize: 11 }} />
                      <Bar dataKey="Inheren" fill="#F97316" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="Residual" fill="#16A34A" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>
            </div>
          </div>

          {/* Baris Bawah: Feed Pembaruan & Asesmen Terkini */}
          <Card className="border-slate-200 shadow-2xs">
            <CardHeader className="flex flex-row items-center justify-between pb-3">
              <div>
                <CardTitle className="text-sm font-bold text-slate-900">
                  {isSuperAdmin ? 'Aktivitas & Log Audit Terkini' : 'Asesmen Risiko Terbaru'}
                </CardTitle>
                <CardDescription className="text-xs">
                  {isSuperAdmin ? 'Catatan mutasi sistem terkini' : 'Berkas penilaian risiko unit kerja aktif'}
                </CardDescription>
              </div>
              <Button asChild variant="ghost" size="sm" className="text-xs text-[#88131B] hover:text-[#6E0E15]">
                <Link to={isSuperAdmin ? '/log-audit' : '/asesmen-risiko'} className="flex items-center gap-1">
                  Lihat Semua <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </Button>
            </CardHeader>
            <CardContent>
              {isSuperAdmin ? (
                <div className="space-y-2">
                  {logAuditList.map((log: any) => (
                    <div key={log.id} className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs">
                      <div className="space-y-0.5">
                        <div className="font-bold text-slate-800">
                          {log.pelaku?.username || log.pelaku_nama || 'System'}{' '}
                          <span className="font-normal text-slate-500">melakukan</span>{' '}
                          <span className="font-mono text-[#88131B]">{log.aksi}</span>
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono">
                          Target: {log.entitas} #{log.entitas_id}
                        </div>
                      </div>
                      <span className="text-[11px] text-slate-400 font-mono">
                        {log.waktu ? new Date(log.waktu).toLocaleString('id-ID') : '-'}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="space-y-2">
                  {asesmenList.map((a: any) => (
                    <div key={a.id} className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs">
                      <div>
                        <div className="font-bold text-slate-900">
                          Seri #{a.seri_asesmen_id} &bull; Versi {a.versi}
                        </div>
                        <div className="text-[11px] text-slate-500">{a.unit_organisasi?.nama || 'Unit'}</div>
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusBadge status={a.status} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* TAB 2: ANALITIK RISIKO & ASESMEN                               */}
      {/* ------------------------------------------------------------- */}
      {activeTab === 'analitik' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Donut Chart Status Asesmen */}
            <Card className="lg:col-span-6 border-slate-200 shadow-2xs">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-bold text-slate-900">
                  Distribusi Status Berkas Asesmen
                </CardTitle>
                <CardDescription className="text-xs">
                  Tahapan siklus hidup asesmen risiko aktif
                </CardDescription>
              </CardHeader>
              <CardContent className="h-64 pt-2">
                {asesmenStatusData.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={asesmenStatusData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={55}
                        outerRadius={80}
                        paddingAngle={3}
                        label={({ name, value }) => `${name}: ${value}`}
                      >
                        {asesmenStatusData.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={entry.color} />
                        ))}
                      </Pie>
                      <RechartsTooltip />
                    </PieChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="flex items-center justify-center h-full text-xs text-slate-400">
                    Belum ada data asesmen aktif.
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Periode Penilaian Aktif Card */}
            <Card className="lg:col-span-6 border-slate-200 shadow-2xs">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-bold text-slate-900">
                  Periode Penilaian Aktif
                </CardTitle>
                <CardDescription className="text-xs">
                  Siklus jadwal pelaksanaan evaluasi risiko tahun berjalan
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 pt-2 text-xs">
                {activePeriode ? (
                  <div className="p-4 rounded-xl bg-[#FCF8E8] border border-[#E5C96B] space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-extrabold text-sm text-[#855B09]">
                        {activePeriode.nama} ({activePeriode.tahun})
                      </span>
                      <StatusBadge status="AKTIF" />
                    </div>
                    <div className="text-slate-700 space-y-1">
                      <p><strong>Rentang:</strong> {activePeriode.tanggal_mulai} s.d. {activePeriode.tanggal_selesai}</p>
                      <p><strong>Cakupan:</strong> {activePeriode.unit_organisasi?.nama || 'Seluruh Satker'}</p>
                    </div>
                  </div>
                ) : (
                  <div className="p-4 rounded-xl bg-slate-50 border text-slate-500">
                    Tidak ada periode penilaian dengan status AKTIF saat ini.
                  </div>
                )}

                <div className="space-y-1">
                  <span className="text-[11px] font-bold text-slate-500 uppercase">Periode Lainnya:</span>
                  <div className="space-y-1">
                    {periodeData.slice(0, 3).map((p) => (
                      <div key={p.id} className="flex items-center justify-between p-2 rounded-lg bg-slate-50 text-xs">
                        <span>{p.nama} ({p.tahun})</span>
                        <StatusBadge status={p.status} />
                      </div>
                    ))}
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Tabel Asesmen Terbaru */}
          <Card className="border-slate-200 shadow-2xs">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-bold text-slate-900">
                Daftar Asesmen Risiko Terbaru
              </CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Seri &amp; Versi</TableHead>
                    <TableHead>Unit Organisasi</TableHead>
                    <TableHead>Periode</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Aksi</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {asesmenList.map((a: any) => (
                    <TableRow key={a.id}>
                      <TableCell className="font-bold text-xs">Seri #{a.seri_asesmen_id} v{a.versi}</TableCell>
                      <TableCell className="text-xs">{a.unit_organisasi?.nama || '-'}</TableCell>
                      <TableCell className="text-xs">{a.periode_penilaian?.nama || '-'}</TableCell>
                      <TableCell><StatusBadge status={a.status} /></TableCell>
                      <TableCell className="text-right">
                        <Button asChild size="sm" variant="ghost" className="h-7 text-xs text-[#88131B]">
                          <Link to="/asesmen-risiko">Lihat</Link>
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* TAB 3: ASET, SOP & MITIGASI                                   */}
      {/* ------------------------------------------------------------- */}
      {activeTab === 'aset_mitigasi' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Chart Sebaran Klasifikasi Aset */}
            <Card className="lg:col-span-7 border-slate-200 shadow-2xs">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-bold text-slate-900">
                  Sebaran Aset per Klasifikasi Informasi
                </CardTitle>
                <CardDescription className="text-xs">
                  Tingkat sensitivitas aset informasi yang dilindungi
                </CardDescription>
              </CardHeader>
              <CardContent className="h-64 pt-2">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={asetKlasifikasiData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                    <RechartsTooltip contentStyle={{ fontSize: 12, borderRadius: 8 }} />
                    <Bar dataKey="jumlah" fill="#88131B" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            {/* Status Kesehatan Mitigasi */}
            <Card className="lg:col-span-5 border-slate-200 shadow-2xs">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-bold text-slate-900">
                  Kesehatan Rencana Penanganan
                </CardTitle>
                <CardDescription className="text-xs">
                  Indikator penyelesaian mitigasi dan risiko tertunda
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 pt-2 text-xs">
                <div className="p-4 rounded-xl bg-slate-50 border space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700">Persentase Tuntas</span>
                    <span className="font-bold text-slate-900">{summaryData?.ringkasan_mitigasi?.persentase_selesai ?? 0}%</span>
                  </div>
                  <div className="w-full bg-slate-200 rounded-full h-2">
                    <div
                      className="bg-green-600 h-2 rounded-full"
                      style={{ width: `${Math.min(summaryData?.ringkasan_mitigasi?.persentase_selesai ?? 0, 100)}%` }}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="p-3 rounded-xl bg-blue-50 border border-blue-100">
                    <div className="text-[10px] text-blue-700 font-bold uppercase">Sedang Berjalan</div>
                    <div className="text-2xl font-extrabold text-blue-900 mt-1">
                      {summaryData?.ringkasan_mitigasi?.sedang_dilaksanakan ?? 0}
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-green-50 border border-green-100">
                    <div className="text-[10px] text-green-700 font-bold uppercase">Selesai</div>
                    <div className="text-2xl font-extrabold text-green-900 mt-1">
                      {summaryData?.ringkasan_mitigasi?.selesai ?? 0}
                    </div>
                  </div>
                </div>

                {(summaryData?.ringkasan_mitigasi?.overdue ?? 0) > 0 && (
                  <div className="p-3 rounded-xl bg-red-50 border border-red-200 flex items-center gap-2.5 text-red-800">
                    <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                    <span>
                      Terdapat <strong>{summaryData?.ringkasan_mitigasi?.overdue}</strong> rencana penanganan yang telah melewati tenggat waktu (overdue).
                    </span>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Baris Bawah: Aset Terbaru & Pintasan SOP */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <Card className="lg:col-span-7 border-slate-200 shadow-2xs">
              <CardHeader className="flex flex-row items-center justify-between pb-3">
                <CardTitle className="text-sm font-bold text-slate-900">Aset Informasi Terbaru</CardTitle>
                <Button asChild variant="ghost" size="sm" className="text-xs text-[#88131B]">
                  <Link to="/aset">Katalog Lengkap &rarr;</Link>
                </Button>
              </CardHeader>
              <CardContent>
                <div className="space-y-2 text-xs">
                  {asetSummaryData.map((aset: any) => (
                    <div key={aset.idx || aset.id} className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                      <div>
                        <div className="font-bold text-slate-800">{aset.nama_aset}</div>
                        <div className="text-[10px] font-mono text-slate-400">Kode: {aset.kode_aset}</div>
                      </div>
                      <StatusBadge status={aset.status} />
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card className="lg:col-span-5 border-slate-200 shadow-2xs">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-bold text-slate-900">Kontrol Keamanan &amp; SOP</CardTitle>
                <CardDescription className="text-xs">Standar operasional prosedur pengamanan unit</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="p-3 rounded-xl bg-slate-50 border flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <FileCheck2 className="w-4 h-4 text-[#88131B]" />
                    <span className="font-semibold text-slate-800">Kontrol Keamanan Unit</span>
                  </div>
                  <Button asChild size="sm" variant="outline" className="h-7 text-xs">
                    <Link to="/kontrol-keamanan">Akses</Link>
                  </Button>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <FileText className="w-4 h-4 text-[#C59B27]" />
                    <span className="font-semibold text-slate-800">Dokumen Bukti Dukung</span>
                  </div>
                  <Button asChild size="sm" variant="outline" className="h-7 text-xs">
                    <Link to="/dokumen">Akses</Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* TAB 4: TATA KELOLA & ORGANISASI (SUPER_ADMIN & ADMIN_SATKER)   */}
      {/* ------------------------------------------------------------- */}
      {isGovernanceEligible && activeTab === 'tata_kelola' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="border-slate-200 p-4">
              <div className="text-[11px] font-bold text-slate-500 uppercase">Total Unit Organisasi</div>
              <div className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">
                {unitsData.length}
              </div>
            </Card>
            <Card className="border-slate-200 p-4">
              <div className="text-[11px] font-bold text-slate-500 uppercase">Pengguna Aktif</div>
              <div className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">
                {usersCountData?.meta?.total ?? '-'}
              </div>
            </Card>
            <Card className="border-slate-200 p-4">
              <div className="text-[11px] font-bold text-slate-500 uppercase">Pengajuan Akun Menunggu</div>
              <div className="text-2xl font-extrabold text-amber-600 mt-1 tabular-nums">
                {summaryData?.antrean_tindakan?.pengajuan_akun_menunggu ?? 0}
              </div>
            </Card>
            <Card className="border-slate-200 p-4">
              <div className="text-[11px] font-bold text-slate-500 uppercase">Mutasi Masuk Menunggu</div>
              <div className="text-2xl font-extrabold text-blue-600 mt-1 tabular-nums">
                {summaryData?.antrean_tindakan?.pengajuan_pemindahan_menunggu ?? 0}
              </div>
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <Card className="lg:col-span-6 border-slate-200 shadow-2xs">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-bold text-slate-900">
                  Tindakan Cepat Tata Kelola
                </CardTitle>
                <CardDescription className="text-xs">
                  Akses langsung modul administrasi pengguna dan struktur unit
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5 text-xs">
                <Link
                  to="/unit-organisasi"
                  className="flex items-center justify-between p-3 rounded-xl border hover:border-[#88131B]/40 transition"
                >
                  <div className="flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-[#88131B]" />
                    <span className="font-semibold text-slate-800">Hierarki Unit Organisasi</span>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                </Link>

                <Link
                  to="/administrasi/pengguna"
                  className="flex items-center justify-between p-3 rounded-xl border hover:border-[#88131B]/40 transition"
                >
                  <div className="flex items-center gap-2">
                    <Users className="w-4 h-4 text-[#C59B27]" />
                    <span className="font-semibold text-slate-800">Pengajuan Akun &amp; Penetapan Peran</span>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                </Link>

                <Link
                  to="/mutasi"
                  className="flex items-center justify-between p-3 rounded-xl border hover:border-[#88131B]/40 transition"
                >
                  <div className="flex items-center gap-2">
                    <UserCheck className="w-4 h-4 text-blue-600" />
                    <span className="font-semibold text-slate-800">Persetujuan Mutasi Personel</span>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                </Link>
              </CardContent>
            </Card>

            <Card className="lg:col-span-6 border-slate-200 shadow-2xs">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-bold text-slate-900">
                  {isSuperAdmin ? 'Audit Sistem Terbaru' : 'Permohonan Masuk'}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs space-y-2">
                {isSuperAdmin ? (
                  logAuditList.map((l: any) => (
                    <div key={l.id} className="p-2.5 rounded-lg bg-slate-50 border text-xs flex justify-between">
                      <div>
                        <strong>{l.pelaku?.username || 'System'}</strong> &bull; {l.aksi}
                      </div>
                      <span className="text-[10px] font-mono text-slate-400">
                        {l.waktu ? new Date(l.waktu).toLocaleTimeString('id-ID') : '-'}
                      </span>
                    </div>
                  ))
                ) : (
                  <div className="p-4 rounded-xl bg-slate-50 text-slate-500 text-center">
                    Gunakan tab Permohonan Masuk pada modul Mutasi atau Pengajuan Akun untuk memproses persetujuan.
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </div>
  )
}
