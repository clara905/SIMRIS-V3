export type RiskTierCode = 'LOW' | 'MIDDLE' | 'HIGH';

export interface RiskLevelStyle {
    /** Background & text color for matrix/heatmap cells */
    cellBg: string;
    /** Background & text color for badges/pills in tables and detail cards */
    badgeClass: string;
    /** Dot indicator color */
    dotColor: string;
    /** Level number 1-3 (1 = Low, 2 = Middle, 3 = High) */
    level: 1 | 2 | 3;
    /** Canonical 3-tier code */
    tier: RiskTierCode;
    /** Standard canonical label */
    label: string;
}

export const RISK_LEVEL_STYLES: Record<1 | 2 | 3, RiskLevelStyle> = {
    1: {
        cellBg: 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100/80',
        badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        dotColor: 'bg-emerald-500',
        level: 1,
        tier: 'LOW',
        label: 'Low',
    },
    2: {
        cellBg: 'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100/80',
        badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
        dotColor: 'bg-amber-500',
        level: 2,
        tier: 'MIDDLE',
        label: 'Middle',
    },
    3: {
        cellBg: 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100/80',
        badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
        dotColor: 'bg-rose-500',
        level: 3,
        tier: 'HIGH',
        label: 'High',
    },
};

/**
 * Returns consistent 3-tier risk level styling (LOW, MIDDLE, HIGH)
 * by prioritizing level code / name, then falling back to level order or numeric score.
 */
export function getRiskLevelStyle(
    tingkatRisiko?: { kode?: string; nama?: string; urutan?: number } | null,
    skor?: number | null
): RiskLevelStyle {
    const rawKode = (tingkatRisiko?.kode || '').trim().toUpperCase();
    const rawNama = (tingkatRisiko?.nama || '').trim().toUpperCase();
    const urutan = tingkatRisiko?.urutan;

    if (
        rawKode === 'HIGH' ||
        rawKode === 'H' ||
        rawKode === 'TINGGI' ||
        rawKode === 'T' ||
        rawKode === 'SANGAT_TINGGI' ||
        rawKode === 'ST' ||
        rawKode === 'EXTREME' ||
        rawKode === 'CRITICAL' ||
        rawNama.includes('HIGH') ||
        rawNama.includes('TINGGI') ||
        rawNama === 'EXTREME' ||
        rawNama === 'CRITICAL'
    ) {
        return RISK_LEVEL_STYLES[3];
    }

    if (
        rawKode === 'MIDDLE' ||
        rawKode === 'MEDIUM' ||
        rawKode === 'MODERATE' ||
        rawKode === 'M' ||
        rawKode === 'SEDANG' ||
        rawKode === 'S' ||
        rawNama.includes('MIDDLE') ||
        rawNama.includes('MEDIUM') ||
        rawNama.includes('SEDANG')
    ) {
        return RISK_LEVEL_STYLES[2];
    }

    if (
        rawKode === 'LOW' ||
        rawKode === 'L' ||
        rawKode === 'RENDAH' ||
        rawKode === 'R' ||
        rawKode === 'SANGAT_RENDAH' ||
        rawKode === 'SR' ||
        rawNama.includes('LOW') ||
        rawNama.includes('RENDAH')
    ) {
        return RISK_LEVEL_STYLES[1];
    }

    if (typeof urutan === 'number') {
        if (urutan <= 1) return RISK_LEVEL_STYLES[1];
        if (urutan === 2) return RISK_LEVEL_STYLES[2];
        return RISK_LEVEL_STYLES[3];
    }

    // Score fallback: 1-4 = LOW, 5-12 = MIDDLE, 13-25 = HIGH
    if (typeof skor === 'number' && !isNaN(skor)) {
        if (skor <= 4) return RISK_LEVEL_STYLES[1];
        if (skor <= 12) return RISK_LEVEL_STYLES[2];
        return RISK_LEVEL_STYLES[3];
    }

    return RISK_LEVEL_STYLES[2];
}

/**
 * Aggregates risk level distribution map into canonical 3-tier counts (low, middle, high).
 */
export function summarizeThreeTierCounts(
    counts?: Record<string, number | undefined> | null
): { low: number; middle: number; high: number } {
    if (!counts) {
        return { low: 0, middle: 0, high: 0 };
    }

    let low = 0;
    let middle = 0;
    let high = 0;

    for (const [key, val] of Object.entries(counts)) {
        const numeric = Number(val) || 0;
        const style = getRiskLevelStyle({ kode: key });
        if (style.tier === 'LOW') low += numeric;
        else if (style.tier === 'MIDDLE') middle += numeric;
        else high += numeric;
    }

    return { low, middle, high };
}
