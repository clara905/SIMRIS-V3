import React from 'react'
import { Skeleton } from '@/components/ui/skeleton'
import { TableRow, TableCell } from '@/components/ui/table'

/**
 * Full-page Bento Skeleton untuk transisi route / lazy page tanpa teks "loading modul".
 */
export const PageShellSkeleton: React.FC = () => (
  <div className="w-full max-w-7xl mx-auto p-4 sm:p-6 space-y-6">
    {/* Header / Hero Bento Skeleton */}
    <div className="bento-card p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="space-y-2.5 flex-1">
        <Skeleton className="h-3.5 w-32 rounded-full" />
        <Skeleton className="h-7 w-72 max-w-full rounded-xl" />
        <Skeleton className="h-3.5 w-96 max-w-full rounded-full" />
      </div>
      <Skeleton className="h-10 w-40 rounded-full shrink-0" />
    </div>

    {/* Summary / Metric Bento Cards Skeleton */}
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
      {[0, 1, 2].map((idx) => (
        <div key={idx} className="bento-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <Skeleton className="h-3.5 w-28 rounded-full" />
            <Skeleton className="h-8 w-8 rounded-2xl" />
          </div>
          <Skeleton className="h-8 w-20 rounded-xl" />
          <Skeleton className="h-3 w-36 rounded-full" />
        </div>
      ))}
    </div>

    {/* Main Table / Content Bento Card Skeleton */}
    <div className="bento-card p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
        <Skeleton className="h-9 w-64 rounded-full" />
        <div className="flex items-center gap-2">
          <Skeleton className="h-9 w-28 rounded-full" />
          <Skeleton className="h-9 w-28 rounded-full" />
        </div>
      </div>
      <div className="space-y-3">
        {[0, 1, 2, 3, 4].map((row) => (
          <div
            key={row}
            className="grid grid-cols-12 items-center gap-3 py-2.5 border-b border-slate-50 last:border-b-0"
          >
            <Skeleton className="col-span-2 h-4 rounded-md" />
            <Skeleton className="col-span-4 h-4 rounded-md" />
            <Skeleton className="col-span-3 h-4 rounded-md" />
            <Skeleton className="col-span-2 h-5 w-20 rounded-full" />
            <Skeleton className="col-span-1 h-7 w-14 rounded-full ml-auto" />
          </div>
        ))}
      </div>
    </div>
  </div>
)

/**
 * Skeleton untuk halaman detail (Asesmen, Risiko, Penilaian, Keputusan).
 */
export const DetailPageSkeleton: React.FC = () => (
  <div className="w-full max-w-7xl mx-auto space-y-6 pb-10">
    {/* Breadcrumb & Header Card */}
    <div className="flex items-center justify-between gap-3">
      <Skeleton className="h-8 w-44 rounded-full" />
      <Skeleton className="h-8 w-32 rounded-full" />
    </div>

    <div className="bento-card p-6 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Skeleton className="h-4 w-48 rounded-full" />
        <Skeleton className="h-6 w-28 rounded-full" />
      </div>
      <Skeleton className="h-7 w-2/3 rounded-xl" />
      <Skeleton className="h-4 w-full rounded-md" />
      <Skeleton className="h-4 w-4/5 rounded-md" />
    </div>

    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div className="lg:col-span-8 bento-card p-6 space-y-4">
        <Skeleton className="h-5 w-52 rounded-lg" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
      <div className="lg:col-span-4 space-y-4">
        {[0, 1, 2].map((cardIdx) => (
          <div key={cardIdx} className="bento-card p-5 space-y-2.5">
            <Skeleton className="h-3.5 w-28 rounded-full" />
            <Skeleton className="h-5 w-3/4 rounded-lg" />
            <Skeleton className="h-3.5 w-full rounded-md" />
          </div>
        ))}
      </div>
    </div>
  </div>
)

interface TableRowsSkeletonProps {
  columns: number
  rows?: number
}

/**
 * Baris tabel skeleton multi-kolom untuk menggantikan teks "Memuat..." di TableBody.
 */
export const TableRowsSkeleton: React.FC<TableRowsSkeletonProps> = ({
  columns,
  rows = 5,
}) => {
  const widths = ['w-20', 'w-40', 'w-28', 'w-24', 'w-16', 'w-28', 'w-20']

  return (
    <>
      {Array.from({ length: rows }).map((_, rowIdx) => (
        <TableRow key={rowIdx} className="hover:bg-transparent">
          {Array.from({ length: columns }).map((__, colIdx) => {
            const isLast = colIdx === columns - 1
            const widthClass = isLast
              ? 'w-16 ml-auto'
              : widths[(rowIdx + colIdx) % widths.length]
            return (
              <TableCell key={colIdx} className="py-3.5">
                <Skeleton className={`h-4 max-w-full rounded-md ${widthClass}`} />
              </TableCell>
            )
          })}
        </TableRow>
      ))}
    </>
  )
}
