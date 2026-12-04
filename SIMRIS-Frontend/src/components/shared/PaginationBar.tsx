import React from 'react'
import { Button } from '@/components/ui/button'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { ApiPaginationMeta } from '@/types/simris'

interface PaginationBarProps {
  meta?: ApiPaginationMeta
  onPageChange: (page: number) => void
  disabled?: boolean
  className?: string
}

export const PaginationBar: React.FC<PaginationBarProps> = ({
  meta,
  onPageChange,
  disabled = false,
  className = '',
}) => {
  if (!meta || meta.total === 0) return null

  const { current_page, last_page, from, to, total } = meta

  return (
    <div
      className={`flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3 bg-white border-t border-slate-200 text-xs text-slate-500 tabular-nums ${className}`}
    >
      <div>
        Menampilkan{' '}
        <span className="font-semibold text-slate-800">{from ?? 0}</span> s.d.{' '}
        <span className="font-semibold text-slate-800">{to ?? 0}</span> dari total{' '}
        <span className="font-semibold text-slate-800">{total}</span> data
      </div>

      <div className="flex items-center gap-1.5">
        <Button
          variant="outline"
          size="sm"
          disabled={current_page <= 1 || disabled}
          onClick={() => onPageChange(current_page - 1)}
          className="h-8 px-2.5 text-xs text-slate-600 gap-1"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
          <span>Sebelumnya</span>
        </Button>

        <span className="px-3 py-1 font-semibold text-slate-700 bg-slate-100 rounded-md">
          {current_page} / {last_page}
        </span>

        <Button
          variant="outline"
          size="sm"
          disabled={current_page >= last_page || disabled}
          onClick={() => onPageChange(current_page + 1)}
          className="h-8 px-2.5 text-xs text-slate-600 gap-1"
        >
          <span>Berikutnya</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </Button>
      </div>
    </div>
  )
}
