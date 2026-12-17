import React, { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { api, getApiErrorMessage, parseValidationErrors } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import { invalidateSimrisDomains } from '@/lib/realtime'
import type { ApiResponse, PaginatedResponse, AsesmenRisiko, PeriodePenilaian } from '@/types/simris'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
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
import { Plus, Search, ArrowRight, FilePlus2, Calendar, Building } from 'lucide-react'

export const KasubPengajuanListPage: React.FC = () => {
  const { session } = useAuth()
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  const [searchQuery, setSearchQuery] = useState('')
  const [createModalOpen, setCreateModalOpen] = useState(false)
  const [formErrors, setFormErrors] = useState<Record<string, string>>({})
  const [formData, setFormData] = useState({
    nama_asesmen: '',
    periode_id: '',
    versi_metode_id: '',
    tujuan: '',
    ruang_lingkup: '',
  })

  const { data: asesmenRes, isLoading } = useQuery({
    queryKey: ['asesmen-kasub-mandiri', session?.user?.id],
    queryFn: async () => {
      const res = await api.get<PaginatedResponse<AsesmenRisiko>>('/asesmen', {
        params: { per_page: 100 },
      })
      return res.data
    },
  })

  const { data: periodeList = [] } = useQuery({
    queryKey: ['periode-penilaian-dropdown'],
    enabled: createModalOpen,
    queryFn: async () => {
      const res = await api.get<PaginatedResponse<PeriodePenilaian>>('/periode-penilaian', {
        params: { status: 'AKTIF', per_page: 100 },
      })
      return res.data.data || []
    },
  })

  const { data: metodeList = [] } = useQuery({
    queryKey: ['metode-risiko-dropdown'],
    enabled: createModalOpen,
    queryFn: async () => {
      const res = await api.get<ApiResponse<any[]>>('/metode-risiko')
      const raw = res.data?.data ?? res.data
      return Array.isArray(raw) ? raw : []
    },
  })

  const myAssessments = useMemo(() => {
    const all = asesmenRes?.data || []
    const mine = all.filter((item: any) => Number(item.dibuat_oleh) === Number(session?.user?.id))
    if (!searchQuery.trim()) return mine
    const q = searchQuery.toLowerCase()
    return mine.filter(
      (item: any) =>
        (item.tujuan || '').toLowerCase().includes(q) ||
        (item.ruang_lingkup || '').toLowerCase().includes(q) ||
        (item.seri?.nama || '').toLowerCase().includes(q)
    )
  }, [asesmenRes?.data, session?.user?.id, searchQuery])

  const normalizeNama = (raw: string) => raw.trim().replace(/\s+/g, ' ').toLowerCase()
  const normalizedNamaInput = normalizeNama(formData.nama_asesmen)
  const isDuplicateNama = Boolean(
    normalizedNamaInput &&
    formData.periode_id &&
    myAssessments.some(
      (item: any) =>
        Number(item.periode_id) === Number(formData.periode_id) &&
        normalizeNama(item.seri?.nama || '') === normalizedNamaInput
    )
  )

  const createMutation = useMutation({
    mutationFn: async (payload: any) => {
      const res = await api.post<ApiResponse<AsesmenRisiko>>('/asesmen', payload)
      return res.data.data
    },
    onSuccess: (created) => {
      toast.success('Form pengajuan risiko mandiri berhasil dibuat.')
      invalidateSimrisDomains(queryClient, ['asesmen', 'dashboard'])
      setCreateModalOpen(false)
      setFormData({
        nama_asesmen: '',
        periode_id: '',
        versi_metode_id: '',
        tujuan: '',
        ruang_lingkup: '',
      })
      if (created?.id) {
        navigate(`/kasub/pengajuan-risiko/${created.id}`)
      }
    },
    onError: (err) => {
      setFormErrors(parseValidationErrors(err))
      toast.error(getApiErrorMessage(err, 'Gagal membuat pengajuan risiko baru.'))
    },
  })

  const handleSubmitCreate = (e: React.FormEvent) => {
    e.preventDefault()
    if (isDuplicateNama || createMutation.isPending) return
    createMutation.mutate({
      nama_asesmen: formData.nama_asesmen.trim().replace(/\s+/g, ' '),
      periode_id: Number(formData.periode_id),
      versi_metode_id: Number(formData.versi_metode_id),
      unit_id: session?.role_scope?.unit_id,
      tujuan: formData.tujuan,
      ruang_lingkup: formData.ruang_lingkup,
    })
  }

  return (
    <div className="w-full max-w-full space-y-6 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Pengajuan Risiko Saya (Mandiri Kasubid)
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Buat dan ajukan form asesmen risiko mandiri milik Kepala Subbidang langsung ke jenjang Kabid.
          </p>
        </div>

        <Button
          onClick={() => {
            setFormErrors({})
            setCreateModalOpen(true)
          }}
          className="bg-[#7A0C12] hover:bg-[#5E080D] text-white text-xs rounded-full px-5 h-9 shadow-xs cursor-pointer"
        >
          <Plus className="w-4 h-4 mr-1.5" />
          Buat Form Risiko Baru
        </Button>
      </div>

      <Card className="border-slate-200/80 shadow-2xs bg-white rounded-2xl">
        <CardContent className="p-4 flex items-center gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
            <Input
              placeholder="Cari nama asesmen, tujuan, atau ruang lingkup..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 h-9 text-xs rounded-xl"
            />
          </div>
        </CardContent>
      </Card>

      {isLoading ? (
        <div className="py-16 text-center text-xs text-slate-500">Memuat pengajuan risiko Anda...</div>
      ) : myAssessments.length === 0 ? (
        <Card className="border-dashed border-2 border-slate-200 p-12 text-center bg-white rounded-2xl">
          <FilePlus2 className="w-10 h-10 mx-auto mb-3 text-slate-300" />
          <h3 className="text-sm font-bold text-slate-800">Belum Ada Pengajuan Risiko Mandiri</h3>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
            Gunakan halaman ini untuk menyusun form asesmen risiko mandiri Anda tanpa bercampur dengan antrean review Staff.
          </p>
          <Button
            onClick={() => setCreateModalOpen(true)}
            className="mt-4 bg-[#7A0C12] hover:bg-[#5E080D] text-white text-xs rounded-full px-5"
          >
            <Plus className="w-3.5 h-3.5 mr-1.5" />
            Buat Form Risiko Baru
          </Button>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {myAssessments.map((item: any) => (
            <Card
              key={item.id}
              className="border-slate-200/80 hover:border-[#7A0C12]/40 transition-colors bg-white rounded-2xl shadow-2xs"
            >
              <CardContent className="p-5 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge className="bg-[#7A0C12] text-white font-mono text-[11px] rounded-full">
                      v{item.nomor_versi ?? item.versi ?? 1}
                    </Badge>
                    <Badge variant="outline" className="text-[11px] rounded-full">
                      {item.status}
                    </Badge>
                    {(item.periode?.nama_periode || item.periode?.nama) && (
                      <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                        <Calendar className="w-3 h-3" />
                        {item.periode?.nama_periode || item.periode?.nama}
                      </span>
                    )}
                    {item.unit?.nama && (
                      <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                        <Building className="w-3 h-3" />
                        {item.unit.nama}
                      </span>
                    )}
                  </div>
                  <h3 className="text-sm font-bold text-slate-900 truncate">
                    {item.seri?.nama || item.tujuan || 'Pengajuan Risiko Mandiri'}
                  </h3>
                  <p className="text-xs text-slate-500 line-clamp-1">{item.ruang_lingkup || '-'}</p>
                </div>

                <Button
                  size="sm"
                  onClick={() => navigate(`/kasub/pengajuan-risiko/${item.id}`)}
                  className="btn-pill-primary text-xs px-4 shrink-0"
                >
                  Buka Form
                  <ArrowRight className="w-3.5 h-3.5 ml-1.5" />
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* MODAL BUAT PENGAJUAN RISIKO BARU */}
      <Dialog open={createModalOpen} onOpenChange={setCreateModalOpen}>
        <DialogContent className="sm:max-w-lg rounded-3xl p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-slate-900">
              Buat Form Risiko Baru
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Lengkapi lingkup asesmen risiko mandiri Kasubid sebelum menambahkan skenario risiko.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmitCreate} className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">Nama Asesmen *</label>
              <Input
                required
                placeholder="Contoh: Pengajuan Risiko Operasional Subbidang 2026"
                value={formData.nama_asesmen}
                onChange={(e) => setFormData({ ...formData, nama_asesmen: e.target.value })}
                className={`h-10 text-xs rounded-xl ${isDuplicateNama ? 'border-rose-500 focus-visible:ring-rose-500' : ''}`}
              />
              {isDuplicateNama && (
                <p className="text-[11px] text-rose-600">
                  Nama asesmen ini sudah Anda ajukan pada periode yang sama. Gunakan nama lain agar tidak duplikat.
                </p>
              )}
              {formErrors.nama_asesmen && (
                <p className="text-[11px] text-rose-600">{formErrors.nama_asesmen}</p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700">Periode Penilaian *</label>
                <Select
                  value={formData.periode_id}
                  onValueChange={(val) => setFormData({ ...formData, periode_id: val })}
                >
                  <SelectTrigger className="h-10 text-xs rounded-xl">
                    <SelectValue placeholder="Pilih periode..." />
                  </SelectTrigger>
                  <SelectContent className="rounded-xl">
                    {periodeList.map((p: any) => (
                      <SelectItem key={p.id} value={String(p.id)}>
                        {p.nama_periode || p.nama}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700">Versi Metode Risiko *</label>
                <Select
                  value={formData.versi_metode_id}
                  onValueChange={(val) => setFormData({ ...formData, versi_metode_id: val })}
                >
                  <SelectTrigger className="h-10 text-xs rounded-xl">
                    <SelectValue placeholder="Pilih metode beku..." />
                  </SelectTrigger>
                  <SelectContent className="rounded-xl">
                    {metodeList
                      .filter((m: any) => m.dibekukan === true || m.dibekukan === 1)
                      .map((m: any) => (
                        <SelectItem key={m.id} value={String(m.id)}>
                          {m.nama || m.kode || `Versi ${m.versi || m.id}`}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">Tujuan Asesmen *</label>
              <Input
                required
                placeholder="Contoh: Identifikasi risiko keamanan informasi subbidang..."
                value={formData.tujuan}
                onChange={(e) => setFormData({ ...formData, tujuan: e.target.value })}
                className="h-10 text-xs rounded-xl"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">Ruang Lingkup *</label>
              <Input
                required
                placeholder="Contoh: Sistem & infrastruktur operasional subbidang"
                value={formData.ruang_lingkup}
                onChange={(e) => setFormData({ ...formData, ruang_lingkup: e.target.value })}
                className="h-10 text-xs rounded-xl"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" onClick={() => setCreateModalOpen(false)} className="btn-pill-secondary text-xs">
                Batal
              </Button>
              <Button
                type="submit"
                disabled={createMutation.isPending || isDuplicateNama || !formData.nama_asesmen.trim()}
                className="btn-pill-primary text-xs"
              >
                {createMutation.isPending ? 'Menyimpan...' : 'Simpan & Lanjutkan'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
