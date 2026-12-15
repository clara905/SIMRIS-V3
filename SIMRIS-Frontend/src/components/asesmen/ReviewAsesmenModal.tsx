import React, { useEffect, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { api, getApiErrorMessage, parseValidationErrors } from '@/lib/api'
import { invalidateSimrisDomains } from '@/lib/realtime'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { CheckCircle2, RotateCcw, ShieldAlert, XCircle } from 'lucide-react'

export type ReviewKeputusan = 'DISETUJUI' | 'DIKEMBALIKAN' | 'DIPENOLAKAN'

interface ReviewAsesmenModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  asesmenId: number | string | null | undefined
  titleContext?: string
  defaultKeputusan?: ReviewKeputusan
  onSuccess?: () => void
}

/**
 * Modal keputusan review berjenjang (KASUB / KABID / KASATKER).
 * Selaras dengan ReviewAsesmenRequest.php: catatan wajib diisi untuk semua keputusan.
 */
export const ReviewAsesmenModal: React.FC<ReviewAsesmenModalProps> = ({
  open,
  onOpenChange,
  asesmenId,
  titleContext,
  defaultKeputusan = 'DISETUJUI',
  onSuccess,
}) => {
  const queryClient = useQueryClient()
  const [keputusan, setKeputusan] = useState<ReviewKeputusan>(defaultKeputusan)
  const [catatan, setCatatan] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  useEffect(() => {
    if (open) {
      setKeputusan(defaultKeputusan)
      setCatatan('')
      setFieldErrors({})
    }
  }, [open, asesmenId, defaultKeputusan])

  const reviewMutation = useMutation({
    mutationFn: async () => {
      if (!asesmenId) throw new Error('ID asesmen tidak ditemukan.')
      const res = await api.post(`/asesmen/${asesmenId}/review`, {
        keputusan,
        catatan: catatan.trim(),
      })
      return res.data
    },
    onSuccess: () => {
      toast.success(`Keputusan review (${keputusan}) berhasil dicatat.`)
      setFieldErrors({})
      invalidateSimrisDomains(queryClient, ['antrean-review', 'asesmen', 'dashboard', 'log-audit'])
      queryClient.invalidateQueries({ queryKey: ['notifikasi'] })
      if (asesmenId) {
        queryClient.invalidateQueries({ queryKey: ['asesmen-detail', String(asesmenId)] })
      }
      onOpenChange(false)
      onSuccess?.()
    },
    onError: (err) => {
      const parsed = parseValidationErrors(err)
      setFieldErrors(parsed)
      toast.error(getApiErrorMessage(err, 'Gagal memproses review asesmen.'))
    },
  })

  const canSubmit = !reviewMutation.isPending && catatan.trim().length > 0

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md bg-white">
        <DialogHeader>
          <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-[#88131B]" />
            Form Keputusan Review Asesmen
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            {titleContext || 'Berikan keputusan review beserta catatan evaluasi tertulis.'}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div>
            <label className="text-xs font-semibold text-slate-700 block mb-2">
              Pilih Keputusan Review *
            </label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setKeputusan('DISETUJUI')}
                className={`p-2.5 rounded-lg border text-xs font-bold flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                  keputusan === 'DISETUJUI'
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-800 ring-1 ring-emerald-600'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                Setujui
              </button>

                <button
                  type="button"
                  onClick={() => setKeputusan('DIKEMBALIKAN')}
                  className={`p-2.5 rounded-lg border text-xs font-bold flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                    keputusan === 'DIKEMBALIKAN'
                      ? 'border-amber-600 bg-amber-50 text-amber-800 ring-1 ring-amber-600'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <RotateCcw className="w-4 h-4 text-amber-600" />
                  Kembalikan (Mitigasi)
                </button>

                <button
                  type="button"
                  onClick={() => setKeputusan('DIPENOLAKAN')}
                  className={`p-2.5 rounded-lg border text-xs font-bold flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                    keputusan === 'DIPENOLAKAN'
                      ? 'border-rose-600 bg-rose-50 text-rose-800 ring-1 ring-rose-600'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <XCircle className="w-4 h-4 text-rose-600" />
                  Tolak (Revisi)
                </button>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700">
                Catatan Evaluasi / Rekomendasi Review *
              </label>
              <span className="text-[10px] text-[#88131B] font-bold uppercase tracking-wider">
                Wajib Diisi
              </span>
            </div>
            <textarea
              rows={4}
              required
              value={catatan}
              onChange={(e) => {
                setCatatan(e.target.value)
                if (fieldErrors.catatan) {
                  setFieldErrors((prev) => ({ ...prev, catatan: '' }))
                }
              }}
              placeholder={
                keputusan === 'DISETUJUI'
                  ? 'Tuliskan catatan persetujuan atau arahan penelaahan pimpinan...'
                  : 'Uraikan alasan pengembalian/penolakan dan perbaikan yang harus dilengkapi...'
              }
              className="mt-1 w-full text-xs p-2.5 border border-slate-300 rounded-md focus:outline-none focus:ring-1 focus:ring-[#88131B]"
            />
            {fieldErrors.catatan && (
              <p className="text-[11px] text-rose-600 mt-1">{fieldErrors.catatan}</p>
            )}
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Batal
          </Button>
          <Button
            size="sm"
            onClick={() => reviewMutation.mutate()}
            disabled={!canSubmit}
            className="bg-[#88131B] hover:bg-[#701016] text-white"
          >
            {reviewMutation.isPending ? 'Menyimpan Keputusan...' : 'Kirim Keputusan'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
