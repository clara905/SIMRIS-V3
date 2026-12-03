import React from 'react'
import { Link } from 'react-router-dom'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { AlertCircle, ArrowUpRight, ShieldAlert } from 'lucide-react'
import { useAuth } from '@/context/AuthContext'

export interface ActivePicItem {
  id: number
  kode: string
  asesmen_id: number
}

interface ActivePicConflictDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  rencanaAktif: ActivePicItem[]
  message?: string
}

export const ActivePicConflictDialog: React.FC<ActivePicConflictDialogProps> = ({
  open,
  onOpenChange,
  rencanaAktif,
  message,
}) => {
  const { session } = useAuth()
  const isStaff = session?.active_role === 'STAFF'

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md rounded-2xl p-6">
        <DialogHeader className="space-y-1">
          <div className="flex items-center gap-2 text-red-600">
            <div className="p-2 rounded-xl bg-red-50">
              <ShieldAlert className="w-5 h-5 text-red-600" />
            </div>
            <DialogTitle className="text-lg font-bold text-slate-900">
              Penugasan PIC Aktif Ditemukan
            </DialogTitle>
          </div>
          <DialogDescription className="text-xs text-slate-600 leading-relaxed pt-1">
            {message ||
              'Aksi tidak dapat diproses karena pegawai masih bertugas sebagai PIC aktif pada rencana penanganan yang belum selesai.'}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2 py-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Daftar Rencana Penanganan Berjalan:
          </div>
          <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
            {rencanaAktif.map((item) => {
              const targetUrl = isStaff
                ? `/staff/asesmen/${item.asesmen_id}`
                : `/asesmen-risiko`

              return (
                <div
                  key={item.id}
                  className="flex items-center justify-between p-3 rounded-xl border border-red-200 bg-red-50/40 text-xs text-slate-800"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-1.5 font-bold text-slate-900">
                      <span>{item.kode}</span>
                      <Badge variant="destructive" className="text-[9px] px-1 py-0">
                        PIC AKTIF
                      </Badge>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Asesmen Referensi: #{item.asesmen_id}
                    </div>
                  </div>

                  <Button asChild size="sm" variant="outline" className="h-7 text-xs bg-white gap-1 hover:text-[#88131B]">
                    <Link to={targetUrl} onClick={() => onOpenChange(false)}>
                      <span>Lihat</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </Link>
                  </Button>
                </div>
              )
            })}
          </div>
        </div>

        <div className="rounded-lg bg-amber-50 border border-amber-200/80 p-2.5 flex items-start gap-2 text-[11px] text-amber-900 leading-relaxed">
          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <span>
            Harap alihkan penugasan PIC pada rencana penanganan di atas sebelum menonaktifkan atau memindahkan pegawai.
          </span>
        </div>

        <DialogFooter className="pt-2">
          <Button
            type="button"
            variant="default"
            size="sm"
            onClick={() => onOpenChange(false)}
            className="w-full bg-[#88131B] hover:bg-[#6E0E15] text-white"
          >
            Mengerti
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
