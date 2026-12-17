import type { RoleKode } from '@/types/simris'

/**
 * Matriks Hak Akses & Tata Kelola User/Pegawai (Opsi 1 Terkunci)
 * Sesuai Dokumen Kontrak API Bagian 1.2
 */
export const ROLE_PERMISSIONS: Record<RoleKode, {
  label: string
  canReviewAsesmen: boolean
  reviewTahap?: 'KASUB' | 'KABID' | 'KASATKER'
  canManagePeriode: boolean
  canManageMasterGlobal: boolean
  canManageMasterAset: boolean
  canManageUnitOperasional: boolean
  canManagePegawai: boolean
  canManageAkun: boolean
  canAccessAuditLog: boolean
}> = {
  SUPER_ADMIN: {
    label: 'Super Admin',
    canReviewAsesmen: false,
    canManagePeriode: false,
    canManageMasterGlobal: true,
    canManageMasterAset: false,
    canManageUnitOperasional: false,
    canManagePegawai: true, // HANYA Bootstrap Satker Baru
    canManageAkun: true, // HANYA Lifecycle Akun ADMIN_SATKER
    canAccessAuditLog: true,
  },
  ADMIN_SATKER: {
    label: 'Admin Satker',
    canReviewAsesmen: false,
    canManagePeriode: false,
    canManageMasterGlobal: false,
    canManageMasterAset: false,
    canManageUnitOperasional: false,
    canManagePegawai: true, // Pengelola Tunggal Internal Satker
    canManageAkun: true, // Pengelola Tunggal Operasional Satker
    canAccessAuditLog: true, // Read-only Log Audit lintas Satker untuk Admin Pusdatin/Satker
  },
  KASATKER: {
    label: 'Kepala Satker',
    canReviewAsesmen: true,
    reviewTahap: 'KASATKER',
    canManagePeriode: true,
    canManageMasterGlobal: false,
    canManageMasterAset: false,
    canManageUnitOperasional: false,
    canManagePegawai: false,
    canManageAkun: false,
    canAccessAuditLog: false,
  },
  KABID: {
    label: 'Kepala Bidang',
    canReviewAsesmen: true,
    reviewTahap: 'KABID',
    canManagePeriode: false,
    canManageMasterGlobal: false,
    canManageMasterAset: false,
    canManageUnitOperasional: false, // Read-only kontrol-keamanan, sop, dokumen (Opsi 1 Terkunci)
    canManagePegawai: false,
    canManageAkun: false,
    canAccessAuditLog: false,
  },
  KASUB: {
    label: 'Kepala Subbidang',
    canReviewAsesmen: true,
    reviewTahap: 'KASUB',
    canManagePeriode: false,
    canManageMasterGlobal: false,
    canManageMasterAset: true, // sumber-aset, kategori-aset, klasifikasi-informasi
    canManageUnitOperasional: true, // kontrol-keamanan, sop, & dokumen unit (Opsi 1 Terkunci)
    canManagePegawai: false,
    canManageAkun: false,
    canAccessAuditLog: false,
  },
  STAFF: {
    label: 'Staff Operasional',
    canReviewAsesmen: false,
    canManagePeriode: false,
    canManageMasterGlobal: false,
    canManageMasterAset: false,
    canManageUnitOperasional: false,
    canManagePegawai: false,
    canManageAkun: false,
    canAccessAuditLog: false,
  },
}

export function isStaffRole(role?: RoleKode | null): boolean {
  return role === 'STAFF'
}

export function isReviewerRole(role?: RoleKode | null): boolean {
  return role === 'KASUB' || role === 'KABID' || role === 'KASATKER'
}

export function canManageUnitOrganisasi(role?: RoleKode | null): boolean {
  return role === 'SUPER_ADMIN'
}

export function canManageSatker(role?: RoleKode | null): boolean {
  return role === 'SUPER_ADMIN'
}

export function canManageKontrolSop(role?: RoleKode | null): boolean {
  return role === 'KASUB'
}

export function canManageDokumen(role?: RoleKode | null): boolean {
  return role === 'KASUB'
}

