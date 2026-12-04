import React from 'react'
import type { HeatmapMatriksCell, JenisPenilaianRisiko } from '@/types/simris'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { getRiskLevelStyle } from '@/lib/riskColor'

interface RiskHeatmapProps {
  matriks: HeatmapMatriksCell[]
  jenisPenilaian: JenisPenilaianRisiko
  onJenisChange?: (jenis: JenisPenilaianRisiko) => void
  readOnlyToggle?: boolean
  compact?: boolean
  className?: string
}

/**
 * Mapping warna akurat tingkat risiko terpusat via getRiskLevelStyle
 */
export function getHeatmapCellColor(cell?: Partial<HeatmapMatriksCell> | null): {
  bgClass: string
  label: string
} {
  const style = getRiskLevelStyle(cell?.tingkat_risiko, cell?.skor)
  return {
    bgClass: style.cellBg,
    label: style.label,
  }
}

export const RiskHeatmap: React.FC<RiskHeatmapProps> = ({
  matriks,
  jenisPenilaian,
  onJenisChange,
  readOnlyToggle = false,
  compact = false,
  className,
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

  return (
    <div className={cn('space-y-4', className)}>
      {/* Header & Segmented Toggle RESIDUAL vs INHEREN */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <span>Matriks Evaluasi Risiko 5&times;5</span>
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-mono">
              ISO/IEC 27005
            </span>
          </h4>
          <p className="text-xs text-slate-500">
            Penilaian Frekuensi Kemungkinan (Y) vs Derajat Dampak (X)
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
            {/* Kemungkinan label Y */}
            <div className="flex">
              <div className="w-12 flex items-center justify-center">
                <span className="text-[10px] font-bold text-slate-400 uppercase -rotate-90 tracking-widest">
                  Kemungkinan
                </span>
              </div>

              <div className="flex-1 space-y-1.5">
                {yValues.map((kVal) => (
                  <div key={kVal} className="flex items-center gap-1.5">
                    {/* Y scale index */}
                    <span className="w-5 text-right text-xs font-bold text-slate-500 tabular-nums">
                      {kVal}
                    </span>

                    {/* 5 columns */}
                    <div className="grid grid-cols-5 gap-1.5 flex-1">
                      {xValues.map((dVal) => {
                        const cell = getCell(kVal, dVal)
                        const count = cell?.jumlah_risiko ?? 0
                        const { bgClass, label } = getHeatmapCellColor(cell)

                        return (
                          <Tooltip key={`${kVal}-${dVal}`}>
                            <TooltipTrigger asChild>
                              <div
                                className={cn(
                                  'rounded-xl flex flex-col items-center justify-center cursor-pointer transition shadow-2xs font-extrabold relative group border border-black/5',
                                  compact ? 'h-11 text-xs' : 'h-14 text-sm',
                                  bgClass
                                )}
                              >
                                <span className="tabular-nums text-base leading-none drop-shadow-xs">
                                  {count}
                                </span>
                                {!compact && (
                                  <span className="text-[10px] opacity-90 font-medium tracking-tight mt-0.5">
                                    Skor {cell?.skor ?? '-'}
                                  </span>
                                )}
                                {count > 0 && (
                                  <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-white animate-pulse" />
                                )}
                              </div>
                            </TooltipTrigger>
                            <TooltipContent side="top" className="max-w-xs space-y-1.5 p-3 rounded-xl bg-slate-950 text-white border-slate-800 shadow-xl">
                              <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-1">
                                <span className="font-extrabold text-xs text-amber-400">
                                  {cell?.tingkat_risiko?.nama || label}
                                </span>
                                <span className="font-mono text-xs bg-white/10 px-1.5 py-0.5 rounded text-slate-300">
                                  Skor {cell?.skor || '-'}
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
                <div className="flex items-center gap-1.5 pt-1">
                  <span className="w-5" />
                  <div className="grid grid-cols-5 gap-1.5 flex-1 text-center">
                    {xValues.map((dVal) => (
                      <span key={dVal} className="text-xs font-bold text-slate-500 tabular-nums">
                        {dVal}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Dampak label X */}
                <div className="text-center pt-1">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                    Derajat Dampak (Severity) &rarr;
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </TooltipProvider>

      {/* Legend Lengkap Sesuai MetodeRisikoSeeder 5 Tingkat */}
      <div className="flex flex-wrap items-center justify-end gap-3 text-xs pt-2 border-t border-slate-100">
        <div className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-md bg-[#15803D]" />
          <span className="text-slate-600 text-[11px]">Sangat Rendah (1-5)</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-md bg-[#65A30D]" />
          <span className="text-slate-600 text-[11px]">Rendah (6-10)</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-md bg-[#EAB308]" />
          <span className="text-slate-600 text-[11px]">Sedang (11-15)</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-md bg-[#F97316]" />
          <span className="text-slate-600 text-[11px]">Tinggi (16-20)</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-md bg-[#DC2626]" />
          <span className="text-slate-600 text-[11px]">Sangat Tinggi (21-25)</span>
        </div>
      </div>
    </div>
  )
}
