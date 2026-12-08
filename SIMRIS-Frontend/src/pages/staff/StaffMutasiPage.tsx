import React, { useEffect, useState } from 'react'
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query'
import { LIVE_POLL_FAST, invalidateSimrisDomains } from '@/lib/realtime'
import { api, parseConflictError, parseValidationErrors } from '@/lib/api'
import { downloadAuthenticatedFile } from '@/lib/download'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { PaginationBar } from '@/components/shared/PaginationBar'
import { ActivePicConflictDialog, type ActivePicItem } from '@/components/shared/ActivePicConflictDialog'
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { toast } from 'sonner'
import {
  UserCheck,
  Plus,
  Download,
  Ban,
  Calendar,
  Building,
  FileText,
  Clock,
  ArrowRight,
  ShieldAlert,
} from 'lucide-react'
import type { ApiResponse, PaginatedResponse, UnitOrganisasi } from '@/types/simris'
import { sortUnitsHierarchically, formatUnitOptionLabel } from '@/lib/unitSort'

export const StaffMutasiPage: React.FC = () => {
  const queryClient = useQueryClient()
  const [page, setPage] = useState(1)

  // Conflict Dialog
  const [conflictOpen, setConflictOpen] = useState(false)
  const [conflictList, setConflictList] = useState<ActivePicItem[]>([])
  const [conflictMsg, setConflictMsg] = useState('')

  // Modal Ajukan
  const [isAjukanOpen, setIsAjukanOpen] = useState(false)
  const [formUnitTujuan, setFormUnitTujuan] = useState('')
  const [formTanggalEfektif, setFormTanggalEfektif] = useState('')
  const [formCatatan, setFormCatatan] = useState('')
  const [formFile, setFormFile] = useState<File | null>(null)
  const [formErrors, setFormErrors] = useState<Record<string, string>>({})

  // 1. Fetch Units (Internal Satker)
  const { data: rawUnits = [] } = useQuery({
    queryKey: ['staff-mutasi-unit-options'],
    queryFn: async () => {
      const res = await api.get<ApiResponse<UnitOrganisasi[]>>('/pengajuan-pemindahan/unit-options')
      return res.data.data
    },
  })

  const units = React.useMemo(() => sortUnitsHierarchically(rawUnits), [rawUnits])

  useEffect(() => {
    if (isAjukanOpen && units.length > 0 && !formUnitTujuan) {
      setFormUnitTujuan(String(units[0].id))
    }
  }, [isAjukanOpen, units, formUnitTujuan])

  // 2. Fetch Pengajuan Mutasi Saya
  const { data: mutasiData, isLoading } = useQuery({
    queryKey: ['staff-mutasi-list', page],
    placeholderData: keepPreviousData,
    refetchInterval: LIVE_POLL_FAST,
    queryFn: async () => {
      const res = await api.get<PaginatedResponse<any>>('/pengajuan-pemindahan', {
        params: { page },
      })
      return res.data
    },
  })

  // 3. Mutations
  const ajukanMutation = useMutation({
    mutationFn: async (formData: FormData) => {
      return await api.post('/pengajuan-pemindahan', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
    },
    onSuccess: () => {
      toast.success('Permohonan mutasi internal Satker berhasil diajukan.')
      invalidateSimrisDomains(queryClient, ['pengajuan-pemindahan', 'pegawai', 'dashboard'])
      setIsAjukanOpen(false)
      resetForm()
    },
    onError: (err: any) => {
      const conflict = parseConflictError(err)
      if (conflict.rencanaAktif && conflict.rencanaAktif.length > 0) {
        setConflictList(conflict.rencanaAktif)
        setConflictMsg(conflict.message)
        setConflictOpen(true)
      } else {
        const valErrors = parseValidationErrors(err)
        setFormErrors(valErrors)
        toast.error(conflict.message)
      }
    },
  })

  const batalkanMutation = useMutation({
    mutationFn: async (id: number) => {
      return await api.post(`/pengajuan-pemindahan/${id}/batal`)
    },
    onSuccess: () => {
      toast.success('Permohonan mutasi berhasil dibatalkan.')
      invalidateSimrisDomains(queryClient, ['pengajuan-pemindahan', 'dashboard'])
    },
    onError: (err) => {
      const conflict = parseConflictError(err)
      toast.error(conflict.message)
    },
  })

  const resetForm = () => {
    setFormUnitTujuan('')
    setFormTanggalEfektif('')
    setFormCatatan('')
    setFormFile(null)
    setFormErrors({})
  }

  const handleOpenAjukan = () => {
    resetForm()
    const tomorrow = new Date(Date.now() + 86400000).toISOString().split('T')[0]
    setFormTanggalEfektif(tomorrow)
    if (units.length > 0) setFormUnitTujuan(String(units[0].id))
    setIsAjukanOpen(true)
  }

  const handleSubmitAjukan = (e: React.FormEvent) => {
    e.preventDefault()
    if (!formFile) {
      toast.error('Berkas SK / Bukti pendukung mutasi wajib diunggah.')
      return
    }
    const fd = new FormData()
    fd.append('unit_tujuan_id', formUnitTujuan)
    fd.append('tanggal_efektif', formTanggalEfektif)
    if (formCatatan) fd.append('catatan', formCatatan)
    fd.append('dokumen', formFile)
    ajukanMutation.mutate(fd)
  }

  return (
    <div className="space-y-6">
      {/* HERO SECTION KARTU LEGA PORTAL STAFF */}
      <div className="relative overflow-hidden rounded-2xl bg-white border border-slate-200/90 shadow-2xs p-6 sm:p-7">
        <div className="absolute top-0 left-0 w-1.5 h-full bg-gradient-to-b from-[#88131B] via-[#C59B27] to-[#88131B]" />
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pl-2">
          <div className="space-y-1">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#88131B]">
              Layanan Personel Kedinasan
            </span>
            <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
              Status Penempatan &amp; Mutasi Saya
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 max-w-xl">
              Pengajuan pemindahan penugasan ke Bidang atau Subbidang lain dalam Satuan Kerja yang sama serta salinan SK penempatan.
            </p>
          </div>

          <Button
            onClick={handleOpenAjukan}
            className="bg-[#88131B] hover:bg-[#6E0E15] text-white font-semibold text-xs px-4 h-10 shadow-xs gap-1.5 shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Ajukan Mutasi Baru</span>
          </Button>
        </div>
      </div>

      {/* DAFTAR CARD LIST MUTASI SAYA */}
      <div className="space-y-4">
        {isLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-28 w-full rounded-2xl" />
            <Skeleton className="h-28 w-full rounded-2xl" />
          </div>
        ) : mutasiData?.data && mutasiData.data.length > 0 ? (
          <div className="space-y-3">
            {mutasiData.data.map((m: any) => {
              const isMenunggu = m.status === 'MENUNGGU'
              return (
                <div
                  key={m.id}
                  className="p-5 rounded-2xl border border-slate-200 bg-white shadow-2xs space-y-3 hover:border-slate-300 transition"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
                    <div className="flex items-center gap-2.5">
                      <div className="p-2 rounded-xl bg-[#88131B]/10 text-[#88131B]">
                        <UserCheck className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="text-xs font-bold text-slate-900">
                          Pengajuan #{m.id}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Diajukan:{' '}
                          {(() => {
                            const raw = m.diajukan_pada ?? m.tanggal_pengajuan ?? m.created_at
                            if (!raw) return '-'
                            const d = new Date(raw)
                            return Number.isNaN(d.getTime())
                              ? '-'
                              : d.toLocaleString('id-ID', {
                                  day: '2-digit',
                                  month: 'short',
                                  year: 'numeric',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })
                          })()}
                        </div>
                      </div>
                    </div>

                    <StatusBadge status={m.status} />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div>
                      <div className="text-[11px] text-slate-400">Unit Asal:</div>
                      <div className="font-semibold text-slate-800">{m.unit_asal?.nama || '-'}</div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-400">Unit Tujuan:</div>
                      <div className="font-bold text-[#88131B]">{m.unit_tujuan?.nama || '-'}</div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-400">Tanggal Efektif:</div>
                      <div className="font-mono text-slate-700">{m.tanggal_efektif}</div>
                    </div>
                  </div>

                  {m.catatan && (
                    <div className="text-xs text-slate-600 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                      <strong>Catatan:</strong> {m.catatan}
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-2 pt-1">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => downloadAuthenticatedFile(`/pengajuan-pemindahan/${m.id}/dokumen`, `SK_Mutasi_${m.id}.pdf`)}
                      className="h-8 px-3 text-xs gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Unduh SK</span>
                    </Button>

                    {isMenunggu && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          if (confirm('Batalkan pengajuan mutasi ini?')) {
                            batalkanMutation.mutate(m.id)
                          }
                        }}
                        className="h-8 px-3 text-xs text-red-600 hover:bg-red-50 gap-1.5"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        <span>Batalkan</span>
                      </Button>
                    )}
                  </div>
                </div>
              )
            })}
            <PaginationBar meta={mutasiData?.meta} onPageChange={setPage} disabled={isLoading} />
          </div>
        ) : (
          <Card className="border-dashed border-2 border-slate-200 text-center p-12 bg-white/60">
            <div className="max-w-sm mx-auto space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 flex items-center justify-center mx-auto text-slate-400">
                <FileText className="w-6 h-6" />
              </div>
              <h3 className="text-sm font-bold text-slate-800">Belum Ada Pengajuan Mutasi</h3>
              <p className="text-xs text-slate-500">
                Anda belum pernah mengajukan permohonan mutasi penugasan internal Satuan Kerja.
              </p>
              <div className="pt-1">
                <Button onClick={handleOpenAjukan} size="sm" className="bg-[#88131B] hover:bg-[#6E0E15] text-white text-xs">
                  <Plus className="w-3.5 h-3.5 mr-1.5" />
                  Buat Pengajuan Mutasi
                </Button>
              </div>
            </div>
          </Card>
        )}
      </div>

      {/* MODAL AJUKAN MUTASI BARU */}
      <Dialog open={isAjukanOpen} onOpenChange={setIsAjukanOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl p-6">
          <DialogHeader className="space-y-1">
            <DialogTitle className="text-lg font-bold text-slate-900">
              Mutasi Pegawai Internal Satker
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Pengajuan pemindahan penugasan ke Bidang atau Subbidang lain dalam Satuan Kerja yang sama.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmitAjukan} className="space-y-3.5 pt-2">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700">Unit Kerja Tujuan</label>
              <Select value={formUnitTujuan} onValueChange={setFormUnitTujuan}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Pilih unit tujuan" />
                </SelectTrigger>
                <SelectContent>
                  {units.map((u) => (
                    <SelectItem key={u.id} value={String(u.id)}>
                      {formatUnitOptionLabel(u, true)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {formErrors.unit_tujuan_id && <p className="text-[11px] text-red-600">{formErrors.unit_tujuan_id}</p>}
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700">Tanggal Efektif Pemindahan</label>
              <Input
                type="date"
                required
                value={formTanggalEfektif}
                onChange={(e) => setFormTanggalEfektif(e.target.value)}
                className="h-9 text-xs"
              />
              {formErrors.tanggal_efektif && <p className="text-[11px] text-red-600">{formErrors.tanggal_efektif}</p>}
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700">Dokumen SK Mutasi (PDF/Gambar, Max 10MB)</label>
              <Input
                type="file"
                required
                accept=".pdf,.jpg,.jpeg,.png,.webp"
                onChange={(e) => {
                  if (e.target.files && e.target.files[0]) {
                    setFormFile(e.target.files[0])
                  }
                }}
                className="h-9 text-xs file:mr-3 file:py-1 file:px-2 file:rounded-md file:border-0 file:text-xs file:bg-slate-100 file:text-slate-700"
              />
              {formErrors.dokumen && <p className="text-[11px] text-red-600">{formErrors.dokumen}</p>}
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700">Catatan Pengajuan (Opsional)</label>
              <Input
                placeholder="Alasan kepindahan atau rincian surat perintah"
                value={formCatatan}
                onChange={(e) => setFormCatatan(e.target.value)}
                className="h-9 text-xs"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setIsAjukanOpen(false)}>
                Batal
              </Button>
              <Button
                type="submit"
                disabled={ajukanMutation.isPending}
                size="sm"
                className="bg-[#88131B] hover:bg-[#6E0E15] text-white"
              >
                {ajukanMutation.isPending ? 'Mengajukan...' : 'Kirim Pengajuan'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* DIALOG KONFLIK PIC AKTIF (409) */}
      <ActivePicConflictDialog
        open={conflictOpen}
        onOpenChange={setConflictOpen}
        rencanaAktif={conflictList}
        message={conflictMsg}
      />
    </div>
  )
}
