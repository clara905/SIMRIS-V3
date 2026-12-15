import React, { useState } from 'react'
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { api } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import { downloadAuthenticatedFile } from '@/lib/download'
import { LIVE_POLL_FAST, LIVE_POLL_NORMAL, invalidateSimrisDomains } from '@/lib/realtime'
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
  ClipboardList,
  CheckCircle2,
  Clock,
  User,
  AlertTriangle,
  Building2,
  Calendar,
  Layers,
  ArrowRight,
  Plus,
  FileCheck,
  History,
  Download,
  X,
  FileText,
} from 'lucide-react'
import type { ApiResponse, PaginatedResponse, AsesmenRisiko } from '@/types/simris'

interface MitigasiPusatPageProps {
  isStaffWorkspace?: boolean
}

export const MitigasiPusatPage: React.FC<MitigasiPusatPageProps> = ({
  isStaffWorkspace = false,
}) => {
  const { session } = useAuth()
  const queryClient = useQueryClient()
  const role = session?.active_role || 'STAFF'
  const isStaff = role === 'STAFF'
  const isKasub = role === 'KASUB'
  const canAlihPic = isStaff || isKasub
  const canLaporProgres = isStaff

  const [searchParams] = useSearchParams()
  const initialStatus = (searchParams.get('status') || 'ALL').toUpperCase()

  // Selected Asesmen Filter
  const [selectedAsesmenId, setSelectedAsesmenId] = useState<string>('')
  const [statusFilter, setStatusFilter] = useState<string>(initialStatus)

  // Modal & Drawer States
  const [laporModalOpen, setLaporModalOpen] = useState(false)
  const [alihPicModalOpen, setAlihPicModalOpen] = useState(false)
  const [detailDrawerOpen, setDetailDrawerOpen] = useState(false)
  const [selectedRencanaId, setSelectedRencanaId] = useState<number | null>(null)
  const [selectedRencana, setSelectedRencana] = useState<any>(null)

  // 1. Fetch Daftar Asesmen dalam wewenang
  const { data: asesmenResponse } = useQuery({
    queryKey: ['asesmen-for-mitigasi'],
    queryFn: async () => {
      const res = await api.get<PaginatedResponse<AsesmenRisiko>>('/asesmen', {
        params: { per_page: 50 },
      })
      return res.data
    },
  })

  const asesmenList = asesmenResponse?.data || []

  // Auto-select first asesmen
  React.useEffect(() => {
    if (asesmenList.length > 0 && !selectedAsesmenId) {
      setSelectedAsesmenId(String(asesmenList[0].id))
    }
  }, [asesmenList, selectedAsesmenId])

  // 2. Fetch Rencana Penanganan untuk Asesmen Terpilih
  const {
    data: rencanaList = [],
    isLoading: isRencanaLoading,
  } = useQuery({
    queryKey: ['mitigasi-rencana-list', selectedAsesmenId],
    enabled: !!selectedAsesmenId,
    refetchInterval: LIVE_POLL_FAST,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const res = await api.get<ApiResponse<any[]>>(`/asesmen/${selectedAsesmenId}/rencana-penanganan`)
      return res.data.data
    },
  })

  // 3. Fetch Detail Rencana Terpilih (Termasuk Timeline Progres & Bukti)
  const { data: detailRencana, isLoading: isDetailLoading } = useQuery({
    queryKey: ['rencana-detail-timeline', selectedRencanaId],
    enabled: !!selectedRencanaId && detailDrawerOpen,
    refetchInterval: LIVE_POLL_FAST,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const res = await api.get<ApiResponse<any>>(`/rencana-penanganan/${selectedRencanaId}`)
      return res.data.data
    },
  })

  // 4. Fetch Pegawai List untuk Alih PIC
  const { data: pegawaiList = [] } = useQuery({
    queryKey: ['pegawai-mitigasi-dropdown'],
    enabled: alihPicModalOpen,
    queryFn: async () => {
      const res = await api.get<ApiResponse<any[]>>('/pegawai', { params: { per_page: 100 } })
      return res.data.data
    },
  })

  // Form Lapor Progres
  const [progresForm, setProgresForm] = useState({
    uraian: '',
    hasil: '',
    kendala: '',
    status: 'SEDANG_DILAKSANAKAN',
    keterangan_bukti: '',
  })
  const [progresFile, setProgresFile] = useState<File | null>(null)

  // Form Alih PIC
  const [alihPicForm, setAlihPicForm] = useState({ pic_id: '' })

  // Mutasi: Lapor Progres (mendukung unggah file dokumen langsung oleh Staff)
  const laporProgresMutation = useMutation({
    mutationFn: async ({
      rencanaId,
      payload,
      file,
    }: {
      rencanaId: number
      payload: typeof progresForm
      file: File | null
    }) => {
      const fd = new FormData()
      fd.append('uraian', payload.uraian)
      fd.append('hasil', payload.hasil)
      fd.append('kendala', payload.kendala)
      fd.append('status', payload.status)
      if (file) {
        fd.append('file', file)
        if (payload.keterangan_bukti.trim()) {
          fd.append('keterangan_bukti', payload.keterangan_bukti.trim())
        }
      }
      const res = await api.post(`/rencana-penanganan/${rencanaId}/progres`, fd)
      return res.data
    },
    onSuccess: () => {
      toast.success('Laporan progres mitigasi berhasil dicatat.')
      setLaporModalOpen(false)
      setSelectedRencana(null)
      setProgresFile(null)
      setProgresForm({
        uraian: '',
        hasil: '',
        kendala: '',
        status: 'SEDANG_DILAKSANAKAN',
        keterangan_bukti: '',
      })
      invalidateSimrisDomains(queryClient, ['rencana-penanganan', 'asesmen', 'dashboard'])
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Gagal melaporkan progres.')
    },
  })

  // Mutasi: Alih PIC
  const alihPicMutation = useMutation({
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

  // Filter Rencana
  const filteredRencana = rencanaList.filter((r: any) => {
    if (statusFilter === 'ALL') return true
    if (statusFilter === 'OVERDUE') {
      return r.status !== 'SELESAI' && new Date(r.target_selesai) < new Date()
    }
    return r.status === statusFilter
  })

  return (
    <div className={isStaffWorkspace ? 'max-w-6xl mx-auto space-y-6' : 'space-y-6'}>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {isStaffWorkspace ? 'Pelaksanaan Mitigasi Risiko Saya' : 'Pusat Rencana Penanganan & Mitigasi'}
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Pengawasan pelaksanaan perlakuan risiko keamanan informasi, pelaporan progres mitigasi, dan alih PIC.
          </p>
        </div>
      </div>

      {/* Selector Asesmen & Filter Status */}
      <Card className="border border-slate-200 shadow-2xs bg-white">
        <CardContent className="p-4 flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
            <ClipboardList className="w-3.5 h-3.5 text-[#88131B]" />
            Pilih Berkas Asesmen:
          </div>

          <div className="flex-1 min-w-[280px]">
            <Select value={selectedAsesmenId} onValueChange={setSelectedAsesmenId}>
              <SelectTrigger className="h-9 text-xs">
                <SelectValue placeholder="Pilih Berkas Asesmen..." />
              </SelectTrigger>
              <SelectContent>
                {asesmenList.map((a) => (
                  <SelectItem key={a.id} value={String(a.id)}>
                    {a.seri?.kode} v{a.nomor_versi} — {a.seri?.nama || a.tujuan} ({a.unit?.nama})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="w-48">
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="h-9 text-xs">
                <SelectValue placeholder="Filter Status..." />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">Semua Status</SelectItem>
                <SelectItem value="SEDANG_DILAKSANAKAN">Sedang Dilaksanakan</SelectItem>
                <SelectItem value="SELESAI">Selesai</SelectItem>
                <SelectItem value="OVERDUE">Melewati Tenggat (Overdue)</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Tabel Rencana Penanganan */}
      <Card className="border border-slate-200 shadow-2xs overflow-hidden bg-white">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader className="bg-slate-50">
              <TableRow>
                <TableHead className="w-24 text-xs font-bold">Kode</TableHead>
                <TableHead className="text-xs font-bold">Uraian Rencana Mitigasi</TableHead>
                <TableHead className="w-28 text-center text-xs font-bold">Kategori</TableHead>
                <TableHead className="w-36 text-xs font-bold">PIC Pelaksana</TableHead>
                <TableHead className="w-32 text-xs font-bold">Target Selesai</TableHead>
                <TableHead className="w-32 text-center text-xs font-bold">Status</TableHead>
                <TableHead className="w-48 text-right text-xs font-bold">Aksi</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isRencanaLoading ? (
                Array.from({ length: 4 }).map((_, i) => (
                  <TableRow key={i}><TableCell colSpan={7}><Skeleton className="h-6 w-full" /></TableCell></TableRow>
                ))
              ) : filteredRencana.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-12 text-slate-400 text-xs">
                    <ClipboardList className="w-10 h-10 mx-auto mb-2 text-slate-300 stroke-1" />
                    <p className="text-sm font-semibold text-slate-700">Tidak Ada Rencana Penanganan</p>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Pilih asesmen risiko lain atau buat rencana penanganan baru di dalam detail asesmen.
                    </p>
                  </TableCell>
                </TableRow>
              ) : (
                filteredRencana.map((renc: any) => {
                  const isClosed = renc.status === 'SELESAI'
                  const isOverdue = !isClosed && new Date(renc.target_selesai) < new Date()

                  return (
                    <TableRow key={renc.id} className="hover:bg-slate-50 text-xs">
                      <TableCell className="font-mono font-bold text-slate-900">{renc.kode}</TableCell>
                      <TableCell>
                        <div className="font-semibold text-slate-900">{renc.uraian}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          Menangani {renc.risiko?.length ?? 0} risiko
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
                        <div className="flex items-center justify-end gap-1.5">
                          {/* Tombol Buka Drawer Timeline Progres */}
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setSelectedRencanaId(renc.id)
                              setDetailDrawerOpen(true)
                            }}
                            className="h-7 text-xs px-2 text-[#88131B] hover:bg-[#88131B]/10"
                          >
                            Timeline &rarr;
                          </Button>

                          {!isClosed && (
                            <>
                              {canAlihPic && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => {
                                    setSelectedRencana(renc)
                                    setAlihPicForm({ pic_id: String(renc.pic_id) })
                                    setAlihPicModalOpen(true)
                                  }}
                                  className="h-7 text-xs px-2"
                                >
                                  Alih PIC
                                </Button>
                              )}

                              {canLaporProgres && (
                                <Button
                                  size="sm"
                                  onClick={() => {
                                    setSelectedRencana(renc)
                                    setProgresFile(null)
                                    setProgresForm({
                                      uraian: '',
                                      hasil: '',
                                      kendala: '',
                                      status: 'SEDANG_DILAKSANAKAN',
                                      keterangan_bukti: '',
                                    })
                                    setLaporModalOpen(true)
                                  }}
                                  className="h-7 text-xs px-2.5 bg-[#88131B] hover:bg-[#701016] text-white"
                                >
                                  Lapor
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

      {/* DRAWER: DETAIL RENCANA & TIMELINE PROGRES */}
      {detailDrawerOpen && (
        <div className="fixed inset-y-0 right-0 z-50 w-full max-w-2xl bg-white shadow-2xl border-l border-slate-200 flex flex-col">
          <div className="p-5 border-b border-slate-200 bg-slate-50 flex items-start justify-between">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-[#88131B] text-white">
                  {detailRencana?.kode || 'RENCANA'}
                </span>
                <StatusBadge status={detailRencana?.status || 'SEDANG_DILAKSANAKAN'} />
              </div>
              <h2 className="text-base font-bold text-slate-900 mt-1">
                {detailRencana?.uraian || 'Memuat rincian...'}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => {
                setDetailDrawerOpen(false)
                setSelectedRencanaId(null)
              }}
              className="p-1 rounded-md text-slate-400 hover:text-slate-700"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-6 space-y-6">
            {isDetailLoading ? (
              <div className="space-y-3">
                <Skeleton className="h-20 w-full" />
                <Skeleton className="h-40 w-full" />
              </div>
            ) : !detailRencana ? (
              <p className="text-center text-slate-400 text-xs py-8">Rincian rencana tidak ditemukan.</p>
            ) : (
              <>
                {/* Ringkasan Parameter */}
                <Card className="border border-slate-200 shadow-2xs">
                  <CardContent className="p-4 grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <span className="text-slate-400">PIC Penanggung Jawab:</span>
                      <p className="font-semibold text-slate-800">{detailRencana.pic?.nama || '-'}</p>
                    </div>
                    <div>
                      <span className="text-slate-400">Target Selesai:</span>
                      <p className="font-mono text-slate-800">{detailRencana.target_selesai?.slice(0, 10)}</p>
                    </div>
                    <div>
                      <span className="text-slate-400">Kategori Penanganan:</span>
                      <p className="font-semibold text-slate-800">{detailRencana.kategori_penanganan}</p>
                    </div>
                    <div>
                      <span className="text-slate-400">Risiko Ditangani:</span>
                      <p className="font-mono text-slate-800">{detailRencana.risiko?.length ?? 0} item</p>
                    </div>
                  </CardContent>
                </Card>

                {/* Timeline Riwayat Progres */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                      <History className="w-4 h-4 text-[#88131B]" />
                      Riwayat Tindak Lanjut &amp; Progres
                    </h3>
                  </div>

                  {(!detailRencana.progres || detailRencana.progres.length === 0) ? (
                    <Card className="p-8 text-center text-slate-400 text-xs border-dashed">
                      Belum ada catatan progres pelaksanaan untuk rencana ini.
                    </Card>
                  ) : (
                    <div className="relative border-l-2 border-slate-200 ml-3 space-y-6 pl-5 py-2">
                      {detailRencana.progres.map((p: any) => (
                        <div key={p.id} className="relative space-y-1.5 text-xs">
                          {/* Dot marker */}
                          <span className="absolute -left-[27px] top-1 w-3 h-3 rounded-full bg-[#88131B] border-2 border-white shadow-xs" />
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-slate-900">
                              Oleh: {p.pelapor?.nama || p.pelapor?.username || 'Personel PIC'}
                            </span>
                            <span className="text-[11px] text-slate-400 tabular-nums">
                              {p.created_at || p.dilaporkan_pada || '-'}
                            </span>
                          </div>

                          <div className="bg-slate-50 p-3 rounded-lg border border-slate-200 space-y-1">
                            <p><strong>Uraian:</strong> {p.uraian}</p>
                            <p><strong>Hasil:</strong> {p.hasil}</p>
                            {p.kendala && <p className="text-amber-800"><strong>Kendala:</strong> {p.kendala}</p>}
                            <div className="pt-1">
                              <StatusBadge status={p.status} />
                            </div>

                            {/* Bukti Lampiran Dokumen */}
                            {p.bukti && p.bukti.length > 0 && (
                              <div className="pt-2 border-t border-slate-200 mt-2 space-y-1">
                                <span className="text-[10px] font-bold uppercase text-slate-500">Bukti Lampiran:</span>
                                {p.bukti.map((b: any, bIdx: number) => {
                                  const docId = b.dokumen_id ?? b.id
                                  const docLabel =
                                    b.pivot?.keterangan ||
                                    b.keterangan ||
                                    b.nama_file_asli ||
                                    b.dokumen?.judul ||
                                    b.judul ||
                                    'Dokumen Bukti'
                                  return (
                                    <div key={docId ?? bIdx} className="flex items-center justify-between bg-white p-1.5 rounded border border-slate-100">
                                      <span className="text-[11px] text-slate-700 truncate max-w-[280px]">
                                        {docLabel}
                                      </span>
                                      {docId && (
                                        <Button
                                          size="sm"
                                          variant="ghost"
                                          onClick={() => downloadAuthenticatedFile(`/dokumen/${docId}/download`, b.nama_file_asli || `Bukti-${docId}`)}
                                          className="h-6 text-[10px] text-[#88131B]"
                                        >
                                          <Download className="w-3 h-3 mr-1" /> Unduh
                                        </Button>
                                      )}
                                    </div>
                                  )
                                })}
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* MODAL: LAPOR PROGRES PENANGANAN */}
      <Dialog open={laporModalOpen} onOpenChange={setLaporModalOpen}>
        <DialogContent className="sm:max-w-md bg-white">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              Lapor Progres Mitigasi Risiko
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Rencana: {selectedRencana?.kode} — {selectedRencana?.uraian}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div>
              <label className="font-semibold text-slate-700">Uraian Progres Pelaksanaan *</label>
              <textarea
                rows={2}
                value={progresForm.uraian}
                onChange={(e) => setProgresForm((prev) => ({ ...prev, uraian: e.target.value }))}
                placeholder="Rincian tindakan mitigasi yang telah dilakukan..."
                className="mt-1 w-full text-xs p-2 border border-slate-300 rounded-md"
              />
            </div>

            <div>
              <label className="font-semibold text-slate-700">Hasil yang Dicapai *</label>
              <textarea
                rows={2}
                value={progresForm.hasil}
                onChange={(e) => setProgresForm((prev) => ({ ...prev, hasil: e.target.value }))}
                placeholder="Hasil pengujian atau implementasi kontrol..."
                className="mt-1 w-full text-xs p-2 border border-slate-300 rounded-md"
              />
            </div>

            <div>
              <label className="font-semibold text-slate-700">Kendala Lapangan *</label>
              <Input
                value={progresForm.kendala}
                onChange={(e) => setProgresForm((prev) => ({ ...prev, kendala: e.target.value }))}
                placeholder="Tuliskan kendala teknis atau tulis 'Tidak ada kendala'..."
                className="mt-1 h-8 text-xs"
              />
            </div>

            <div>
              <label className="font-semibold text-slate-700">Status Tindak Lanjut *</label>
              <Select
                value={progresForm.status}
                onValueChange={(val) => setProgresForm((prev) => ({ ...prev, status: val }))}
              >
                <SelectTrigger className="mt-1 h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="SEDANG_DILAKSANAKAN">SEDANG DILAKSANAKAN (Masih Berjalan)</SelectItem>
                  <SelectItem value="SELESAI">SELESAI (Mitigasi Tuntas)</SelectItem>
                </SelectContent>
              </Select>
              {progresForm.status === 'SELESAI' && (
                <p className="mt-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900">
                  <strong>Perhatian:</strong> Menyimpan progres dengan status <strong>SELESAI</strong> akan mengunci rencana penanganan secara permanen (kategori dan PIC tidak dapat diubah kembali).
                </p>
              )}
            </div>

            {/* Unggah Dokumen Bukti Langsung oleh Staff (Opsional) */}
            <div className="pt-2 border-t border-slate-100 space-y-2">
              <span className="font-semibold text-slate-700 block">
                Unggah Dokumen Bukti Pelaksanaan (Opsional)
              </span>
              <p className="text-[11px] text-slate-500">
                Format yang didukung: PDF, JPG, PNG, WEBP (maks. 10 MB).
              </p>
              <Input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,.webp"
                onChange={(e) => setProgresFile(e.target.files?.[0] ?? null)}
                className="h-9 text-xs cursor-pointer"
              />
              {progresFile && (
                <div>
                  <Input
                    placeholder="Keterangan dokumen bukti mitigasi (opsional)..."
                    value={progresForm.keterangan_bukti}
                    onChange={(e) => setProgresForm((prev) => ({ ...prev, keterangan_bukti: e.target.value }))}
                    className="h-8 text-xs"
                  />
                </div>
              )}
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" size="sm" onClick={() => setLaporModalOpen(false)}>Batal</Button>
            <Button
              size="sm"
              onClick={() => {
                if (selectedRencana) {
                  laporProgresMutation.mutate({
                    rencanaId: selectedRencana.id,
                    payload: progresForm,
                    file: progresFile,
                  })
                }
              }}
              disabled={
                laporProgresMutation.isPending ||
                !progresForm.uraian ||
                !progresForm.hasil ||
                !progresForm.kendala
              }
              className="bg-[#88131B] text-white"
            >
              Simpan Laporan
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
              Alihkan tugas mitigasi <strong>{selectedRencana?.kode}</strong> kepada rekan pegawai aktif di unit Anda.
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
                  alihPicMutation.mutate({
                    rencanaId: selectedRencana.id,
                    picId: Number(alihPicForm.pic_id),
                  })
                }
              }}
              disabled={alihPicMutation.isPending || !alihPicForm.pic_id}
              className="bg-[#88131B] text-white"
            >
              Alihkan PIC
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default MitigasiPusatPage
