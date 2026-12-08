import React from 'react'
import type { HeatmapMatriksCell, JenisPenilaianRisiko } from '@/types/simris'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { getRiskLevelStyle, type RiskTierCode } from '@/lib/riskColor'

interface RiskHeatmapProps {
  matriks: HeatmapMatriksCell[]
  jenisPenilaian: JenisPenilaianRisiko
  onJenisChange?: (jenis: JenisPenilaianRisiko) => void
  readOnlyToggle?: boolean
  compact?: boolean
  className?: string
  selectedTier?: RiskTierCode | null
  selectedCell?: { kemungkinan: number; dampak: number } | null
  activePosition?: { kemungkinan: number; dampak: number; label?: string } | null
  onCellClick?: (cell: HeatmapMatriksCell) => void
  onTierClick?: (tier: RiskTierCode | null) => void
}

/**
 * Mapping warna akurat 3 tingkat risiko (LOW, MIDDLE, HIGH) dengan gradasi skor 1-25 (static Tailwind classes)
 */
export function getHeatmapCellColor(
  cell?: Partial<HeatmapMatriksCell> | null,
  fallbackScore?: number
): {
  bgClass: string
  label: string
  tier: RiskTierCode
} {
  const style = getRiskLevelStyle(cell?.tingkat_risiko, cell?.skor ?? fallbackScore)
  const score = typeof cell?.skor === 'number' ? cell.skor : fallbackScore ?? 0

  if (style.tier === 'LOW') {
    return {
      bgClass:
        score > 0 && score <= 2
          ? 'bg-emerald-700 hover:bg-emerald-800 text-white border-emerald-800'
          : 'bg-emerald-800 hover:bg-emerald-900 text-white border-emerald-950',
      label: style.label,
      tier: style.tier,
    }
  }

  if (style.tier === 'MIDDLE') {
    return {
      bgClass:
        score >= 9
          ? 'bg-orange-600 hover:bg-orange-700 text-white border-orange-700'
          : 'bg-amber-500 hover:bg-amber-600 text-slate-950 border-amber-600',
      label: style.label,
      tier: style.tier,
    }
  }

  return {
    bgClass:
      score >= 20
        ? 'bg-red-900 hover:bg-red-950 text-white border-red-950'
        : 'bg-red-700 hover:bg-red-800 text-white border-red-800',
    label: style.label,
    tier: style.tier,
  }
}

export const RiskHeatmap: React.FC<RiskHeatmapProps> = ({
  matriks,
  jenisPenilaian,
  onJenisChange,
  readOnlyToggle = false,
  compact = false,
  className,
  selectedTier = null,
  selectedCell = null,
  activePosition = null,
  onCellClick,
  onTierClick,
}) => {
  // Y-axis: Kemungkinan (5 down to 1)
  const yValues = [5, 4, 3, 2, 1]
  // X-axis: Dampak (1 up to 5)
  const xValues = [1, 2, 3, 4, 5]

  const getCell = (k: number, d: number) => {
    return matriks.find(
      (m) => m.kemungkinan?.nilai === k && m.dampak?.nilai === d
    )
  }

  const tierLegend: Array<{ tier: RiskTierCode; label: string; range: string; swatch: string; activeRing: string }> = [
    { tier: 'LOW', label: 'Low', range: '1–4', swatch: 'bg-emerald-700 border-emerald-800 text-white', activeRing: 'ring-2 ring-emerald-500/60' },
    { tier: 'MIDDLE', label: 'Middle', range: '5–12', swatch: 'bg-amber-500 border-amber-600 text-slate-950', activeRing: 'ring-2 ring-amber-500/60' },
    { tier: 'HIGH', label: 'High', range: '13–25', swatch: 'bg-red-800 border-red-900 text-white', activeRing: 'ring-2 ring-red-600/60' },
  ]

  return (
    <div className={cn('space-y-4', className)}>
      {/* Header & Segmented Toggle RESIDUAL vs INHEREN */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h4 className="text-sm font-bold text-slate-900">
            Matriks Risiko 5&times;5
          </h4>
          <p className="text-xs text-slate-500">
            Kemungkinan (Y) vs Dampak (X){onCellClick ? ' • Klik sel untuk memfilter daftar risiko' : ''}
          </p>
        </div>

        {!readOnlyToggle && onJenisChange && (
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => onJenisChange('RESIDUAL')}
              className={cn(
                'px-3 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer',
                jenisPenilaian === 'RESIDUAL'
                  ? 'bg-[#88131B] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              )}
            >
              RESIDUAL
            </button>
            <button
              type="button"
              onClick={() => onJenisChange('INHEREN')}
              className={cn(
                'px-3 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer',
                jenisPenilaian === 'INHEREN'
                  ? 'bg-[#88131B] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              )}
            >
              INHEREN
            </button>
          </div>
        )}
      </div>

      {/* Grid Container */}
      <TooltipProvider delayDuration={150}>
        <div className="overflow-x-auto">
          <div className="min-w-[340px]">
            <div className="flex">
              <div className="w-10 flex items-center justify-center">
                <span className="text-[10px] font-bold text-slate-400 uppercase -rotate-90 tracking-widest whitespace-nowrap">
                  Kemungkinan
                </span>
              </div>

              <div className="flex-1 space-y-1.5">
                {yValues.map((kVal) => (
                  <div key={kVal} className="flex items-center gap-1.5">
                    <span className="w-5 text-right text-xs font-bold text-slate-500 tabular-nums">
                      {kVal}
                    </span>

                    <div className="grid grid-cols-5 gap-1.5 flex-1">
                      {xValues.map((dVal) => {
                        const cell = getCell(kVal, dVal)
                        const count = cell?.jumlah_risiko ?? 0
                        const cellScore = cell?.skor ?? kVal * dVal
                        const { bgClass, label, tier } = getHeatmapCellColor(cell, cellScore)

                        const isCellSelected =
                          selectedCell?.kemungkinan === kVal && selectedCell?.dampak === dVal
                        const isActivePosition =
                          activePosition?.kemungkinan === kVal && activePosition?.dampak === dVal
                        const isDimmed =
                          (selectedTier !== null && selectedTier !== tier) ||
                          (selectedCell !== null && !isCellSelected)

                        return (
                          <Tooltip key={`${kVal}-${dVal}`}>
                            <TooltipTrigger asChild>
                              <button
                                type="button"
                                onClick={() => {
                                  if (cell && onCellClick) onCellClick(cell)
                                }}
                                className={cn(
                                  'rounded-lg flex flex-col items-center justify-center transition-all relative border',
                                  onCellClick ? 'cursor-pointer' : 'cursor-default',
                                  compact ? 'h-11 text-xs' : 'h-14 text-sm',
                                  bgClass,
                                  (isCellSelected || isActivePosition) && 'ring-2 ring-white outline-2 outline-slate-900 scale-[1.02] z-10',
                                  isDimmed && 'opacity-40'
                                )}
                              >
                                <span className="tabular-nums text-base leading-none font-bold">
                                  {count}
                                </span>
                                {!compact && (
                                  <span className="text-xs opacity-90 font-medium tracking-tight mt-0.5 tabular-nums">
                                    Skor {cellScore}
                                  </span>
                                )}
                                {count > 0 && (
                                  <span className="absolute top-1 right-1 px-1 min-w-[16px] h-4 rounded-full bg-white text-slate-900 text-[9px] font-bold flex items-center justify-center shadow-xs tabular-nums">
                                    {count}
                                  </span>
                                )}
                              </button>
                            </TooltipTrigger>
                            <TooltipContent side="top" className="max-w-xs space-y-1.5 p-3 rounded-xl bg-slate-950 text-white border-slate-800 shadow-xl">
                              <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-1">
                                <span className="font-extrabold text-xs text-amber-400">
                                  {label} ({tier})
                                </span>
                                <span className="font-mono text-xs bg-white/10 px-1.5 py-0.5 rounded text-slate-300">
                                  Skor {cell?.skor ?? kVal * dVal}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-300 space-y-1">
                                <p><strong>Kemungkinan:</strong> Tingkat {kVal} ({cell?.kemungkinan?.nama || '-'})</p>
                                <p><strong>Dampak:</strong> Tingkat {dVal} ({cell?.dampak?.nama || '-'})</p>
                                <p className="text-amber-200">
                                  <strong>Jumlah Risiko:</strong>{' '}
                                  <span className="font-bold text-white text-xs">{count} temuan</span>
                                </p>
                                {cell?.rekomendasi_keputusan && (
                                  <p className="pt-1 border-t border-slate-800 text-[10px] text-slate-400">
                                    Rekomendasi Keputusan:{' '}
                                    <strong className="text-white uppercase">{cell.rekomendasi_keputusan}</strong>
                                  </p>
                                )}
                              </div>
                            </TooltipContent>
                          </Tooltip>
                        )
                      })}
                    </div>
                  </div>
                ))}

                {/* X scale index */}
                <div className="flex items-center gap-1.5 pt-1 pb-1">
                  <span className="w-5" />
                  <div className="grid grid-cols-5 gap-1.5 flex-1 text-center">
                    {xValues.map((dVal) => (
                      <span key={dVal} className="text-xs font-bold text-slate-500 tabular-nums">
                        {dVal}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </TooltipProvider>

      {/* Legend 3 Tingkatan (Low, Middle, High) */}
      <div className="flex flex-wrap items-center justify-end gap-2 text-xs pt-2 border-t border-slate-100">
        {tierLegend.map((item) => {
          const isSelected = selectedTier === item.tier
          const Tag = onTierClick ? 'button' : 'div'
          return (
            <Tag
              key={item.tier}
              {...(onTierClick
                ? {
                    type: 'button' as const,
                    onClick: () => onTierClick(isSelected ? null : item.tier),
                  }
                : {})}
              className={cn(
                'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-semibold transition-all',
                item.swatch,
                onTierClick && 'cursor-pointer hover:brightness-95',
                isSelected && item.activeRing
              )}
            >
              <span>{item.label}</span>
              <span className="opacity-75 font-mono text-[10px]">({item.range})</span>
            </Tag>
          )
        })}
      </div>
    </div>
  )
}
