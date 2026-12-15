import { getSpbeRawScore } from '@/lib/spbeMatrix'

export interface NormalizedPenilaianItem {
  raw: any
  kemungkinan: number
  dampak: number
  skor: number
  tingkatRisiko: any | null
  alasanKemungkinan: string
  alasanDampak: string
  kesimpulan: string
}

export interface NormalizedRisikoPenilaian {
  kode: string
  skenario: string
  asetList: any[]
  firstAsetName: string
  penilaianList: any[]
  inheren: NormalizedPenilaianItem | null
  residual: NormalizedPenilaianItem | null
}

function toSafeNumber(val: unknown): number {
  const n = Number(val)
  return Number.isFinite(n) ? n : 0
}

function normalizePenilaianItem(p: any): NormalizedPenilaianItem | null {
  if (!p) return null
  const matriks = p.matriks ?? p.matriks_risiko
  const rawK =
    matriks?.kemungkinan?.nilai ??
    matriks?.skala_kemungkinan?.nilai ??
    matriks?.nilai_kemungkinan ??
    (typeof matriks?.kemungkinan === 'number' || typeof matriks?.kemungkinan === 'string'
      ? matriks.kemungkinan
      : undefined) ??
    p.nilai_kemungkinan ??
    p.kemungkinan_skor ??
    (typeof p.kemungkinan === 'number' || typeof p.kemungkinan === 'string'
      ? p.kemungkinan
      : 0)
  const rawD =
    matriks?.dampak?.nilai ??
    matriks?.skala_dampak?.nilai ??
    matriks?.nilai_dampak ??
    (typeof matriks?.dampak === 'number' || typeof matriks?.dampak === 'string'
      ? matriks.dampak
      : undefined) ??
    p.nilai_dampak ??
    p.dampak_skor ??
    (typeof p.dampak === 'number' || typeof p.dampak === 'string'
      ? p.dampak
      : 0)
  const kemungkinan = toSafeNumber(rawK)
  const dampak = toSafeNumber(rawD)
  const rawSkor = toSafeNumber(matriks?.skor ?? matriks?.skor_risiko ?? p.skor_risiko ?? p.skor ?? 0)
  const skor = rawSkor > 0 ? rawSkor : kemungkinan > 0 && dampak > 0 ? getSpbeRawScore(kemungkinan, dampak) : 0

  return {
    raw: p,
    kemungkinan,
    dampak,
    skor,
    tingkatRisiko: matriks?.tingkat_risiko ?? matriks?.level ?? p.tingkat_risiko ?? p.level ?? null,
    alasanKemungkinan: p.alasan_kemungkinan || '',
    alasanDampak: p.alasan_dampak || '',
    kesimpulan: p.kesimpulan || '',
  }
}

export function extractPenilaianRisiko(
  risiko: any,
  penilaianListOverride?: any[]
): NormalizedRisikoPenilaian {
  const fromRisiko = Array.isArray(risiko?.penilaian_risiko)
    ? risiko.penilaian_risiko
    : Array.isArray(risiko?.penilaianRisiko)
      ? risiko.penilaianRisiko
      : []

  const penilaianList =
    Array.isArray(penilaianListOverride) && penilaianListOverride.length > 0
      ? penilaianListOverride
      : fromRisiko

  const rawInheren =
    penilaianList.find((p: any) => p?.jenis_penilaian === 'INHEREN') ||
    risiko?.penilaian_inheren ||
    null
  const rawResidual =
    penilaianList.find((p: any) => p?.jenis_penilaian === 'RESIDUAL') ||
    risiko?.penilaian_residual ||
    null

  const asetList = Array.isArray(risiko?.aset)
    ? risiko.aset
    : Array.isArray(risiko?.risiko_aset)
      ? risiko.risiko_aset
      : Array.isArray(risiko?.aset_terkait)
        ? risiko.aset_terkait
        : []

  const firstAsetName =
    asetList[0]?.nama_aset_snapshot ||
    asetList[0]?.aset?.nama ||
    asetList[0]?.kode_aset_snapshot ||
    '-'

  return {
    kode: risiko?.kode || risiko?.kode_risiko || (risiko?.id ? `R-${risiko.id}` : '-'),
    skenario:
      (risiko?.skenario || risiko?.skenario_risiko || risiko?.deskripsi_risiko || risiko?.deskripsi || '').trim() ||
      '-',
    asetList,
    firstAsetName,
    penilaianList,
    inheren: normalizePenilaianItem(rawInheren),
    residual: normalizePenilaianItem(rawResidual),
  }
}

export function findMatrixCell(matriksList: any[], k: number | null, d: number | null): any | null {
  if (k === null || d === null || !Array.isArray(matriksList)) return null
  return (
    matriksList.find((cell: any) => {
      const cellK = Number(
        cell.kemungkinan?.nilai ?? cell.nilai_kemungkinan ?? cell.kemungkinan ?? 0
      )
      const cellD = Number(
        cell.dampak?.nilai ?? cell.nilai_dampak ?? cell.dampak ?? 0
      )
      return cellK === k && cellD === d
    }) ?? null
  )
}
