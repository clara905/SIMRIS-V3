import React from 'react'
import { Badge } from '@/components/ui/badge'
import type {
  PengajuanAkunStatus,
  PengajuanPemindahanStatus,
  UnitOrganisasiJenis,
  PegawaiJenisKepegawaian,
} from '@/types/simris'

interface StatusBadgeProps {
  status?: string | null
  type?: 'status' | 'unit' | 'kepegawaian' | 'role'
  className?: string
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  status,
  type = 'status',
  className = '',
}) => {
  if (!status) return null

  const s = status.toUpperCase()

  // 0. Kategori Penanganan Risiko (Pastel Pills)
  if (s === 'MITIGASI') {
    return <span className={`inline-flex items-center rounded-full px-3 py-0.5 text-xs font-semibold bg-[#FDF2F3] text-[#7A0C12] border border-[#7A0C12]/20 ${className}`}>Mitigasi</span>
  }
  if (s === 'ALIH_BAGI' || s === 'BAGI' || s === 'ALIH') {
    return <span className={`inline-flex items-center rounded-full px-3 py-0.5 text-xs font-semibold bg-[#FDF8E8] text-[#9A7411] border border-[#C59B27]/30 ${className}`}>Alih / Bagi</span>
  }
  if (s === 'HINDARI') {
    return <span className={`inline-flex items-center rounded-full px-3 py-0.5 text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200 ${className}`}>Hindari</span>
  }
  if (s === 'TERIMA') {
    return <span className={`inline-flex items-center rounded-full px-3 py-0.5 text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 ${className}`}>Terima</span>
  }
  if (s === 'MODIFIKASI') {
    return <span className={`inline-flex items-center rounded-full px-3 py-0.5 text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200 ${className}`}>Modifikasi</span>
  }
  if (s === 'ACCEPT' || s === 'ACCEPTED') {
    return <span className={`inline-flex items-center rounded-full px-3 py-0.5 text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 ${className}`}>ACCEPTED</span>
  }
  if (s === 'REJECT' || s === 'REJECTED') {
    return <span className={`inline-flex items-center rounded-full px-3 py-0.5 text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200 ${className}`}>REJECTED</span>
  }

  // 1. Jenis Unit Organisasi
  if (type === 'unit') {
    switch (s as UnitOrganisasiJenis) {
      case 'SATKER':
        return <Badge variant="default" className={`bg-[#88131B] text-white font-semibold text-[10px] ${className}`}>SATKER</Badge>
      case 'BIDANG':
      case 'BAGIAN':
        return <Badge variant="accent" className={`bg-[#FCF8E8] text-[#855B09] border-[#E5C96B] font-semibold text-[10px] ${className}`}>{s}</Badge>
      case 'SUBBIDANG':
      case 'SUBBAGIAN':
        return <Badge variant="secondary" className={`bg-slate-100 text-slate-600 font-medium text-[10px] ${className}`}>{s}</Badge>
      default:
        return <Badge variant="outline" className={`text-[10px] ${className}`}>{s}</Badge>
    }
  }

  // 2. Jenis Kepegawaian
  if (type === 'kepegawaian') {
    switch (s as PegawaiJenisKepegawaian) {
      case 'PNS':
        return <Badge variant="accent" className={`text-[10px] font-semibold ${className}`}>PNS</Badge>
      case 'TNI':
        return <Badge variant="default" className={`bg-[#88131B] text-white text-[10px] font-semibold ${className}`}>TNI</Badge>
      case 'PPPK':
        return <Badge variant="info" className={`text-[10px] font-medium ${className}`}>PPPK</Badge>
      case 'NON_PNS':
      default:
        return <Badge variant="secondary" className={`text-[10px] ${className}`}>NON-PNS</Badge>
    }
  }

  // 3. Status Umum / Pengajuan
  switch (s as PengajuanAkunStatus | PengajuanPemindahanStatus | 'AKTIF' | 'NONAKTIF' | 'DIBATALKAN') {
    case 'AKTIF':
    case 'DISETUJUI':
      return <Badge variant="success" className={`text-[10px] font-semibold ${className}`}>{s}</Badge>
    case 'MENUNGGU':
      return <Badge variant="warning" className={`text-[10px] font-semibold ${className}`}>MENUNGGU</Badge>
    case 'DITOLAK':
      return <Badge variant="destructive" className={`text-[10px] font-semibold ${className}`}>DITOLAK</Badge>
    case 'DIBATALKAN':
    case 'NONAKTIF':
      return <Badge variant="secondary" className={`text-[10px] text-slate-500 font-medium ${className}`}>{s}</Badge>
    default:
      return <Badge variant="outline" className={`text-[10px] ${className}`}>{s}</Badge>
  }
}
