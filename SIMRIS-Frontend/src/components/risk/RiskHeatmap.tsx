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
import {
  buildMatrixLegend,
  extractMatrixAxes,
  getSpbeMatrixScore,
  getSpbeScaleLabel,
  getSpbeScoreLevel,
} from '@/lib/spbeMatrix'

interface RiskHeatmapProps {
  matriks: HeatmapMatriksCell[]
  jenisPenilaian: JenisPenilaianRisiko
  onJenisChange?: (jenis: JenisPenilaianRisiko) => void
  mode?: 'heatmap' | 'matrix'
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
  mode = 'heatmap',
  readOnlyToggle = false,
  compact = false,
  className,
  selectedTier = null,
  selectedCell = null,
  activePosition = null,
  onCellClick,
  onTierClick,
}) => {
  const isHeatmapMode = mode === 'heatmap'
  const totalRisikoCount = React.useMemo(
    () => matriks.reduce((acc, m) => acc + Number(m?.jumlah_risiko ?? 0), 0),
    [matriks]
  )
  const axes = React.useMemo(
    () => extractMatrixAxes(undefined, undefined, matriks),
    [matriks]
  )
  const yValues = axes.kValuesDesc
  const xValues = axes.dValuesAsc
  const dynamicLegend = React.useMemo(
    () => buildMatrixLegend(matriks, undefined, axes.maxScore),
    [matriks, axes.maxScore]
  )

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
            {isHeatmapMode
              ? 'Heatmap Penilaian Risiko'
              : `Matriks Risiko ${yValues.length}×${xValues.length}`}
          </h4>
          <p className="text-xs text-slate-500">
            {isHeatmapMode
              ? `${totalRisikoCount} risiko terpetakan (${jenisPenilaian}) • Kemungkinan (Y) vs Dampak (X)`
              : `Kemungkinan (Y) vs Dampak (X)${onCellClick ? ' • Klik sel untuk memfilter daftar risiko' : ''}`}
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
                    <div
                      className={cn(
                        'text-right shrink-0',
                        compact ? 'w-5' : 'w-24 pr-1'
                      )}
                    >
                      <span className="text-xs font-bold text-slate-700 tabular-nums">
                        {kVal}
                      </span>
                      {!compact && (
                        <p className="text-[10px] leading-tight text-slate-500 font-medium truncate">
                          {getSpbeScaleLabel(undefined, kVal, 'K', yValues.length)}
                        </p>
                      )}
                    </div>

                    <div
                      className="grid gap-1.5 flex-1"
                      style={{
                        gridTemplateColumns: `repeat(${xValues.length}, minmax(0, 1fr))`,
                      }}
                    >
                      {xValues.map((dVal) => {
                        const cell = getCell(kVal, dVal)
                        const count = cell?.jumlah_risiko ?? 0
                        const cellScore = getSpbeMatrixScore(
                          kVal,
                          dVal,
                          matriks,
                          axes.kMax,
                          axes.dMax
                        )
                        const spbeLevel = getSpbeScoreLevel(
                          cellScore,
                          cell?.tingkat_risiko,
                          axes.maxScore,
                          dynamicLegend.length
                        )
                        const bgClass = isHeatmapMode
                          ? count > 0
                            ? cn(spbeLevel.cellClass, 'shadow-sm ring-1 ring-inset ring-black/10')
                            : 'bg-slate-50/90 text-slate-400 border-slate-200/90 hover:bg-slate-100/80'
                          : spbeLevel.cellClass
                        const label = cell?.tingkat_risiko?.nama || spbeLevel.label
                        const tier = spbeLevel.tier3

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
                                <span className="tabular-nums text-base leading-none font-extrabold">
                                  {isHeatmapMode ? count : cellScore}
                                </span>
                                {!compact && (
                                  <span className="text-[10px] opacity-90 font-semibold tracking-tight mt-0.5 tabular-nums">
                                    {isHeatmapMode
                                      ? count > 0
                                        ? `risiko • Skor ${cellScore}`
                                        : 'kosong'
                                      : count > 0
                                        ? `${count} risiko`
                                        : label}
                                  </span>
                                )}
                                {!isHeatmapMode && count > 0 && (
                                  <span className="absolute top-1 right-1 px-1 min-w-[16px] h-4 rounded-full bg-white text-slate-900 text-[9px] font-bold flex items-center justify-center shadow-xs tabular-nums">
                                    {count}
                                  </span>
                                )}
                              </button>
                            </TooltipTrigger>
                            <TooltipContent side="top" className="max-w-xs space-y-1.5 p-3 rounded-xl bg-slate-950 text-white border-slate-800 shadow-xl">
                              <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-1">
                                <span className="font-extrabold text-xs text-amber-400">
                                  {label} ({spbeLevel.range})
                                </span>
                                <span className="font-mono text-xs bg-white/10 px-1.5 py-0.5 rounded text-slate-300">
                                  Skor {cellScore}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-300 space-y-1">
                                <p><strong>Kemungkinan:</strong> Tingkat {kVal} ({cell?.kemungkinan?.nama || getSpbeScaleLabel(undefined, kVal, 'K', yValues.length)})</p>
                                <p><strong>Dampak:</strong> Tingkat {dVal} ({cell?.dampak?.nama || getSpbeScaleLabel(undefined, dVal, 'D', xValues.length)})</p>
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
                <div className="flex items-start gap-1.5 pt-1 pb-1">
                  <span className={compact ? 'w-5 shrink-0' : 'w-24 pr-1 shrink-0'} />
                  <div
                    className="grid gap-1.5 flex-1 text-center"
                    style={{
                      gridTemplateColumns: `repeat(${xValues.length}, minmax(0, 1fr))`,
                    }}
                  >
                    {xValues.map((dVal) => (
                      <div key={dVal} className="leading-tight">
                        <span className="text-xs font-bold text-slate-700 tabular-nums">
                          {dVal}
                        </span>
                        {!compact && (
                          <p className="text-[10px] text-slate-500 font-medium truncate">
                            {getSpbeScaleLabel(undefined, dVal, 'D', xValues.length)}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </TooltipProvider>

      {/* Legend Tingkatan */}
      <div className="flex flex-wrap items-center justify-end gap-2 text-xs pt-2 border-t border-slate-100">
        {onTierClick
          ? tierLegend.map((item) => {
              const isSelected = selectedTier === item.tier
              return (
                <button
                  key={item.tier}
                  type="button"
                  onClick={() => onTierClick(isSelected ? null : item.tier)}
                  className={cn(
                    'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-semibold transition-all cursor-pointer hover:brightness-95',
                    item.swatch,
                    isSelected && item.activeRing
                  )}
                >
                  <span>{item.label}</span>
                  <span className="opacity-75 font-mono text-[10px]">({item.range})</span>
                </button>
              )
            })
          : dynamicLegend.map((item) => (
              <div
                key={item.key}
                className={cn(
                  'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-semibold',
                  item.swatchClass
                )}
              >
                <span>{item.label}</span>
                <span className="opacity-75 font-mono text-[10px]">({item.range})</span>
              </div>
            ))}
      </div>
    </div>
  )
}
