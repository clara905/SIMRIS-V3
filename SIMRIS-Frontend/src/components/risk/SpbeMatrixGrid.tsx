import React, { useMemo } from 'react'
import { findMatrixCell } from '@/lib/risikoNormalize'
import {
  buildMatrixLegend,
  extractMatrixAxes,
  getSpbeMatrixScore,
  getSpbeScaleLabel,
  getSpbeScoreLevel,
} from '@/lib/spbeMatrix'
import { cn } from '@/lib/utils'

interface SpbeMatrixGridProps {
  matriksList?: any[]
  skalaKemungkinan?: any[]
  skalaDampak?: any[]
  tingkatRisikoList?: any[]
  inherenK?: number
  inherenD?: number
  residualK?: number
  residualD?: number
  selectedK?: number | null
  selectedD?: number | null
  interactive?: boolean
  onSelectCell?: (k: number, d: number) => void
  subtitle?: string
}

/**
 * Tabel Matriks Risiko fleksibel (3x3, 4x4, 5x5 SPBE, dll.) dengan
 * sumbu Level Kemungkinan & Level Dampak dinamis sesuai konfigurasi metode.
 */
export const SpbeMatrixGrid: React.FC<SpbeMatrixGridProps> = ({
  matriksList,
  skalaKemungkinan,
  skalaDampak,
  tingkatRisikoList,
  inherenK = 0,
  inherenD = 0,
  residualK = 0,
  residualD = 0,
  selectedK = null,
  selectedD = null,
  interactive = false,
  onSelectCell,
  subtitle = 'I = Inheren • R = Residual',
}) => {
  const axes = useMemo(
    () => extractMatrixAxes(skalaKemungkinan, skalaDampak, matriksList),
    [skalaKemungkinan, skalaDampak, matriksList]
  )

  const legendItems = useMemo(
    () => buildMatrixLegend(matriksList, tingkatRisikoList, axes.maxScore),
    [matriksList, tingkatRisikoList, axes.maxScore]
  )

  const dimLabel = `${axes.kValuesAsc.length}×${axes.dValuesAsc.length}`
  const isSpbe5x5 = axes.kMax === 5 && axes.dMax === 5

  return (
    <div className="space-y-2.5 pt-1">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="text-xs font-bold text-slate-700">
          Matriks Risiko {dimLabel} {isSpbe5x5 ? '(Kurva Skor SPBE)' : ''}
        </span>
        <span className="text-[11px] text-slate-500">{subtitle}</span>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-300 bg-white shadow-2xs">
        <table className="w-full min-w-[440px] border-collapse text-center">
          <thead>
            <tr className="bg-slate-200/90 text-slate-900">
              <th
                colSpan={2}
                rowSpan={3}
                className="border border-slate-300 px-2.5 py-2 text-[11px] font-bold leading-tight w-[140px]"
              >
                Level Kemungkinan
              </th>
              <th
                colSpan={axes.dValuesAsc.length}
                className="border border-slate-300 px-2 py-1.5 text-[11px] font-bold tracking-wide"
              >
                Level Dampak
              </th>
            </tr>
            <tr className="bg-slate-100 text-slate-900">
              {axes.dValuesAsc.map((col) => (
                <th
                  key={`col-num-${col}`}
                  className="border border-slate-300 px-1.5 py-1 text-[11px] font-extrabold tabular-nums"
                >
                  {col}
                </th>
              ))}
            </tr>
            <tr className="bg-slate-100 text-slate-800">
              {axes.dValuesAsc.map((col) => (
                <th
                  key={`col-name-${col}`}
                  className="border border-slate-300 px-1.5 py-1.5 text-[10px] font-bold leading-tight align-top"
                >
                  {getSpbeScaleLabel(skalaDampak, col, 'D', axes.dValuesAsc.length)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {axes.kValuesDesc.map((row) => {
              const kLabel = getSpbeScaleLabel(
                skalaKemungkinan,
                row,
                'K',
                axes.kValuesAsc.length
              )
              return (
                <tr key={`row-${row}`}>
                  <th className="border border-slate-300 bg-slate-100 px-2 py-1.5 text-[11px] font-extrabold text-slate-900 tabular-nums w-8">
                    {row}
                  </th>
                  <th className="border border-slate-300 bg-slate-100 px-2 py-1.5 text-[10px] font-bold text-slate-800 leading-tight text-center w-[112px]">
                    {kLabel}
                  </th>
                  {axes.dValuesAsc.map((col) => {
                    const matchedCell = findMatrixCell(matriksList ?? [], row, col)
                    const score = getSpbeMatrixScore(
                      row,
                      col,
                      matriksList,
                      axes.kMax,
                      axes.dMax
                    )
                    const levelStyle = getSpbeScoreLevel(
                      score,
                      matchedCell?.tingkat_risiko,
                      axes.maxScore,
                      legendItems.length
                    )
                    const dLabel = getSpbeScaleLabel(
                      skalaDampak,
                      col,
                      'D',
                      axes.dValuesAsc.length
                    )
                    const hasInheren = inherenK === row && inherenD === col
                    const hasResidual = residualK === row && residualD === col
                    const isSelected = selectedK === row && selectedD === col

                    return (
                      <td
                        key={`${row}-${col}`}
                        className="border border-slate-300 p-0 align-middle"
                      >
                        <button
                          type="button"
                          disabled={!interactive}
                          onClick={() => interactive && onSelectCell?.(row, col)}
                          title={`Kemungkinan ${row} (${kLabel}) × Dampak ${col} (${dLabel}) — Skor ${score} (${matchedCell?.tingkat_risiko?.nama || levelStyle.label})`}
                          className={cn(
                            'relative w-full h-11 flex items-center justify-center text-xs font-extrabold tabular-nums transition-all',
                            levelStyle.cellClass,
                            interactive
                              ? 'cursor-pointer hover:brightness-95 focus:outline-none'
                              : 'cursor-default',
                            isSelected &&
                              'ring-2 ring-inset ring-slate-900 shadow-inner scale-[1.01] z-10'
                          )}
                        >
                          <span>{score}</span>
                          {(hasInheren || hasResidual) && (
                            <span className="absolute top-0.5 right-0.5 px-1 py-0.5 rounded bg-slate-900 text-white text-[9px] font-extrabold leading-none shadow-xs">
                              {hasInheren && hasResidual ? 'I/R' : hasInheren ? 'I' : 'R'}
                            </span>
                          )}
                        </button>
                      </td>
                    )
                  })}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {/* Legend Tingkat Risiko Dinamis */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-0.5 text-[11px] text-slate-600">
        {legendItems.map((item) => (
          <span key={item.key} className="inline-flex items-center gap-1.5 font-medium">
            <span className={cn('w-3 h-3 rounded-xs border', item.swatchClass)} />
            <span>
              {item.label}{' '}
              <span className="text-slate-400 font-mono text-[10px]">({item.range})</span>
            </span>
          </span>
        ))}
      </div>
    </div>
  )
}
