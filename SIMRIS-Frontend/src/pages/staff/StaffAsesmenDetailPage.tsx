import React from 'react'
import { AsesmenDetailPage } from '@/pages/asesmen/AsesmenDetailPage'

export const StaffAsesmenDetailPage: React.FC = () => {
  return (
    <AsesmenDetailPage
      isStaffWorkspace={true}
      backPath="/staff/asesmen"
      backLabel="Kembali ke Daftar Asesmen"
    />
  )
}

export default StaffAsesmenDetailPage
