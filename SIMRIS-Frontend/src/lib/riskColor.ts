export interface RiskLevelStyle {
    /** Background & text color for dense matrix/heatmap cells (e.g. bg-[#15803D] text-white) */
    cellBg: string;
    /** Background & text color for badges/pills in tables and detail cards (e.g. bg-emerald-100 text-emerald-900) */
    badgeClass: string;
    /** Dot indicator color (e.g. bg-[#15803D]) */
    dotColor: string;
    /** Level number 1-5 */
    level: 1 | 2 | 3 | 4 | 5;
    /** Standard canonical label */
    label: string;
}

export const RISK_LEVEL_STYLES: Record<1 | 2 | 3 | 4 | 5, RiskLevelStyle> = {
    1: {
        cellBg: 'bg-[#15803D] text-white',
        badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-300',
        dotColor: 'bg-[#15803D]',
        level: 1,
        label: 'Sangat Rendah',
    },
    2: {
        cellBg: 'bg-[#65A30D] text-white',
        badgeClass: 'bg-lime-100 text-lime-900 border-lime-300',
        dotColor: 'bg-[#65A30D]',
        level: 2,
        label: 'Rendah',
    },
    3: {
        cellBg: 'bg-[#EAB308] text-slate-950',
        badgeClass: 'bg-amber-100 text-amber-900 border-amber-300',
        dotColor: 'bg-[#EAB308]',
        level: 3,
        label: 'Sedang',
    },
    4: {
        cellBg: 'bg-[#F97316] text-white',
        badgeClass: 'bg-orange-100 text-orange-900 border-orange-300',
        dotColor: 'bg-[#F97316]',
        level: 4,
        label: 'Tinggi',
    },
    5: {
        cellBg: 'bg-[#DC2626] text-white',
        badgeClass: 'bg-red-100 text-red-900 border-red-300',
        dotColor: 'bg-[#DC2626]',
        level: 5,
        label: 'Sangat Tinggi',
    },
};

/**
 * Returns consistent risk level styling by prioritizing level code / name,
 * then falling back to level order or numeric score.
 */
export function getRiskLevelStyle(
    tingkatRisiko?: { kode?: string; nama?: string; urutan?: number } | null,
    skor?: number | null
): RiskLevelStyle {
    const rawKode = (tingkatRisiko?.kode || '').trim().toUpperCase();
    const rawNama = (tingkatRisiko?.nama || '').trim().toUpperCase();
    const urutan = tingkatRisiko?.urutan;

    // 1. Check Sangat Rendah / Sangat Tinggi first to avoid substring collision with Rendah / Tinggi
    if (
        rawKode === 'SANGAT_RENDAH' ||
        rawKode === 'SR' ||
        rawNama.includes('SANGAT RENDAH') ||
        rawNama === 'VERY LOW'
    ) {
        return RISK_LEVEL_STYLES[1];
    }

    if (
        rawKode === 'SANGAT_TINGGI' ||
        rawKode === 'ST' ||
        rawKode === 'EXTREME' ||
        rawKode === 'CRITICAL' ||
        rawNama.includes('SANGAT TINGGI') ||
        rawNama === 'VERY HIGH' ||
        rawNama === 'EKSTREM' ||
        rawNama === 'EXTREME'
    ) {
        return RISK_LEVEL_STYLES[5];
    }

    // 2. Check other levels (Sedang, Tinggi, Rendah)
    if (
        rawKode === 'SEDANG' ||
        rawKode === 'S' ||
        rawKode === 'MEDIUM' ||
        rawKode === 'MODERATE' ||
        rawKode === 'M' ||
        rawNama.includes('SEDANG') ||
        rawNama === 'MEDIUM'
    ) {
        return RISK_LEVEL_STYLES[3];
    }

    if (
        rawKode === 'TINGGI' ||
        rawKode === 'T' ||
        rawKode === 'HIGH' ||
        rawKode === 'H' ||
        rawNama.includes('TINGGI') ||
        rawNama === 'HIGH'
    ) {
        return RISK_LEVEL_STYLES[4];
    }

    if (
        rawKode === 'RENDAH' ||
        rawKode === 'R' ||
        rawKode === 'LOW' ||
        rawKode === 'L' ||
        rawNama.includes('RENDAH') ||
        rawNama === 'LOW'
    ) {
        return RISK_LEVEL_STYLES[2];
    }

    // 3. Fallback to urutan (1 to 5)
    if (typeof urutan === 'number') {
        if (urutan === 1) return RISK_LEVEL_STYLES[1];
        if (urutan === 2) return RISK_LEVEL_STYLES[2];
        if (urutan === 3) return RISK_LEVEL_STYLES[3];
        if (urutan === 4) return RISK_LEVEL_STYLES[4];
        if (urutan >= 5) return RISK_LEVEL_STYLES[5];
    }

    // 4. Fallback to score (1-5 = Sangat Rendah, 6-10 = Rendah, 11-15 = Sedang, 16-20 = Tinggi, 21-25 = Sangat Tinggi)
    if (typeof skor === 'number' && !isNaN(skor)) {
        if (skor <= 5) return RISK_LEVEL_STYLES[1];
        if (skor <= 10) return RISK_LEVEL_STYLES[2];
        if (skor <= 15) return RISK_LEVEL_STYLES[3];
        if (skor <= 20) return RISK_LEVEL_STYLES[4];
        return RISK_LEVEL_STYLES[5];
    }

    // Default neutral fallback (Sedang / Level 3)
    return RISK_LEVEL_STYLES[3];
}
