import React, { useState } from 'react'
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query'
import { LIVE_POLL_FAST, invalidateSimrisDomains } from '@/lib/realtime'
import { api, parseConflictError } from '@/lib/api'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { PaginationBar } from '@/components/shared/PaginationBar'
import { TableRowsSkeleton } from '@/components/shared/PageSkeleton'
import { useAuth } from '@/context/AuthContext'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent } from '@/components/ui/card'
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
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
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
  History,
  Eye,
  Filter,
  RotateCcw,
  Plus,
  ShieldCheck,
  AlertCircle,
  FileCode,
  Calendar,
  User,
  ArrowRight,
} from 'lucide-react'
import type { PaginatedResponse, ApiResponse } from '@/types/simris'

export const LogAuditPage: React.FC = () => {
  const { session } = useAuth()
  const isSuperAdmin = session?.active_role === 'SUPER_ADMIN'
  const queryClient = useQueryClient()
  const [page, setPage] = useState(1)

  // Filters
  const [filterEntitas, setFilterEntitas] = useState('')
  const [filterAksi, setFilterAksi] = useState('')
  const [filterUserId, setFilterUserId] = useState('')
  const [filterDari, setFilterDari] = useState('')
  const [filterSampai, setFilterSampai] = useState('')

  // Detail Sheet State
  const [selectedLogId, setSelectedLogId] = useState<number | null>(null)
  const [isDetailOpen, setIsDetailOpen] = useState(false)

  // Modal Koreksi State
  const [isKoreksiOpen, setIsKoreksiOpen] = useState(false)
  const [targetLog, setTargetLog] = useState<any | null>(null)
  const [koreksiCatatan, setKoreksiCatatan] = useState('')
  const [koreksiDataBaru, setKoreksiDataBaru] = useState('')

  // 1. Fetch Log Audit
  const { data: logsData, isLoading } = useQuery({
    queryKey: ['log-audit-list', page, filterEntitas, filterAksi, filterUserId, filterDari, filterSampai],
    placeholderData: keepPreviousData,
    refetchInterval: LIVE_POLL_FAST,
    queryFn: async () => {
      const params: Record<string, any> = { page }
      if (filterEntitas) params.entitas = filterEntitas
      if (filterAksi) params.aksi = filterAksi
      if (filterUserId) params.user_id = filterUserId
      if (filterDari) params.dari_tanggal = filterDari
      if (filterSampai) params.sampai_tanggal = filterSampai
      const res = await api.get<PaginatedResponse<any>>('/log-audit', { params })
      return res.data
    },
  })

  // 2. Fetch Detail Log Terpilih
  const { data: detailLog, isLoading: isDetailLoading } = useQuery({
    queryKey: ['log-audit-detail', selectedLogId],
    enabled: Boolean(selectedLogId),
    placeholderData: keepPreviousData,
    refetchInterval: LIVE_POLL_FAST,
    queryFn: async () => {
      const res = await api.get<ApiResponse<any>>(`/log-audit/${selectedLogId}`)
      return res.data.data
    },
  })

  // 3. Mutation Koreksi
  const koreksiMutation = useMutation({
    mutationFn: async ({ id, payload }: { id: number; payload: any }) => {
      return await api.post(`/log-audit/${id}/koreksi`, payload)
    },
    onSuccess: () => {
      toast.success('Koreksi log audit berhasil dicatat secara permanen.')
      invalidateSimrisDomains(queryClient, ['log-audit', 'dashboard'])
      setIsKoreksiOpen(false)
      setKoreksiCatatan('')
      setKoreksiDataBaru('')
    },
    onError: (err) => {
      const conflict = parseConflictError(err)
      toast.error(conflict.message)
    },
  })

  const resetFilters = () => {
    setFilterEntitas('')
    setFilterAksi('')
    setFilterUserId('')
    setFilterDari('')
    setFilterSampai('')
    setPage(1)
  }

  const handleOpenDetail = (log: any) => {
    setSelectedLogId(log.id)
    setIsDetailOpen(true)
  }

  const handleOpenKoreksi = (log: any) => {
    setTargetLog(log)
    setKoreksiCatatan('')
    setKoreksiDataBaru('')
    setIsKoreksiOpen(true)
  }

  const handleSubmitKoreksi = (e: React.FormEvent) => {
    e.preventDefault()
    if (!targetLog) return
    let parsedData: any = null
    if (koreksiDataBaru.trim()) {
      try {
        parsedData = JSON.parse(koreksiDataBaru)
      } catch {
        toast.error('Format data baru harus berupa JSON yang valid.')
        return
      }
    }
    koreksiMutation.mutate({
      id: targetLog.id,
      payload: {
        catatan: koreksiCatatan,
        data_baru: parsedData,
      },
    })
  }

  const renderJsonBlock = (data: any) => {
    if (!data) return <span className="text-slate-400 italic">Tidak ada data.</span>
    return (
      <pre className="p-3 bg-slate-900 text-slate-100 rounded-xl text-[11px] font-mono overflow-x-auto max-h-56">
        {JSON.stringify(data, null, 2)}
      </pre>
    )
  }

  return (
    <div className="space-y-6">
      {/* HEADER SECTION */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <History className="w-5 h-5 text-[#88131B]" />
            <h2 className="text-xl font-bold tracking-tight text-slate-900">
              Log Audit Keamanan (Immutable)
            </h2>
          </div>
          <p className="text-xs text-slate-500">
            Catatan jejak aktivitas, mutasi data, dan rekam koreksi sistem yang tidak dapat dimanipulasi
          </p>
        </div>

        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#FCF8E8] border border-[#E5C96B] text-xs font-semibold text-[#855B09]">
          <ShieldCheck className="w-3.5 h-3.5 text-accent" />
          <span>Wewenang Khusus Super Admin</span>
        </div>
      </div>

      {/* FILTER BAR */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3">
          <div>
            <label className="text-[11px] font-semibold text-slate-600 block mb-1">Entitas Target</label>
            <Input
              placeholder="Misal: pegawai, unit..."
              value={filterEntitas}
              onChange={(e) => {
                setFilterEntitas(e.target.value)
                setPage(1)
              }}
              className="h-8 text-xs"
            />
          </div>

          <div>
            <label className="text-[11px] font-semibold text-slate-600 block mb-1">Aksi</label>
            <Input
              placeholder="Misal: CREATE, UPDATE..."
              value={filterAksi}
              onChange={(e) => {
                setFilterAksi(e.target.value)
                setPage(1)
              }}
              className="h-8 text-xs uppercase"
            />
          </div>

          <div>
            <label className="text-[11px] font-semibold text-slate-600 block mb-1">ID Pengguna</label>
            <Input
              placeholder="User ID angka..."
              value={filterUserId}
              onChange={(e) => {
                setFilterUserId(e.target.value)
                setPage(1)
              }}
              className="h-8 text-xs font-mono"
            />
          </div>

          <div>
            <label className="text-[11px] font-semibold text-slate-600 block mb-1">Dari Tanggal</label>
            <Input
              type="date"
              value={filterDari}
              onChange={(e) => {
                setFilterDari(e.target.value)
                setPage(1)
              }}
              className="h-8 text-xs"
            />
          </div>

          <div>
            <label className="text-[11px] font-semibold text-slate-600 block mb-1">Sampai Tanggal</label>
            <Input
              type="date"
              value={filterSampai}
              onChange={(e) => {
                setFilterSampai(e.target.value)
                setPage(1)
              }}
              className="h-8 text-xs"
            />
          </div>
        </div>

        <div className="flex justify-end pt-1">
          <Button
            variant="ghost"
            size="sm"
            onClick={resetFilters}
            className="h-7 text-xs text-slate-500 hover:text-slate-800 gap-1"
          >
            <RotateCcw className="w-3 h-3" /> Reset Filter
          </Button>
        </div>
      </div>

      {/* TABEL LOG AUDIT */}
      <Card className="border-slate-200 shadow-2xs overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-44">Waktu (WIB)</TableHead>
              <TableHead className="w-36">Pelaku</TableHead>
              <TableHead className="w-40">Aksi</TableHead>
              <TableHead>Entitas &amp; ID Referensi</TableHead>
              <TableHead className="w-28">Status</TableHead>
              <TableHead className="w-24 text-right">Rincian</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRowsSkeleton columns={6} rows={6} />
            ) : logsData?.data && logsData.data.length > 0 ? (
              logsData.data.map((l: any) => {
                const isKoreksi = l.aksi === 'KOREKSI' || Boolean(l.koreksi_dari_id)
                return (
                  <TableRow key={l.id}>
                    <TableCell className="text-xs font-mono text-slate-600 tabular-nums">
                      {l.waktu ? new Date(l.waktu).toLocaleString('id-ID') : '-'}
                    </TableCell>
                    <TableCell className="text-xs">
                      <div className="font-semibold text-slate-900">{l.pelaku?.username || l.pelaku_nama || 'System'}</div>
                      <div className="text-[10px] text-slate-400 font-mono">UID: {l.user_id || '-'}</div>
                    </TableCell>
                    <TableCell>
                      {l.aksi === 'KOREKSI' ? (
                        <Badge variant="accent" className="text-[10px] bg-[#FCF8E8] text-[#855B09] border-[#E5C96B] font-bold">
                          KOREKSI
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-[10px] font-mono">
                          {l.aksi}
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-xs">
                      <span className="font-mono text-slate-800">{l.entitas}</span>
                      <span className="text-slate-400 ml-1">#{l.entitas_id}</span>
                      {l.koreksi_dari_id && (
                        <span className="text-[10px] text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded ml-2 font-mono">
                          Koreksi Log #{l.koreksi_dari_id}
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary" className="text-[10px]">
                        IMMUTABLE
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleOpenDetail(l)}
                        className="h-7 w-7 p-0 text-slate-500 hover:text-slate-900"
                        title="Lihat Perubahan Data"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </Button>
                    </TableCell>
                  </TableRow>
                )
              })
            ) : (
              <TableRow>
                <TableCell colSpan={6} className="text-center py-8 text-xs text-slate-400">
                  Tidak ada rekam log audit yang sesuai.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
        <PaginationBar meta={logsData?.meta} onPageChange={setPage} disabled={isLoading} />
      </Card>

      {/* DRAWER DETAIL & DIFF VIEWER */}
      <Sheet open={isDetailOpen} onOpenChange={setIsDetailOpen}>
        <SheetContent className="w-full sm:max-w-xl p-6 overflow-y-auto">
          <SheetHeader className="space-y-1 pb-4 border-b border-slate-100">
            <div className="flex items-center justify-between pr-4">
              <SheetTitle className="text-lg font-bold text-slate-900">
                Detail Log Audit #{detailLog?.id}
              </SheetTitle>
              {detailLog && isSuperAdmin && (
                <Button
                  size="sm"
                  onClick={() => handleOpenKoreksi(detailLog)}
                  className="bg-[#88131B] hover:bg-[#6E0E15] text-white text-xs h-8 gap-1 shadow-xs"
                >
                  <Plus className="w-3.5 h-3.5" /> Catat Koreksi
                </Button>
              )}
            </div>
          </SheetHeader>

          {isDetailLoading ? (
            <div className="space-y-4 pt-4">
              <Skeleton className="h-24 w-full rounded-xl" />
              <Skeleton className="h-48 w-full rounded-xl" />
            </div>
          ) : detailLog ? (
            <div className="space-y-6 pt-4 text-xs">
              {/* Metadata Ringkas */}
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200/80 space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <span className="text-slate-400 block text-[11px]">Waktu Eksekusi:</span>
                    <span className="font-mono font-bold text-slate-800">{new Date(detailLog.waktu).toLocaleString('id-ID')}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[11px]">Alamat IP:</span>
                    <span className="font-mono text-slate-700">{detailLog.ip_address || '127.0.0.1'}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[11px]">Pelaku Aksi:</span>
                    <span className="font-semibold text-slate-800">{detailLog.pelaku?.username || 'System'}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[11px]">Aksi &amp; Entitas:</span>
                    <span className="font-mono font-bold text-[#88131B]">{detailLog.aksi}</span> on {detailLog.entitas} #{detailLog.entitas_id}
                  </div>
                </div>

                {detailLog.catatan && (
                  <div className="pt-2 border-t border-slate-200/60">
                    <span className="text-slate-400 block text-[11px]">Catatan / Alasan:</span>
                    <p className="text-slate-700 italic mt-0.5">&ldquo;{detailLog.catatan}&rdquo;</p>
                  </div>
                )}
              </div>

              {/* Data Diff (Data Lama vs Data Baru) */}
              <div className="space-y-2">
                <div className="font-bold text-slate-800 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                  <FileCode className="w-4 h-4 text-slate-500" />
                  <span>Perbandingan Perubahan State Data:</span>
                </div>

                <div className="space-y-3">
                  <div>
                    <span className="text-[11px] font-semibold text-red-700 block mb-1">State Data Lama (Sebelum Mutasi):</span>
                    {renderJsonBlock(detailLog.data_lama)}
                  </div>
                  <div>
                    <span className="text-[11px] font-semibold text-green-700 block mb-1">State Data Baru (Setelah Mutasi):</span>
                    {renderJsonBlock(detailLog.data_baru)}
                  </div>
                </div>
              </div>

              {/* Jejak Koreksi Berantai jika ada */}
              {detailLog.koreksi && detailLog.koreksi.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <span className="font-bold text-amber-800 text-xs block">Rekam Koreksi Terkait:</span>
                  <div className="space-y-2">
                    {detailLog.koreksi.map((k: any) => (
                      <div key={k.id} className="p-3 bg-amber-50/70 border border-amber-200 rounded-xl space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-bold text-amber-900">Koreksi #{k.id}</span>
                          <span className="font-mono text-slate-500">{new Date(k.waktu).toLocaleString('id-ID')}</span>
                        </div>
                        <p className="text-slate-700 italic text-[11px]">&ldquo;{k.catatan}&rdquo;</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : null}
        </SheetContent>
      </Sheet>

      {/* MODAL TAMBAH REKAM KOREKSI */}
      <Dialog open={isKoreksiOpen} onOpenChange={setIsKoreksiOpen}>
        <DialogContent className="sm:max-w-lg rounded-2xl p-6">
          <DialogHeader className="space-y-1">
            <DialogTitle className="text-lg font-bold text-slate-900">
              Catat Koreksi Log Audit
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500 leading-relaxed">
              Catatan asli bersifat permanen (immutable). Koreksi ini akan dicatat sebagai entri baru yang bertaut secara kriptografis pada log #{targetLog?.id}.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmitKoreksi} className="space-y-3.5 pt-2">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700">Catatan / Justifikasi Koreksi</label>
              <Input
                required
                placeholder="Penjelasan latar belakang dan justifikasi perbaikan..."
                value={koreksiCatatan}
                onChange={(e) => setKoreksiCatatan(e.target.value)}
                className="h-10 text-xs"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700">
                Koreksi Data Baru (Format JSON Opsional)
              </label>
              <textarea
                rows={5}
                placeholder='{"status": "DISETUJUI", "keterangan": "Revisi persetujuan manual"}'
                value={koreksiDataBaru}
                onChange={(e) => setKoreksiDataBaru(e.target.value)}
                className="w-full rounded-xl border border-slate-200 p-3 text-xs font-mono focus:border-[#88131B] focus:ring-1 focus:ring-[#88131B] focus:outline-none"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setIsKoreksiOpen(false)}>
                Batal
              </Button>
              <Button
                type="submit"
                disabled={koreksiMutation.isPending || !koreksiCatatan}
                size="sm"
                className="bg-[#88131B] hover:bg-[#6E0E15] text-white"
              >
                {koreksiMutation.isPending ? 'Mencatat...' : 'Simpan Koreksi'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
