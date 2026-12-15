export const MATRIX_ROWS = [5, 4, 3, 2, 1] as const
export const MATRIX_COLS = [1, 2, 3, 4, 5] as const

/**
 * Matriks Risiko 5x5 resmi SPBE (kurva skor non-linear):
 * Baris = Level Kemungkinan (5..1), Kolom = Level Dampak (1..5).
 */
export const SPBE_MATRIX_SCORES: Record<number, Record<number, number>> = {
  5: { 1: 9, 2: 15, 3: 18, 4: 23, 5: 25 },
  4: { 1: 6, 2: 12, 3: 16, 4: 19, 5: 24 },
  3: { 1: 4, 2: 10, 3: 14, 4: 17, 5: 22 },
  2: { 1: 2, 2: 7, 3: 11, 4: 13, 5: 21 },
  1: { 1: 1, 2: 3, 3: 5, 4: 8, 5: 20 },
}

export const SPBE_KEMUNGKINAN_LABELS: Record<number, string> = {
  5: 'Hampir Pasti Terjadi',
  4: 'Sering Terjadi',
  3: 'Kadang Terjadi',
  2: 'Jarang Terjadi',
  1: 'Hampir Tidak Terjadi',
}

export const SPBE_DAMPAK_LABELS: Record<number, string> = {
  1: 'Tidak Signifikan',
  2: 'Kurang Signifikan',
  3: 'Cukup Signifikan',
  4: 'Signifikan',
  5: 'Sangat Signifikan',
}

export type SpbeLevelKey =
  | 'SANGAT_RENDAH'
  | 'RENDAH'
  | 'SEDANG'
  | 'TINGGI'
  | 'SANGAT_TINGGI'

export interface SpbeLevelStyle {
  key: SpbeLevelKey
  label: string
  range: string
  cellClass: string
  badgeClass: string
  dotClass: string
  swatchClass: string
  activeRing: string
  tier3: 'LOW' | 'MIDDLE' | 'HIGH'
}

export const SPBE_LEVEL_STYLES: Record<SpbeLevelKey, SpbeLevelStyle> = {
  SANGAT_RENDAH: {
    key: 'SANGAT_RENDAH',
    label: 'Sangat Rendah',
    range: '1–5',
    cellClass: 'bg-[#2563EB] text-white border-[#1D4ED8]',
    badgeClass: 'bg-blue-50 text-blue-800 border-blue-300',
    dotClass: 'bg-[#2563EB]',
    swatchClass: 'bg-[#2563EB] text-white border-[#1D4ED8]',
    activeRing: 'ring-2 ring-blue-900',
    tier3: 'LOW',
  },
  RENDAH: {
    key: 'RENDAH',
    label: 'Rendah',
    range: '6–10',
    cellClass: 'bg-[#16A34A] text-white border-[#15803D]',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-300',
    dotClass: 'bg-[#16A34A]',
    swatchClass: 'bg-[#16A34A] text-white border-[#15803D]',
    activeRing: 'ring-2 ring-emerald-900',
    tier3: 'LOW',
  },
  SEDANG: {
    key: 'SEDANG',
    label: 'Sedang',
    range: '11–15',
    cellClass: 'bg-[#FACC15] text-slate-950 border-[#CA8A04]',
    badgeClass: 'bg-yellow-50 text-yellow-900 border-yellow-400',
    dotClass: 'bg-[#EAB308]',
    swatchClass: 'bg-[#FACC15] text-slate-950 border-[#CA8A04]',
    activeRing: 'ring-2 ring-amber-800',
    tier3: 'MIDDLE',
  },
  TINGGI: {
    key: 'TINGGI',
    label: 'Tinggi',
    range: '16–20',
    cellClass: 'bg-[#EA580C] text-white border-[#C2410C]',
    badgeClass: 'bg-orange-50 text-orange-800 border-orange-300',
    dotClass: 'bg-[#EA580C]',
    swatchClass: 'bg-[#EA580C] text-white border-[#C2410C]',
    activeRing: 'ring-2 ring-orange-950',
    tier3: 'HIGH',
  },
  SANGAT_TINGGI: {
    key: 'SANGAT_TINGGI',
    label: 'Sangat Tinggi',
    range: '21–25',
    cellClass: 'bg-[#B91C1C] text-white border-[#7F1D1D]',
    badgeClass: 'bg-red-50 text-red-900 border-red-300',
    dotClass: 'bg-[#B91C1C]',
    swatchClass: 'bg-[#B91C1C] text-white border-[#7F1D1D]',
    activeRing: 'ring-2 ring-red-950',
    tier3: 'HIGH',
  },
}

export const SPBE_FIVE_TIER_LEGEND: SpbeLevelStyle[] = [
  SPBE_LEVEL_STYLES.SANGAT_RENDAH,
  SPBE_LEVEL_STYLES.RENDAH,
  SPBE_LEVEL_STYLES.SEDANG,
  SPBE_LEVEL_STYLES.TINGGI,
  SPBE_LEVEL_STYLES.SANGAT_TINGGI,
]

export interface DynamicMatrixAxes {
  kValuesAsc: number[]
  kValuesDesc: number[]
  dValuesAsc: number[]
  kMax: number
  dMax: number
  maxScore: number
}

function uniqueSortedNumbers(values: number[]): number[] {
  return Array.from(new Set(values.filter((n) => Number.isFinite(n) && n > 0))).sort(
    (a, b) => a - b
  )
}

export function extractMatrixAxes(
  skalaKemungkinan?: any[],
  skalaDampak?: any[],
  matriksList?: any[]
): DynamicMatrixAxes {
  const fromSkalaK = Array.isArray(skalaKemungkinan)
    ? uniqueSortedNumbers(skalaKemungkinan.map((item: any) => Number(item?.nilai)))
    : []
  const fromSkalaD = Array.isArray(skalaDampak)
    ? uniqueSortedNumbers(skalaDampak.map((item: any) => Number(item?.nilai)))
    : []

  const fromMatriksK = Array.isArray(matriksList)
    ? uniqueSortedNumbers(
        matriksList.map((cell: any) =>
          Number(cell?.kemungkinan?.nilai ?? cell?.nilai_kemungkinan ?? cell?.kemungkinan ?? 0)
        )
      )
    : []
  const fromMatriksD = Array.isArray(matriksList)
    ? uniqueSortedNumbers(
        matriksList.map((cell: any) =>
          Number(cell?.dampak?.nilai ?? cell?.nilai_dampak ?? cell?.dampak ?? 0)
        )
      )
    : []

  const kValuesAsc =
    fromSkalaK.length > 0
      ? fromSkalaK
      : fromMatriksK.length > 0
        ? fromMatriksK
        : [1, 2, 3, 4, 5]
  const dValuesAsc =
    fromSkalaD.length > 0
      ? fromSkalaD
      : fromMatriksD.length > 0
        ? fromMatriksD
        : [1, 2, 3, 4, 5]

  const kValuesDesc = [...kValuesAsc].sort((a, b) => b - a)
  const kMax = kValuesAsc[kValuesAsc.length - 1] ?? 5
  const dMax = dValuesAsc[dValuesAsc.length - 1] ?? 5

  const maxMatriksSkor = Array.isArray(matriksList)
    ? matriksList.reduce((acc, cell) => {
        const s = Number(cell?.skor ?? cell?.skor_risiko ?? 0)
        return Number.isFinite(s) && s > acc ? s : acc
      }, 0)
    : 0

  const maxScore = maxMatriksSkor > 0 ? maxMatriksSkor : kMax * dMax

  return {
    kValuesAsc,
    kValuesDesc,
    dValuesAsc,
    kMax,
    dMax,
    maxScore,
  }
}

export function getSpbeRawScore(k: number, d: number): number {
  return SPBE_MATRIX_SCORES[k]?.[d] ?? k * d
}

export function getSpbeMatrixScore(
  k: number,
  d: number,
  matriksList?: any[],
  kMax?: number,
  dMax?: number
): number {
  if (Array.isArray(matriksList) && matriksList.length > 0) {
    const matched = matriksList.find((cell: any) => {
      const cellK = Number(
        cell?.kemungkinan?.nilai ?? cell?.nilai_kemungkinan ?? cell?.kemungkinan ?? 0
      )
      const cellD = Number(
        cell?.dampak?.nilai ?? cell?.nilai_dampak ?? cell?.dampak ?? 0
      )
      return cellK === k && cellD === d
    })
    const skor = Number(matched?.skor ?? matched?.skor_risiko ?? 0)
    if (Number.isFinite(skor) && skor > 0) {
      return skor
    }
  }
  const effectiveKMax = kMax ?? 5
  const effectiveDMax = dMax ?? 5
  if (effectiveKMax === 5 && effectiveDMax === 5) {
    return getSpbeRawScore(k, d)
  }
  return k * d
}

export function getSpbeScoreLevel(
  score: number | null | undefined,
  tingkatRisiko?: any,
  maxScore = 25,
  totalTiers?: number
): SpbeLevelStyle {
  const rawCode = String(tingkatRisiko?.kode ?? tingkatRisiko?.nama ?? '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '_')

  if (rawCode) {
    if (rawCode.includes('SANGAT_RENDAH') || rawCode === 'SR' || rawCode.includes('VERY_LOW')) {
      return SPBE_LEVEL_STYLES.SANGAT_RENDAH
    }
    if (
      rawCode.includes('SANGAT_TINGGI') ||
      rawCode === 'ST' ||
      rawCode.includes('CRITICAL') ||
      rawCode.includes('KRITIS') ||
      rawCode.includes('EXTREME') ||
      rawCode.includes('EKSTREM')
    ) {
      return SPBE_LEVEL_STYLES.SANGAT_TINGGI
    }
    if (rawCode.includes('RENDAH') || rawCode === 'LOW') {
      return SPBE_LEVEL_STYLES.RENDAH
    }
    if (
      rawCode.includes('SEDANG') ||
      rawCode.includes('MIDDLE') ||
      rawCode.includes('MEDIUM') ||
      rawCode.includes('MODERAT')
    ) {
      return SPBE_LEVEL_STYLES.SEDANG
    }
    if (rawCode.includes('TINGGI') || rawCode === 'HIGH') {
      // Pada skala 3 tingkat (Low/Middle/High), puncak tertinggi berwarna merah agar tegas
      return totalTiers && totalTiers <= 3
        ? SPBE_LEVEL_STYLES.SANGAT_TINGGI
        : SPBE_LEVEL_STYLES.TINGGI
    }
  }

  const numScore = Number(score ?? 0)
  const safeMax = maxScore > 0 ? maxScore : 25
  const ratio = Number.isFinite(numScore) && numScore > 0 ? numScore / safeMax : 0

  if (ratio <= 0.2) return SPBE_LEVEL_STYLES.SANGAT_RENDAH
  if (ratio <= 0.4) return SPBE_LEVEL_STYLES.RENDAH
  if (ratio <= 0.6) return SPBE_LEVEL_STYLES.SEDANG
  if (ratio <= 0.8) return SPBE_LEVEL_STYLES.TINGGI
  return SPBE_LEVEL_STYLES.SANGAT_TINGGI
}

export interface MatrixLegendItem {
  key: string
  label: string
  range: string
  swatchClass: string
  dotClass: string
  activeRing: string
  tier3: 'LOW' | 'MIDDLE' | 'HIGH'
}

export function buildMatrixLegend(
  matriksList?: any[],
  tingkatRisikoList?: any[],
  maxScore = 25
): MatrixLegendItem[] {
  if (!Array.isArray(matriksList) || matriksList.length === 0) {
    return SPBE_FIVE_TIER_LEGEND
  }

  const map = new Map<
    string,
    {
      kode: string
      nama: string
      urutan: number
      tingkat: any
      scores: number[]
    }
  >()

  if (Array.isArray(tingkatRisikoList)) {
    tingkatRisikoList.forEach((tr: any, idx: number) => {
      const key = String(tr?.kode ?? tr?.id ?? tr?.nama ?? idx)
      if (!map.has(key)) {
        map.set(key, {
          kode: String(tr?.kode ?? key),
          nama: String(tr?.nama ?? tr?.kode ?? key),
          urutan: Number(tr?.urutan ?? idx + 1),
          tingkat: tr,
          scores: [],
        })
      }
    })
  }

  matriksList.forEach((cell: any) => {
    const tr = cell?.tingkat_risiko
    if (!tr) return
    const key = String(tr?.kode ?? tr?.id ?? tr?.nama ?? '')
    if (!key) return
    const existing = map.get(key)
    const skor = Number(cell?.skor ?? cell?.skor_risiko ?? 0)
    if (existing) {
      if (Number.isFinite(skor) && skor > 0) existing.scores.push(skor)
    } else {
      map.set(key, {
        kode: String(tr?.kode ?? key),
        nama: String(tr?.nama ?? tr?.kode ?? key),
        urutan: Number(tr?.urutan ?? map.size + 1),
        tingkat: tr,
        scores: Number.isFinite(skor) && skor > 0 ? [skor] : [],
      })
    }
  })

  if (map.size === 0) {
    return SPBE_FIVE_TIER_LEGEND
  }

  const totalTiers = map.size
  const sorted = Array.from(map.values()).sort((a, b) => {
    if (a.urutan !== b.urutan) return a.urutan - b.urutan
    const aMin = a.scores.length > 0 ? Math.min(...a.scores) : 0
    const bMin = b.scores.length > 0 ? Math.min(...b.scores) : 0
    return aMin - bMin
  })

  return sorted.map((entry) => {
    const minSkor = entry.scores.length > 0 ? Math.min(...entry.scores) : 0
    const maxSkor = entry.scores.length > 0 ? Math.max(...entry.scores) : 0
    const style = getSpbeScoreLevel(maxSkor || minSkor, entry.tingkat, maxScore, totalTiers)
    const range =
      entry.scores.length === 0
        ? style.range
        : minSkor === maxSkor
          ? `${minSkor}`
          : `${minSkor}–${maxSkor}`

    return {
      key: entry.kode,
      label: entry.nama,
      range,
      swatchClass: style.swatchClass,
      dotClass: style.dotClass,
      activeRing: style.activeRing,
      tier3: style.tier3,
    }
  })
}

export function getSpbeScaleLabel(
  list: any[] | undefined,
  nilai: number,
  axis: 'K' | 'D',
  totalScale?: number
): string {
  const found = Array.isArray(list)
    ? list.find((item: any) => Number(item?.nilai) === nilai)
    : null
  if (found?.nama) return String(found.nama)

  if (!totalScale || totalScale === 5) {
    return axis === 'K'
      ? (SPBE_KEMUNGKINAN_LABELS[nilai] ?? `Kemungkinan ${nilai}`)
      : (SPBE_DAMPAK_LABELS[nilai] ?? `Dampak ${nilai}`)
  }

  if (totalScale === 3) {
    const mapK3: Record<number, string> = { 1: 'Jarang', 2: 'Kadang', 3: 'Sering' }
    const mapD3: Record<number, string> = { 1: 'Ringan', 2: 'Sedang', 3: 'Berat' }
    return axis === 'K' ? (mapK3[nilai] ?? `Kemungkinan ${nilai}`) : (mapD3[nilai] ?? `Dampak ${nilai}`)
  }

  if (totalScale === 4) {
    const mapK4: Record<number, string> = {
      1: 'Jarang',
      2: 'Kadang Terjadi',
      3: 'Sering Terjadi',
      4: 'Hampir Pasti',
    }
    const mapD4: Record<number, string> = {
      1: 'Tidak Signifikan',
      2: 'Cukup Signifikan',
      3: 'Signifikan',
      4: 'Sangat Signifikan',
    }
    return axis === 'K' ? (mapK4[nilai] ?? `Kemungkinan ${nilai}`) : (mapD4[nilai] ?? `Dampak ${nilai}`)
  }

  return axis === 'K' ? `Kemungkinan ${nilai}` : `Dampak ${nilai}`
}

export interface FlexibleMethodConfigDraft {
  kemungkinan: Array<{ nilai: number; nama: string; deskripsi: string }>
  dampak: Array<{ nilai: number; nama: string; deskripsi: string }>
  tingkat_risiko: Array<{ kode: string; nama: string; urutan: number }>
  matriks: Array<{
    kemungkinan_nilai: number
    dampak_nilai: number
    tingkat_risiko_kode: string
    skor: number
    rekomendasi_keputusan: 'TERIMA' | 'MODIFIKASI'
  }>
}

export function buildFlexibleMatrixPreset(
  kCount: number,
  dCount: number,
  mode: 'SPBE' | 'LINEAR' = 'LINEAR'
): FlexibleMethodConfigDraft {
  const clampedK = Math.max(2, Math.min(10, Math.round(kCount)))
  const clampedD = Math.max(2, Math.min(10, Math.round(dCount)))
  const isSpbe5x5 = mode === 'SPBE' && clampedK === 5 && clampedD === 5

  const kemungkinan = Array.from({ length: clampedK }, (_, idx) => {
    const nilai = idx + 1
    return {
      nilai,
      nama: getSpbeScaleLabel(undefined, nilai, 'K', clampedK),
      deskripsi: `Tingkat kemungkinan skala ${nilai} dari ${clampedK}`,
    }
  })

  const dampak = Array.from({ length: clampedD }, (_, idx) => {
    const nilai = idx + 1
    return {
      nilai,
      nama: getSpbeScaleLabel(undefined, nilai, 'D', clampedD),
      deskripsi: `Tingkat dampak skala ${nilai} dari ${clampedD}`,
    }
  })

  const maxLinearScore = clampedK * clampedD
  const tingkat_risiko = isSpbe5x5
    ? [
        { kode: 'SANGAT_RENDAH', nama: 'Sangat Rendah', urutan: 1 },
        { kode: 'RENDAH', nama: 'Rendah', urutan: 2 },
        { kode: 'SEDANG', nama: 'Sedang', urutan: 3 },
        { kode: 'TINGGI', nama: 'Tinggi', urutan: 4 },
        { kode: 'SANGAT_TINGGI', nama: 'Sangat Tinggi', urutan: 5 },
      ]
    : clampedK <= 3 && clampedD <= 3
      ? [
          { kode: 'RENDAH', nama: 'Rendah', urutan: 1 },
          { kode: 'SEDANG', nama: 'Sedang', urutan: 2 },
          { kode: 'TINGGI', nama: 'Tinggi', urutan: 3 },
        ]
      : clampedK <= 4 && clampedD <= 4
        ? [
            { kode: 'RENDAH', nama: 'Rendah', urutan: 1 },
            { kode: 'SEDANG', nama: 'Sedang', urutan: 2 },
            { kode: 'TINGGI', nama: 'Tinggi', urutan: 3 },
            { kode: 'SANGAT_TINGGI', nama: 'Sangat Tinggi', urutan: 4 },
          ]
        : [
            { kode: 'SANGAT_RENDAH', nama: 'Sangat Rendah', urutan: 1 },
            { kode: 'RENDAH', nama: 'Rendah', urutan: 2 },
            { kode: 'SEDANG', nama: 'Sedang', urutan: 3 },
            { kode: 'TINGGI', nama: 'Tinggi', urutan: 4 },
            { kode: 'SANGAT_TINGGI', nama: 'Sangat Tinggi', urutan: 5 },
          ]

  const resolveTier = (skor: number): { kode: string; rekomendasi: 'TERIMA' | 'MODIFIKASI' } => {
    if (isSpbe5x5) {
      if (skor <= 5) return { kode: 'SANGAT_RENDAH', rekomendasi: 'TERIMA' }
      if (skor <= 10) return { kode: 'RENDAH', rekomendasi: 'TERIMA' }
      if (skor <= 15) return { kode: 'SEDANG', rekomendasi: 'MODIFIKASI' }
      if (skor <= 20) return { kode: 'TINGGI', rekomendasi: 'MODIFIKASI' }
      return { kode: 'SANGAT_TINGGI', rekomendasi: 'MODIFIKASI' }
    }

    const ratio = maxLinearScore > 0 ? skor / maxLinearScore : 0
    if (tingkat_risiko.length === 3) {
      if (ratio <= 0.34) return { kode: 'RENDAH', rekomendasi: 'TERIMA' }
      if (ratio <= 0.67) return { kode: 'SEDANG', rekomendasi: 'MODIFIKASI' }
      return { kode: 'TINGGI', rekomendasi: 'MODIFIKASI' }
    }
    if (tingkat_risiko.length === 4) {
      if (ratio <= 0.25) return { kode: 'RENDAH', rekomendasi: 'TERIMA' }
      if (ratio <= 0.5) return { kode: 'SEDANG', rekomendasi: 'MODIFIKASI' }
      if (ratio <= 0.75) return { kode: 'TINGGI', rekomendasi: 'MODIFIKASI' }
      return { kode: 'SANGAT_TINGGI', rekomendasi: 'MODIFIKASI' }
    }
    if (ratio <= 0.2) return { kode: 'SANGAT_RENDAH', rekomendasi: 'TERIMA' }
    if (ratio <= 0.4) return { kode: 'RENDAH', rekomendasi: 'TERIMA' }
    if (ratio <= 0.6) return { kode: 'SEDANG', rekomendasi: 'MODIFIKASI' }
    if (ratio <= 0.8) return { kode: 'TINGGI', rekomendasi: 'MODIFIKASI' }
    return { kode: 'SANGAT_TINGGI', rekomendasi: 'MODIFIKASI' }
  }

  const matriks: FlexibleMethodConfigDraft['matriks'] = []
  for (let k = 1; k <= clampedK; k++) {
    for (let d = 1; d <= clampedD; d++) {
      const skor = isSpbe5x5 ? getSpbeRawScore(k, d) : k * d
      const tier = resolveTier(skor)
      matriks.push({
        kemungkinan_nilai: k,
        dampak_nilai: d,
        tingkat_risiko_kode: tier.kode,
        skor,
        rekomendasi_keputusan: tier.rekomendasi,
      })
    }
  }

  return {
    kemungkinan,
    dampak,
    tingkat_risiko,
    matriks,
  }
}
