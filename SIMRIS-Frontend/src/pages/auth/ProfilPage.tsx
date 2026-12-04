import React, { useState, useRef, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api, getApiErrorMessage, parseValidationErrors } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import { invalidateSimrisDomains } from '@/lib/realtime'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { toast } from 'sonner'
import {
  ShieldCheck,
  Building2,
  Mail,
  Fingerprint,
  Camera,
  Trash2,
  Edit3,
  Check,
  X,
  AtSign,
  Lock,
  Upload,
} from 'lucide-react'

const MAX_AVATAR_BYTES = 2 * 1024 * 1024
const ALLOWED_AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp']

export const ProfilPage: React.FC = () => {
  const { session, refreshMe } = useAuth()
  const queryClient = useQueryClient()
  const user = session?.user
  const pegawai = session?.pegawai
  const role = session?.active_role || 'STAFF'
  const roleScope = session?.role_scope

  // --- MODE EDIT PROFIL ---
  const [isEditing, setIsEditing] = useState(false)
  const [formData, setFormData] = useState({
    nama: pegawai?.nama || '',
    username: user?.username || '',
    email_kontak: pegawai?.email_kontak || '',
  })
  const [formErrors, setFormErrors] = useState<Record<string, string>>({})

  useEffect(() => {
    if (!isEditing) {
      setFormData({
        nama: pegawai?.nama || '',
        username: user?.username || '',
        email_kontak: pegawai?.email_kontak || '',
      })
    }
  }, [pegawai?.nama, pegawai?.email_kontak, user?.username, isEditing])

  // --- UPLOAD & PREVIEW AVATAR ---
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl)
      }
    }
  }, [previewUrl])

  const closePreviewDialog = () => {
    setPreviewOpen(false)
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl)
    }
    setPreviewUrl(null)
    setSelectedFile(null)
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    if (!ALLOWED_AVATAR_TYPES.includes(file.type)) {
      toast.error('Format file tidak didukung. Pilih gambar JPG, PNG, atau WebP.')
      e.target.value = ''
      return
    }

    if (file.size > MAX_AVATAR_BYTES) {
      toast.error('Ukuran foto maksimal 2 MB.')
      e.target.value = ''
      return
    }

    if (previewUrl) {
      URL.revokeObjectURL(previewUrl)
    }
    setSelectedFile(file)
    setPreviewUrl(URL.createObjectURL(file))
    setPreviewOpen(true)
  }

  // Mutation: Update Profil
  const updateProfileMutation = useMutation({
    mutationFn: async (payload: typeof formData) => {
      const res = await api.put('/auth/profile', {
        nama: payload.nama.trim(),
        username: payload.username.trim(),
        email_kontak: payload.email_kontak.trim() || null,
      })
      return res.data
    },
    onSuccess: async () => {
      await refreshMe()
      invalidateSimrisDomains(queryClient, ['auth-me'])
      setFormErrors({})
      setIsEditing(false)
      toast.success('Profil berhasil diperbarui.')
    },
    onError: (err: any) => {
      const valErrors = parseValidationErrors(err)
      if (Object.keys(valErrors).length > 0) {
        setFormErrors(valErrors)
      }
      toast.error(getApiErrorMessage(err, 'Gagal memperbarui profil.'))
    },
  })

  // Mutation: Upload Avatar
  const uploadAvatarMutation = useMutation({
    mutationFn: async (file: File) => {
      const fd = new FormData()
      fd.append('foto', file)
      const res = await api.post('/auth/profile/avatar', fd)
      return res.data
    },
    onSuccess: async () => {
      await refreshMe()
      invalidateSimrisDomains(queryClient, ['auth-me'])
      closePreviewDialog()
      toast.success('Foto profil berhasil diperbarui.')
    },
    onError: (err: any) => {
      toast.error(getApiErrorMessage(err, 'Gagal mengunggah foto profil.'))
    },
  })

  // Mutation: Hapus Avatar
  const deleteAvatarMutation = useMutation({
    mutationFn: async () => {
      const res = await api.delete('/auth/profile/avatar')
      return res.data
    },
    onSuccess: async () => {
      await refreshMe()
      invalidateSimrisDomains(queryClient, ['auth-me'])
      toast.success('Foto profil berhasil dihapus.')
    },
    onError: (err: any) => {
      toast.error(getApiErrorMessage(err, 'Gagal menghapus foto profil.'))
    },
  })

  const handleStartEdit = () => {
    setFormData({
      nama: pegawai?.nama || '',
      username: user?.username || '',
      email_kontak: pegawai?.email_kontak || '',
    })
    setFormErrors({})
    setIsEditing(true)
  }

  const handleCancelEdit = () => {
    setFormErrors({})
    setIsEditing(false)
  }

  const handleSubmitEdit = (e: React.FormEvent) => {
    e.preventDefault()
    setFormErrors({})
    updateProfileMutation.mutate(formData)
  }

  const initials = (pegawai?.nama?.[0] || user?.username?.[0] || 'U').toUpperCase()

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Header Banner */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-2xs relative overflow-hidden">
        <div className="absolute top-0 left-0 w-2 h-full bg-gradient-to-b from-[#88131B] via-[#C59B27] to-[#88131B]" />
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5 pl-2">
          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            {/* Avatar Container + Overlay Camera */}
            <div className="relative group shrink-0 w-20 h-20">
              {user?.foto_profil_url ? (
                <img
                  src={user.foto_profil_url}
                  alt={pegawai?.nama || user.username}
                  className="w-20 h-20 rounded-2xl object-cover shadow-sm border-2 border-[#C59B27]/50"
                />
              ) : (
                <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-[#88131B] to-[#5C080E] text-white flex items-center justify-center font-bold text-2xl shadow-sm border border-[#C59B27]/40">
                  {initials}
                </div>
              )}

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title="Ubah Foto Profil"
                className="absolute -bottom-1.5 -right-1.5 w-8 h-8 rounded-full bg-white border border-slate-200 shadow-md flex items-center justify-center text-[#7A0C12] hover:bg-[#7A0C12] hover:text-white hover:border-[#7A0C12] transition cursor-pointer"
              >
                <Camera className="w-4 h-4" />
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={handleFileSelected}
              />
            </div>

            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
                  {pegawai?.nama || user?.username}
                </h1>
                <Badge className="bg-[#88131B] text-white text-xs">{role}</Badge>
              </div>
              <p className="text-xs text-slate-500 mt-1 flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-[#C59B27]" />
                {roleScope?.unit_nama || 'Pusdatin Kementerian Pertahanan RI'}
              </p>

              {/* Tombol Aksi Foto Kapsul */}
              <div className="flex items-center gap-2 mt-3">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => fileInputRef.current?.click()}
                  className="h-7 px-3 rounded-full text-[11px] font-medium border-slate-200 text-slate-700 hover:border-[#7A0C12] hover:text-[#7A0C12] cursor-pointer"
                >
                  <Camera className="w-3 h-3 mr-1.5" />
                  Ubah Foto
                </Button>

                {user?.foto_profil_url && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => deleteAvatarMutation.mutate()}
                    disabled={deleteAvatarMutation.isPending}
                    className="h-7 px-2.5 rounded-full text-[11px] font-medium text-rose-600 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3 mr-1" />
                    {deleteAvatarMutation.isPending ? 'Menghapus...' : 'Hapus Foto'}
                  </Button>
                )}
              </div>
            </div>
          </div>

          <div className="flex sm:flex-col items-end gap-1.5 text-xs text-slate-500">
            <span className="font-mono text-[11px] bg-slate-100 px-2.5 py-1 rounded-md text-slate-700">
              User ID: #{user?.id}
            </span>
            <span className="text-[11px] text-emerald-700 font-semibold flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-emerald-500" /> Akun Aktif
            </span>
          </div>
        </div>
      </div>

      {/* Grid Rincian Profil & Wewenang */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Identitas Kepegawaian (Lihat & Edit Mandiri) */}
        <Card className="border border-slate-200 shadow-2xs bg-white">
          <CardHeader className="py-4 px-5 border-b bg-slate-50/70 flex flex-row items-start justify-between gap-2">
            <div>
              <CardTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Fingerprint className="w-4 h-4 text-[#88131B]" />
                Data Kepegawaian Personel
              </CardTitle>
              <CardDescription className="text-xs mt-0.5">
                Informasi biodata dinas terintegrasi penempatan Pusdatin.
              </CardDescription>
            </div>

            {!isEditing && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleStartEdit}
                className="rounded-full h-7 px-3 text-[11px] font-semibold border-slate-200 text-[#7A0C12] hover:bg-[#7A0C12]/5 hover:border-[#7A0C12]/40 shrink-0 cursor-pointer"
              >
                <Edit3 className="w-3 h-3 mr-1" />
                Edit Profil
              </Button>
            )}
          </CardHeader>

          <CardContent className="p-5 text-xs">
            {isEditing ? (
              <form onSubmit={handleSubmitEdit} className="space-y-3.5">
                {/* Read-only Admin-managed fields */}
                <div className="p-3 rounded-xl bg-slate-50/80 border border-slate-200/80 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
                      <Lock className="w-3 h-3 text-slate-400" />
                      Atribut Terkunci
                    </span>
                    <Badge variant="outline" className="text-[10px] bg-white text-slate-600 border-slate-200">
                      Dikelola Admin Satker
                    </Badge>
                  </div>

                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <div>
                      <span className="text-[11px] text-slate-400">NIP</span>
                      <p className="font-mono font-bold text-slate-700 mt-0.5">
                        {pegawai?.nip || '-'}
                      </p>
                    </div>
                    <div>
                      <span className="text-[11px] text-slate-400">Jenis Kepegawaian</span>
                      <p className="font-medium text-slate-700 mt-0.5">
                        {pegawai?.jenis_kepegawaian || 'PNS / Personel'}
                      </p>
                    </div>
                  </div>

                  <div>
                    <span className="text-[11px] text-slate-400">Email Login Akun</span>
                    <p className="font-medium text-slate-700 mt-0.5 flex items-center gap-1.5">
                      <Mail className="w-3 h-3 text-slate-400" />
                      {user?.email || '-'}
                    </p>
                  </div>
                </div>

                {/* Editable self-service fields */}
                <div className="space-y-1">
                  <label className="font-semibold text-slate-700">Nama Lengkap *</label>
                  <Input
                    required
                    maxLength={150}
                    value={formData.nama}
                    onChange={(e) => setFormData((prev) => ({ ...prev, nama: e.target.value }))}
                    className="h-9 text-xs"
                  />
                  {formErrors.nama && <p className="text-[11px] text-rose-600">{formErrors.nama}</p>}
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-slate-700">Username Akun *</label>
                  <Input
                    required
                    minLength={3}
                    maxLength={60}
                    value={formData.username}
                    onChange={(e) => setFormData((prev) => ({ ...prev, username: e.target.value }))}
                    className="h-9 text-xs font-mono"
                  />
                  {formErrors.username && <p className="text-[11px] text-rose-600">{formErrors.username}</p>}
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-slate-700">Email Kontak (Opsional)</label>
                  <Input
                    type="email"
                    maxLength={150}
                    placeholder="contoh: nama@kemhan.go.id"
                    value={formData.email_kontak}
                    onChange={(e) => setFormData((prev) => ({ ...prev, email_kontak: e.target.value }))}
                    className="h-9 text-xs"
                  />
                  {formErrors.email_kontak && (
                    <p className="text-[11px] text-rose-600">{formErrors.email_kontak}</p>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleCancelEdit}
                    disabled={updateProfileMutation.isPending}
                    className="h-8 px-3 text-xs rounded-full"
                  >
                    <X className="w-3.5 h-3.5 mr-1" />
                    Batal
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={updateProfileMutation.isPending}
                    className="h-8 px-4 text-xs rounded-full bg-[#7A0C12] hover:bg-[#5C080D] text-white"
                  >
                    <Check className="w-3.5 h-3.5 mr-1" />
                    {updateProfileMutation.isPending ? 'Menyimpan...' : 'Simpan Perubahan'}
                  </Button>
                </div>
              </form>
            ) : (
              <div className="space-y-3.5">
                <div>
                  <span className="text-slate-400">Nomor Induk Pegawai (NIP):</span>
                  <p className="font-mono font-bold text-slate-900 text-sm mt-0.5">
                    {pegawai?.nip || 'Tidak terhubung NIP'}
                  </p>
                </div>
                <div>
                  <span className="text-slate-400">Nama Lengkap:</span>
                  <p className="font-semibold text-slate-800 text-sm mt-0.5">
                    {pegawai?.nama || user?.username}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <span className="text-slate-400">Username:</span>
                    <p className="font-mono font-medium text-slate-800 mt-0.5 flex items-center gap-1">
                      <AtSign className="w-3 h-3 text-slate-400" />
                      {user?.username || '-'}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-400">Jenis Kepegawaian:</span>
                    <p className="font-medium text-slate-800 mt-0.5">
                      {pegawai?.jenis_kepegawaian || 'PNS / Personel'}
                    </p>
                  </div>
                </div>
                <div>
                  <span className="text-slate-400">Email Login Akun:</span>
                  <p className="font-medium text-slate-800 mt-0.5 flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-slate-400" />
                    {user?.email || '-'}
                  </p>
                </div>
                <div>
                  <span className="text-slate-400">Email Kontak:</span>
                  <p className="font-medium text-slate-800 mt-0.5 flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-[#C59B27]" />
                    {pegawai?.email_kontak || <span className="text-slate-400 italic">Belum diisi</span>}
                  </p>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Hak Akses & Cakupan Unit */}
        <Card className="border border-slate-200 shadow-2xs bg-white">
          <CardHeader className="py-4 px-5 border-b bg-slate-50/70">
            <CardTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#88131B]" />
              Cakupan Akses &amp; Wewenang (RBAC)
            </CardTitle>
            <CardDescription className="text-xs">
              Konfigurasi hak otorisasi dan kontrol unit organisasi.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-5 space-y-3.5 text-xs">
            <div>
              <span className="text-slate-400">Peran Aktif Saat Ini:</span>
              <div className="mt-1">
                <Badge className="bg-[#88131B] text-white text-xs px-2.5 py-0.5">
                  {role} ({roleScope?.nama || role})
                </Badge>
              </div>
            </div>
            <div>
              <span className="text-slate-400">Unit Organisasi Wewenang:</span>
              <p className="font-semibold text-slate-900 mt-0.5">
                {roleScope?.unit_nama || 'Pusat (Seluruh Unit Pusdatin)'}
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Unit ID: {roleScope?.unit_id ?? 'Global (Lintas Satker)'}
              </p>
            </div>
            <div>
              <span className="text-slate-400">Jumlah Unit Terjangkau:</span>
              <p className="font-mono text-slate-800 font-bold mt-0.5">
                {session?.accessible_unit_ids?.length ?? 1} Unit Kerja
              </p>
            </div>
            <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
              <span className="text-[11px] text-slate-500">Punya usulan mutasi penempatan?</span>
              <Button asChild size="sm" variant="outline" className="h-7 text-xs text-[#88131B]">
                <Link to={role === 'STAFF' ? '/staff/mutasi' : '/mutasi'}>
                  Pengajuan Mutasi &rarr;
                </Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* DIALOG PREVIEW FOTO PROFIL SEBELUM UNGGAH */}
      <Dialog open={previewOpen} onOpenChange={(open) => !open && closePreviewDialog()}>
        <DialogContent className="sm:max-w-sm bg-white rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Camera className="w-4 h-4 text-[#7A0C12]" />
              Pratinjau Foto Profil
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Pastikan foto terlihat jelas sebelum disimpan ke akun Anda.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col items-center justify-center py-4 space-y-3">
            {previewUrl && (
              <img
                src={previewUrl}
                alt="Pratinjau Avatar"
                className="w-36 h-36 rounded-2xl object-cover border-2 border-[#C59B27]/50 shadow-md"
              />
            )}
            {selectedFile && (
              <div className="text-center">
                <p className="text-xs font-semibold text-slate-800 max-w-[240px] truncate">
                  {selectedFile.name}
                </p>
                <p className="text-[11px] text-slate-400">
                  {(selectedFile.size / 1024).toFixed(0)} KB
                </p>
              </div>
            )}
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={closePreviewDialog}
              disabled={uploadAvatarMutation.isPending}
              className="rounded-full text-xs"
            >
              Batal
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => selectedFile && uploadAvatarMutation.mutate(selectedFile)}
              disabled={!selectedFile || uploadAvatarMutation.isPending}
              className="rounded-full bg-[#7A0C12] hover:bg-[#5C080D] text-white text-xs"
            >
              <Upload className="w-3.5 h-3.5 mr-1.5" />
              {uploadAvatarMutation.isPending ? 'Mengunggah...' : 'Unggah & Simpan'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default ProfilPage
