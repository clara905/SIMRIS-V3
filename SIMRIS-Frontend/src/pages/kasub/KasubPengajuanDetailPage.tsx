import React from 'react'
import { AsesmenDetailPage } from '@/pages/asesmen/AsesmenDetailPage'

/**
 * Workspace Pengajuan Risiko Mandiri Kepala Subbidang (KASUB).
 * Menggunakan kontainer asesmen lengkap (Identifikasi, SOA, Bukti Kondisi, Mitigasi, Riwayat Review, & Revisi)
 * dengan navigasi kembali ke daftar Pengajuan Risiko Saya.
 */
export const KasubPengajuanDetailPage: React.FC = () => {
  return (
    <AsesmenDetailPage
      isStaffWorkspace={false}
      backPath="/kasub/pengajuan-risiko"
      backLabel="Kembali ke Pengajuan Risiko Saya"
    />
  )
}

export default KasubPengajuanDetailPage
