/**
 * Risk Matrix (5×5) Component
 * 
 * Visualizes risk distribution across Likelihood (horizontal) and Impact (vertical) axes.
 * Each cell shows the count of risks at that position.
 * Color coding indicates risk level based on Likelihood × Impact score.
 */

import { useMemo } from 'react';
import type { PenilaianRisiko } from '@/types/risk.types';

interface RiskMatrixProps {
  assessments: PenilaianRisiko[];
  onCellClick?: (likelihood: number, impact: number, risks: PenilaianRisiko[]) => void;
  compact?: boolean; // For dashboard (smaller), false for assessment page (larger)
}

/**
 * Calculate risk level based on Likelihood × Impact score
 * Scale 1-5, so score ranges from 1 to 25
 */
function getRiskLevel(likelihood: number, impact: number): 'ekstrem' | 'tinggi' | 'sedang' | 'rendah' | 'sangat-rendah' {
  const score = likelihood * impact;
  
  if (score >= 20) return 'ekstrem';        // 4×5=20, 5×4=20, 5×5=25
  if (score >= 12) return 'tinggi';         // 3×4=12, 3×5=15, 4×3=12, 4×4=16
  if (score >= 6) return 'sedang';          // 2×3=6, 2×4=8, 3×2=6, 3×3=9
  if (score >= 2) return 'rendah';          // 1×2=2, 2×1=2, 2×2=4
  return 'sangat-rendah';                   // 1×1=1
}

function getRiskLevelColor(level: 'ekstrem' | 'tinggi' | 'sedang' | 'rendah' | 'sangat-rendah'): string {
  const colors = {
    'ekstrem': '#762127',        // dark burgundy
    'tinggi': '#A65316',         // orange
    'sedang': '#8A6B00',         // dark amber
    'rendah': '#16A34A',         // green
    'sangat-rendah': '#065F46',  // dark green
  };
  return colors[level];
}

function getRiskLevelBgClass(level: 'ekstrem' | 'tinggi' | 'sedang' | 'rendah' | 'sangat-rendah'): string {
  const classes = {
    'ekstrem': 'bg-red-50 hover:bg-red-100',
    'tinggi': 'bg-orange-50 hover:bg-orange-100',
    'sedang': 'bg-amber-50 hover:bg-amber-100',
    'rendah': 'bg-green-50 hover:bg-green-100',
    'sangat-rendah': 'bg-teal-50 hover:bg-teal-100',
  };
  return classes[level];
}

export function RiskMatrix({ assessments, onCellClick, compact = false }: RiskMatrixProps) {
  // Build matrix: 5×5 grid indexed by [likelihood][impact]
  const matrixData = useMemo(() => {
    const matrix: Array<Array<PenilaianRisiko[]>> = Array(6)
      .fill(null)
      .map(() => Array(6).fill(null).map(() => []));

    // Populate matrix with assessments
    assessments.forEach(assessment => {
      const { kemungkinan, dampak } = assessment;
      if (kemungkinan >= 1 && kemungkinan <= 5 && dampak >= 1 && dampak <= 5) {
        matrix[kemungkinan][dampak].push(assessment);
      }
    });

    return matrix;
  }, [assessments]);

  const cellSize = compact ? 'h-12 w-12' : 'h-16 w-16';
  const textSize = compact ? 'text-sm' : 'text-base';
  const labelSize = compact ? 'text-xs' : 'text-sm';

  return (
    <div className="inline-flex flex-col gap-4">
      {/* Legend */}
      <div className="flex flex-wrap gap-3">
        {[
          { level: 'ekstrem', label: 'Ekstrem', color: '#762127' },
          { level: 'tinggi', label: 'Tinggi', color: '#A65316' },
          { level: 'sedang', label: 'Sedang', color: '#8A6B00' },
          { level: 'rendah', label: 'Rendah', color: '#16A34A' },
          { level: 'sangat-rendah', label: 'Sangat Rendah', color: '#065F46' },
        ].map(item => (
          <div key={item.level} className="flex items-center gap-2">
            <div
              className="h-3 w-3 rounded-sm"
              style={{ backgroundColor: item.color }}
            />
            <span className={`${labelSize} text-text-secondary`}>{item.label}</span>
          </div>
        ))}
      </div>

      {/* Matrix Grid */}
      <div className="inline-block border border-border rounded">
        {/* Header: Likelihood labels (columns) */}
        <div className="flex">
          <div className={`${cellSize} flex items-center justify-center border-b border-r border-border bg-surface-muted`} />
          {[1, 2, 3, 4, 5].map(likelihood => (
            <div
              key={`header-${likelihood}`}
              className={`${cellSize} flex items-center justify-center border-b border-r border-border bg-surface-muted font-semibold ${labelSize} text-text-primary`}
            >
              {likelihood}
            </div>
          ))}
        </div>

        {/* Matrix rows: Impact labels (rows) × cells */}
        {[5, 4, 3, 2, 1].map(impact => (
          <div key={`row-${impact}`} className="flex">
            {/* Row label: Impact */}
            <div
              className={`${cellSize} flex items-center justify-center border-r border-b border-border bg-surface-muted font-semibold ${labelSize} text-text-primary`}
            >
              {impact}
            </div>

            {/* Cells */}
            {[1, 2, 3, 4, 5].map(likelihood => {
              const risks = matrixData[likelihood][impact];
              const riskLevel = getRiskLevel(likelihood, impact);
              const bgClass = getRiskLevelBgClass(riskLevel);
              const hasRisks = risks.length > 0;

              return (
                <button
                  key={`cell-${likelihood}-${impact}`}
                  onClick={() => onCellClick?.(likelihood, impact, risks)}
                  className={`${cellSize} flex items-center justify-center border-r border-b border-border cursor-pointer transition-colors ${bgClass} ${!hasRisks ? 'opacity-40' : ''}`}
                  title={hasRisks ? `${risks.length} risiko (Likelihood: ${likelihood}, Impact: ${impact})` : 'Tidak ada risiko'}
                >
                  {hasRisks && (
                    <span className={`font-bold ${textSize}`} style={{ color: getRiskLevelColor(riskLevel) }}>
                      {risks.length}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </div>

      {/* Axis Labels */}
      <div className="flex flex-col gap-1">
        <p className={`${labelSize} text-text-secondary font-medium`}>
          Sumbu Horizontal: Likelihood (Kemungkinan) →
        </p>
        <p className={`${labelSize} text-text-secondary font-medium`}>
          Sumbu Vertikal: Impact (Dampak) ↑
        </p>
      </div>
    </div>
  );
}
