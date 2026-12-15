import React, { useState } from 'react'
import { useQuery, keepPreviousData } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { api } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import { LIVE_POLL_FAST, LIVE_POLL_NORMAL } from '@/lib/realtime'
import { RiskHeatmap } from '@/components/risk/RiskHeatmap'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import type {
  ApiResponse,
  PaginatedResponse,
  DashboardSummaryData,
  HeatmapData,
  AsesmenRisikoItem,
  PeriodePenilaian,
  JenisPenilaianRisiko,
} from '@/types/simris'
import {
  Plus,
  ShieldCheck,
  AlertCircle,
  FileEdit,
  Clock,
  ArrowRight,
  ArrowUpRight,
  ClipboardList,
  CheckCircle2,
  Calendar,
  Sparkles,
} from 'lucide-react'

export const StaffBerandaPage: React.FC = () => {
  const { session } = useAuth()
  const [heatmapJenis, setHeatmapJenis] = useState<JenisPenilaianRisiko>('RESIDUAL')

  const unitNama = session?.role_scope?.unit_nama || 'Subbidang Operasional'
  const unitId = session?.role_scope?.unit_id

  // 1. Check Periode Penilaian Aktif
  const { data: activePeriodeList } = useQuery({
    queryKey: ['staff-periode-aktif'],
    refetchInterval: LIVE_POLL_NORMAL,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const res = await api.get<ApiResponse<PeriodePenilaian[]>>('/periode-penilaian', {
        params: { status: 'AKTIF' },
      })
      return res.data.data
    },
  })
  const activePeriode = activePeriodeList && activePeriodeList.length > 0 ? activePeriodeList[0] : null

  // 2. Fetch Summary Scope Subbidang Staff
  const { data: summaryData, isLoading: isSummaryLoading } = useQuery({
    queryKey: ['staff-dashboard-summary', unitId],
    refetchInterval: LIVE_POLL_FAST,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const params: Record<string, string | number> = {}
      if (unitId) params.unit_id = unitId
      const res = await api.get<ApiResponse<DashboardSummaryData>>('/dashboard/summary', {
        params,
      })
      return res.data.data
    },
  })

  // 3. Fetch Asesmen Terbaru Unit Saya
  const { data: asesmenResponse, isLoading: isAsesmenLoading } = useQuery({
    queryKey: ['staff-asesmen-terbaru', unitId],
    refetchInterval: LIVE_POLL_FAST,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const res = await api.get<PaginatedResponse<AsesmenRisikoItem>>('/asesmen', {
        params: { per_page: 5 },
      })
      return res.data
    },
  })

  // 4. Compact Heatmap Unit Saya
  const { data: heatmapData, isLoading: isHeatmapLoading } = useQuery({
    queryKey: ['staff-heatmap', unitId, heatmapJenis],
    refetchInterval: LIVE_POLL_FAST,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const params: Record<string, string | number> = {
        jenis_penilaian: heatmapJenis,
      }
      if (unitId) params.unit_id = unitId
      const res = await api.get<ApiResponse<HeatmapData>>('/dashboard/heatmap', {
        params,
      })
      return res.data.data
    },
  })

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'DRAFT':
        return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700">DRAFT</span>
      case 'DIKEMBALIKAN':
        return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-300">TINDAK LANJUT</span>
      case 'DIAJUKAN':
        return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#FDF8E8] text-[#9A7411] border border-[#C59B27]/40">DIAJUKAN</span>
      case 'DIREVIU':
        return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">DIREVIU</span>
      case 'DISAHKAN':
        return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">DISAHKAN</span>
      default:
        return <Badge variant="secondary" className="text-[10px] rounded-full">{status}</Badge>
    }
  }

  const butuhTindakLanjut =
    (summaryData?.ringkasan_asesmen?.DRAFT ?? 0) +
    (summaryData?.ringkasan_asesmen?.DIKEMBALIKAN ?? 0)

  return (
    <div className="space-y-6">
      {/* HERO GREETING BENTO CARD */}
      <div className="relative overflow-hidden rounded-3xl bg-white border border-slate-200/60 shadow-[0_2px_12px_-4px_rgba(15,23,42,0.05)] p-6 sm:p-8">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-[#7A0C12] flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#C59B27]" />
                Ruang Kerja Personel
              </span>
              <span className="text-xs text-slate-300">&bull;</span>
              <span className="text-xs text-slate-500 font-medium">{unitNama}</span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
              Selamat Bertugas, {session?.pegawai?.nama || session?.user?.username || 'Rekan Staff'}
            </h1>

            <p className="text-xs sm:text-sm text-slate-600 max-w-2xl leading-relaxed">
              Kelola inventaris risiko keamanan informasi unit kerja Anda. Pastikan setiap potensi ancaman telah diidentifikasi dan ditangani sesuai panduan ISO 27005.
            </p>

            {/* Indikator Periode Aktif */}
            <div className="pt-2 flex items-center gap-2 text-xs">
              {activePeriode ? (
                <div className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  <span>
                    Periode Aktif: <strong>{activePeriode.nama_periode || activePeriode.nama}</strong>
                  </span>
                </div>
              ) : (
                <div className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 font-medium">
                  <AlertCircle className="w-3.5 h-3.5 text-amber-600" />
                  <span>Belum ada periode penilaian terbuka untuk unit Anda.</span>
                </div>
              )}
            </div>
          </div>

          {/* CTA Utama Kapsul Maroon */}
          <div className="shrink-0 flex sm:flex-col justify-end">
            <Button
              asChild
              size="lg"
              className="btn-pill-primary h-11 px-6 text-xs font-semibold shadow-sm"
            >
              <Link to="/staff/asesmen" className="flex items-center gap-2">
                <Plus className="w-4 h-4" />
                Buat Asesmen Baru
              </Link>
            </Button>
          </div>
        </div>
      </div>

      {/* 3 STAT KARTU BENTO TERTUMPUK RINGKAS (INTERAKTIF) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        {/* Stat 1: Butuh Tindak Lanjut (Soft Rose #FDF2F3) */}
        <Link
          to="/staff/asesmen?status=TINDAK_LANJUT"
          aria-label="Lihat asesmen yang perlu tindak lanjut (Draft & Revisi)"
          className="group relative flex items-center justify-between gap-4 bg-[#FDF2F3] border border-[#7A0C12]/15 hover:border-[#7A0C12]/40 p-5 rounded-3xl shadow-2xs cursor-pointer transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7A0C12] focus-visible:ring-offset-2"
        >
          <div className="flex items-center gap-4 min-w-0">
            <div className="p-3 rounded-2xl bg-white text-[#7A0C12] shadow-2xs shrink-0">
              <FileEdit className="w-5 h-5 text-[#7A0C12]" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#7A0C12]">
                Perlu Tindak Lanjut
              </div>
              {isSummaryLoading ? (
                <Skeleton className="h-6 w-16 mt-1 rounded-full" />
              ) : (
                <div className="text-2xl font-extrabold text-slate-900 tabular-nums">
                  {butuhTindakLanjut}{' '}
                  <span className="text-xs font-normal text-slate-500">
                    (Draft &amp; Revisi)
                  </span>
                </div>
              )}
            </div>
          </div>
          <ArrowUpRight className="w-4 h-4 text-[#7A0C12]/60 group-hover:text-[#7A0C12] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all shrink-0 self-start" />
        </Link>

        {/* Stat 2: Mitigasi Sedang Berjalan (Soft Emas #FDF8E8) */}
        <Link
          to="/staff/mitigasi?status=SEDANG_DILAKSANAKAN"
          aria-label="Lihat rencana mitigasi unit yang sedang berjalan"
          className="group relative flex items-center justify-between gap-4 bg-[#FDF8E8] border border-[#E5C96B]/60 hover:border-[#C59B27] p-5 rounded-3xl shadow-2xs cursor-pointer transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C59B27] focus-visible:ring-offset-2"
        >
          <div className="flex items-center gap-4 min-w-0">
            <div className="p-3 rounded-2xl bg-white text-[#9A7411] shadow-2xs shrink-0">
              <ClipboardList className="w-5 h-5 text-[#9A7411]" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#8F6B10]">
                Mitigasi Unit Berjalan
              </div>
              {isSummaryLoading ? (
                <Skeleton className="h-6 w-16 mt-1 rounded-full" />
              ) : (
                <div className="text-2xl font-extrabold text-slate-900 tabular-nums">
                  {summaryData?.ringkasan_mitigasi?.sedang_dilaksanakan ?? 0}{' '}
                  <span className="text-xs font-normal text-slate-500">
                    {summaryData?.ringkasan_mitigasi?.overdue ? `(${summaryData.ringkasan_mitigasi.overdue} overdue)` : 'rencana'}
                  </span>
                </div>
              )}
            </div>
          </div>
          <ArrowUpRight className="w-4 h-4 text-[#9A7411]/60 group-hover:text-[#9A7411] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all shrink-0 self-start" />
        </Link>

        {/* Stat 3: Total Risiko Teridentifikasi (Deep Maroon) */}
        <Link
          to={
            (() => {
              const items = asesmenResponse?.data || []
              const targetAsesmen = items.find((a: any) => (a.risiko_count ?? 0) > 0) || items[0]
              return targetAsesmen ? `/staff/asesmen/${targetAsesmen.id}` : '/staff/asesmen'
            })()
          }
          aria-label="Lihat daftar risiko teridentifikasi pada asesmen unit"
          className="group relative flex items-center justify-between gap-4 bg-gradient-to-br from-[#5C080D] to-[#3B0408] hover:brightness-110 border border-transparent hover:border-[#E8C96A]/40 text-white p-5 rounded-3xl shadow-sm cursor-pointer transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E8C96A] focus-visible:ring-offset-2"
        >
          <div className="flex items-center gap-4 min-w-0">
            <div className="p-3 rounded-2xl bg-white/10 border border-[#C59B27]/40 text-[#F7E3A1] shrink-0">
              <ShieldCheck className="w-5 h-5 text-[#E8C96A]" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#E8C96A]">
                Risiko Teridentifikasi
              </div>
              {isSummaryLoading ? (
                <Skeleton className="h-6 w-16 mt-1 rounded-full bg-white/20" />
              ) : (
                <div className="text-2xl font-extrabold text-white tabular-nums">
                  {summaryData?.ringkasan_risiko?.total ?? 0}{' '}
                  <span className="text-xs font-normal text-white/70">item</span>
                </div>
              )}
            </div>
          </div>
          <ArrowUpRight className="w-4 h-4 text-[#E8C96A]/70 group-hover:text-[#E8C96A] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all shrink-0 self-start" />
        </Link>
      </div>

      {/* DUA KOLOM: ASESMEN TERBARU (CARD LIST) & COMPACT HEATMAP */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* KOLOM KIRI (7 cols): Daftar Asesmen Terbaru Unit Saya */}
        <div className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between px-1">
            <div>
              <h3 className="text-base font-extrabold text-slate-900 tracking-tight">
                Asesmen Terbaru Unit Saya
              </h3>
              <p className="text-xs text-slate-500">
                Daftar pengajuan risiko aktif di lingkungan {unitNama}
              </p>
            </div>
            <Button asChild variant="ghost" size="sm" className="btn-pill-secondary text-xs h-8 px-3">
              <Link to="/staff/asesmen" className="flex items-center gap-1">
                Lihat Semua <ArrowRight className="w-3.5 h-3.5 ml-1" />
              </Link>
            </Button>
          </div>

          {isAsesmenLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-20 w-full rounded-2xl" />
              <Skeleton className="h-20 w-full rounded-2xl" />
              <Skeleton className="h-20 w-full rounded-2xl" />
            </div>
          ) : asesmenResponse?.data && asesmenResponse.data.length > 0 ? (
            <div className="space-y-3">
              {asesmenResponse.data.map((item) => (
                <div
                  key={item.id}
                  className={`p-5 rounded-3xl border bg-white shadow-2xs transition hover:border-[#7A0C12]/40 ${
                    item.status === 'DIKEMBALIKAN' ? 'border-amber-300 bg-amber-50/20' : 'border-slate-200/60'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-slate-900 font-mono">
                          {item.seri?.kode || `Seri #${item.seri_asesmen_id}`} &bull; Versi {item.nomor_versi ?? item.versi ?? 1}
                        </span>
                        {getStatusBadge(item.status)}
                      </div>
                      <div className="text-xs text-slate-500 flex items-center gap-4">
                        <span className="flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5 text-slate-400" />
                          {item.periode?.nama_periode || item.periode_penilaian?.nama || 'Periode Berjalan'}
                        </span>
                        <span className="flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5 text-slate-400" />
                          Dibuat: {new Date(item.dibuat_pada || item.updated_at).toLocaleDateString('id-ID')}
                        </span>
                      </div>
                      {item.catatan && (
                        <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200/70 p-2.5 rounded-2xl mt-1.5">
                          <strong>Catatan Reviu:</strong> {item.catatan}
                        </p>
                      )}
                    </div>

                    <div className="pt-2 sm:pt-0 shrink-0">
                      <Button asChild size="sm" variant="outline" className="btn-pill-secondary text-xs h-8 px-4">
                        <Link to={`/staff/asesmen/${item.id}`}>Detail</Link>
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="bento-card border-dashed border-2 text-center p-12 bg-white/50">
              <p className="text-xs text-slate-500">
                Belum ada berkas asesmen risiko pada unit Anda. Silakan mulai dengan membuat draf baru.
              </p>
              <div className="pt-4">
                <Button asChild size="sm" className="btn-pill-primary text-xs h-8 px-4">
                  <Link to="/staff/asesmen" className="inline-flex items-center gap-1.5">
                    <Plus className="w-3.5 h-3.5" />
                    Buat Draf Asesmen
                  </Link>
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* KOLOM KANAN (5 cols): Heatmap Hasil Penilaian Risiko Unit */}
        <div className="lg:col-span-5">
          <div className="bento-card p-6 space-y-4">
            <div>
              <h3 className="text-base font-extrabold text-slate-900 tracking-tight">
                Peta Sebaran Risiko Unit
              </h3>
              <p className="text-xs text-slate-500">
                Heatmap hasil penilaian risiko spesifik Subbidang Anda
              </p>
            </div>
            <div>
              {isHeatmapLoading ? (
                <Skeleton className="h-60 w-full rounded-2xl" />
              ) : (
                <RiskHeatmap
                  matriks={heatmapData?.grid ?? heatmapData?.matriks ?? []}
                  jenisPenilaian={heatmapJenis}
                  onJenisChange={setHeatmapJenis}
                />
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
