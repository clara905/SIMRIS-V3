import React, { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { LIVE_POLL_NORMAL, invalidateSimrisDomains } from '@/lib/realtime';
import {
  buildFlexibleMatrixPreset,
  buildMatrixLegend,
  extractMatrixAxes,
  getSpbeMatrixScore,
  getSpbeScoreLevel,
  type SpbeLevelStyle,
} from '@/lib/spbeMatrix';
import { MethodConfiguratorDialog } from '@/components/risk/MethodConfiguratorDialog';
import { api } from '@/lib/api';
import { downloadAuthenticatedFile } from '@/lib/download';
import { useAuth } from '@/context/AuthContext';
import { toast } from 'sonner';
import { 
  Sliders, 
  ShieldAlert, 
  Lock, 
  Plus, 
  Layers, 
  Edit3, 
  Grid, 
  ChevronRight,
  ChevronDown,
  Sparkles,
  Info,
  Trash2,
  FolderPlus,
  FolderEdit,
  Tag,
  Eye,
  Pencil,
  Download,
  FileText,
  Upload,
  X
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';

function formatFrozenDateId(raw?: string | null): string {
  if (!raw) return '';
  const normalized = raw.includes('T') ? raw : raw.replace(' ', 'T');
  const d = new Date(normalized);
  if (isNaN(d.getTime())) return raw;

  const tanggal = d.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${tanggal}, ${hh}:${mm} WIB`;
}

export const MetodeRisikoPage: React.FC = () => {
  const { session } = useAuth();
  const queryClient = useQueryClient();
  const isSuperAdmin = session?.active_role === 'SUPER_ADMIN';

  const [activeTab, setActiveTab] = useState<'versi' | 'master'>('versi');
  const [selectedVersiId, setSelectedVersiId] = useState<number | null>(null);
  const [hoveredCell, setHoveredCell] = useState<{
    kNilai: number;
    kNama: string;
    dNilai: number;
    dNama: string;
    skor: number;
    tingkatNama: string;
    rekomendasi: string;
    levelStyle: SpbeLevelStyle;
  } | null>(null);

  // Modals
  const [isCreateVersiOpen, setIsCreateVersiOpen] = useState(false);
  const [isConfigureOpen, setIsConfigureOpen] = useState(false);
  const [newVersi, setNewVersi] = useState({ kode_versi: '', nama: '', deskripsi: '' });

  // --- QUERY VERSI METODE RISIKO ---
  const { data: versiList, isLoading: isVersiLoading } = useQuery({
    queryKey: ['metode-risiko'],
    placeholderData: keepPreviousData,
    refetchInterval: LIVE_POLL_NORMAL,
    queryFn: async () => {
      const res = await api.get('/metode-risiko');
      return res.data?.data || [];
    },
  });

  // Default select first version
  React.useEffect(() => {
    if (versiList && versiList.length > 0 && !selectedVersiId) {
      setSelectedVersiId(versiList[0].id);
    }
  }, [versiList, selectedVersiId]);

  // Detail Versi
  const { data: detailVersi, isLoading: isDetailLoading } = useQuery({
    queryKey: ['metode-risiko', selectedVersiId],
    placeholderData: keepPreviousData,
    refetchInterval: LIVE_POLL_NORMAL,
    queryFn: async () => {
      if (!selectedVersiId) return null;
      const res = await api.get(`/metode-risiko/${selectedVersiId}`);
      return res.data?.data || null;
    },
    enabled: !!selectedVersiId,
  });

  // Mutasi Create Draft
  const createVersiMutation = useMutation({
    mutationFn: async (data: typeof newVersi) => {
      const res = await api.post('/metode-risiko', data);
      return res.data;
    },
    onSuccess: (res) => {
      toast.success('Draft metode risiko berhasil dibuat');
      setIsCreateVersiOpen(false);
      setNewVersi({ kode_versi: '', nama: '', deskripsi: '' });
      invalidateSimrisDomains(queryClient, ['metode-risiko', 'dashboard']);
      if (res?.data?.id) setSelectedVersiId(res.data.id);
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Gagal membuat draft metode');
    },
  });

  // Mutasi Freeze
  const freezeMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await api.post(`/metode-risiko/${id}/bekukan`);
      return res.data;
    },
    onSuccess: () => {
      toast.success('Metode risiko berhasil dibekukan (immutable)');
      invalidateSimrisDomains(queryClient, ['metode-risiko', 'dashboard']);
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Gagal membekukan metode');
    },
  });

  // Mutasi Konfigurasi Standar 5x5 SPBE Cepat untuk Draft
  const applyStandardConfigMutation = useMutation({
    mutationFn: async (id: number) => {
      const payload = buildFlexibleMatrixPreset(5, 5, 'SPBE');
      const res = await api.put(`/metode-risiko/${id}/konfigurasi`, payload);
      return res.data;
    },
    onSuccess: () => {
      toast.success('Konfigurasi matriks standar 5x5 SPBE berhasil diterapkan ke draft');
      invalidateSimrisDomains(queryClient, ['metode-risiko', 'dashboard']);
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Gagal menerapkan konfigurasi');
    },
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900">Metode & Master Risiko</h1>
          <p className="text-sm text-gray-500 mt-1">
            Konfigurasi parameter penilaian risiko ISO 27005 serta katalog ancaman, kerentanan, dan standar kontrol.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {activeTab === 'versi' && isSuperAdmin && (
            <Button 
              onClick={() => setIsCreateVersiOpen(true)}
              className="bg-[#88131B] hover:bg-[#701016] text-white shadow-sm"
            >
              <Plus className="w-4 h-4 mr-2" />
              Buat Draft Versi Baru
            </Button>
          )}
        </div>
      </div>

      {/* Main Tabs */}
      <div className="flex border-b border-gray-200">
        <button
          onClick={() => setActiveTab('versi')}
          className={`pb-3 px-4 text-sm font-medium border-b-2 transition-colors flex items-center gap-2 ${
            activeTab === 'versi'
              ? 'border-[#88131B] text-[#88131B]'
              : 'border-transparent text-gray-500 hover:text-gray-700'
          }`}
        >
          <Sliders className="w-4 h-4" />
          Versi &amp; Matriks Risiko
        </button>
        <button
          onClick={() => setActiveTab('master')}
          className={`pb-3 px-4 text-sm font-medium border-b-2 transition-colors flex items-center gap-2 ${
            activeTab === 'master'
              ? 'border-[#88131B] text-[#88131B]'
              : 'border-transparent text-gray-500 hover:text-gray-700'
          }`}
        >
          <ShieldAlert className="w-4 h-4" />
          Master Risiko
        </button>
      </div>

      {/* TAB CONTENT 1: VERSI & MATRIKS */}
      {activeTab === 'versi' && (
        <div className="space-y-5 w-full">
          {/* 1. Horizontal Version Pill Bar */}
          <div className="flex items-center gap-2 overflow-x-auto p-2 bg-slate-50/80 border border-slate-200/80 rounded-2xl shadow-2xs scrollbar-none">
            {isVersiLoading ? (
              <div className="flex items-center gap-2">
                {[1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-9 w-44 rounded-full" />
                ))}
              </div>
            ) : versiList?.length === 0 ? (
              <span className="text-xs text-slate-400 px-3 py-1.5">Belum ada versi metode risiko.</span>
            ) : (
              versiList?.map((v: any) => {
                const isSelected = selectedVersiId === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => {
                      setSelectedVersiId(v.id);
                      setHoveredCell(null);
                    }}
                    className={`group inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-medium whitespace-nowrap transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-[#7A0C12] text-white shadow-xs ring-1 ring-[#7A0C12]'
                        : 'bg-white border border-slate-200/80 text-slate-700 hover:border-[#7A0C12]/40 hover:bg-slate-50'
                    }`}
                  >
                    <span className="font-bold tracking-tight">{v.kode_versi}</span>
                    <span className={`text-[11px] max-w-[180px] truncate ${isSelected ? 'text-white/85' : 'text-slate-500'}`}>
                      {v.nama}
                    </span>
                    {v.dibekukan ? (
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                          isSelected
                            ? 'bg-white/15 text-[#E8C96A]'
                            : 'bg-emerald-50 text-emerald-700 border border-emerald-200/80'
                        }`}
                      >
                        <Lock className="w-2.5 h-2.5" />
                        Dibekukan
                      </span>
                    ) : (
                      <span
                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                          isSelected
                            ? 'bg-amber-400 text-amber-950'
                            : 'bg-amber-50 text-amber-700 border border-amber-200/80'
                        }`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${isSelected ? 'bg-amber-900' : 'bg-amber-500'}`} />
                        Draft
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>

          {/* 2. Detail Versi & Matriks (Lebar Penuh) */}
          <div className="w-full">
            {isDetailLoading ? (
              <Card className="p-6 rounded-2xl">
                <Skeleton className="h-8 w-1/3 mb-4" />
                <Skeleton className="h-64 w-full" />
              </Card>
            ) : !detailVersi ? (
              <Card className="p-12 text-center text-slate-400 rounded-2xl">
                Pilih salah satu versi metode risiko untuk melihat detail konfigurasi matriks.
              </Card>
            ) : (
              <div className="space-y-6">
                <Card className="border border-slate-200/90 shadow-2xs bg-white rounded-2xl overflow-hidden">
                  <CardHeader className="py-5 px-6 border-b border-slate-100 bg-gradient-to-b from-slate-50/60 to-transparent">
                    <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                      <div className="space-y-2">
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <CardTitle className="text-lg font-bold text-slate-900 tracking-tight">
                            {detailVersi.kode_versi} — {detailVersi.nama}
                          </CardTitle>
                          {detailVersi.dibekukan ? (
                            <Badge className="bg-emerald-50 text-emerald-800 border-emerald-200/80 text-[11px] font-semibold px-2.5 py-0.5 rounded-full">
                              <Lock className="w-3 h-3 mr-1 text-emerald-600" />
                              Dibekukan • Immutable
                            </Badge>
                          ) : (
                            <Badge className="bg-amber-50 text-amber-800 border-amber-200/80 text-[11px] font-semibold px-2.5 py-0.5 rounded-full">
                              <Edit3 className="w-3 h-3 mr-1 text-amber-600" />
                              Draft Aktif
                            </Badge>
                          )}
                        </div>

                        {detailVersi.deskripsi && (
                          <p className="text-sm text-slate-500 max-w-3xl leading-relaxed">
                            {detailVersi.deskripsi}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0 md:pt-0.5">
                        {detailVersi.dibekukan && detailVersi.dibekukan_pada && (
                          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 text-slate-600 text-[11px] font-medium border border-slate-200/80">
                            <Lock className="w-3 h-3 text-slate-400" />
                            Dibekukan {formatFrozenDateId(detailVersi.dibekukan_pada)}
                          </span>
                        )}

                        {isSuperAdmin && !detailVersi.dibekukan && (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setIsConfigureOpen(true)}
                              className="rounded-full text-xs border-[#7A0C12]/30 text-[#7A0C12] bg-[#7A0C12]/5 hover:bg-[#7A0C12]/10 shadow-2xs h-8 px-3.5"
                            >
                              <Sliders className="w-3.5 h-3.5 mr-1.5" />
                              Atur Dimensi &amp; Matriks
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => applyStandardConfigMutation.mutate(detailVersi.id)}
                              disabled={applyStandardConfigMutation.isPending}
                              className="rounded-full text-xs border-amber-300 text-amber-900 bg-amber-50/50 hover:bg-amber-100 shadow-2xs h-8 px-3.5"
                            >
                              <Sparkles className="w-3.5 h-3.5 mr-1.5 text-amber-600" />
                              Preset 5×5 SPBE
                            </Button>
                            <Button
                              size="sm"
                              onClick={() => {
                                if (confirm('Apakah Anda yakin ingin membekukan metode ini? Setelah dibekukan, konfigurasi parameter tidak dapat diubah lagi.')) {
                                  freezeMutation.mutate(detailVersi.id);
                                }
                              }}
                              disabled={freezeMutation.isPending}
                              className="rounded-full text-xs bg-[#7A0C12] hover:bg-[#5C080D] text-white shadow-2xs h-8 px-3.5"
                            >
                              <Lock className="w-3.5 h-3.5 mr-1.5" />
                              Bekukan Metode
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                  </CardHeader>

                  <CardContent className="p-6 space-y-8">
                    {(() => {
                      const axes = extractMatrixAxes(
                        detailVersi.skala_kemungkinan,
                        detailVersi.skala_dampak,
                        detailVersi.matriks
                      );
                      const legendItems = buildMatrixLegend(
                        detailVersi.matriks,
                        detailVersi.tingkat_risiko,
                        axes.maxScore
                      );
                      const totalTiers = detailVersi.tingkat_risiko?.length || legendItems.length;

                      return (
                        <>
                    {/* Skala Kemungkinan & Skala Dampak */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                      {/* Skala Kemungkinan */}
                      <div className="border border-slate-200/80 rounded-2xl p-5 bg-white shadow-2xs">
                        <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-100">
                          <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
                            <span className="w-2.5 h-2.5 rounded-full bg-[#7A0C12]"></span>
                            Skala Kemungkinan (1–{axes.kMax})
                          </h4>
                          <span className="text-[11px] text-slate-400 font-medium">Kriteria Frekuensi</span>
                        </div>
                        <div className="divide-y divide-slate-100">
                          {detailVersi.skala_kemungkinan?.map((k: any) => (
                            <div key={k.id || k.nilai} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                              <span className="w-6 h-6 rounded-lg bg-slate-100 text-slate-800 font-bold tabular-nums text-xs flex items-center justify-center shrink-0 border border-slate-200/80 mt-0.5">
                                {k.nilai}
                              </span>
                              <div className="flex-1 min-w-0">
                                <div className="text-sm font-semibold text-slate-900">{k.nama}</div>
                                {k.deskripsi && (
                                  <p className="text-xs text-slate-500 leading-relaxed mt-0.5">
                                    {k.deskripsi}
                                  </p>
                                )}
                              </div>
                            </div>
                          ))}
                          {(!detailVersi.skala_kemungkinan || detailVersi.skala_kemungkinan.length === 0) && (
                            <div className="text-xs text-slate-400 italic py-4 text-center">Belum dikonfigurasi</div>
                          )}
                        </div>
                      </div>

                      {/* Skala Dampak */}
                      <div className="border border-slate-200/80 rounded-2xl p-5 bg-white shadow-2xs">
                        <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-100">
                          <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
                            <span className="w-2.5 h-2.5 rounded-full bg-[#C59B27]"></span>
                            Skala Dampak (1–{axes.dMax})
                          </h4>
                          <span className="text-[11px] text-slate-400 font-medium">Kriteria Dampak</span>
                        </div>
                        <div className="divide-y divide-slate-100">
                          {detailVersi.skala_dampak?.map((d: any) => (
                            <div key={d.id || d.nilai} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                              <span className="w-6 h-6 rounded-lg bg-slate-100 text-slate-800 font-bold tabular-nums text-xs flex items-center justify-center shrink-0 border border-slate-200/80 mt-0.5">
                                {d.nilai}
                              </span>
                              <div className="flex-1 min-w-0">
                                <div className="text-sm font-semibold text-slate-900">{d.nama}</div>
                                {d.deskripsi && (
                                  <p className="text-xs text-slate-500 leading-relaxed mt-0.5">
                                    {d.deskripsi}
                                  </p>
                                )}
                              </div>
                            </div>
                          ))}
                          {(!detailVersi.skala_dampak || detailVersi.skala_dampak.length === 0) && (
                            <div className="text-xs text-slate-400 italic py-4 text-center">Belum dikonfigurasi</div>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Matriks Visual Fleksibel + Inspector */}
                    <div className="space-y-3.5">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                            <Grid className="w-4 h-4 text-[#7A0C12]" />
                            Matriks Pemetaan Risiko {axes.kValuesAsc.length}×{axes.dValuesAsc.length}
                          </h4>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            Kombinasi nilai Kemungkinan (vertikal K1–K{axes.kMax}) dan Dampak (horizontal D1–D{axes.dMax}) menentukan tingkat keparahan risiko.
                          </p>
                        </div>
                        <span className="text-[11px] text-slate-400 italic">
                          Arahkan atau klik sel untuk melihat rincian kalkulasi
                        </span>
                      </div>

                      {detailVersi.matriks && detailVersi.matriks.length > 0 ? (
                        <div className="space-y-3">
                          <div className="overflow-x-auto p-4 border border-slate-200/80 rounded-2xl bg-white shadow-2xs">
                            <div
                              className="min-w-[520px] grid gap-2 text-center text-xs"
                              style={{
                                gridTemplateColumns: `112px repeat(${axes.dValuesAsc.length}, minmax(0, 1fr))`,
                              }}
                            >
                              {/* Pojok Kiri Atas */}
                              <div className="p-2 font-bold text-slate-400 flex flex-col items-center justify-center bg-slate-50/70 rounded-xl border border-slate-100 min-w-0">
                                <span className="text-xs font-extrabold text-slate-600">K \ D</span>
                                <span className="text-[10px] text-slate-400 font-normal">Kemh \ Damp</span>
                              </div>

                              {/* Header Kolom Dampak Dinamis */}
                              {axes.dValuesAsc.map((d) => {
                                const skalaD = detailVersi.skala_dampak?.find((sd: any) => Number(sd.nilai) === d);
                                return (
                                  <div key={d} className="p-2 bg-slate-50 rounded-xl border border-slate-100 flex flex-col items-center justify-center min-w-0">
                                    <span className="text-xs font-extrabold text-slate-800">D{d}</span>
                                    <span className="text-[10px] font-normal text-slate-400 line-clamp-1 w-full px-1 mt-0.5">
                                      {skalaD?.nama || `Dampak ${d}`}
                                    </span>
                                  </div>
                                );
                              })}

                              {/* Baris Kemungkinan Dinamis (K max turun ke K min) */}
                              {axes.kValuesDesc.map((k) => {
                                const skalaK = detailVersi.skala_kemungkinan?.find((sk: any) => Number(sk.nilai) === k);
                                return (
                                  <React.Fragment key={k}>
                                    {/* Header Baris Kemungkinan */}
                                    <div className="p-2 bg-slate-50 rounded-xl border border-slate-100 flex flex-col items-center justify-center min-w-0">
                                      <span className="text-xs font-extrabold text-slate-800">K{k}</span>
                                      <span className="text-[10px] font-normal text-slate-400 line-clamp-1 w-full px-1 mt-0.5">
                                        {skalaK?.nama || `Kemungkinan ${k}`}
                                      </span>
                                    </div>

                                    {/* Sel Matriks Dinamis */}
                                    {axes.dValuesAsc.map((d) => {
                                      const cell = detailVersi.matriks.find(
                                        (m: any) => Number(m.kemungkinan?.nilai) === k && Number(m.dampak?.nilai) === d
                                      );
                                      const skalaD = detailVersi.skala_dampak?.find((sd: any) => Number(sd.nilai) === d);
                                      const skor = getSpbeMatrixScore(k, d, detailVersi.matriks, axes.kMax, axes.dMax);
                                      const levelStyle = getSpbeScoreLevel(skor, cell?.tingkat_risiko, axes.maxScore, totalTiers);
                                      const tingkatNama = cell?.tingkat_risiko?.nama || levelStyle.label;
                                      const rekomendasi = cell?.rekomendasi_keputusan || (skor >= Math.ceil(axes.maxScore * 0.6) ? 'MODIFIKASI' : 'TERIMA');

                                      const isSelectedCell = hoveredCell?.kNilai === k && hoveredCell?.dNilai === d;

                                      const selectCell = () =>
                                        setHoveredCell({
                                          kNilai: k,
                                          kNama: skalaK?.nama || `Kemungkinan ${k}`,
                                          dNilai: d,
                                          dNama: skalaD?.nama || `Dampak ${d}`,
                                          skor,
                                          tingkatNama,
                                          rekomendasi,
                                          levelStyle,
                                        });

                                      return (
                                        <div
                                          key={`${k}-${d}`}
                                          onMouseEnter={selectCell}
                                          onClick={selectCell}
                                          className={`p-2.5 rounded-xl border flex flex-col items-center justify-center shadow-xs transition-transform duration-150 cursor-pointer hover:scale-[1.02] ${levelStyle.cellClass} ${
                                            isSelectedCell ? 'ring-2 ring-slate-900 scale-[1.03] z-10' : ''
                                          }`}
                                        >
                                          <span className="tabular-nums text-base font-bold leading-none mb-1">
                                            {skor}
                                          </span>
                                          <span className="text-[10px] leading-tight font-semibold tracking-wide text-center px-1">
                                            {tingkatNama}
                                          </span>
                                        </div>
                                      );
                                    })}
                                  </React.Fragment>
                                );
                              })}
                            </div>
                          </div>

                          {/* Interactive Cell Inspector Bar */}
                          {hoveredCell ? (
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-3 rounded-2xl bg-[#FFFBFB] border border-[#7A0C12]/20 text-xs text-slate-800 shadow-2xs">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-bold text-[#7A0C12]">
                                  K{hoveredCell.kNilai} ({hoveredCell.kNama}) × D{hoveredCell.dNilai} ({hoveredCell.dNama})
                                </span>
                                <span className="text-slate-300">→</span>
                                <span className="font-extrabold text-slate-900 tabular-nums">
                                  Skor {hoveredCell.skor}
                                </span>
                                <span
                                  className={`inline-flex items-center px-2.5 py-0.5 rounded-full font-semibold text-[11px] border ${hoveredCell.levelStyle.badgeClass}`}
                                >
                                  ({hoveredCell.tingkatNama})
                                </span>
                              </div>
                              <div className="text-xs text-slate-600 sm:text-right">
                                <span className="text-slate-400 font-medium">• Rekomendasi: </span>
                                <span className="font-bold text-slate-900">{hoveredCell.rekomendasi}</span>
                              </div>
                            </div>
                          ) : (
                            <div className="px-4 py-2.5 rounded-2xl bg-slate-50/70 border border-slate-200/60 text-[11px] text-slate-500 text-center">
                              Arahkan kursor atau klik salah satu sel matriks di atas untuk melihat rincian kombinasi, skor, dan rekomendasi keputusan.
                            </div>
                          )}

                          {/* Legend Kapsul Dinamis */}
                          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2.5 py-2.5 px-4 rounded-2xl bg-slate-50/80 border border-slate-200/60 text-xs">
                            {legendItems.map((item) => (
                              <span key={item.key} className="inline-flex items-center gap-2 font-medium text-slate-700">
                                <span className={`w-3 h-3 rounded-full shrink-0 shadow-xs ${item.dotClass}`}></span>
                                <span>
                                  {item.label}
                                  <strong className="text-slate-900 ml-1 font-semibold">({item.range})</strong>
                                </span>
                              </span>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <div className="border border-dashed border-slate-300 rounded-2xl p-8 text-center text-slate-500 bg-white">
                          <p className="text-sm">Matriks risiko belum dikonfigurasi untuk versi ini.</p>
                          {isSuperAdmin && !detailVersi.dibekukan && (
                            <div className="flex flex-wrap items-center justify-center gap-2 mt-3">
                              <Button
                                size="sm"
                                onClick={() => setIsConfigureOpen(true)}
                                className="bg-[#7A0C12] hover:bg-[#5C080D] text-white rounded-full text-xs px-4"
                              >
                                <Sliders className="w-3.5 h-3.5 mr-1.5" />
                                Atur Dimensi (3×3, 4×4, 5×5, dll.)
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => applyStandardConfigMutation.mutate(detailVersi.id)}
                                className="rounded-full text-xs px-4"
                              >
                                Preset Cepat 5×5 SPBE
                              </Button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                        </>
                      );
                    })()}
                  </CardContent>
                </Card>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB CONTENT 2: MASTER RISIKO GLOBAL */}
      {activeTab === 'master' && <MasterRiskGlobalSection isSuperAdmin={isSuperAdmin} />}

      {/* MODAL KONFIGURATOR METODE FLEKSIBEL */}
      <MethodConfiguratorDialog
        open={isConfigureOpen}
        onOpenChange={setIsConfigureOpen}
        versi={detailVersi}
      />

      {/* MODAL CREATE DRAFT VERSI */}
      <Dialog open={isCreateVersiOpen} onOpenChange={setIsCreateVersiOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Buat Draft Metode Risiko</DialogTitle>
            <DialogDescription>
              Buat versi metode baru untuk pengujian atau revisi standar risiko keamanan informasi.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <label className="text-xs font-semibold text-gray-700">Kode Versi *</label>
              <Input
                placeholder="Contoh: ISO27005-2026-V1"
                value={newVersi.kode_versi}
                onChange={(e) => setNewVersi({ ...newVersi, kode_versi: e.target.value.toUpperCase() })}
                className="mt-1 font-mono uppercase"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-gray-700">Nama Metode *</label>
              <Input
                placeholder="Contoh: Penilaian Risiko Pusdatin Kemhan RI 2026"
                value={newVersi.nama}
                onChange={(e) => setNewVersi({ ...newVersi, nama: e.target.value })}
                className="mt-1"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-gray-700">Deskripsi</label>
              <Input
                placeholder="Keterangan singkat acuan standar"
                value={newVersi.deskripsi}
                onChange={(e) => setNewVersi({ ...newVersi, deskripsi: e.target.value })}
                className="mt-1"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsCreateVersiOpen(false)}>
              Batal
            </Button>
            <Button
              onClick={() => createVersiMutation.mutate(newVersi)}
              disabled={!newVersi.kode_versi || !newVersi.nama || createVersiMutation.isPending}
              className="bg-[#88131B] hover:bg-[#701016] text-white"
            >
              Simpan Draft
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

// ==========================================
// HELPER & MODAL TERISOLASI: BATCH ANCAMAN & KERENTANAN
// ==========================================
function analyzeBatchCodes(rows: Array<{ kode: string }>, catalogList?: any[]) {
  const counts: Record<string, number> = {};
  rows.forEach((r) => {
    const norm = r.kode.trim().toUpperCase();
    if (norm) counts[norm] = (counts[norm] || 0) + 1;
  });
  const catalogSet = new Set(
    (catalogList || [])
      .map((it: any) => String(it?.kode || '').trim().toUpperCase())
      .filter(Boolean),
  );
  const hasInFormDuplicate = Object.values(counts).some((c) => c > 1);
  const hasCatalogConflict = rows.some((r) => {
    const norm = r.kode.trim().toUpperCase();
    return Boolean(norm && catalogSet.has(norm));
  });
  return { counts, catalogSet, hasInFormDuplicate, hasCatalogConflict };
}

const KerentananBatchModal = React.memo<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
  jenisKerentananList?: any[];
  kerentananList?: any[];
  initialJenisId?: string;
  isPending: boolean;
  onSubmit: (payload: { jenis_kerentanan_id: number; items: Array<{ kode: string; nama: string }> }) => void;
}>(({ open, onOpenChange, jenisKerentananList, kerentananList, initialJenisId, isPending, onSubmit }) => {
  const [jenisId, setJenisId] = useState<string>('');
  const [rows, setRows] = useState<Array<{ kode: string; nama: string }>>([{ kode: '', nama: '' }]);

  useEffect(() => {
    if (open) {
      const fallbackId = jenisKerentananList && jenisKerentananList.length > 0 ? String(jenisKerentananList[0].id) : '';
      setJenisId(initialJenisId || fallbackId);
      setRows([{ kode: '', nama: '' }]);
    }
  }, [open, initialJenisId, jenisKerentananList]);

  const codeCheck = analyzeBatchCodes(rows, kerentananList);
  const hasDuplicateError = codeCheck.hasInFormDuplicate || codeCheck.hasCatalogConflict;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl rounded-3xl p-6">
        <DialogHeader>
          <DialogTitle className="text-base font-bold text-slate-900">
            Input Multi-Baris Katalog Kerentanan
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            Pilih jenis kerentanan di atas, lalu tambahkan beberapa baris kerentanan sekaligus.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200">
            <label className="text-xs font-semibold text-slate-700">Jenis Kerentanan Induk *</label>
            <select
              className="w-full mt-1 border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-[#7A0C12]"
              value={jenisId}
              onChange={(e) => setJenisId(e.target.value)}
            >
              {jenisKerentananList?.map((j: any) => (
                <option key={j.id} value={j.id}>{j.kode} &mdash; {j.nama}</option>
              ))}
            </select>
          </div>

          <div className="max-h-72 overflow-y-auto space-y-2.5 pr-1">
            {rows.map((row, idx) => {
              const normKode = row.kode.trim().toUpperCase();
              const isInFormDuplicate = Boolean(normKode && (codeCheck.counts[normKode] || 0) > 1);
              const isInCatalog = Boolean(normKode && !isInFormDuplicate && codeCheck.catalogSet.has(normKode));
              return (
                <div key={idx} className="p-2.5 bg-white rounded-2xl border border-slate-200 shadow-2xs space-y-1.5">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs text-slate-400 w-6 text-center">{idx + 1}</span>
                    <div className="w-32">
                      <Input
                        placeholder="Kode (mis: V.1.1)"
                        value={row.kode}
                        onChange={(e) => {
                          const val = e.target.value.toUpperCase();
                          setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, kode: val } : r)));
                        }}
                        className={`h-9 text-xs font-mono uppercase rounded-xl ${
                          isInFormDuplicate || isInCatalog ? 'border-rose-500 focus-visible:ring-rose-500' : ''
                        }`}
                      />
                    </div>
                    <div className="flex-1">
                      <Input
                        placeholder="Nama Kerentanan"
                        value={row.nama}
                        onChange={(e) => {
                          const val = e.target.value;
                          setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, nama: val } : r)));
                        }}
                        className="h-9 text-xs rounded-xl"
                      />
                    </div>
                    {rows.length > 1 && (
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
                        className="h-9 w-9 text-slate-400 hover:text-rose-600 rounded-full shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    )}
                  </div>
                  {isInFormDuplicate && (
                    <p className="text-[11px] text-rose-600 pl-8">Kode duplikat di dalam form ini</p>
                  )}
                  {isInCatalog && (
                    <p className="text-[11px] text-rose-600 pl-8">Kode sudah terdaftar di katalog</p>
                  )}
                </div>
              );
            })}
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setRows((prev) => [...prev, { kode: '', nama: '' }])}
            className="btn-pill-secondary text-xs h-8"
          >
            <Plus className="w-3.5 h-3.5 mr-1" /> Tambah Baris Kerentanan
          </Button>
        </div>

        <DialogFooter className="pt-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} className="btn-pill-secondary text-xs">
            Batal
          </Button>
          <Button
            onClick={() => {
              if (isPending || hasDuplicateError) return;
              const validRows = rows.filter((r) => r.kode.trim() && r.nama.trim());
              if (validRows.length === 0) {
                toast.error('Mohon isi minimal 1 baris kode dan nama kerentanan');
                return;
              }
              onSubmit({
                jenis_kerentanan_id: Number(jenisId),
                items: validRows,
              });
            }}
            disabled={isPending || !jenisId || hasDuplicateError}
            className="btn-pill-primary text-xs"
          >
            {isPending ? 'Menyimpan...' : `Simpan ${rows.filter((r) => r.kode && r.nama).length} Kerentanan`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
});

const AncamanBatchModal = React.memo<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
  jenisAncamanList?: any[];
  ancamanList?: any[];
  sumberList?: any[];
  initialJenisId?: string;
  isPending: boolean;
  onSubmit: (payload: { jenis_ancaman_id: number; items: Array<{ kode: string; nama: string; sumber_kodes: string[] }> }) => void;
}>(({ open, onOpenChange, jenisAncamanList, ancamanList, sumberList, initialJenisId, isPending, onSubmit }) => {
  const defaultSumberKode = sumberList && sumberList.length > 0 ? [String(sumberList[0].kode).toUpperCase()] : ['S'];
  const [jenisId, setJenisId] = useState<string>('');
  const [rows, setRows] = useState<Array<{ kode: string; nama: string; sumber_kodes: string[] }>>([
    { kode: '', nama: '', sumber_kodes: defaultSumberKode },
  ]);

  useEffect(() => {
    if (open) {
      const fallbackId = jenisAncamanList && jenisAncamanList.length > 0 ? String(jenisAncamanList[0].id) : '';
      setJenisId(initialJenisId || fallbackId);
      setRows([{ kode: '', nama: '', sumber_kodes: defaultSumberKode }]);
    }
  }, [open, initialJenisId, jenisAncamanList]);

  const codeCheck = analyzeBatchCodes(rows, ancamanList);
  const hasDuplicateError = codeCheck.hasInFormDuplicate || codeCheck.hasCatalogConflict;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-4xl rounded-3xl p-6">
        <DialogHeader>
          <DialogTitle className="text-base font-bold text-slate-900">
            Input Multi-Baris Katalog Ancaman
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            Pilih jenis ancaman, lalu masukkan beberapa ancaman beserta checklist Sumber Ancaman.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200">
            <label className="text-xs font-semibold text-slate-700">Jenis Ancaman Induk *</label>
            <select
              className="w-full mt-1 border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-[#7A0C12]"
              value={jenisId}
              onChange={(e) => setJenisId(e.target.value)}
            >
              {jenisAncamanList?.map((j: any) => (
                <option key={j.id} value={j.id}>{j.kode} &mdash; {j.nama}</option>
              ))}
            </select>
          </div>

          <div className="max-h-72 overflow-y-auto space-y-2.5 pr-1">
            {rows.map((row, idx) => {
              const normKode = row.kode.trim().toUpperCase();
              const isInFormDuplicate = Boolean(normKode && (codeCheck.counts[normKode] || 0) > 1);
              const isInCatalog = Boolean(normKode && !isInFormDuplicate && codeCheck.catalogSet.has(normKode));
              return (
                <div key={idx} className="p-3 bg-white rounded-2xl border border-slate-200 shadow-2xs space-y-1.5">
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                    <span className="font-mono text-xs text-slate-400 w-6 text-center">{idx + 1}</span>
                    <div className="w-28">
                      <Input
                        placeholder="Kode (T.1.1)"
                        value={row.kode}
                        onChange={(e) => {
                          const val = e.target.value.toUpperCase();
                          setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, kode: val } : r)));
                        }}
                        className={`h-9 text-xs font-mono uppercase rounded-xl ${
                          isInFormDuplicate || isInCatalog ? 'border-rose-500 focus-visible:ring-rose-500' : ''
                        }`}
                      />
                    </div>
                    <div className="flex-1">
                      <Input
                        placeholder="Nama Ancaman"
                        value={row.nama}
                        onChange={(e) => {
                          const val = e.target.value;
                          setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, nama: val } : r)));
                        }}
                        className="h-9 text-xs rounded-xl"
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-1 bg-slate-50 px-2 py-1 rounded-xl border border-slate-200 shrink-0 max-w-xs">
                      <span className="text-[10px] text-slate-400 font-bold mr-1">Sumber:</span>
                      {(sumberList && sumberList.length > 0
                        ? sumberList
                        : [{ kode: 'S', nama: 'Sengaja' }, { kode: 'TS', nama: 'Tidak Sengaja' }, { kode: 'L', nama: 'Lingkungan' }]
                      ).map((sa: any) => {
                        const sk = String(sa.kode).toUpperCase();
                        const isChecked = row.sumber_kodes.includes(sk);
                        return (
                          <button
                            key={sk}
                            type="button"
                            title={sa.nama}
                            onClick={() => {
                              setRows((prev) =>
                                prev.map((r, i) => {
                                  if (i !== idx) return r;
                                  const nextSumber = isChecked
                                    ? r.sumber_kodes.filter((x) => x !== sk)
                                    : [...r.sumber_kodes, sk];
                                  return { ...r, sumber_kodes: nextSumber };
                                }),
                              );
                            }}
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold transition-all cursor-pointer ${
                              isChecked
                                ? 'bg-[#7A0C12] text-white shadow-2xs'
                                : 'bg-white text-slate-500 border border-slate-200 hover:border-slate-300'
                            }`}
                          >
                            {sk}
                          </button>
                        );
                      })}
                    </div>
                    {rows.length > 1 && (
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
                        className="h-9 w-9 text-slate-400 hover:text-rose-600 rounded-full shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    )}
                  </div>
                  {isInFormDuplicate && (
                    <p className="text-[11px] text-rose-600 pl-8">Kode duplikat di dalam form ini</p>
                  )}
                  {isInCatalog && (
                    <p className="text-[11px] text-rose-600 pl-8">Kode sudah terdaftar di katalog</p>
                  )}
                </div>
              );
            })}
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setRows((prev) => [...prev, { kode: '', nama: '', sumber_kodes: defaultSumberKode }])}
            className="btn-pill-secondary text-xs h-8"
          >
            <Plus className="w-3.5 h-3.5 mr-1" /> Tambah Baris Ancaman
          </Button>
        </div>

        <DialogFooter className="pt-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} className="btn-pill-secondary text-xs">
            Batal
          </Button>
          <Button
            onClick={() => {
              if (isPending || hasDuplicateError) return;
              const validRows = rows.filter((r) => r.kode.trim() && r.nama.trim());
              if (validRows.length === 0) {
                toast.error('Mohon isi minimal 1 baris kode dan nama ancaman');
                return;
              }
              onSubmit({
                jenis_ancaman_id: Number(jenisId),
                items: validRows,
              });
            }}
            disabled={isPending || !jenisId || hasDuplicateError}
            className="btn-pill-primary text-xs"
          >
            {isPending ? 'Menyimpan...' : `Simpan ${rows.filter((r) => r.kode && r.nama).length} Ancaman`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
});

// ==========================================
// SUB-KOMPONEN: MASTER RISIKO GLOBAL
// ==========================================
const MasterRiskGlobalSection: React.FC<{ isSuperAdmin: boolean }> = ({ isSuperAdmin }) => {
  const queryClient = useQueryClient();
  const [subTab, setSubTab] = useState<'sumber' | 'ancaman' | 'kerentanan' | 'standar'>('ancaman');

  // Modal Open States (ditempatkan sebelum useQuery untuk menjeda polling saat modal terbuka)
  const [isSumberModalOpen, setIsSumberModalOpen] = useState(false);
  const [isJenisKerentananModalOpen, setIsJenisKerentananModalOpen] = useState(false);
  const [isKerentananBatchModalOpen, setIsKerentananBatchModalOpen] = useState(false);
  const [batchJenisKerentananId, setBatchJenisKerentananId] = useState<string>('');
  const [isJenisAncamanModalOpen, setIsJenisAncamanModalOpen] = useState(false);
  const [isAncamanBatchModalOpen, setIsAncamanBatchModalOpen] = useState(false);
  const [batchJenisAncamanId, setBatchJenisAncamanId] = useState<string>('');
  const [isAncamanEditModalOpen, setIsAncamanEditModalOpen] = useState(false);
  const [isKerentananEditModalOpen, setIsKerentananEditModalOpen] = useState(false);
  const [isStandarModalOpen, setIsStandarModalOpen] = useState(false);
  const [detailJenisAncaman, setDetailJenisAncaman] = useState<any>(null);
  const [detailAncaman, setDetailAncaman] = useState<any>(null);
  const [detailJenisKerentanan, setDetailJenisKerentanan] = useState<any>(null);
  const [detailKerentanan, setDetailKerentanan] = useState<any>(null);
  const [detailStandar, setDetailStandar] = useState<any>(null);
  const [standarPreviewDoc, setStandarPreviewDoc] = useState<any>(null);
  const [deleteTarget, setDeleteTarget] = useState<{
    type: 'jenis-ancaman' | 'ancaman' | 'jenis-kerentanan' | 'kerentanan' | 'standar-kontrol';
    id: number;
    kode: string;
    nama: string;
  } | null>(null);

  const isAnyModalOpen =
    isSumberModalOpen ||
    isJenisKerentananModalOpen ||
    isKerentananBatchModalOpen ||
    isJenisAncamanModalOpen ||
    isAncamanBatchModalOpen ||
    isAncamanEditModalOpen ||
    isKerentananEditModalOpen ||
    isStandarModalOpen ||
    !!detailJenisAncaman ||
    !!detailAncaman ||
    !!detailJenisKerentanan ||
    !!detailKerentanan ||
    !!detailStandar ||
    !!standarPreviewDoc ||
    !!deleteTarget;

  // Queries (Lazy-load per tab aktif + pause polling saat modal terbuka)
  const { data: sumberList } = useQuery({
    queryKey: ['sumber-ancaman'],
    enabled: subTab === 'sumber' || subTab === 'ancaman',
    placeholderData: keepPreviousData,
    refetchInterval: isAnyModalOpen ? false : LIVE_POLL_NORMAL,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const res = await api.get('/sumber-ancaman');
      return res.data?.data || [];
    },
  });

  const { data: jenisAncamanList, refetch: refetchJenisAncaman } = useQuery({
    queryKey: ['jenis-ancaman'],
    enabled: subTab === 'ancaman',
    placeholderData: keepPreviousData,
    refetchInterval: isAnyModalOpen ? false : LIVE_POLL_NORMAL,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const res = await api.get('/jenis-ancaman');
      return res.data?.data || [];
    },
  });

  const { data: ancamanList, isLoading: isAncamanLoading, refetch: refetchAncaman } = useQuery({
    queryKey: ['ancaman'],
    enabled: subTab === 'ancaman',
    placeholderData: keepPreviousData,
    refetchInterval: isAnyModalOpen ? false : LIVE_POLL_NORMAL,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const res = await api.get('/ancaman', { params: { per_page: 500 } });
      return res.data?.data || [];
    },
  });

  const { data: jenisKerentananList, refetch: refetchJenisKerentanan } = useQuery({
    queryKey: ['jenis-kerentanan'],
    enabled: subTab === 'kerentanan',
    placeholderData: keepPreviousData,
    refetchInterval: isAnyModalOpen ? false : LIVE_POLL_NORMAL,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const res = await api.get('/jenis-kerentanan');
      return res.data?.data || [];
    },
  });

  const { data: kerentananList, isLoading: isKerentananLoading, refetch: refetchKerentanan } = useQuery({
    queryKey: ['kerentanan'],
    enabled: subTab === 'kerentanan',
    placeholderData: keepPreviousData,
    refetchInterval: isAnyModalOpen ? false : LIVE_POLL_NORMAL,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const res = await api.get('/kerentanan', { params: { per_page: 500 } });
      return res.data?.data || [];
    },
  });

  const { data: standarList, isLoading: isStandarLoading } = useQuery({
    queryKey: ['standar-kontrol'],
    enabled: subTab === 'standar',
    placeholderData: keepPreviousData,
    refetchInterval: isAnyModalOpen ? false : LIVE_POLL_NORMAL,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const res = await api.get('/standar-kontrol');
      return res.data?.data || [];
    },
  });

  // --------------------------------------------------------------------------
  // MODAL FORM STATES
  // --------------------------------------------------------------------------
  const [editingSumber, setEditingSumber] = useState<any>(null);
  const [sumberForm, setSumberForm] = useState({ kode: '', nama: '', deskripsi: '' });

  const [editingJenisKerentanan, setEditingJenisKerentanan] = useState<any>(null);
  const [jenisKerentananForm, setJenisKerentananForm] = useState({ kode: '', nama: '', deskripsi: '' });

  const [editingJenisAncaman, setEditingJenisAncaman] = useState<any>(null);
  const [jenisAncamanForm, setJenisAncamanForm] = useState({ kode: '', nama: '', deskripsi: '' });

  const [editingAncaman, setEditingAncaman] = useState<any>(null);
  const [ancamanEditForm, setAncamanEditForm] = useState({
    jenis_ancaman_id: '',
    kode: '',
    nama: '',
    sumber_kodes: [] as string[],
  });

  const [editingKerentanan, setEditingKerentanan] = useState<any>(null);
  const [kerentananEditForm, setKerentananEditForm] = useState({
    jenis_kerentanan_id: '',
    kode: '',
    nama: '',
  });

  // Expand / Collapse Accordion State (default tertutup)
  const [expandedJenisAncaman, setExpandedJenisAncaman] = useState<Record<number, boolean>>({});
  const [expandedJenisKerentanan, setExpandedJenisKerentanan] = useState<Record<number, boolean>>({});

  // Standar Kontrol Form & Preview State
  const [editingStandar, setEditingStandar] = useState<any>(null);
  const [standarForm, setStandarForm] = useState({ kode: '', nama: '', versi: '', referensi: '' });
  const [standarFile, setStandarFile] = useState<File | null>(null);
  const [hapusStandarDokumen, setHapusStandarDokumen] = useState(false);
  const [standarPreviewUrl, setStandarPreviewUrl] = useState<string | null>(null);
  const [isStandarPreviewLoading, setIsStandarPreviewLoading] = useState(false);
  const [standarPreviewError, setStandarPreviewError] = useState<string | null>(null);

  const formatFileSize = (bytes?: number | null) => {
    if (!bytes) return '0 KB';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  const openStandarPreview = async (item: any) => {
    if (standarPreviewUrl) {
      URL.revokeObjectURL(standarPreviewUrl);
      setStandarPreviewUrl(null);
    }
    setStandarPreviewDoc(item);
    setStandarPreviewError(null);
    setIsStandarPreviewLoading(true);
    try {
      const res = await api.get(`/standar-kontrol/${item.id}/preview`, { responseType: 'blob' });
      const blob = new Blob([res.data], { type: item.dokumen_mime || res.headers['content-type'] || 'application/pdf' });
      setStandarPreviewUrl(URL.createObjectURL(blob));
    } catch (err: any) {
      setStandarPreviewError(err?.response?.data?.message || 'Gagal memuat pratinjau dokumen standar kontrol.');
    } finally {
      setIsStandarPreviewLoading(false);
    }
  };

  const closeStandarPreview = () => {
    if (standarPreviewUrl) {
      URL.revokeObjectURL(standarPreviewUrl);
    }
    setStandarPreviewDoc(null);
    setStandarPreviewUrl(null);
    setStandarPreviewError(null);
  };

  // --------------------------------------------------------------------------
  // MUTATIONS
  // --------------------------------------------------------------------------
  // Tambah / Perbarui Sumber Ancaman
  const saveSumberMutation = useMutation({
    mutationFn: async ({ id, data }: { id?: number; data: typeof sumberForm }) => {
      const payload = {
        kode: data.kode.trim().toUpperCase(),
        nama: data.nama.trim(),
        deskripsi: data.deskripsi.trim() || null,
      };
      if (id) {
        const res = await api.put(`/sumber-ancaman/${id}`, payload);
        return res.data;
      }
      const res = await api.post('/sumber-ancaman', payload);
      return res.data;
    },
    onSuccess: () => {
      toast.success(editingSumber ? 'Sumber ancaman berhasil diperbarui' : 'Sumber ancaman baru berhasil ditambahkan');
      setIsSumberModalOpen(false);
      setEditingSumber(null);
      setSumberForm({ kode: '', nama: '', deskripsi: '' });
      invalidateSimrisDomains(queryClient, ['metode-risiko', 'risiko', 'asesmen']);
      void queryClient.invalidateQueries({ queryKey: ['sumber-ancaman'] });
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Gagal menyimpan sumber ancaman');
    },
  });

  // Hapus Sumber Ancaman
  const deleteSumberMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await api.delete(`/sumber-ancaman/${id}`);
      return res.data;
    },
    onSuccess: () => {
      toast.success('Sumber ancaman berhasil dihapus');
      invalidateSimrisDomains(queryClient, ['metode-risiko', 'risiko', 'asesmen']);
      void queryClient.invalidateQueries({ queryKey: ['sumber-ancaman'] });
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Sumber ancaman tidak dapat dihapus karena masih digunakan');
    },
  });

  // Save/Update Jenis Kerentanan
  const saveJenisKerentananMutation = useMutation({
    mutationFn: async ({ id, data }: { id?: number; data: typeof jenisKerentananForm }) => {
      if (id) {
        const res = await api.put(`/jenis-kerentanan/${id}`, data);
        return res.data;
      }
      const res = await api.post('/jenis-kerentanan', data);
      return res.data;
    },
    onSuccess: () => {
      toast.success(editingJenisKerentanan ? 'Jenis kerentanan berhasil diperbarui' : 'Jenis kerentanan baru berhasil dibuat');
      setIsJenisKerentananModalOpen(false);
      setEditingJenisKerentanan(null);
      setJenisKerentananForm({ kode: '', nama: '', deskripsi: '' });
      invalidateSimrisDomains(queryClient, ['metode-risiko']);
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Gagal menyimpan jenis kerentanan');
    },
  });

  // Batch Store Kerentanan
  const batchKerentananMutation = useMutation({
    mutationFn: async (payload: { jenis_kerentanan_id: number; items: any[] }) => {
      const res = await api.post('/kerentanan/batch', payload);
      return res.data;
    },
    onSuccess: (res) => {
      toast.success(res?.message || 'Batch kerentanan berhasil disimpan');
      setIsKerentananBatchModalOpen(false);
      invalidateSimrisDomains(queryClient, ['metode-risiko']);
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Gagal menyimpan batch kerentanan');
    },
  });

  // Save/Update Jenis Ancaman
  const saveJenisAncamanMutation = useMutation({
    mutationFn: async ({ id, data }: { id?: number; data: typeof jenisAncamanForm }) => {
      if (id) {
        const res = await api.put(`/jenis-ancaman/${id}`, data);
        return res.data;
      }
      const res = await api.post('/jenis-ancaman', data);
      return res.data;
    },
    onSuccess: () => {
      toast.success(editingJenisAncaman ? 'Jenis ancaman berhasil diperbarui' : 'Jenis ancaman baru berhasil dibuat');
      setIsJenisAncamanModalOpen(false);
      setEditingJenisAncaman(null);
      setJenisAncamanForm({ kode: '', nama: '', deskripsi: '' });
      invalidateSimrisDomains(queryClient, ['metode-risiko']);
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Gagal menyimpan jenis ancaman');
    },
  });

  // Batch Store Ancaman
  const batchAncamanMutation = useMutation({
    mutationFn: async (payload: { jenis_ancaman_id: number; items: any[] }) => {
      const itemsFormatted = payload.items.map(it => {
        const sumberIds = (sumberList || [])
          .filter((s: any) => (it.sumber_kodes || []).includes(String(s.kode).toUpperCase()))
          .map((s: any) => Number(s.id));
        return {
          kode: it.kode,
          nama: it.nama,
          sumber_ancaman_ids: sumberIds,
        };
      });
      const res = await api.post('/ancaman/batch', {
        jenis_ancaman_id: payload.jenis_ancaman_id,
        items: itemsFormatted,
      });
      return res.data;
    },
    onSuccess: (res) => {
      toast.success(res?.message || 'Batch ancaman berhasil disimpan');
      setIsAncamanBatchModalOpen(false);
      invalidateSimrisDomains(queryClient, ['metode-risiko']);
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Gagal menyimpan batch ancaman');
    },
  });

  // Update Single Ancaman
  const updateAncamanMutation = useMutation({
    mutationFn: async ({ id, data }: { id: number; data: typeof ancamanEditForm }) => {
      const sumberIds = (sumberList || [])
        .filter((s: any) => data.sumber_kodes.includes(String(s.kode).toUpperCase()))
        .map((s: any) => Number(s.id));

      const res = await api.put(`/ancaman/${id}`, {
        jenis_ancaman_id: Number(data.jenis_ancaman_id),
        kode: data.kode,
        nama: data.nama,
        sumber_ancaman_ids: sumberIds,
      });
      return res.data;
    },
    onSuccess: () => {
      toast.success('Ancaman berhasil diperbarui');
      setIsAncamanEditModalOpen(false);
      setEditingAncaman(null);
      invalidateSimrisDomains(queryClient, ['metode-risiko']);
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Gagal memperbarui ancaman');
    },
  });

  // Update Single Kerentanan
  const updateKerentananMutation = useMutation({
    mutationFn: async ({ id, data }: { id: number; data: typeof kerentananEditForm }) => {
      const res = await api.put(`/kerentanan/${id}`, {
        jenis_kerentanan_id: Number(data.jenis_kerentanan_id),
        kode: data.kode,
        nama: data.nama,
      });
      return res.data;
    },
    onSuccess: () => {
      toast.success('Kerentanan berhasil diperbarui');
      setIsKerentananEditModalOpen(false);
      setEditingKerentanan(null);
      invalidateSimrisDomains(queryClient, ['metode-risiko']);
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Gagal memperbarui kerentanan');
    },
  });

  // Delete Katalog (Jenis Ancaman, Ancaman, Jenis Kerentanan, Kerentanan, Standar Kontrol)
  const deleteCatalogMutation = useMutation({
    mutationFn: async (target: NonNullable<typeof deleteTarget>) => {
      const res = await api.delete(`/${target.type}/${target.id}`);
      return res.data;
    },
    onSuccess: async (res, target) => {
      toast.success(res?.message || 'Data katalog berhasil dihapus');
      setDeleteTarget(null);
      queryClient.setQueriesData({ queryKey: [target.type] }, (old: any) =>
        Array.isArray(old) ? old.filter((item: any) => Number(item?.id) !== Number(target.id)) : old,
      );
      await queryClient.invalidateQueries({
        queryKey: [target.type],
        refetchType: 'active',
      });
      invalidateSimrisDomains(
        queryClient,
        target.type === 'standar-kontrol' ? ['metode-risiko', 'kontrol-keamanan'] : ['metode-risiko'],
      );
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Gagal menghapus data katalog');
    },
  });

  // Create / Update Standar Kontrol (FormData + Optional File)
  const saveStandarMutation = useMutation({
    mutationFn: async ({
      id,
      data,
      file,
      hapusDokumen,
    }: {
      id?: number;
      data: typeof standarForm;
      file: File | null;
      hapusDokumen: boolean;
    }) => {
      const formData = new FormData();
      formData.append('kode', data.kode.trim());
      formData.append('nama', data.nama.trim());
      if (data.versi.trim()) formData.append('versi', data.versi.trim());
      if (data.referensi.trim()) formData.append('referensi', data.referensi.trim());
      if (file) formData.append('file', file);
      if (id) {
        formData.append('_method', 'PUT');
        if (hapusDokumen && !file) formData.append('hapus_dokumen', '1');
        const res = await api.post(`/standar-kontrol/${id}`, formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
        return res.data;
      }
      const res = await api.post('/standar-kontrol', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      return res.data;
    },
    onSuccess: (_res, vars) => {
      toast.success(vars.id ? 'Standar kontrol berhasil diperbarui' : 'Standar kontrol berhasil ditambahkan');
      setIsStandarModalOpen(false);
      setEditingStandar(null);
      setStandarForm({ kode: '', nama: '', versi: '', referensi: '' });
      setStandarFile(null);
      setHapusStandarDokumen(false);
      invalidateSimrisDomains(queryClient, ['metode-risiko', 'kontrol-keamanan']);
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Gagal menyimpan standar kontrol');
    },
  });

  // Helper Parse Sumber Tag dari Deskripsi Ancaman
  const parseSumberTags = (deskripsi?: string | null): string[] => {
    if (!deskripsi) return [];
    const match = deskripsi.match(/\[Sumber:\s*([^\]]+)\]/);
    if (!match || !match[1]) return [];
    return match[1].split(',').map(s => s.trim().toUpperCase());
  };

  return (
    <div className="space-y-5">
      {/* Sub Tabs Pill Navigation */}
      <div className="flex flex-wrap gap-2 p-1.5 bg-slate-200/50 rounded-full border border-slate-200/60 w-fit">
        <button
          type="button"
          onClick={() => setSubTab('ancaman')}
          className={`px-4 py-1.5 rounded-full text-xs font-bold transition-all ${
            subTab === 'ancaman' ? 'bg-[#7A0C12] text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Katalog Ancaman
        </button>
        <button
          type="button"
          onClick={() => setSubTab('kerentanan')}
          className={`px-4 py-1.5 rounded-full text-xs font-bold transition-all ${
            subTab === 'kerentanan' ? 'bg-[#7A0C12] text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Katalog Kerentanan
        </button>
        <button
          type="button"
          onClick={() => setSubTab('standar')}
          className={`px-4 py-1.5 rounded-full text-xs font-bold transition-all ${
            subTab === 'standar' ? 'bg-[#7A0C12] text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Standar Kontrol Keamanan
        </button>
        <button
          type="button"
          onClick={() => setSubTab('sumber')}
          className={`px-4 py-1.5 rounded-full text-xs font-bold transition-all ${
            subTab === 'sumber' ? 'bg-[#7A0C12] text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Sumber Ancaman (Acuan)
        </button>
      </div>

      {/* ------------------------------------------------------------- */}
      {/* TAB 1: KATALOG ANCAMAN (GROUPED ACCORDION / CARDS)            */}
      {/* ------------------------------------------------------------- */}
      {subTab === 'ancaman' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-white rounded-3xl border border-slate-200/60 shadow-2xs">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">Katalog Ancaman Keamanan (ISO/IEC 27005)</h3>
              <p className="text-xs text-slate-500">
                Daftar ancaman dikelompokkan berdasarkan Jenis Ancaman (T.1 Kerusakan Fisik, T.2 Peristiwa Alam, dll).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {jenisAncamanList && jenisAncamanList.length > 0 && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    const allExpanded = jenisAncamanList.every((j: any) => !!expandedJenisAncaman[j.id]);
                    if (allExpanded) {
                      setExpandedJenisAncaman({});
                    } else {
                      const next: Record<number, boolean> = {};
                      jenisAncamanList.forEach((j: any) => {
                        next[j.id] = true;
                      });
                      setExpandedJenisAncaman(next);
                    }
                  }}
                  className="text-xs h-9 px-3 text-slate-600 hover:text-[#7A0C12] rounded-full"
                >
                  {jenisAncamanList.every((j: any) => !!expandedJenisAncaman[j.id]) ? 'Tutup Semua' : 'Buka Semua'}
                </Button>
              )}
              {isSuperAdmin && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setEditingJenisAncaman(null);
                    setJenisAncamanForm({ kode: '', nama: '', deskripsi: '' });
                    setIsJenisAncamanModalOpen(true);
                  }}
                  className="btn-pill-secondary text-xs h-9 px-3.5"
                >
                  <FolderPlus className="w-3.5 h-3.5 mr-1 text-[#C59B27]" /> + Jenis Ancaman
                </Button>
              )}
            </div>
          </div>

          {/* Grouping per Jenis Ancaman */}
          {jenisAncamanList?.map((ja: any) => {
            const listInGroup = ancamanList?.filter((a: any) => Number(a.jenis_ancaman_id) === Number(ja.id)) || [];
            const isExpanded = !!expandedJenisAncaman[ja.id];
            return (
              <Card key={ja.id} className="rounded-3xl border border-slate-200/60 shadow-[0_2px_12px_-4px_rgba(15,23,42,0.05)] bg-white overflow-hidden">
                <CardHeader
                  onClick={() => setExpandedJenisAncaman((prev) => ({ ...prev, [ja.id]: !prev[ja.id] }))}
                  className={`py-3.5 px-6 bg-slate-50/70 flex flex-row items-center justify-between cursor-pointer select-none hover:bg-slate-100/70 transition-colors ${
                    isExpanded ? 'border-b border-slate-100' : ''
                  }`}
                >
                  <div className="flex items-center gap-3">
                    {isExpanded ? (
                      <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                    ) : (
                      <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                    )}
                    <span className="font-mono text-xs font-extrabold text-[#7A0C12] bg-[#FDF2F3] px-2.5 py-1 rounded-full border border-[#7A0C12]/20">
                      {ja.kode}
                    </span>
                    <div>
                      <CardTitle className="text-sm font-bold text-slate-900">{ja.nama}</CardTitle>
                      {ja.deskripsi && <CardDescription className="text-xs text-slate-500">{ja.deskripsi}</CardDescription>}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                    <span className="text-xs font-semibold text-slate-500 bg-white px-2.5 py-0.5 rounded-full border border-slate-200 mr-1">
                      {listInGroup.length} Ancaman
                    </span>
                    <Button
                      size="icon"
                      variant="ghost"
                      title="Lihat Detail Jenis Ancaman"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDetailJenisAncaman({ ...ja, count: listInGroup.length });
                      }}
                      className="h-8 w-8 text-slate-500 hover:text-[#7A0C12] rounded-full"
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </Button>
                    {isSuperAdmin && (
                      <>
                        <Button
                          size="sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            setBatchJenisAncamanId(String(ja.id));
                            void refetchJenisAncaman();
                            void refetchAncaman();
                            setIsAncamanBatchModalOpen(true);
                          }}
                          className="btn-pill-primary text-xs h-8 px-3"
                        >
                          <Plus className="w-3.5 h-3.5 mr-1" /> Input Multi-Baris Ancaman
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          title="Edit Jenis Ancaman"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingJenisAncaman(ja);
                            setJenisAncamanForm({ kode: ja.kode, nama: ja.nama, deskripsi: ja.deskripsi || '' });
                            setIsJenisAncamanModalOpen(true);
                          }}
                          className="h-8 px-2.5 text-xs text-slate-500 hover:text-[#7A0C12] rounded-full"
                        >
                          <FolderEdit className="w-3.5 h-3.5 mr-1" /> Edit Jenis
                        </Button>
                      </>
                    )}
                  </div>
                </CardHeader>
                {isExpanded && (
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow className="border-b border-slate-100">
                          <TableHead className="w-28 text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Kode</TableHead>
                          <TableHead className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Nama Ancaman</TableHead>
                          <TableHead className="w-44 text-[11px] uppercase tracking-wider text-slate-400 font-semibold text-center">Sumber Ancaman</TableHead>
                          <TableHead className="w-28 text-[11px] uppercase tracking-wider text-slate-400 font-semibold text-right">AKSI</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody className="divide-y divide-slate-100">
                        {listInGroup.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={4} className="text-center py-6 text-xs text-slate-400">
                              Belum ada ancaman terdaftar di kelompok {ja.kode}.
                            </TableCell>
                          </TableRow>
                        ) : (
                          listInGroup.map((a: any) => {
                            const pivotSumbCodes = Array.isArray(a.sumber_ancaman)
                              ? a.sumber_ancaman.map((s: any) => String(s.kode).toUpperCase())
                              : [];
                            const descSumbTags = parseSumberTags(a.deskripsi);
                            const sumberTags = pivotSumbCodes.length > 0 ? pivotSumbCodes : descSumbTags;
                            return (
                              <TableRow key={a.id} className="hover:bg-slate-50/50">
                                <TableCell className="font-mono text-xs font-bold text-slate-800">{a.kode}</TableCell>
                                <TableCell className="text-xs font-semibold text-slate-900">{a.nama}</TableCell>
                                <TableCell className="text-center">
                                  <div className="flex items-center justify-center gap-1.5 flex-wrap">
                                    {sumberTags.length > 0 ? (
                                      sumberTags.map((st: string) => (
                                        <span
                                          key={st}
                                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                            st === 'S'
                                              ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                              : st === 'TS'
                                              ? 'bg-[#FDF8E8] text-[#9A7411] border border-[#C59B27]/40'
                                              : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                          }`}
                                        >
                                          {st}
                                        </span>
                                      ))
                                    ) : (
                                      <span className="text-[11px] text-slate-400 italic">Umum</span>
                                    )}
                                  </div>
                                </TableCell>
                                <TableCell className="text-right">
                                  <div className="flex items-center justify-end gap-1">
                                    <Button
                                      size="icon"
                                      variant="ghost"
                                      title="Lihat Detail Ancaman"
                                      onClick={() => setDetailAncaman({ ...a, jenis: ja, sumberTags })}
                                      className="h-8 w-8 text-slate-500 hover:text-[#7A0C12] rounded-full"
                                    >
                                      <Eye className="w-3.5 h-3.5" />
                                    </Button>
                                    {isSuperAdmin && (
                                      <>
                                        <Button
                                          size="icon"
                                          variant="ghost"
                                          title="Edit Ancaman"
                                          onClick={() => {
                                            setEditingAncaman(a);
                                            setAncamanEditForm({
                                              jenis_ancaman_id: String(a.jenis_ancaman_id),
                                              kode: a.kode,
                                              nama: a.nama,
                                              sumber_kodes: sumberTags.length > 0 ? sumberTags : ['S'],
                                            });
                                            setIsAncamanEditModalOpen(true);
                                          }}
                                          className="h-8 w-8 text-slate-500 hover:text-[#7A0C12] rounded-full"
                                        >
                                          <Pencil className="w-3.5 h-3.5" />
                                        </Button>
                                      </>
                                    )}
                                  </div>
                                </TableCell>
                              </TableRow>
                            );
                          })
                        )}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* TAB 2: KATALOG KERENTANAN (GROUPED ACCORDION / CARDS)         */}
      {/* ------------------------------------------------------------- */}
      {subTab === 'kerentanan' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-white rounded-3xl border border-slate-200/60 shadow-2xs">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">Katalog Kerentanan Sistem</h3>
              <p className="text-xs text-slate-500">
                Dikelompokkan berdasarkan Jenis Kerentanan (V.1 Perangkat Keras, V.2 Perangkat Lunak, dll).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {jenisKerentananList && jenisKerentananList.length > 0 && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    const allExpanded = jenisKerentananList.every((j: any) => !!expandedJenisKerentanan[j.id]);
                    if (allExpanded) {
                      setExpandedJenisKerentanan({});
                    } else {
                      const next: Record<number, boolean> = {};
                      jenisKerentananList.forEach((j: any) => {
                        next[j.id] = true;
                      });
                      setExpandedJenisKerentanan(next);
                    }
                  }}
                  className="text-xs h-9 px-3 text-slate-600 hover:text-[#7A0C12] rounded-full"
                >
                  {jenisKerentananList.every((j: any) => !!expandedJenisKerentanan[j.id]) ? 'Tutup Semua' : 'Buka Semua'}
                </Button>
              )}
              {isSuperAdmin && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setEditingJenisKerentanan(null);
                    setJenisKerentananForm({ kode: '', nama: '', deskripsi: '' });
                    setIsJenisKerentananModalOpen(true);
                  }}
                  className="btn-pill-secondary text-xs h-9 px-3.5"
                >
                  <FolderPlus className="w-3.5 h-3.5 mr-1 text-[#C59B27]" /> + Jenis Kerentanan
                </Button>
              )}
            </div>
          </div>

          {/* Grouping per Jenis Kerentanan */}
          {jenisKerentananList?.map((jk: any) => {
            const listInGroup = kerentananList?.filter((k: any) => Number(k.jenis_kerentanan_id) === Number(jk.id)) || [];
            const isExpanded = !!expandedJenisKerentanan[jk.id];
            return (
              <Card key={jk.id} className="rounded-3xl border border-slate-200/60 shadow-[0_2px_12px_-4px_rgba(15,23,42,0.05)] bg-white overflow-hidden">
                <CardHeader
                  onClick={() => setExpandedJenisKerentanan((prev) => ({ ...prev, [jk.id]: !prev[jk.id] }))}
                  className={`py-3.5 px-6 bg-slate-50/70 flex flex-row items-center justify-between cursor-pointer select-none hover:bg-slate-100/70 transition-colors ${
                    isExpanded ? 'border-b border-slate-100' : ''
                  }`}
                >
                  <div className="flex items-center gap-3">
                    {isExpanded ? (
                      <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                    ) : (
                      <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                    )}
                    <span className="font-mono text-xs font-extrabold text-[#7A0C12] bg-[#FDF2F3] px-2.5 py-1 rounded-full border border-[#7A0C12]/20">
                      {jk.kode}
                    </span>
                    <div>
                      <CardTitle className="text-sm font-bold text-slate-900">{jk.nama}</CardTitle>
                      {jk.deskripsi && <CardDescription className="text-xs text-slate-500">{jk.deskripsi}</CardDescription>}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                    <span className="text-xs font-semibold text-slate-500 bg-white px-2.5 py-0.5 rounded-full border border-slate-200 mr-1">
                      {listInGroup.length} Kerentanan
                    </span>
                    <Button
                      size="icon"
                      variant="ghost"
                      title="Lihat Detail Jenis Kerentanan"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDetailJenisKerentanan({ ...jk, count: listInGroup.length });
                      }}
                      className="h-8 w-8 text-slate-500 hover:text-[#7A0C12] rounded-full"
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </Button>
                    {isSuperAdmin && (
                      <>
                        <Button
                          size="sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            setBatchJenisKerentananId(String(jk.id));
                            void refetchJenisKerentanan();
                            void refetchKerentanan();
                            setIsKerentananBatchModalOpen(true);
                          }}
                          className="btn-pill-primary text-xs h-8 px-3"
                        >
                          <Plus className="w-3.5 h-3.5 mr-1" /> Input Multi-Baris Kerentanan
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          title="Edit Jenis Kerentanan"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingJenisKerentanan(jk);
                            setJenisKerentananForm({ kode: jk.kode, nama: jk.nama, deskripsi: jk.deskripsi || '' });
                            setIsJenisKerentananModalOpen(true);
                          }}
                          className="h-8 px-2.5 text-xs text-slate-500 hover:text-[#7A0C12] rounded-full"
                        >
                          <FolderEdit className="w-3.5 h-3.5 mr-1" /> Edit Jenis
                        </Button>
                      </>
                    )}
                  </div>
                </CardHeader>
                {isExpanded && (
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow className="border-b border-slate-100">
                          <TableHead className="w-28 text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Kode</TableHead>
                          <TableHead className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Nama Kerentanan</TableHead>
                          <TableHead className="w-28 text-[11px] uppercase tracking-wider text-slate-400 font-semibold text-right">AKSI</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody className="divide-y divide-slate-100">
                        {listInGroup.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={3} className="text-center py-6 text-xs text-slate-400">
                              Belum ada kerentanan terdaftar di kelompok {jk.kode}.
                            </TableCell>
                          </TableRow>
                        ) : (
                          listInGroup.map((k: any) => (
                            <TableRow key={k.id} className="hover:bg-slate-50/50">
                              <TableCell className="font-mono text-xs font-bold text-slate-800">{k.kode}</TableCell>
                              <TableCell className="text-xs font-semibold text-slate-900">{k.nama}</TableCell>
                              <TableCell className="text-right">
                                <div className="flex items-center justify-end gap-1">
                                  <Button
                                    size="icon"
                                    variant="ghost"
                                    title="Lihat Detail Kerentanan"
                                    onClick={() => setDetailKerentanan({ ...k, jenis: jk })}
                                    className="h-8 w-8 text-slate-500 hover:text-[#7A0C12] rounded-full"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                  </Button>
                                  {isSuperAdmin && (
                                    <>
                                      <Button
                                        size="icon"
                                        variant="ghost"
                                        title="Edit Kerentanan"
                                        onClick={() => {
                                          setEditingKerentanan(k);
                                          setKerentananEditForm({
                                            jenis_kerentanan_id: String(k.jenis_kerentanan_id),
                                            kode: k.kode,
                                            nama: k.nama,
                                          });
                                          setIsKerentananEditModalOpen(true);
                                        }}
                                        className="h-8 w-8 text-slate-500 hover:text-[#7A0C12] rounded-full"
                                      >
                                        <Pencil className="w-3.5 h-3.5" />
                                      </Button>
                                    </>
                                  )}
                                </div>
                              </TableCell>
                            </TableRow>
                          ))
                        )}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* TAB 3: STANDAR KONTROL KEAMANAN                                */}
      {/* ------------------------------------------------------------- */}
      {subTab === 'standar' && (
        <Card className="rounded-3xl border border-slate-200/60 shadow-[0_2px_12px_-4px_rgba(15,23,42,0.05)] bg-white overflow-hidden">
          <CardHeader className="py-4 px-6 border-b border-slate-100 flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-sm font-extrabold text-slate-900">Standar &amp; Kerangka Kontrol</CardTitle>
              <CardDescription className="text-xs text-slate-500">
                Daftar acuan kerangka keamanan informasi (ISO/IEC 27001, BSSN, NIST).
              </CardDescription>
            </div>
            {isSuperAdmin && (
              <Button
                size="sm"
                onClick={() => {
                  setEditingStandar(null);
                  setStandarForm({ kode: '', nama: '', versi: '', referensi: '' });
                  setStandarFile(null);
                  setHapusStandarDokumen(false);
                  setIsStandarModalOpen(true);
                }}
                className="btn-pill-primary text-xs h-9 px-4"
              >
                <Plus className="w-3.5 h-3.5 mr-1" /> Tambah Standar
              </Button>
            )}
          </CardHeader>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="border-b border-slate-100">
                  <TableHead className="w-36 text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Kode</TableHead>
                  <TableHead className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Nama Standar</TableHead>
                  <TableHead className="w-28 text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Versi</TableHead>
                  <TableHead className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Referensi Dokumen</TableHead>
                  <TableHead className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Dokumen</TableHead>
                  <TableHead className="w-28 text-[11px] uppercase tracking-wider text-slate-400 font-semibold text-right">AKSI</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="divide-y divide-slate-100">
                {isStandarLoading ? (
                  <TableRow><TableCell colSpan={6}><Skeleton className="h-20 w-full" /></TableCell></TableRow>
                ) : standarList?.length === 0 ? (
                  <TableRow><TableCell colSpan={6} className="text-center py-6 text-xs text-slate-400">Belum ada standar kontrol terdaftar</TableCell></TableRow>
                ) : (
                  standarList?.map((s: any) => (
                    <TableRow key={s.id} className="hover:bg-slate-50/50">
                      <TableCell className="font-mono text-xs font-bold text-slate-800">{s.kode}</TableCell>
                      <TableCell className="text-xs font-semibold text-slate-900">{s.nama}</TableCell>
                      <TableCell className="text-xs text-slate-600">{s.versi || '-'}</TableCell>
                      <TableCell className="text-xs text-slate-500">{s.referensi || '-'}</TableCell>
                      <TableCell className="text-xs">
                        {s.has_dokumen ? (
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-700 border border-slate-200 max-w-[180px] truncate" title={s.dokumen_nama}>
                              <FileText className="w-3 h-3 text-[#7A0C12] shrink-0" />
                              <span className="truncate">{s.dokumen_nama}</span>
                            </span>
                            <Button
                              size="icon"
                              variant="ghost"
                              title="Pratinjau Dokumen"
                              onClick={() => openStandarPreview(s)}
                              className="h-7 w-7 text-slate-500 hover:text-[#7A0C12] rounded-full"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              title="Unduh Dokumen"
                              onClick={() => downloadAuthenticatedFile(`/standar-kontrol/${s.id}/download`, s.dokumen_nama || `Standar-${s.kode}`)}
                              className="h-7 w-7 text-slate-500 hover:text-[#7A0C12] rounded-full"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </Button>
                          </div>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            size="icon"
                            variant="ghost"
                            title="Lihat Detail Standar"
                            onClick={() => setDetailStandar(s)}
                            className="h-8 w-8 text-slate-500 hover:text-[#7A0C12] rounded-full"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </Button>
                          {isSuperAdmin && (
                            <>
                              <Button
                                size="icon"
                                variant="ghost"
                                title="Edit Standar Kontrol"
                                onClick={() => {
                                  setEditingStandar(s);
                                  setStandarForm({
                                    kode: s.kode || '',
                                    nama: s.nama || '',
                                    versi: s.versi || '',
                                    referensi: s.referensi || '',
                                  });
                                  setStandarFile(null);
                                  setHapusStandarDokumen(false);
                                  setIsStandarModalOpen(true);
                                }}
                                className="h-8 w-8 text-slate-500 hover:text-[#7A0C12] rounded-full"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </Button>
                            </>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </Card>
      )}

      {/* ------------------------------------------------------------- */}
      {/* TAB 4: SUMBER ANCAMAN (ACUAN) DENGAN CRUD FLEKSIBEL           */}
      {/* ------------------------------------------------------------- */}
      {subTab === 'sumber' && (
        <Card className="rounded-3xl border border-slate-200/60 shadow-[0_2px_12px_-4px_rgba(15,23,42,0.05)] bg-white overflow-hidden">
          <CardHeader className="py-4 px-6 border-b border-slate-100">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Info className="w-4 h-4 text-[#C59B27] shrink-0" />
                <div>
                  <CardTitle className="text-sm font-extrabold text-slate-900">Sumber Ancaman (Acuan ISO/IEC 27005 &amp; Kustom)</CardTitle>
                  <CardDescription className="text-xs text-slate-500">
                    Kelola klasifikasi sumber ancaman secara fleksibel untuk kebutuhan asesmen risiko organisasi.
                  </CardDescription>
                </div>
              </div>
              {isSuperAdmin && (
                <Button
                  size="sm"
                  onClick={() => {
                    setEditingSumber(null);
                    setSumberForm({ kode: '', nama: '', deskripsi: '' });
                    setIsSumberModalOpen(true);
                  }}
                  className="btn-pill-primary text-xs h-9 px-4 shrink-0"
                >
                  <Plus className="w-3.5 h-3.5 mr-1" /> Tambah Sumber Ancaman
                </Button>
              )}
            </div>
          </CardHeader>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="border-b border-slate-100">
                  <TableHead className="w-28 text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Kode</TableHead>
                  <TableHead className="w-56 text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Nama Sumber Ancaman</TableHead>
                  <TableHead className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Deskripsi</TableHead>
                  {isSuperAdmin && (
                    <TableHead className="w-24 text-[11px] uppercase tracking-wider text-slate-400 font-semibold text-right">Aksi</TableHead>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody className="divide-y divide-slate-100">
                {sumberList?.map((s: any) => (
                  <TableRow key={s.id || s.kode} className="hover:bg-slate-50/50">
                    <TableCell>
                      <span className="font-mono text-xs font-extrabold px-3 py-1 rounded-full bg-[#FDF2F3] text-[#7A0C12] border border-[#7A0C12]/20">
                        {s.kode}
                      </span>
                    </TableCell>
                    <TableCell className="text-xs font-bold text-slate-900">{s.nama}</TableCell>
                    <TableCell className="text-xs text-slate-600">{s.deskripsi || '-'}</TableCell>
                    {isSuperAdmin && (
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            size="icon"
                            variant="ghost"
                            title="Edit Sumber Ancaman"
                            onClick={() => {
                              setEditingSumber(s);
                              setSumberForm({
                                kode: s.kode || '',
                                nama: s.nama || '',
                                deskripsi: s.deskripsi || '',
                              });
                              setIsSumberModalOpen(true);
                            }}
                            className="h-8 w-8 text-slate-500 hover:text-[#7A0C12] rounded-full"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            title="Hapus Sumber Ancaman"
                            disabled={deleteSumberMutation.isPending}
                            onClick={() => {
                              if (confirm(`Hapus sumber ancaman "${s.kode} — ${s.nama}"?`)) {
                                deleteSumberMutation.mutate(s.id);
                              }
                            }}
                            className="h-8 w-8 text-slate-400 hover:text-rose-600 rounded-full"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
                {(!sumberList || sumberList.length === 0) && (
                  <TableRow>
                    <TableCell colSpan={isSuperAdmin ? 4 : 3} className="text-center py-6 text-xs text-slate-400">
                      Belum ada sumber ancaman terdaftar.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </Card>
      )}

      {/* ------------------------------------------------------------- */}
      {/* MODAL 1: TAMBAH / EDIT SUMBER ANCAMAN                         */}
      {/* ------------------------------------------------------------- */}
      <Dialog open={isSumberModalOpen} onOpenChange={setIsSumberModalOpen}>
        <DialogContent className="sm:max-w-md rounded-3xl p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              {editingSumber ? 'Edit Sumber Ancaman' : 'Tambah Sumber Ancaman Baru'}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              {editingSumber
                ? `Perbarui kode, nama, dan deskripsi sumber ancaman #${editingSumber.kode}.`
                : 'Tambahkan klasifikasi sumber ancaman baru yang dapat digunakan pada katalog ancaman dan asesmen risiko.'}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3.5 py-2">
            <div>
              <label className="text-xs font-semibold text-slate-700">Kode Sumber Ancaman *</label>
              <Input
                placeholder="Contoh: EKS, INT, MITRA"
                value={sumberForm.kode}
                onChange={(e) => setSumberForm({ ...sumberForm, kode: e.target.value.toUpperCase() })}
                maxLength={50}
                className="mt-1 h-10 text-xs font-mono rounded-xl uppercase"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">Nama Sumber Ancaman *</label>
              <Input
                placeholder="Contoh: Pihak Eksternal / Vendor"
                value={sumberForm.nama}
                onChange={(e) => setSumberForm({ ...sumberForm, nama: e.target.value })}
                className="mt-1 h-10 text-xs rounded-xl"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">Deskripsi / Ruang Lingkup</label>
              <Input
                placeholder="Penjelasan cakupan sumber ancaman"
                value={sumberForm.deskripsi}
                onChange={(e) => setSumberForm({ ...sumberForm, deskripsi: e.target.value })}
                className="mt-1 h-10 text-xs rounded-xl"
              />
            </div>
          </div>
          <DialogFooter className="pt-2">
            <Button variant="outline" onClick={() => setIsSumberModalOpen(false)} className="btn-pill-secondary text-xs">
              Batal
            </Button>
            <Button
              onClick={() => saveSumberMutation.mutate({ id: editingSumber?.id, data: sumberForm })}
              disabled={!sumberForm.kode.trim() || !sumberForm.nama.trim() || saveSumberMutation.isPending}
              className="btn-pill-primary text-xs"
            >
              {saveSumberMutation.isPending ? 'Menyimpan...' : editingSumber ? 'Simpan Perubahan' : 'Simpan Sumber Ancaman'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ------------------------------------------------------------- */}
      {/* MODAL 2: TAMBAH / EDIT JENIS KERENTANAN                      */}
      {/* ------------------------------------------------------------- */}
      <Dialog open={isJenisKerentananModalOpen} onOpenChange={setIsJenisKerentananModalOpen}>
        <DialogContent className="sm:max-w-md rounded-3xl p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              {editingJenisKerentanan ? 'Edit Jenis Kerentanan' : 'Tambah Jenis Kerentanan Baru'}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Pengelompokan kategori kerentanan (misal: V.1 Perangkat Keras).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3.5 py-2">
            <div>
              <label className="text-xs font-semibold text-slate-700">Kode Jenis *</label>
              <Input
                placeholder="Contoh: V.1"
                value={jenisKerentananForm.kode}
                onChange={(e) => setJenisKerentananForm({ ...jenisKerentananForm, kode: e.target.value.toUpperCase() })}
                className="mt-1 h-10 text-xs font-mono uppercase rounded-xl"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">Nama Jenis *</label>
              <Input
                placeholder="Contoh: Perangkat Keras (Hardware)"
                value={jenisKerentananForm.nama}
                onChange={(e) => setJenisKerentananForm({ ...jenisKerentananForm, nama: e.target.value })}
                className="mt-1 h-10 text-xs rounded-xl"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">Deskripsi</label>
              <Input
                placeholder="Uraian singkat cakupan jenis kerentanan"
                value={jenisKerentananForm.deskripsi}
                onChange={(e) => setJenisKerentananForm({ ...jenisKerentananForm, deskripsi: e.target.value })}
                className="mt-1 h-10 text-xs rounded-xl"
              />
            </div>
          </div>
          <DialogFooter className="pt-2">
            <Button variant="outline" onClick={() => setIsJenisKerentananModalOpen(false)} className="btn-pill-secondary text-xs">
              Batal
            </Button>
            <Button
              onClick={() => saveJenisKerentananMutation.mutate({
                id: editingJenisKerentanan?.id,
                data: jenisKerentananForm,
              })}
              disabled={!jenisKerentananForm.kode || !jenisKerentananForm.nama || saveJenisKerentananMutation.isPending}
              className="btn-pill-primary text-xs"
            >
              {saveJenisKerentananMutation.isPending ? 'Menyimpan...' : 'Simpan Jenis'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ------------------------------------------------------------- */}
      {/* MODAL 3: INPUT MULTI-BARIS KATALOG KERENTANAN (BATCH)          */}
      {/* ------------------------------------------------------------- */}
      <KerentananBatchModal
        open={isKerentananBatchModalOpen}
        onOpenChange={setIsKerentananBatchModalOpen}
        jenisKerentananList={jenisKerentananList}
        kerentananList={kerentananList}
        initialJenisId={batchJenisKerentananId}
        isPending={batchKerentananMutation.isPending}
        onSubmit={(payload) => batchKerentananMutation.mutate(payload)}
      />

      {/* ------------------------------------------------------------- */}
      {/* MODAL 4: TAMBAH / EDIT JENIS ANCAMAN                          */}
      {/* ------------------------------------------------------------- */}
      <Dialog open={isJenisAncamanModalOpen} onOpenChange={setIsJenisAncamanModalOpen}>
        <DialogContent className="sm:max-w-md rounded-3xl p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              {editingJenisAncaman ? 'Edit Jenis Ancaman' : 'Tambah Jenis Ancaman Baru'}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Kelompok jenis ancaman (contoh: T.1 Kerusakan Fisik, T.2 Peristiwa Alam).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3.5 py-2">
            <div>
              <label className="text-xs font-semibold text-slate-700">Kode Jenis *</label>
              <Input
                placeholder="Contoh: T.1"
                value={jenisAncamanForm.kode}
                onChange={(e) => setJenisAncamanForm({ ...jenisAncamanForm, kode: e.target.value.toUpperCase() })}
                className="mt-1 h-10 text-xs font-mono uppercase rounded-xl"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">Nama Jenis *</label>
              <Input
                placeholder="Contoh: Kerusakan Fisik"
                value={jenisAncamanForm.nama}
                onChange={(e) => setJenisAncamanForm({ ...jenisAncamanForm, nama: e.target.value })}
                className="mt-1 h-10 text-xs rounded-xl"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">Deskripsi</label>
              <Input
                placeholder="Keterangan singkat kelompok ancaman"
                value={jenisAncamanForm.deskripsi}
                onChange={(e) => setJenisAncamanForm({ ...jenisAncamanForm, deskripsi: e.target.value })}
                className="mt-1 h-10 text-xs rounded-xl"
              />
            </div>
          </div>
          <DialogFooter className="pt-2">
            <Button variant="outline" onClick={() => setIsJenisAncamanModalOpen(false)} className="btn-pill-secondary text-xs">
              Batal
            </Button>
            <Button
              onClick={() => saveJenisAncamanMutation.mutate({
                id: editingJenisAncaman?.id,
                data: jenisAncamanForm,
              })}
              disabled={!jenisAncamanForm.kode || !jenisAncamanForm.nama || saveJenisAncamanMutation.isPending}
              className="btn-pill-primary text-xs"
            >
              {saveJenisAncamanMutation.isPending ? 'Menyimpan...' : 'Simpan Jenis'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ------------------------------------------------------------- */}
      {/* MODAL 5: INPUT MULTI-BARIS ANCAMAN + SUMBER ANCAMAN (BATCH)  */}
      {/* ------------------------------------------------------------- */}
      <AncamanBatchModal
        open={isAncamanBatchModalOpen}
        onOpenChange={setIsAncamanBatchModalOpen}
        jenisAncamanList={jenisAncamanList}
        ancamanList={ancamanList}
        sumberList={sumberList}
        initialJenisId={batchJenisAncamanId}
        isPending={batchAncamanMutation.isPending}
        onSubmit={(payload) => batchAncamanMutation.mutate(payload)}
      />

      {/* ------------------------------------------------------------- */}
      {/* MODAL 6: EDIT ANCAMAN TUNGGAL                                 */}
      {/* ------------------------------------------------------------- */}
      <Dialog open={isAncamanEditModalOpen} onOpenChange={setIsAncamanEditModalOpen}>
        <DialogContent className="sm:max-w-md rounded-3xl p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">Edit Katalog Ancaman</DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Perbarui identitas ancaman #{editingAncaman?.kode} beserta sumber ancaman terkait.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3.5 py-2">
            <div>
              <label className="text-xs font-semibold text-slate-700">Jenis Ancaman *</label>
              <select
                className="w-full mt-1 border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-[#7A0C12]"
                value={ancamanEditForm.jenis_ancaman_id}
                onChange={(e) => setAncamanEditForm({ ...ancamanEditForm, jenis_ancaman_id: e.target.value })}
              >
                {jenisAncamanList?.map((j: any) => (
                  <option key={j.id} value={j.id}>{j.kode} &mdash; {j.nama}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">Kode Ancaman *</label>
              <Input
                value={ancamanEditForm.kode}
                onChange={(e) => setAncamanEditForm({ ...ancamanEditForm, kode: e.target.value.toUpperCase() })}
                className="mt-1 h-10 text-xs font-mono uppercase rounded-xl"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">Nama Ancaman *</label>
              <Input
                value={ancamanEditForm.nama}
                onChange={(e) => setAncamanEditForm({ ...ancamanEditForm, nama: e.target.value })}
                className="mt-1 h-10 text-xs rounded-xl"
              />
            </div>
            {/* Checklist Sumber Ancaman */}
            <div>
              <label className="text-xs font-semibold text-slate-700">Sumber Ancaman Terkait (Acuan)</label>
              <div className="flex flex-wrap items-center gap-2 mt-1.5">
                {(sumberList && sumberList.length > 0
                  ? sumberList
                  : [{ kode: 'S', nama: 'Sengaja' }, { kode: 'TS', nama: 'Tidak Sengaja' }, { kode: 'L', nama: 'Lingkungan' }]
                ).map((sa: any) => {
                  const sk = String(sa.kode).toUpperCase();
                  const isChecked = ancamanEditForm.sumber_kodes.includes(sk);
                  const label = `${sa.nama} (${sk})`;
                  return (
                    <button
                      key={sk}
                      type="button"
                      onClick={() => {
                        const cur = ancamanEditForm.sumber_kodes;
                        setAncamanEditForm({
                          ...ancamanEditForm,
                          sumber_kodes: isChecked ? cur.filter(x => x !== sk) : [...cur, sk],
                        });
                      }}
                      className={`px-3 py-1 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                        isChecked
                          ? 'bg-[#7A0C12] text-white shadow-2xs'
                          : 'bg-white text-slate-600 border border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
          <DialogFooter className="pt-2">
            <Button variant="outline" onClick={() => setIsAncamanEditModalOpen(false)} className="btn-pill-secondary text-xs">
              Batal
            </Button>
            <Button
              onClick={() => updateAncamanMutation.mutate({ id: editingAncaman.id, data: ancamanEditForm })}
              disabled={!ancamanEditForm.kode || !ancamanEditForm.nama || updateAncamanMutation.isPending}
              className="btn-pill-primary text-xs"
            >
              {updateAncamanMutation.isPending ? 'Menyimpan...' : 'Simpan Perubahan'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ------------------------------------------------------------- */}
      {/* MODAL 7: TAMBAH / EDIT STANDAR KONTROL                        */}
      {/* ------------------------------------------------------------- */}
      <Dialog
        open={isStandarModalOpen}
        onOpenChange={(open) => {
          setIsStandarModalOpen(open);
          if (!open) {
            setEditingStandar(null);
            setStandarFile(null);
            setHapusStandarDokumen(false);
          }
        }}
      >
        <DialogContent className="sm:max-w-md rounded-3xl p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              {editingStandar ? 'Edit Standar Kontrol Keamanan' : 'Tambah Standar Kontrol Keamanan'}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Registrasikan acuan kerangka kontrol standar ISO atau regulasi nasional beserta dokumen lampirannya.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3.5 py-2">
            <div>
              <label className="text-xs font-semibold text-slate-700">Kode Standar *</label>
              <Input
                placeholder="Misal: ISO-27001-2022"
                value={standarForm.kode}
                onChange={(e) => setStandarForm({ ...standarForm, kode: e.target.value.toUpperCase() })}
                className="mt-1 h-10 text-xs font-mono uppercase rounded-xl"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">Nama Standar *</label>
              <Input
                placeholder="Misal: ISO/IEC 27001:2022 Lampiran A"
                value={standarForm.nama}
                onChange={(e) => setStandarForm({ ...standarForm, nama: e.target.value })}
                className="mt-1 h-10 text-xs rounded-xl"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">Versi</label>
              <Input
                placeholder="Misal: 2022"
                value={standarForm.versi}
                onChange={(e) => setStandarForm({ ...standarForm, versi: e.target.value })}
                className="mt-1 h-10 text-xs rounded-xl"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">Referensi Dokumen</label>
              <Input
                placeholder="Misal: Peraturan BSSN No. 4 Tahun 2021"
                value={standarForm.referensi}
                onChange={(e) => setStandarForm({ ...standarForm, referensi: e.target.value })}
                className="mt-1 h-10 text-xs rounded-xl"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">
                Unggah Dokumen Standar (PDF / DOC / DOCX / Gambar, maks. 10 MB — Opsional)
              </label>
              <div className="mt-1.5 space-y-2">
                <label className="flex items-center justify-center gap-2 px-3 py-2.5 border border-dashed border-slate-300 rounded-xl bg-slate-50/70 hover:bg-slate-100/70 cursor-pointer text-xs text-slate-600 transition-colors">
                  <Upload className="w-3.5 h-3.5 text-[#7A0C12]" />
                  <span>{standarFile ? 'Ganti berkas terpilih' : 'Pilih berkas dokumen'}</span>
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.webp"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      if (f.size > 10 * 1024 * 1024) {
                        toast.error('Ukuran berkas melebihi batas maksimal 10 MB.');
                        e.target.value = '';
                        return;
                      }
                      setStandarFile(f);
                      setHapusStandarDokumen(false);
                    }}
                  />
                </label>
                {standarFile && (
                  <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#FDF2F3] border border-[#7A0C12]/20 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText className="w-3.5 h-3.5 text-[#7A0C12] shrink-0" />
                      <span className="truncate font-semibold text-slate-800">{standarFile.name}</span>
                      <span className="text-[11px] text-slate-500 shrink-0">({formatFileSize(standarFile.size)})</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setStandarFile(null)}
                      className="text-slate-400 hover:text-rose-600"
                      title="Batalkan pilihan berkas"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
                {editingStandar?.has_dokumen && !standarFile && (
                  <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      <span className={`truncate ${hapusStandarDokumen ? 'line-through text-slate-400' : 'text-slate-700 font-medium'}`}>
                        {editingStandar.dokumen_nama}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setHapusStandarDokumen((prev) => !prev)}
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                        hapusStandarDokumen
                          ? 'bg-slate-200 text-slate-700'
                          : 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                      }`}
                    >
                      {hapusStandarDokumen ? 'Urungkan Hapus' : 'Hapus Lampiran'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
          <DialogFooter className="pt-2">
            <Button variant="outline" onClick={() => setIsStandarModalOpen(false)} className="btn-pill-secondary text-xs">
              Batal
            </Button>
            <Button
              onClick={() =>
                saveStandarMutation.mutate({
                  id: editingStandar?.id,
                  data: standarForm,
                  file: standarFile,
                  hapusDokumen: hapusStandarDokumen,
                })
              }
              disabled={!standarForm.kode || !standarForm.nama || saveStandarMutation.isPending}
              className="btn-pill-primary text-xs"
            >
              {saveStandarMutation.isPending ? 'Menyimpan...' : editingStandar ? 'Simpan Perubahan' : 'Simpan Standar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ------------------------------------------------------------- */}
      {/* MODAL 8: EDIT KERENTANAN TUNGGAL                              */}
      {/* ------------------------------------------------------------- */}
      <Dialog open={isKerentananEditModalOpen} onOpenChange={setIsKerentananEditModalOpen}>
        <DialogContent className="sm:max-w-md rounded-3xl p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">Edit Katalog Kerentanan</DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Perbarui identitas kerentanan #{editingKerentanan?.kode}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3.5 py-2">
            <div>
              <label className="text-xs font-semibold text-slate-700">Jenis Kerentanan *</label>
              <select
                className="w-full mt-1 border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-[#7A0C12]"
                value={kerentananEditForm.jenis_kerentanan_id}
                onChange={(e) => setKerentananEditForm({ ...kerentananEditForm, jenis_kerentanan_id: e.target.value })}
              >
                {jenisKerentananList?.map((j: any) => (
                  <option key={j.id} value={j.id}>{j.kode} &mdash; {j.nama}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">Kode Kerentanan *</label>
              <Input
                value={kerentananEditForm.kode}
                onChange={(e) => setKerentananEditForm({ ...kerentananEditForm, kode: e.target.value.toUpperCase() })}
                className="mt-1 h-10 text-xs font-mono uppercase rounded-xl"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">Nama Kerentanan *</label>
              <Input
                value={kerentananEditForm.nama}
                onChange={(e) => setKerentananEditForm({ ...kerentananEditForm, nama: e.target.value })}
                className="mt-1 h-10 text-xs rounded-xl"
              />
            </div>
          </div>
          <DialogFooter className="pt-2">
            <Button variant="outline" onClick={() => setIsKerentananEditModalOpen(false)} className="btn-pill-secondary text-xs">
              Batal
            </Button>
            <Button
              onClick={() => updateKerentananMutation.mutate({ id: editingKerentanan.id, data: kerentananEditForm })}
              disabled={!kerentananEditForm.kode || !kerentananEditForm.nama || updateKerentananMutation.isPending}
              className="btn-pill-primary text-xs"
            >
              {updateKerentananMutation.isPending ? 'Menyimpan...' : 'Simpan Perubahan'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ------------------------------------------------------------- */}
      {/* MODAL 9: DETAIL JENIS ANCAMAN                                 */}
      {/* ------------------------------------------------------------- */}
      <Dialog open={!!detailJenisAncaman} onOpenChange={(open) => !open && setDetailJenisAncaman(null)}>
        <DialogContent className="sm:max-w-md rounded-3xl p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">Detail Jenis Ancaman</DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Informasi kelompok jenis ancaman pada katalog ISO/IEC 27005.
            </DialogDescription>
          </DialogHeader>
          {detailJenisAncaman && (
            <div className="space-y-3 py-2 text-xs">
              <div>
                <span className="text-slate-400 font-semibold uppercase text-[10px]">Kode</span>
                <p className="font-mono font-bold text-slate-900 mt-0.5">{detailJenisAncaman.kode}</p>
              </div>
              <div>
                <span className="text-slate-400 font-semibold uppercase text-[10px]">Nama Jenis Ancaman</span>
                <p className="font-semibold text-slate-900 mt-0.5">{detailJenisAncaman.nama}</p>
              </div>
              <div>
                <span className="text-slate-400 font-semibold uppercase text-[10px]">Jumlah Ancaman Terdaftar</span>
                <p className="text-slate-700 mt-0.5">{detailJenisAncaman.count ?? 0} Ancaman</p>
              </div>
              {detailJenisAncaman.deskripsi && (
                <div>
                  <span className="text-slate-400 font-semibold uppercase text-[10px]">Deskripsi</span>
                  <p className="text-slate-700 whitespace-pre-wrap mt-0.5">{detailJenisAncaman.deskripsi}</p>
                </div>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDetailJenisAncaman(null)} className="btn-pill-secondary text-xs">
              Tutup
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ------------------------------------------------------------- */}
      {/* MODAL 10: DETAIL ANCAMAN                                      */}
      {/* ------------------------------------------------------------- */}
      <Dialog open={!!detailAncaman} onOpenChange={(open) => !open && setDetailAncaman(null)}>
        <DialogContent className="sm:max-w-lg rounded-3xl p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">Detail Ancaman</DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Informasi lengkap item katalog ancaman.
            </DialogDescription>
          </DialogHeader>
          {detailAncaman && (
            <div className="space-y-3.5 py-2 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <span className="text-slate-400 font-semibold uppercase text-[10px]">Kode</span>
                  <p className="font-mono font-bold text-slate-900 mt-0.5">{detailAncaman.kode}</p>
                </div>
                <div>
                  <span className="text-slate-400 font-semibold uppercase text-[10px]">Jenis Ancaman</span>
                  <p className="font-semibold text-slate-900 mt-0.5">
                    {detailAncaman.jenis?.kode} &mdash; {detailAncaman.jenis?.nama}
                  </p>
                </div>
              </div>
              <div>
                <span className="text-slate-400 font-semibold uppercase text-[10px]">Nama Ancaman</span>
                <p className="font-semibold text-slate-900 mt-0.5">{detailAncaman.nama}</p>
              </div>
              <div>
                <span className="text-slate-400 font-semibold uppercase text-[10px]">Sumber Ancaman</span>
                <div className="flex items-center gap-1.5 flex-wrap mt-1">
                  {detailAncaman.sumberTags && detailAncaman.sumberTags.length > 0 ? (
                    detailAncaman.sumberTags.map((st: string) => (
                      <span
                        key={st}
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                          st === 'S'
                            ? 'bg-rose-50 text-rose-700 border border-rose-200'
                            : st === 'TS'
                            ? 'bg-[#FDF8E8] text-[#9A7411] border border-[#C59B27]/40'
                            : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        }`}
                      >
                        {st}
                      </span>
                    ))
                  ) : (
                    <span className="text-slate-400 italic">Umum</span>
                  )}
                </div>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDetailAncaman(null)} className="btn-pill-secondary text-xs">
              Tutup
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ------------------------------------------------------------- */}
      {/* MODAL 11: DETAIL JENIS KERENTANAN                             */}
      {/* ------------------------------------------------------------- */}
      <Dialog open={!!detailJenisKerentanan} onOpenChange={(open) => !open && setDetailJenisKerentanan(null)}>
        <DialogContent className="sm:max-w-md rounded-3xl p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">Detail Jenis Kerentanan</DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Informasi kelompok jenis kerentanan pada katalog ISO/IEC 27005.
            </DialogDescription>
          </DialogHeader>
          {detailJenisKerentanan && (
            <div className="space-y-3 py-2 text-xs">
              <div>
                <span className="text-slate-400 font-semibold uppercase text-[10px]">Kode</span>
                <p className="font-mono font-bold text-slate-900 mt-0.5">{detailJenisKerentanan.kode}</p>
              </div>
              <div>
                <span className="text-slate-400 font-semibold uppercase text-[10px]">Nama Jenis Kerentanan</span>
                <p className="font-semibold text-slate-900 mt-0.5">{detailJenisKerentanan.nama}</p>
              </div>
              <div>
                <span className="text-slate-400 font-semibold uppercase text-[10px]">Jumlah Kerentanan Terdaftar</span>
                <p className="text-slate-700 mt-0.5">{detailJenisKerentanan.count ?? 0} Kerentanan</p>
              </div>
              {detailJenisKerentanan.deskripsi && (
                <div>
                  <span className="text-slate-400 font-semibold uppercase text-[10px]">Deskripsi</span>
                  <p className="text-slate-700 whitespace-pre-wrap mt-0.5">{detailJenisKerentanan.deskripsi}</p>
                </div>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDetailJenisKerentanan(null)} className="btn-pill-secondary text-xs">
              Tutup
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ------------------------------------------------------------- */}
      {/* MODAL 12: DETAIL KERENTANAN                                   */}
      {/* ------------------------------------------------------------- */}
      <Dialog open={!!detailKerentanan} onOpenChange={(open) => !open && setDetailKerentanan(null)}>
        <DialogContent className="sm:max-w-lg rounded-3xl p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">Detail Kerentanan</DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Informasi lengkap item katalog kerentanan.
            </DialogDescription>
          </DialogHeader>
          {detailKerentanan && (
            <div className="space-y-3.5 py-2 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <span className="text-slate-400 font-semibold uppercase text-[10px]">Kode</span>
                  <p className="font-mono font-bold text-slate-900 mt-0.5">{detailKerentanan.kode}</p>
                </div>
                <div>
                  <span className="text-slate-400 font-semibold uppercase text-[10px]">Jenis Kerentanan</span>
                  <p className="font-semibold text-slate-900 mt-0.5">
                    {detailKerentanan.jenis?.kode} &mdash; {detailKerentanan.jenis?.nama}
                  </p>
                </div>
              </div>
              <div>
                <span className="text-slate-400 font-semibold uppercase text-[10px]">Nama Kerentanan</span>
                <p className="font-semibold text-slate-900 mt-0.5">{detailKerentanan.nama}</p>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDetailKerentanan(null)} className="btn-pill-secondary text-xs">
              Tutup
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ------------------------------------------------------------- */}
      {/* MODAL 13: KONFIRMASI HAPUS KATALOG                            */}
      {/* ------------------------------------------------------------- */}
      <Dialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent className="sm:max-w-md rounded-3xl p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">Konfirmasi Penghapusan</DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Apakah Anda yakin ingin menghapus data katalog berikut?
            </DialogDescription>
          </DialogHeader>
          {deleteTarget && (
            <div className="p-3.5 rounded-2xl bg-rose-50/70 border border-rose-200/70 text-xs">
              <p className="font-mono font-bold text-rose-800">{deleteTarget.kode}</p>
              <p className="font-semibold text-slate-800 mt-0.5">{deleteTarget.nama}</p>
            </div>
          )}
          <DialogFooter className="pt-2">
            <Button variant="outline" onClick={() => setDeleteTarget(null)} className="btn-pill-secondary text-xs">
              Batal
            </Button>
            <Button
              variant="destructive"
              onClick={() => deleteTarget && deleteCatalogMutation.mutate(deleteTarget)}
              disabled={deleteCatalogMutation.isPending}
              className="rounded-full text-xs"
            >
              {deleteCatalogMutation.isPending ? 'Menghapus...' : 'Ya, Hapus'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ------------------------------------------------------------- */}
      {/* MODAL 14: DETAIL STANDAR KONTROL                              */}
      {/* ------------------------------------------------------------- */}
      <Dialog open={!!detailStandar} onOpenChange={(open) => !open && setDetailStandar(null)}>
        <DialogContent className="sm:max-w-lg rounded-3xl p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">Detail Standar Kontrol Keamanan</DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Informasi lengkap acuan standar kontrol keamanan informasi.
            </DialogDescription>
          </DialogHeader>
          {detailStandar && (
            <div className="space-y-3.5 py-2 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <span className="text-slate-400 font-semibold uppercase text-[10px]">Kode</span>
                  <p className="font-mono font-bold text-slate-900 mt-0.5">{detailStandar.kode}</p>
                </div>
                <div>
                  <span className="text-slate-400 font-semibold uppercase text-[10px]">Versi</span>
                  <p className="font-semibold text-slate-900 mt-0.5">{detailStandar.versi || '-'}</p>
                </div>
              </div>
              <div>
                <span className="text-slate-400 font-semibold uppercase text-[10px]">Nama Standar</span>
                <p className="font-semibold text-slate-900 mt-0.5">{detailStandar.nama}</p>
              </div>
              <div>
                <span className="text-slate-400 font-semibold uppercase text-[10px]">Referensi Dokumen</span>
                <p className="text-slate-700 mt-0.5">{detailStandar.referensi || '-'}</p>
              </div>
              <div>
                <span className="text-slate-400 font-semibold uppercase text-[10px]">Lampiran Dokumen Standar</span>
                {detailStandar.has_dokumen ? (
                  <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 p-3 rounded-2xl bg-slate-50 border border-slate-200">
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText className="w-4 h-4 text-[#7A0C12] shrink-0" />
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-800 truncate">{detailStandar.dokumen_nama}</p>
                        {detailStandar.dokumen_ukuran ? (
                          <p className="text-[11px] text-slate-500">{formatFileSize(detailStandar.dokumen_ukuran)}</p>
                        ) : null}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => openStandarPreview(detailStandar)}
                        className="btn-pill-secondary text-xs h-8 px-3"
                      >
                        <Eye className="w-3.5 h-3.5 mr-1" /> Pratinjau
                      </Button>
                      <Button
                        size="sm"
                        onClick={() =>
                          downloadAuthenticatedFile(
                            `/standar-kontrol/${detailStandar.id}/download`,
                            detailStandar.dokumen_nama || `Standar-${detailStandar.kode}`,
                          )
                        }
                        className="btn-pill-primary text-xs h-8 px-3"
                      >
                        <Download className="w-3.5 h-3.5 mr-1" /> Unduh
                      </Button>
                    </div>
                  </div>
                ) : (
                  <p className="text-slate-400 italic mt-0.5">Tidak ada dokumen terlampir.</p>
                )}
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDetailStandar(null)} className="btn-pill-secondary text-xs">
              Tutup
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ------------------------------------------------------------- */}
      {/* MODAL 15: PRATINJAU DOKUMEN STANDAR KONTROL                   */}
      {/* ------------------------------------------------------------- */}
      <Dialog open={!!standarPreviewDoc} onOpenChange={(open) => !open && closeStandarPreview()}>
        <DialogContent className="sm:max-w-4xl rounded-3xl p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              Pratinjau Dokumen: {standarPreviewDoc?.dokumen_nama || standarPreviewDoc?.kode}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              {standarPreviewDoc?.kode} &mdash; {standarPreviewDoc?.nama}
            </DialogDescription>
          </DialogHeader>
          <div className="min-h-[420px] max-h-[70vh] overflow-auto rounded-2xl border border-slate-200 bg-slate-50 flex items-center justify-center">
            {isStandarPreviewLoading ? (
              <div className="p-8 text-xs text-slate-500">Memuat pratinjau dokumen...</div>
            ) : standarPreviewError ? (
              <div className="p-8 text-center text-xs text-rose-600">{standarPreviewError}</div>
            ) : standarPreviewUrl ? (
              String(standarPreviewDoc?.dokumen_mime || '').startsWith('image/') ? (
                <img
                  src={standarPreviewUrl}
                  alt={standarPreviewDoc?.dokumen_nama || 'Pratinjau Dokumen'}
                  className="max-w-full max-h-[68vh] object-contain"
                />
              ) : String(standarPreviewDoc?.dokumen_mime || '').includes('pdf') ||
                String(standarPreviewDoc?.dokumen_nama || '').toLowerCase().endsWith('.pdf') ? (
                <iframe
                  src={standarPreviewUrl}
                  title={standarPreviewDoc?.dokumen_nama || 'Pratinjau PDF'}
                  className="w-full h-[68vh] border-0"
                />
              ) : (
                <div className="p-8 text-center space-y-3">
                  <FileText className="w-10 h-10 text-slate-400 mx-auto" />
                  <p className="text-xs text-slate-600">
                    Pratinjau langsung tidak tersedia untuk format berkas ini. Silakan unduh untuk membukanya.
                  </p>
                  <Button
                    size="sm"
                    onClick={() =>
                      downloadAuthenticatedFile(
                        `/standar-kontrol/${standarPreviewDoc.id}/download`,
                        standarPreviewDoc.dokumen_nama || `Standar-${standarPreviewDoc.kode}`,
                      )
                    }
                    className="btn-pill-primary text-xs"
                  >
                    <Download className="w-3.5 h-3.5 mr-1" /> Unduh Dokumen
                  </Button>
                </div>
              )
            ) : null}
          </div>
          <DialogFooter className="pt-2">
            {standarPreviewDoc && (
              <Button
                variant="outline"
                onClick={() =>
                  downloadAuthenticatedFile(
                    `/standar-kontrol/${standarPreviewDoc.id}/download`,
                    standarPreviewDoc.dokumen_nama || `Standar-${standarPreviewDoc.kode}`,
                  )
                }
                className="btn-pill-secondary text-xs"
              >
                <Download className="w-3.5 h-3.5 mr-1" /> Unduh
              </Button>
            )}
            <Button variant="outline" onClick={closeStandarPreview} className="btn-pill-secondary text-xs">
              Tutup
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default MetodeRisikoPage;
