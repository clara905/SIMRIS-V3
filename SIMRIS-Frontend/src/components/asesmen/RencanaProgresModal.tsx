import React from 'react'
import { useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { downloadAuthenticatedFile } from '@/lib/download'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Download, History } from 'lucide-react'
import type { ApiResponse } from '@/types/simris'

interface RencanaProgresModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  rencanaId: number | null
}

/**
 * Modal baca-saja untuk meninjau laporan progres mitigasi dan mengunduh dokumen bukti
 * (digunakan oleh STAFF, KASUB, KABID, dan KASATKER pada detail asesmen & detail risiko).
 */
export const RencanaProgresModal: React.FC<RencanaProgresModalProps> = ({
  open,
  onOpenChange,
  rencanaId,
}) => {
  const { data: detail, isLoading } = useQuery({
    queryKey: ['rencana-detail-timeline', rencanaId],
    enabled: open && Boolean(rencanaId),
    queryFn: async () => {
      const res = await api.get<ApiResponse<any>>(`/rencana-penanganan/${rencanaId}`)
      return res.data.data
    },
  })

  const progresList: any[] = Array.isArray(detail?.progres) ? detail.progres : []

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl bg-white max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
            <History className="w-4 h-4 text-[#88131B]" />
            Laporan Progres &amp; Bukti Mitigasi {detail?.kode ? `(${detail.kode})` : ''}
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            {detail?.uraian || 'Rincian pelaksanaan mitigasi dan dokumen bukti yang diunggah oleh Staff.'}
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto space-y-4 py-2 pr-1">
          {isLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          ) : progresList.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500">
              Belum ada laporan progres pelaksanaan yang dicatat untuk rencana penanganan ini.
            </div>
          ) : (
            <div className="space-y-3">
              {progresList.map((p: any) => {
                const buktiItems: any[] = Array.isArray(p.bukti) ? p.bukti : []
                const timestamp = p.dilaporkan_pada || p.created_at
                return (
                  <div
                    key={p.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 text-xs space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">
                        Pelapor: {p.pelapor?.pegawai?.nama || p.pelapor?.username || 'Staff Unit'}
                      </span>
                      <div className="flex items-center gap-2">
                        <StatusBadge status={p.status} />
                        <span className="text-[11px] text-slate-400">
                          {timestamp ? new Date(timestamp).toLocaleString('id-ID') : '-'}
                        </span>
                      </div>
                    </div>

                    <div className="space-y-1 text-slate-700 bg-white rounded-lg border border-slate-200 p-3">
                      <p><strong>Uraian Pelaksanaan:</strong> {p.uraian}</p>
                      <p><strong>Hasil Dicapai:</strong> {p.hasil}</p>
                      {p.kendala && <p className="text-amber-800"><strong>Kendala:</strong> {p.kendala}</p>}
                    </div>

                    {buktiItems.length > 0 && (
                      <div className="space-y-1.5 pt-1">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          Dokumen Bukti ({buktiItems.length})
                        </span>
                        {buktiItems.map((b: any, idx: number) => {
                          const docId = b.dokumen_id ?? b.id
                          const label =
                            b.pivot?.keterangan ||
                            b.keterangan ||
                            b.nama_file_asli ||
                            b.judul ||
                            `Dokumen Bukti #${docId}`
                          return (
                            <div
                              key={docId ?? idx}
                              className="flex items-center justify-between gap-2 bg-white px-3 py-2 rounded-lg border border-slate-200"
                            >
                              <span className="text-[11px] text-slate-800 truncate">{label}</span>
                              {docId && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  onClick={() =>
                                    downloadAuthenticatedFile(
                                      `/dokumen/${docId}/download`,
                                      b.nama_file_asli || `bukti-mitigasi-${docId}`
                                    )
                                  }
                                  className="h-7 text-[11px] text-[#88131B] shrink-0"
                                >
                                  <Download className="w-3.5 h-3.5 mr-1" />
                                  Unduh
                                </Button>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Tutup
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
