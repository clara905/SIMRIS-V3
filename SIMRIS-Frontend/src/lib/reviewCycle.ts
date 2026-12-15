export interface ReviewCycleState {
  currentCycleReviews: any[]
  hasKasubApproved: boolean
  hasKabidApproved: boolean
  hasKasatkerApproved: boolean
  isKasubTurn: boolean
  isKabidTurn: boolean
  isKasatkerTurn: boolean
}

/**
 * Menganalisis riwayat review_asesmen pada siklus submit berjalan
 * (setelah keputusan DIKEMBALIKAN / DIPENOLAKAN terakhir, jika ada).
 *
 * Selaras dengan AsesmenReviewQueueService.php di backend:
 * - KASUB: status === 'DIAJUKAN'
 * - KABID: status === 'DIREVIU', sudah disetujui KASUB (atau pengajuan mandiri KASUB langsung ke DIREVIU),
 *          dan belum disetujui KABID pada siklus submit berjalan.
 * - KASATKER: status === 'DIREVIU', sudah disetujui KABID pada siklus submit berjalan,
 *             dan belum disetujui KASATKER.
 */
export function getAsesmenReviewCycleState(asesmen: any): ReviewCycleState {
  const status = String(asesmen?.status ?? '').toUpperCase()
  const rawReviews: any[] = Array.isArray(asesmen?.review)
    ? asesmen.review
    : Array.isArray(asesmen?.review_asesmen)
      ? asesmen.review_asesmen
      : []

  const sorted = [...rawReviews].sort((a, b) => {
    const idDiff = Number(a?.id ?? 0) - Number(b?.id ?? 0)
    if (idDiff !== 0) return idDiff
    const tA = new Date(a?.waktu ?? a?.ditelaah_pada ?? a?.created_at ?? 0).getTime()
    const tB = new Date(b?.waktu ?? b?.ditelaah_pada ?? b?.created_at ?? 0).getTime()
    return tA - tB
  })

  let lastReturnIdx = -1
  for (let i = 0; i < sorted.length; i++) {
    const k = String(sorted[i]?.keputusan ?? '').toUpperCase()
    if (k === 'DIKEMBALIKAN' || k === 'DIPENOLAKAN') {
      lastReturnIdx = i
    }
  }

  const currentCycleReviews = lastReturnIdx >= 0 ? sorted.slice(lastReturnIdx + 1) : sorted

  const hasKasubApproved = currentCycleReviews.some(
    (r) => String(r?.tahap ?? '').toUpperCase() === 'KASUB' && String(r?.keputusan ?? '').toUpperCase() === 'DISETUJUI'
  )
  const hasKabidApproved = currentCycleReviews.some(
    (r) => String(r?.tahap ?? '').toUpperCase() === 'KABID' && String(r?.keputusan ?? '').toUpperCase() === 'DISETUJUI'
  )
  const hasKasatkerApproved = currentCycleReviews.some(
    (r) => String(r?.tahap ?? '').toUpperCase() === 'KASATKER' && String(r?.keputusan ?? '').toUpperCase() === 'DISETUJUI'
  )

  const creatorIsKasub = Boolean(asesmen?.creator_is_kasub)
  const isKasubTurn = status === 'DIAJUKAN' && !creatorIsKasub
  const isKabidTurn =
    status === 'DIREVIU' &&
    !hasKabidApproved &&
    (hasKasubApproved || (creatorIsKasub && currentCycleReviews.length === 0))
  const isKasatkerTurn = status === 'DIREVIU' && hasKabidApproved && !hasKasatkerApproved

  return {
    currentCycleReviews,
    hasKasubApproved,
    hasKabidApproved,
    hasKasatkerApproved,
    isKasubTurn,
    isKabidTurn,
    isKasatkerTurn,
  }
}

const MITIGATION_DECISION_CODES = new Set(['MODIFIKASI', 'TRANSFER', 'HINDARI', 'PERLU_MITIGASI'])

/**
 * Menentukan apakah asesmen / risiko sudah memiliki review atau arahan/rekomendasi
 * mitigasi dari Kasub.
 */
export function hasKasubMitigationGuidance(
  asesmen: any,
  risikoOrList?: any | any[]
): boolean {
  const status = String(asesmen?.status ?? '').toUpperCase()
  if (status === 'DIKEMBALIKAN') return true
  if (!['DRAFT', 'DIKEMBALIKAN'].includes(status)) return false

  const reviews: any[] = Array.isArray(asesmen?.review)
    ? asesmen.review
    : Array.isArray(asesmen?.review_asesmen)
      ? asesmen.review_asesmen
      : []

  if (reviews.some((rev) => String(rev?.tahap ?? '').toUpperCase() === 'KASUB')) {
    return true
  }

  const risks: any[] = Array.isArray(risikoOrList)
    ? risikoOrList
    : risikoOrList
      ? [risikoOrList]
      : Array.isArray(asesmen?.risiko)
        ? asesmen.risiko
        : []

  return risks.some((r) => {
    const usulanList = Array.isArray(r?.usulan_keputusan) ? r.usulan_keputusan : []
    const hasMitigasiUsulan = usulanList.some((u: any) => {
      const code = String(u?.keputusan ?? '').toUpperCase()
      return MITIGATION_DECISION_CODES.has(code) || Boolean(u?.kembalikan_ke_staff)
    })
    if (hasMitigasiUsulan) return true

    const keputusanCode = String(r?.keputusan_risiko?.keputusan ?? '').toUpperCase()
    return MITIGATION_DECISION_CODES.has(keputusanCode)
  })
}

/**
 * Menentukan apakah risiko sudah memiliki hasil penilaian matriks yang
 * merekomendasikan perlakuan mitigasi (mis. MODIFIKASI / PERLU_MITIGASI).
 */
export function hasMatrixMitigationRecommendation(
  risikoOrList?: any | any[],
  penilaianList?: any[]
): boolean {
  const checkPenilaianArray = (items: any[]): boolean =>
    items.some((p) => {
      const rec = String(p?.matriks?.rekomendasi_keputusan ?? '').toUpperCase()
      return MITIGATION_DECISION_CODES.has(rec)
    })

  if (Array.isArray(penilaianList) && checkPenilaianArray(penilaianList)) {
    return true
  }

  const risks: any[] = Array.isArray(risikoOrList)
    ? risikoOrList
    : risikoOrList
      ? [risikoOrList]
      : []

  return risks.some((r) => {
    const arr = Array.isArray(r?.penilaian_risiko)
      ? r.penilaian_risiko
      : Array.isArray(r?.penilaianRisiko)
        ? r.penilaianRisiko
        : []
    return checkPenilaianArray(arr)
  })
}

/**
 * Menentukan apakah Staff diperbolehkan membuat Rencana Penanganan:
 * Hanya setelah direview & dikembalikan oleh Kasub ke Staff dengan kebutuhan mitigasi
 * (bukan DRAFT awal sebelum review, bukan DIPENOLAKAN, dan bukan keputusan TERIMA tanpa mitigasi).
 */
export function canStaffCreateMitigationPlan(
  asesmen: any,
  risikoOrList?: any | any[],
  _penilaianList?: any[]
): boolean {
  const status = String(asesmen?.status ?? '').toUpperCase()
  if (!['DRAFT', 'DIKEMBALIKAN'].includes(status)) {
    return false
  }

  const rawReviews: any[] = Array.isArray(asesmen?.review)
    ? asesmen.review
    : Array.isArray(asesmen?.review_asesmen)
      ? asesmen.review_asesmen
      : []

  const sortedReviews = [...rawReviews].sort(
    (a, b) => Number(b?.id ?? 0) - Number(a?.id ?? 0)
  )
  const latestReview = sortedReviews[0] ?? null
  if (String(latestReview?.keputusan ?? '').toUpperCase() === 'DIPENOLAKAN') {
    return false
  }

  const latestKasubReview = sortedReviews.find(
    (rev) => String(rev?.tahap ?? '').toUpperCase() === 'KASUB'
  )
  const kasubReturned =
    status === 'DIKEMBALIKAN' ||
    String(latestKasubReview?.keputusan ?? '').toUpperCase() === 'DIKEMBALIKAN'

  const risks: any[] = Array.isArray(risikoOrList)
    ? risikoOrList
    : risikoOrList
      ? [risikoOrList]
      : Array.isArray(asesmen?.risiko)
        ? asesmen.risiko
        : []

  const riskDecisionState = (r: any): 'MITIGATION' | 'TERIMA' | 'NONE' => {
    const finalDecision = String(r?.keputusan_risiko?.keputusan ?? '').toUpperCase()
    if (finalDecision) {
      return MITIGATION_DECISION_CODES.has(finalDecision) ? 'MITIGATION' : 'TERIMA'
    }

    const usulanList = [...(Array.isArray(r?.usulan_keputusan) ? r.usulan_keputusan : [])].sort(
      (a: any, b: any) => Number(b?.id ?? 0) - Number(a?.id ?? 0)
    )
    const latestUsulan = usulanList[0] ?? null
    if (!latestUsulan) return 'NONE'

    const code = String(latestUsulan?.keputusan ?? '').toUpperCase()
    if (MITIGATION_DECISION_CODES.has(code)) return 'MITIGATION'
    if (code === 'TERIMA' && !latestUsulan?.kembalikan_ke_staff) return 'TERIMA'
    return latestUsulan?.kembalikan_ke_staff ? 'MITIGATION' : 'NONE'
  }

  const states = risks.map(riskDecisionState)
  if (states.some((s) => s === 'MITIGATION')) {
    return kasubReturned || risks.some((r) =>
      (Array.isArray(r?.usulan_keputusan) ? r.usulan_ke_putusan : []).some((u: any) => Boolean(u?.kembalikan_ke_staff))
    )
  }

  // Jika seluruh risiko yang dicek sudah secara eksplisit diputuskan TERIMA (tidak perlu mitigasi), sembunyikan tombol
  if (states.length > 0 && states.every((s) => s === 'TERIMA')) {
    return false
  }

  // Jika Kasub mengembalikan asesmen ke Staff di level asesmen (DIKEMBALIKAN) tanpa keputusan per risiko eksplisit
  return status === 'DIKEMBALIKAN' && String(latestKasubReview?.keputusan ?? '').toUpperCase() === 'DIKEMBALIKAN'
}

/**
 * Menentukan apakah asesmen siap direview & diberi keputusan oleh KASUB:
 * 1. Status asesmen sudah DIAJUKAN (alur standar setelah Staff klik Submit), ATAU
 * 2. Status DRAFT / DIKEMBALIKAN, sudah memiliki rencana penanganan (mitigasi),
 *    seluruh risikonya sudah memiliki penilaian INHEREN & RESIDUAL, dan
 *    penilaian RESIDUAL terbaru lebih baru daripada review KASUB terakhir (jika ada).
 *
 * Selaras dengan AsesmenReviewQueueService.php dan AssessmentWorkflowService.php di backend.
 */
export function isKasubReviewReady(
  asesmen: any,
  options?: {
    risikoList?: any[]
    rencanaList?: any[]
    penilaianList?: any[]
  }
): boolean {
  const status = String(asesmen?.status ?? '').toUpperCase()
  if (status === 'DIAJUKAN') return true
  if (!['DRAFT', 'DIKEMBALIKAN'].includes(status)) return false

  const rencanaCount =
    Array.isArray(options?.rencanaList) && options.rencanaList.length > 0
      ? options.rencanaList.length
      : Number(
          asesmen?.rencana_penanganan_count ??
            (Array.isArray(asesmen?.rencana_penanganan) ? asesmen.rencana_penanganan.length : 0)
        )

  if (rencanaCount <= 0) return false

  const risks: any[] =
    Array.isArray(options?.risikoList) && options.risikoList.length > 0
      ? options.risikoList
      : Array.isArray(asesmen?.risiko)
        ? asesmen.risiko
        : []

  if (risks.length === 0) {
    if (Array.isArray(options?.penilaianList) && options.penilaianList.length > 0) {
      const hasInheren = options.penilaianList.some(
        (p) => String(p?.jenis_penilaian ?? '').toUpperCase() === 'INHEREN'
      )
      const hasResidual = options.penilaianList.some(
        (p) => String(p?.jenis_penilaian ?? '').toUpperCase() === 'RESIDUAL'
      )
      if (!hasInheren || !hasResidual) return false
    } else {
      return false
    }
  } else {
    const allComplete = risks.every((r) => {
      const arr = Array.isArray(r?.penilaian_risiko)
        ? r.penilaian_risiko
        : Array.isArray(r?.penilaianRisiko)
          ? r.penilaianRisiko
          : Array.isArray(options?.penilaianList) && risks.length === 1
            ? options.penilaianList
            : []
      const hasInheren = arr.some(
        (p: any) => String(p?.jenis_penilaian ?? '').toUpperCase() === 'INHEREN'
      )
      const hasResidual = arr.some(
        (p: any) => String(p?.jenis_penilaian ?? '').toUpperCase() === 'RESIDUAL'
      )
      return hasInheren && hasResidual
    })
    if (!allComplete) return false
  }

  const rawReviews: any[] = Array.isArray(asesmen?.review)
    ? asesmen.review
    : Array.isArray(asesmen?.review_asesmen)
      ? asesmen.review_asesmen
      : []
  const kasubReviews = rawReviews.filter(
    (rev) => String(rev?.tahap ?? '').toUpperCase() === 'KASUB'
  )

  if (kasubReviews.length === 0) return true

  const latestKasubReviewTime = Math.max(
    ...kasubReviews.map((rev) =>
      new Date(rev?.waktu ?? rev?.ditelaah_pada ?? rev?.created_at ?? 0).getTime()
    )
  )

  const residualTimestamps: number[] = []
  const collectResidualTimes = (items: any[]) => {
    for (const p of items) {
      if (String(p?.jenis_penilaian ?? '').toUpperCase() === 'RESIDUAL') {
        const ts = new Date(p?.dinilai_pada ?? p?.updated_at ?? p?.created_at ?? 0).getTime()
        if (ts > 0) residualTimestamps.push(ts)
      }
    }
  }
  if (Array.isArray(options?.penilaianList)) {
    collectResidualTimes(options.penilaianList)
  }
  for (const r of risks) {
    const arr = Array.isArray(r?.penilaian_risiko)
      ? r.penilaian_risiko
      : Array.isArray(r?.penilaianRisiko)
        ? r.penilaianRisiko
        : []
    collectResidualTimes(arr)
  }

  if (residualTimestamps.length === 0) return false
  return Math.max(...residualTimestamps) > latestKasubReviewTime
}
