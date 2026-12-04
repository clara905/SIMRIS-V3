import React from 'react'
import { useIsFetching } from '@tanstack/react-query'
import { RefreshCw } from 'lucide-react'

export const LiveSyncBadge: React.FC<{ className?: string }> = ({ className = '' }) => {
  const isFetching = useIsFetching()

  return (
    <div
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors ${
        isFetching > 0
          ? 'bg-amber-50 text-amber-800 border-amber-200/80'
          : 'bg-emerald-50 text-emerald-800 border-emerald-200/80'
      } ${className}`}
      title={isFetching > 0 ? 'Menyinkronkan data terbaru...' : 'Terhubung secara langsung (Live)'}
    >
      {isFetching > 0 ? (
        <RefreshCw className="w-3 h-3 text-amber-600 animate-spin" />
      ) : (
        <span className="relative flex h-2 w-2">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
          <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
        </span>
      )}
      <span className="tabular-nums">
        {isFetching > 0 ? 'Menyinkronkan...' : 'Sinkron Otomatis'}
      </span>
    </div>
  )
}

export default LiveSyncBadge
