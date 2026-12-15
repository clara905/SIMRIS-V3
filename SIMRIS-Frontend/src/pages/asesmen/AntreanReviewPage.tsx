import React, { useState } from 'react'
import { useQuery, keepPreviousData } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { api } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import { LIVE_POLL_FAST } from '@/lib/realtime'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { PaginationBar } from '@/components/shared/PaginationBar'
import { ReviewAsesmenModal } from '@/components/asesmen/ReviewAsesmenModal'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  Inbox,
  ArrowRight,
  Building2,
  User,
} from 'lucide-react'
import type { PaginatedResponse, AsesmenRisiko } from '@/types/simris'

export const AntreanReviewPage: React.FC = () => {
  const { session } = useAuth()
  const navigate = useNavigate()
  const role = session?.active_role || 'STAFF'
  const isReviewer = ['KASUB', 'KABID', 'KASATKER'].includes(role)

  const [page, setPage] = useState<number>(1)
  const [selectedAsesmen, setSelectedAsesmen] = useState<AsesmenRisiko | null>(null)
  const [reviewModalOpen, setReviewModalOpen] = useState(false)

  // Fetch Antrean Review Berjenjang
  const {
    data: queueResponse,
    isLoading,
    isFetching,
  } = useQuery({
    queryKey: ['antrean-review', page],
    enabled: isReviewer,
    refetchInterval: LIVE_POLL_FAST,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const res = await api.get<PaginatedResponse<AsesmenRisiko>>('/asesmen/antrean-review', {
        params: { page, per_page: 10 },
      })
      return res.data
    },
  })

  const handleOpenReview = (item: AsesmenRisiko) => {
    setSelectedAsesmen(item)
    setReviewModalOpen(true)
  }

  const dataList = queueResponse?.data || []

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white p-6 rounded-xl border border-slate-200/80 shadow-xs">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
              Antrean Review Asesmen Berjenjang
            </h1>
            <Badge className="bg-rose-50 text-[#7A0C12] border border-rose-200 text-xs px-2.5 py-0.5 rounded-full font-semibold">
              Tahap: {role}
            </Badge>
            {role === 'KASUB' && session?.role_scope?.unit_nama && (
              <Badge variant="outline" className="text-xs px-2.5 py-0.5 rounded-full gap-1.5 text-slate-700 border-slate-200 bg-slate-50">
                <Building2 className="w-3 h-3 text-slate-500" />
                {session.role_scope.unit_nama}
              </Badge>
            )}
          </div>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Daftar pengajuan asesmen risiko yang membutuhkan penelaahan, reviu kesesuaian kontrol, dan keputusan persetujuan atau pengembalian dengan catatan.
          </p>
        </div>
      </div>

      {/* Table Antrean */}
      <Card className="rounded-xl border border-slate-200/80 shadow-xs overflow-hidden bg-white">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader className="bg-slate-50/80">
              <TableRow>
                <TableHead className="w-32 text-xs font-bold">Kode Seri</TableHead>
                <TableHead className="text-xs font-bold">Unit Kerja Pengaju</TableHead>
                <TableHead className="text-xs font-bold">Periode Penilaian</TableHead>
                <TableHead className="text-xs font-bold">Dibuat Oleh</TableHead>
                <TableHead className="w-24 text-center text-xs font-bold">Jml Risiko</TableHead>
                <TableHead className="w-32 text-center text-xs font-bold">Status Saat Ini</TableHead>
                <TableHead className="w-48 text-right text-xs font-bold">Aksi Keputusan</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                Array.from({ length: 4 }).map((_, i) => (
                  <TableRow key={i}>
                    <TableCell colSpan={7} className="py-4">
                      <Skeleton className="h-6 w-full" />
                    </TableCell>
                  </TableRow>
                ))
              ) : dataList.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-14 text-slate-400">
                    <Inbox className="w-12 h-12 mx-auto mb-2 text-slate-300 stroke-1" />
                    <p className="text-sm font-semibold text-slate-700">Tidak Ada Antrean Review</p>
                    <p className="text-xs text-slate-400 mt-1">
                      Seluruh berkas asesmen risiko pada tingkat kewenangan Anda telah selesai ditelaah.
                    </p>
                  </TableCell>
                </TableRow>
              ) : (
                dataList.map((item) => (
                  <TableRow key={item.id} className="hover:bg-slate-50/60 transition-colors">
                    <TableCell>
                      <div className="font-mono text-xs font-bold text-slate-900">
                        {item.seri?.kode || `SERI-${item.seri_asesmen_id}`}
                      </div>
                      <Badge variant="outline" className="text-[10px] font-mono mt-0.5 px-1 py-0">
                        v{item.nomor_versi}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="text-xs font-semibold text-slate-900">
                        {item.unit?.nama || `Unit #${item.unit_id}`}
                      </div>
                      <div className="text-[11px] text-slate-500 line-clamp-1 max-w-[220px]">
                        {item.tujuan}
                      </div>
                    </TableCell>
                    <TableCell className="text-xs text-slate-700">
                      {item.periode?.nama_periode || `Periode #${item.periode_id}`}
                    </TableCell>
                    <TableCell className="text-xs text-slate-600">
                      <div className="flex items-center gap-1.5">
                        <User className="w-3 h-3 text-slate-400" />
                        <span>{item.pembuat?.username || item.pembuat?.nama || '-'}</span>
                      </div>
                    </TableCell>
                    <TableCell className="text-center font-bold text-xs tabular-nums text-slate-900">
                      {item.risiko_count ?? 0}
                    </TableCell>
                    <TableCell className="text-center">
                      <StatusBadge status={item.status} />
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => navigate(`/review/asesmen/${item.id}`)}
                          className="h-7 text-xs px-2 text-slate-600 hover:text-slate-900"
                        >
                          Tinjau
                        </Button>
                        {item.dibuat_oleh !== session?.user?.id && (
                          <Button
                            size="sm"
                            onClick={() => handleOpenReview(item)}
                            className="h-7 text-xs px-2.5 bg-[#88131B] hover:bg-[#701016] text-white shadow-2xs"
                          >
                            Proses Review
                            <ArrowRight className="w-3 h-3 ml-1" />
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>

        {/* Paginasi Bar */}
        {queueResponse?.meta && (
          <div className="p-4 border-t border-slate-100">
            <PaginationBar meta={queueResponse.meta} onPageChange={setPage} disabled={isFetching} />
          </div>
        )}
      </Card>

      {/* MODAL: PROSES KEPUTUSAN REVIEW */}
      <ReviewAsesmenModal
        open={reviewModalOpen}
        onOpenChange={(open) => {
          setReviewModalOpen(open)
          if (!open) setSelectedAsesmen(null)
        }}
        asesmenId={selectedAsesmen?.id}
        titleContext={
          selectedAsesmen
            ? `Menelaah berkas ${selectedAsesmen.seri?.kode || ''} v${selectedAsesmen.nomor_versi ?? 1} dari unit ${selectedAsesmen.unit?.nama || '-'}.`
            : undefined
        }
      />
    </div>
  )
}

export default AntreanReviewPage
