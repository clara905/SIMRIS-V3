import React from 'react'
import { AsesmenDetailPage } from '@/pages/asesmen/AsesmenDetailPage'

/**
 * Workspace Penelaahan Berjenjang Pimpinan (KABID & KASATKER).
 * Menyediakan tampilan baca & keputusan review berjenjang dengan navigasi kembali ke Antrean Review.
 */
export const ReviewAsesmenDetailPage: React.FC = () => {
  return (
    <AsesmenDetailPage
      isStaffWorkspace={false}
      backPath="/asesmen/antrean-review"
      backLabel="Kembali ke Antrean Review"
    />
  )
}

export default ReviewAsesmenDetailPage
