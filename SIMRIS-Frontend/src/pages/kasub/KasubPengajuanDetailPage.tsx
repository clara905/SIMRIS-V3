import React, { useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { api, getApiErrorMessage, parseValidationErrors } from '@/lib/api'
import { invalidateSimrisDomains } from '@/lib/realtime'
import { getRiskLevelStyle } from '@/lib/riskColor'
import { extractPenilaianRisiko } from '@/lib/risikoNormalize'
import type { ApiResponse, PaginatedResponse } from '@/types/simris'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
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
import { ArrowLeft, Plus, Send, Sliders, ShieldAlert } from 'lucide-react'

export const KasubPengajuanDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  const [tambahRisikoOpen, setTambahRisikoOpen] = useState(false)
  const [formErrors, setFormErrors] = useState<Record<string, string>>({})
  const [risikoForm, setRisikoForm] = useState({
    kode: '',
    skenario: '',
    aset_idx: '',
    ancaman_id: '',
    sumber_ancaman_id: '',
    kerentanan_id: '',
    pemilik_risiko_id: '',
    uraian_kerentanan: '',
    uraian_dampak: '',
    arah_dampak: 'NEGATIF' as 'NEGATIF' | 'POSITIF',
    uraian_pelaksanaan_rencana_kerja: '',
    uraian_penerapan_sop_kontrol: '',
  })

  const { data: asesmen, isLoading: asesmenLoading } = useQuery({
    queryKey: ['asesmen-detail', id],
    enabled: !!id,
    queryFn: async () => {
      const res = await api.get<ApiResponse<any>>(`/asesmen/${id}`)
      return res.data.data
    },
  })

  const { data: risikoList = [], isLoading: risikoLoading } = useQuery({
    queryKey: ['asesmen-risiko', id],
    enabled: !!id,
    queryFn: async () => {
      const res = await api.get<PaginatedResponse<any>>(`/asesmen/${id}/risiko`, {
        params: { per_page: 100 },
      })
      return res.data.data || []
    },
  })

  const { data: asetList = [] } = useQuery({
    queryKey: ['kasub-aset-dropdown'],
    enabled: tambahRisikoOpen,
    queryFn: async () => {
      const res = await api.get<PaginatedResponse<any>>('/aset', { params: { per_page: 100 } })
      return res.data.data || []
    },
  })

  const { data: ancamanList = [] } = useQuery({
    queryKey: ['kasub-ancaman-dropdown'],
    enabled: tambahRisikoOpen,
    queryFn: async () => {
      const res = await api.get<ApiResponse<any[]>>('/ancaman')
      return res.data.data || []
    },
  })

  const { data: sumberAncamanList = [] } = useQuery({
    queryKey: ['kasub-sumber-ancaman-dropdown'],
    enabled: tambahRisikoOpen,
    queryFn: async () => {
      const res = await api.get<ApiResponse<any[]>>('/sumber-ancaman')
      return res.data.data || []
    },
  })

  const { data: kerentananList = [] } = useQuery({
    queryKey: ['kasub-kerentanan-dropdown'],
    enabled: tambahRisikoOpen,
    queryFn: async () => {
      const res = await api.get<ApiResponse<any[]>>('/kerentanan')
      return res.data.data || []
    },
  })

  const { data: pegawaiList = [] } = useQuery({
    queryKey: ['kasub-pegawai-dropdown'],
    enabled: tambahRisikoOpen,
    queryFn: async () => {
      const res = await api.get<PaginatedResponse<any>>('/pegawai', { params: { per_page: 100 } })
      return res.data.data || []
    },
  })

  const addRisikoMutation = useMutation({
    mutationFn: async (payload: any) => {
      const res = await api.post(`/asesmen/${id}/risiko`, payload)
      return res.data
    },
    onSuccess: () => {
      toast.success('Skenario risiko berhasil ditambahkan.')
      invalidateSimrisDomains(queryClient, ['asesmen', 'dashboard'])
      queryClient.invalidateQueries({ queryKey: ['asesmen-risiko', id] })
      setTambahRisikoOpen(false)
      setFormErrors({})
      setRisikoForm({
        kode: '',
        skenario: '',
        aset_idx: '',
        ancaman_id: '',
        sumber_ancaman_id: '',
        kerentanan_id: '',
        pemilik_risiko_id: '',
        uraian_kerentanan: '',
        uraian_dampak: '',
        arah_dampak: 'NEGATIF',
        uraian_pelaksanaan_rencana_kerja: '',
        uraian_penerapan_sop_kontrol: '',
      })
    },
    onError: (err) => {
      setFormErrors(parseValidationErrors(err))
      toast.error(getApiErrorMessage(err, 'Gagal menambahkan risiko.'))
    },
  })

  const submitAsesmenMutation = useMutation({
    mutationFn: async () => {
      return await api.post(`/asesmen/${id}/submit`)
    },
    onSuccess: () => {
      toast.success('Pengajuan risiko mandiri berhasil dikirim ke jenjang Kabid.')
      invalidateSimrisDomains(queryClient, ['asesmen', 'antrean-review', 'dashboard', 'log-audit'])
      queryClient.invalidateQueries({ queryKey: ['asesmen-detail', id] })
    },
    onError: (err) => {
      toast.error(getApiErrorMessage(err, 'Gagal mengajukan asesmen ke Kabid.'))
    },
  })

  if (asesmenLoading) {
    return <div className="py-16 text-center text-xs text-slate-500">Memuat form pengajuan risiko...</div>
  }

  if (!asesmen) {
    return (
      <div className="py-16 text-center space-y-3">
        <p className="text-sm text-slate-500">Berkas pengajuan tidak ditemukan.</p>
        <Button onClick={() => navigate('/kasub/pengajuan-risiko')} variant="outline" className="text-xs rounded-full">
          Kembali ke Pengajuan Risiko Saya
        </Button>
      </div>
    )
  }

  const isEditable = ['DRAFT', 'DIKEMBALIKAN'].includes(asesmen.status)

  return (
    <div className="w-full max-w-full space-y-6 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => navigate('/kasub/pengajuan-risiko')}
            className="px-0 h-7 text-xs text-slate-500 hover:text-slate-900 hover:bg-transparent cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5 mr-1.5" />
            Kembali ke Pengajuan Risiko Saya
          </Button>
          <div className="flex flex-wrap items-center gap-2.5">
            <Badge className="bg-[#7A0C12] text-white font-mono text-xs rounded-full">
              {asesmen.seri?.kode || `ASS-${asesmen.id}`} v{asesmen.versi ?? 1}
            </Badge>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              {asesmen.tujuan || 'Form Pengajuan Risiko Mandiri Kasubid'}
            </h1>
            <Badge variant="outline" className="text-xs rounded-full">
              {asesmen.status}
            </Badge>
          </div>
          <p className="text-xs text-slate-500">{asesmen.ruang_lingkup || '-'}</p>
        </div>

        {isEditable && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setFormErrors({})
                setTambahRisikoOpen(true)
              }}
              className="btn-pill-secondary text-xs h-9 px-4"
            >
              <Plus className="w-3.5 h-3.5 mr-1.5 text-[#7A0C12]" />
              Tambah Risiko
            </Button>
            <Button
              size="sm"
              disabled={submitAsesmenMutation.isPending}
              onClick={() => submitAsesmenMutation.mutate()}
              className="btn-pill-primary text-xs h-9 px-4"
            >
              <Send className="w-3.5 h-3.5 mr-1.5" />
              {submitAsesmenMutation.isPending ? 'Mengirim...' : 'Ajukan ke Kabid (Submit)'}
            </Button>
          </div>
        )}
      </div>

      <Card className="border-slate-200/80 shadow-xs bg-white rounded-2xl">
        <CardHeader className="pb-3 border-b border-slate-100">
          <CardTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-[#7A0C12]" />
            Daftar Skenario &amp; Penilaian Risiko Mandiri ({risikoList.length})
          </CardTitle>
          <CardDescription className="text-xs text-slate-500">
            Isi skenario risiko dan lengkapi skor Inheren serta Residual sebelum mengajukan ke Kabid.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader className="bg-slate-50">
                <TableRow>
                  <TableHead className="w-24 text-xs font-bold">Kode</TableHead>
                  <TableHead className="text-xs font-bold">Skenario Risiko</TableHead>
                  <TableHead className="w-32 text-center text-xs font-bold">Inheren</TableHead>
                  <TableHead className="w-32 text-center text-xs font-bold">Residual</TableHead>
                  <TableHead className="w-40 text-right text-xs font-bold">Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {risikoLoading ? (
                  <TableRow>
                    <TableCell colSpan={5} className="text-center py-8 text-xs text-slate-500">
                      Memuat daftar risiko...
                    </TableCell>
                  </TableRow>
                ) : risikoList.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="text-center py-10 text-xs text-slate-500">
                      Belum ada skenario risiko. Klik &ldquo;+ Tambah Risiko&rdquo; untuk memulai.
                    </TableCell>
                  </TableRow>
                ) : (
                  risikoList.map((r: any) => {
                    const norm = extractPenilaianRisiko(r)
                    return (
                      <TableRow key={r.id} className="text-xs">
                        <TableCell className="font-mono font-bold text-slate-900">{norm.kode}</TableCell>
                        <TableCell>
                          <p className="font-medium text-slate-900 line-clamp-2">{norm.skenario}</p>
                          <p className="text-[11px] text-slate-500 mt-0.5">Aset: {norm.firstAsetName}</p>
                        </TableCell>
                        <TableCell className="text-center">
                          {norm.inheren ? (
                            <span
                              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold border ${getRiskLevelStyle(norm.inheren.tingkatRisiko, norm.inheren.skor).badgeClass}`}
                            >
                              {norm.inheren.skor} • {norm.inheren.tingkatRisiko?.nama || getRiskLevelStyle(norm.inheren.tingkatRisiko, norm.inheren.skor).label}
                            </span>
                          ) : (
                            <span className="text-slate-400">Belum dinilai</span>
                          )}
                        </TableCell>
                        <TableCell className="text-center">
                          {norm.residual ? (
                            <span
                              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold border ${getRiskLevelStyle(norm.residual.tingkatRisiko, norm.residual.skor).badgeClass}`}
                            >
                              {norm.residual.skor} • {norm.residual.tingkatRisiko?.nama || getRiskLevelStyle(norm.residual.tingkatRisiko, norm.residual.skor).label}
                            </span>
                          ) : (
                            <span className="text-slate-400">Belum dinilai</span>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => navigate(`/kasub/pengajuan-risiko/${id}/risiko/${r.id}/penilaian`)}
                            className="btn-pill-secondary text-xs h-8 px-3"
                          >
                            <Sliders className="w-3.5 h-3.5 mr-1 text-[#C59B27]" />
                            {isEditable ? 'Input Penilaian' : 'Lihat Penilaian'}
                          </Button>
                        </TableCell>
                      </TableRow>
                    )
                  })
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* MODAL TAMBAH RISIKO */}
      <Dialog open={tambahRisikoOpen} onOpenChange={setTambahRisikoOpen}>
        <DialogContent className="sm:max-w-lg rounded-3xl p-6 max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-slate-900">Tambah Skenario Risiko</DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Identifikasi aset, ancaman, kerentanan, dan skenario risiko pada pengajuan mandiri Anda.
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={(e) => {
              e.preventDefault()
              addRisikoMutation.mutate({
                kode: risikoForm.kode,
                skenario: risikoForm.skenario,
                aset_idx: Number(risikoForm.aset_idx),
                ancaman_id: Number(risikoForm.ancaman_id),
                sumber_ancaman_id: Number(risikoForm.sumber_ancaman_id),
                kerentanan_id: Number(risikoForm.kerentanan_id),
                pemilik_risiko_id: Number(risikoForm.pemilik_risiko_id),
                uraian_kerentanan: risikoForm.uraian_kerentanan.trim() || '-',
                uraian_dampak: risikoForm.uraian_dampak.trim() || '-',
                arah_dampak: risikoForm.arah_dampak === 'NEGATIF',
                ...(risikoForm.uraian_pelaksanaan_rencana_kerja.trim()
                  ? { uraian_pelaksanaan_rencana_kerja: risikoForm.uraian_pelaksanaan_rencana_kerja.trim() }
                  : {}),
                ...(risikoForm.uraian_penerapan_sop_kontrol.trim()
                  ? { uraian_penerapan_sop_kontrol: risikoForm.uraian_penerapan_sop_kontrol.trim() }
                  : {}),
              })
            }}
            className="space-y-3.5 pt-2"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">Kode Risiko *</label>
                <Input
                  required
                  placeholder="R-1"
                  value={risikoForm.kode}
                  onChange={(e) => setRisikoForm({ ...risikoForm, kode: e.target.value })}
                  className="h-9 text-xs rounded-xl"
                />
                {formErrors.kode && <p className="text-[11px] text-rose-600">{formErrors.kode}</p>}
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">Aset Terkait *</label>
                <Select value={risikoForm.aset_idx} onValueChange={(val) => setRisikoForm({ ...risikoForm, aset_idx: val })}>
                  <SelectTrigger className="h-9 text-xs rounded-xl">
                    <SelectValue placeholder="Pilih aset..." />
                  </SelectTrigger>
                  <SelectContent className="rounded-xl">
                    {asetList.map((a: any) => (
                      <SelectItem key={a.idx} value={String(a.idx)}>
                        {a.kode_aset} — {a.nama || a.nama_aset}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700">Skenario Risiko *</label>
              <Input
                required
                placeholder="Deskripsikan skenario kejadian risiko..."
                value={risikoForm.skenario}
                onChange={(e) => setRisikoForm({ ...risikoForm, skenario: e.target.value })}
                className="h-9 text-xs rounded-xl"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">Ancaman *</label>
                <Select value={risikoForm.ancaman_id} onValueChange={(val) => setRisikoForm({ ...risikoForm, ancaman_id: val })}>
                  <SelectTrigger className="h-9 text-xs rounded-xl">
                    <SelectValue placeholder="Pilih ancaman..." />
                  </SelectTrigger>
                  <SelectContent className="rounded-xl">
                    {ancamanList.map((a: any) => (
                      <SelectItem key={a.id} value={String(a.id)}>
                        {a.kode} — {a.nama}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">Sumber Ancaman *</label>
                <Select
                  value={risikoForm.sumber_ancaman_id}
                  onValueChange={(val) => setRisikoForm({ ...risikoForm, sumber_ancaman_id: val })}
                >
                  <SelectTrigger className="h-9 text-xs rounded-xl">
                    <SelectValue placeholder="Pilih sumber..." />
                  </SelectTrigger>
                  <SelectContent className="rounded-xl">
                    {sumberAncamanList.map((s: any) => (
                      <SelectItem key={s.id} value={String(s.id)}>
                        {s.kode} — {s.nama}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">Kerentanan *</label>
                <Select
                  value={risikoForm.kerentanan_id}
                  onValueChange={(val) => setRisikoForm({ ...risikoForm, kerentanan_id: val })}
                >
                  <SelectTrigger className="h-9 text-xs rounded-xl">
                    <SelectValue placeholder="Pilih kerentanan..." />
                  </SelectTrigger>
                  <SelectContent className="rounded-xl">
                    {kerentananList.map((k: any) => (
                      <SelectItem key={k.id} value={String(k.id)}>
                        {k.kode} — {k.nama}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">Pemilik Risiko (PIC) *</label>
                <Select
                  value={risikoForm.pemilik_risiko_id}
                  onValueChange={(val) => setRisikoForm({ ...risikoForm, pemilik_risiko_id: val })}
                >
                  <SelectTrigger className="h-9 text-xs rounded-xl">
                    <SelectValue placeholder="Pilih pegawai..." />
                  </SelectTrigger>
                  <SelectContent className="rounded-xl">
                    {pegawaiList.map((p: any) => (
                      <SelectItem key={p.id} value={String(p.id)}>
                        {p.nama}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">Uraian Kerentanan *</label>
                <textarea
                  rows={2}
                  placeholder="Jelaskan kelemahan atau celah kontrol yang teridentifikasi..."
                  value={risikoForm.uraian_kerentanan}
                  onChange={(e) => setRisikoForm({ ...risikoForm, uraian_kerentanan: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#7A0C12]/20"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">Uraian Dampak *</label>
                <textarea
                  rows={2}
                  placeholder="Jelaskan dampak terhadap operasional, layanan, atau keamanan informasi..."
                  value={risikoForm.uraian_dampak}
                  onChange={(e) => setRisikoForm({ ...risikoForm, uraian_dampak: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#7A0C12]/20"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700">Arah Dampak *</label>
              <Select
                value={risikoForm.arah_dampak}
                onValueChange={(val: 'NEGATIF' | 'POSITIF') =>
                  setRisikoForm({ ...risikoForm, arah_dampak: val })
                }
              >
                <SelectTrigger className="h-9 text-xs rounded-xl">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  <SelectItem value="NEGATIF">Negatif (Merugikan / Ancaman)</SelectItem>
                  <SelectItem value="POSITIF">Positif (Peluang / Peningkatan)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">Uraian Pelaksanaan Rencana Kerja</label>
                <textarea
                  rows={2}
                  placeholder="Opsional — keterkaitan dengan pelaksanaan rencana kerja unit..."
                  value={risikoForm.uraian_pelaksanaan_rencana_kerja}
                  onChange={(e) =>
                    setRisikoForm({ ...risikoForm, uraian_pelaksanaan_rencana_kerja: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#7A0C12]/20"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">Uraian Penerapan SOP &amp; Kontrol</label>
                <textarea
                  rows={2}
                  placeholder="Opsional — penerapan SOP atau kontrol eksisting yang berjalan..."
                  value={risikoForm.uraian_penerapan_sop_kontrol}
                  onChange={(e) =>
                    setRisikoForm({ ...risikoForm, uraian_penerapan_sop_kontrol: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#7A0C12]/20"
                />
              </div>
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" onClick={() => setTambahRisikoOpen(false)} className="btn-pill-secondary text-xs">
                Batal
              </Button>
              <Button type="submit" disabled={addRisikoMutation.isPending} className="btn-pill-primary text-xs">
                {addRisikoMutation.isPending ? 'Menyimpan...' : 'Simpan Risiko'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
