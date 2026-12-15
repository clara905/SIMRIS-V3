import React from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { StatusBadge } from '@/components/shared/StatusBadge'

interface AsesmenReviewTimelineProps {
  reviews: any[]
}

/**
 * Riwayat telaah dan pengesahan asesmen secara kronologis.
 */
export const AsesmenReviewTimeline: React.FC<AsesmenReviewTimelineProps> = ({ reviews }) => {
  const list = Array.isArray(reviews) ? reviews : []

  return (
    <Card className="border border-slate-200 shadow-2xs bg-white">
      <CardHeader className="py-3 px-5 border-b">
        <CardTitle className="text-sm font-bold text-slate-900">
          Riwayat Telaah &amp; Pengesahan Asesmen
        </CardTitle>
      </CardHeader>
      <CardContent className="p-5">
        {list.length === 0 ? (
          <p className="text-xs text-slate-400 italic text-center py-8">
            Belum ada riwayat review pada berkas asesmen ini.
          </p>
        ) : (
          <div className="space-y-4">
            {list.map((rev: any, idx: number) => {
              const timestamp = rev.waktu || rev.created_at || rev.ditelaah_pada
              return (
                <div
                  key={rev.id || idx}
                  className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 text-xs space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Badge className="bg-[#88131B] text-white text-[10px]">
                        Tahap {rev.tahap}
                      </Badge>
                      <StatusBadge status={rev.keputusan} />
                    </div>
                    <span className="text-slate-400 text-[11px]">
                      {timestamp ? new Date(timestamp).toLocaleString('id-ID') : '-'}
                    </span>
                  </div>
                  <p className="font-semibold text-slate-800">
                    Penelaah: {rev.reviewer?.pegawai?.nama || rev.reviewer?.username || rev.reviewer?.nama || '-'}
                  </p>
                  <p className="text-slate-600 bg-white p-2.5 rounded border border-slate-200">
                    <strong>Catatan:</strong> {rev.catatan || '-'}
                  </p>
                </div>
              )
            })}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
