// -------------------------------------------------------------
// DEFINISI TIPE SIMRIS SESUAI KONTRAK API FRONTEND SIMRIS (FINAL)
// -------------------------------------------------------------

// --- ENUMS ---

export type AsesmenRisikoStatus =
  | 'DRAFT'
  | 'DIAJUKAN'
  | 'DIREVIU'
  | 'DIKEMBALIKAN'
  | 'DISAHKAN'

export type ReviewAsesmenTahap = 'KASUB' | 'KABID' | 'KASATKER'

export type ReviewAsesmenKeputusan =
  | 'DISETUJUI'
  | 'DIKEMBALIKAN'
  | 'DIPENOLAKAN'

export type JenisPenilaianRisiko = 'INHEREN' | 'RESIDUAL'

export type UsulanKeputusan = 'TERIMA' | 'MODIFIKASI'

export type KeputusanRisiko = 'TERIMA' | 'MODIFIKASI'

export type KategoriPenanganan = 'HINDARI' | 'MITIGASI' | 'ALIH_BAGI' | 'TERIMA'

export type RencanaPenangananStatus = 'SEDANG_DILAKSANAKAN' | 'SELESAI'

export type ProgresPenangananStatus = 'SEDANG_DILAKSANAKAN' | 'SELESAI'

export type PeriodePenilaianStatus = 'DRAFT' | 'AKTIF' | 'SELESAI' | 'DITUTUP'

export type SumberAncamanKode = string

export type PengajuanAkunStatus = 'MENUNGGU' | 'DISETUJUI' | 'DITOLAK'

export type PengajuanPemindahanStatus =
  | 'MENUNGGU'
  | 'DISETUJUI'
  | 'DITOLAK'
  | 'DIBATALKAN'

export type UnitOrganisasiJenis =
  | 'SATKER'
  | 'BIDANG'
  | 'BAGIAN'
  | 'SUBBIDANG'
  | 'SUBBAGIAN'

export type PegawaiJenisKepegawaian = 'PNS' | 'PPPK' | 'NON_PNS' | 'TNI'

export type RoleKode =
  | 'SUPER_ADMIN'
  | 'ADMIN_SATKER'
  | 'KASATKER'
  | 'KABID'
  | 'KASUB'
  | 'STAFF'

export type AsetKondisi = 'BAIK' | 'RUSAK_RINGAN' | 'RUSAK_BERAT'

export type AsetStatus = 'AKTIF' | 'NONAKTIF' | 'DIHAPUS'

export type DokumenStatusPemeriksaan =
  | 'MENUNGGU_PEMERIKSAAN'
  | 'DITERIMA'
  | 'DITOLAK'

export type SopVersiStatus = 'DRAFT' | 'AKTIF' | 'DIARSIPKAN'

// --- RESPONSE WRAPPERS ---

export interface ApiResponse<T = unknown> {
  message: string
  data: T
}

export interface ApiPaginationMeta {
  current_page: number
  from: number | null
  last_page: number
  per_page: number
  to: number | null
  total: number
}

export interface ApiPaginationLinks {
  first: string | null
  last: string | null
  prev: string | null
  next: string | null
}

export interface PaginatedResponse<T> {
  data: T[]
  links: ApiPaginationLinks
  meta: ApiPaginationMeta
}

export interface ApiErrorResponse {
  message: string
  code?: string
  status_pengajuan?: PengajuanAkunStatus
  errors?: Record<string, string[]>
  rencana_aktif?: Array<{
    id: number
    kode: string
    asesmen_id: number
  }>
}

// --- USER & AUTH ---

export interface User {
  id: number
  username: string
  email: string
  aktif: boolean
  foto_profil_url?: string | null
  created_at?: string
  updated_at?: string
}

export type AuthUser = User

export interface PegawaiPenempatanRingkas {
  id: number
  unit_id: number
  unit?: {
    kode: string
    nama: string
    jenis: UnitOrganisasiJenis
  } | null
  mulai: string | null
  selesai: string | null
}

export interface Pegawai {
  id: number
  nip: string
  nama: string
  email_kontak?: string | null
  jenis_kepegawaian: PegawaiJenisKepegawaian
  aktif: boolean
  unit_organisasi_id?: number
  penempatan?: PegawaiPenempatanRingkas | null
  jabatan?: string
}

export interface RoleScope {
  role_id: number
  kode: RoleKode
  nama: string
  unit_id: number | null
  unit_nama: string | null
}

export interface AuthSessionData {
  token: string
  user: User
  pegawai: Pegawai | null
  active_role: RoleKode
  role_scope: RoleScope
  accessible_unit_ids: number[]
}

export interface CheckNipResponseData {
  pegawai_id: number
  nip: string
  nama: string
  jenis_kepegawaian: PegawaiJenisKepegawaian
  unit_id: number
  unit_nama: string
  unit_jenis: UnitOrganisasiJenis
}

export interface PrepareEmailVerificationResponseData {
  already_verified: boolean
}

export interface RegisterAccountResponseData {
  user_id: number
  email?: string
  nip: string
  nama: string
  status_pengajuan: PengajuanAkunStatus
}

// --- DASHBOARD & HEATMAP ---

export interface KlasifikasiAsetSummary {
  id: number
  kode: string
  nama: string
  jumlah: number
}

export interface RingkasanAset {
  total_aktif: number
  per_klasifikasi: KlasifikasiAsetSummary[]
}

export interface RingkasanAsesmen {
  DRAFT: number
  DIAJUKAN: number
  DIREVIU: number
  DIKEMBALIKAN: number
  DISAHKAN: number
  total: number
}

export interface RingkasanRisikoLevel {
  LOW?: number
  MIDDLE?: number
  HIGH?: number
  H?: number
  M?: number
  L?: number
  [key: string]: number | undefined
}

export interface RingkasanRisiko {
  total: number
  inheren: RingkasanRisikoLevel
  residual: RingkasanRisikoLevel
}

export interface RingkasanMitigasi {
  total: number
  sedang_dilaksanakan: number
  selesai: number
  overdue: number
  persentase_selesai: number
}

export interface AntreanTindakan {
  pengajuan_akun_menunggu: number
  pengajuan_pemindahan_menunggu: number
  asesmen_menunggu_review: number
}

export interface DashboardSummaryData {
  ringkasan_aset: RingkasanAset
  ringkasan_asesmen: RingkasanAsesmen
  ringkasan_risiko: RingkasanRisiko
  ringkasan_mitigasi: RingkasanMitigasi
  antrean_tindakan: AntreanTindakan
}

export interface HeatmapKemungkinan {
  id: number
  nilai: number
  nama: string
}

export interface HeatmapDampak {
  id: number
  nilai: number
  nama: string
}

export interface HeatmapTingkatRisiko {
  id: number
  kode: 'H' | 'M' | 'L' | string
  nama: string
  warna: string
}

export interface HeatmapMatriksCell {
  matriks_id?: number
  kemungkinan: HeatmapKemungkinan
  dampak: HeatmapDampak
  skor: number
  tingkat_risiko: HeatmapTingkatRisiko
  rekomendasi_keputusan: UsulanKeputusan | string
  jumlah_risiko: number
}

export interface HeatmapData {
  metode_versi?: string
  versi_metode?: {
    id: number
    kode_versi: string
    nama: string
  }
  jenis_penilaian: JenisPenilaianRisiko
  grid?: HeatmapMatriksCell[]
  matriks?: HeatmapMatriksCell[]
}

// --- MASTER & TRANSAKSI ---

export interface UnitOrganisasi {
  id: number
  parent_id: number | null
  kode: string
  nama: string
  jenis: UnitOrganisasiJenis
  level: number
  urutan?: number
  aktif?: boolean
  children?: UnitOrganisasi[]
}

export interface PeriodePenilaian {
  id: number
  unit_id?: number
  unit_organisasi_id?: number
  dibuat_oleh?: number
  nama?: string
  nama_periode?: string
  deskripsi?: string | null
  tahun?: number
  tanggal_mulai: string
  tanggal_selesai: string
  status: PeriodePenilaianStatus
  unit?: UnitOrganisasi
  unit_organisasi?: UnitOrganisasi
  pembuat?: { id: number; username?: string; nama?: string }
}

export interface AsesmenRisiko {
  id: number
  seri_asesmen_id: number
  versi_sebelumnya_id?: number | null
  periode_id: number
  periode_penilaian_id?: number
  unit_id: number
  unit_organisasi_id?: number
  versi_metode_id: number
  nomor_versi: number
  versi?: number
  tujuan: string
  ruang_lingkup: string
  status: AsesmenRisikoStatus
  dibuat_oleh?: number
  dibuat_pada?: string
  created_at?: string
  updated_at?: string
  risiko_count?: number
  rencana_penanganan_count?: number
  seri?: { id: number; nama: string; kode?: string }
  periode?: PeriodePenilaian
  periode_penilaian?: PeriodePenilaian
  unit?: UnitOrganisasi
  unit_organisasi?: UnitOrganisasi
  versi_metode?: { id: number; kode_versi: string; nama: string }
  pembuat?: { id: number; username?: string; nama?: string }
  versi_sebelumnya?: AsesmenRisiko
  review?: Array<{
    id: number
    tahap: string
    keputusan: string
    catatan: string
    ditelaah_pada?: string
    created_at?: string
    reviewer?: { id: number; username?: string; nama?: string }
  }>
}

// Catatan penting: Primary key aset pada sistem SIMRIS adalah `idx`
export interface Aset {
  idx: number
  id?: number
  unit_organisasi_id: number
  kode_aset: string
  nama_aset: string
  sumber_aset_id: number
  kategori_aset_id: number
  klasifikasi_informasi_id: number
  kondisi: AsetKondisi
  status: AsetStatus
  keterangan?: string
  bukti_kondisi_url?: string | null
  bukti_kondisi_nama?: string | null
  bukti_kondisi_mime?: string | null
  bukti_kondisi_tipe?: 'image' | 'video' | null
}

export interface SumberAset {
  id: number
  kode: string
  nama: string
  deskripsi?: string | null
}

export interface AsesmenRisikoItem {
  id: number
  seri_asesmen_id: number
  periode_penilaian_id: number
  unit_organisasi_id: number
  versi: number
  status: AsesmenRisikoStatus
  catatan?: string
  created_at: string
  updated_at: string
  unit_organisasi?: UnitOrganisasi
  periode_penilaian?: PeriodePenilaian
}

export interface StandarKontrol {
  id: number
  kode: string
  nama: string
  versi?: string | null
  referensi?: string | null
  has_dokumen?: boolean
  dokumen_nama?: string | null
  dokumen_mime?: string | null
  dokumen_ukuran?: number | null
}

export interface SumberAncaman {
  id: number
  kode: string
  nama: string
  deskripsi?: string | null
}

export interface Ancaman {
  id: number
  jenis_ancaman_id?: number
  kode: string
  nama: string
  deskripsi?: string | null
  sumber_ancaman?: Array<{ id: number; kode: string; nama: string }>
}

export interface Risiko {
  id: number
  asesmen_id: number
  ancaman_id: number
  sumber_ancaman_id?: number | null
  kerentanan_id?: number
  pemilik_risiko_id?: number
  kode: string
  skenario: string
  uraian_kerentanan?: string
  uraian_dampak?: string
  arah_dampak?: boolean
  ancaman?: Ancaman
  sumber_ancaman?: { id: number; kode: string; nama: string } | null
  sumber_ancaman_list?: Array<{ id: number; kode: string; nama: string }>
  kerentanan?: { id: number; kode: string; nama: string }
}
