import React, { Suspense, lazy } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import { ProtectedRoute } from '@/routes/ProtectedRoute'
import { ExecutiveLayout } from '@/layouts/ExecutiveLayout'
import { StaffLayout } from '@/layouts/StaffLayout'
import { useAuth } from '@/context/AuthContext'
import { ShieldAlert } from 'lucide-react'

// --- LAZY LOADED PAGES (Code Splitting) ---
const LoginPage = lazy(() => import('@/pages/auth/LoginPage').then(m => ({ default: m.LoginPage })))
const MenungguPersetujuanPage = lazy(() => import('@/pages/auth/MenungguPersetujuanPage').then(m => ({ default: m.MenungguPersetujuanPage })))
const ProfilPage = lazy(() => import('@/pages/auth/ProfilPage').then(m => ({ default: m.ProfilPage })))
const ExecutiveDashboardPage = lazy(() => import('@/pages/dashboard/ExecutiveDashboardPage').then(m => ({ default: m.ExecutiveDashboardPage })))
const StaffBerandaPage = lazy(() => import('@/pages/staff/StaffBerandaPage').then(m => ({ default: m.StaffBerandaPage })))
const UnitOrganisasiPage = lazy(() => import('@/pages/organisasi/UnitOrganisasiPage').then(m => ({ default: m.UnitOrganisasiPage })))
const PegawaiPage = lazy(() => import('@/pages/pegawai/PegawaiPage').then(m => ({ default: m.PegawaiPage })))
const AdministrasiPenggunaPage = lazy(() => import('@/pages/administrasi/AdministrasiPenggunaPage').then(m => ({ default: m.AdministrasiPenggunaPage })))
const MutasiPage = lazy(() => import('@/pages/mutasi/MutasiPage').then(m => ({ default: m.MutasiPage })))
const StaffMutasiPage = lazy(() => import('@/pages/staff/StaffMutasiPage').then(m => ({ default: m.StaffMutasiPage })))
const LogAuditPage = lazy(() => import('@/pages/audit/LogAuditPage').then(m => ({ default: m.LogAuditPage })))
const AsetPage = lazy(() => import('@/pages/aset/AsetPage').then(m => ({ default: m.AsetPage })))
const MasterAsetPage = lazy(() => import('@/pages/aset/MasterAsetPage').then(m => ({ default: m.MasterAsetPage })))
const DokumenPage = lazy(() => import('@/pages/dokumen/DokumenPage').then(m => ({ default: m.DokumenPage })))
const KontrolSopPage = lazy(() => import('@/pages/kontrol/KontrolSopPage').then(m => ({ default: m.KontrolSopPage })))
const MetodeRisikoPage = lazy(() => import('@/pages/metode/MetodeRisikoPage').then(m => ({ default: m.MetodeRisikoPage })))
const StaffReferensiPage = lazy(() => import('@/pages/staff/StaffReferensiPage').then(m => ({ default: m.StaffReferensiPage })))
const PeriodePenilaianPage = lazy(() => import('@/pages/periode/PeriodePenilaianPage').then(m => ({ default: m.PeriodePenilaianPage })))
const AsesmenListPage = lazy(() => import('@/pages/asesmen/AsesmenListPage').then(m => ({ default: m.AsesmenListPage })))
const AsesmenDetailPage = lazy(() => import('@/pages/asesmen/AsesmenDetailPage').then(m => ({ default: m.AsesmenDetailPage })))
const RisikoDetailPage = lazy(() => import('@/pages/asesmen/RisikoDetailPage').then(m => ({ default: m.RisikoDetailPage })))
const RisikoPenilaianPage = lazy(() => import('@/pages/asesmen/RisikoPenilaianPage').then(m => ({ default: m.RisikoPenilaianPage })))
const RisikoKeputusanPage = lazy(() => import('@/pages/asesmen/RisikoKeputusanPage').then(m => ({ default: m.RisikoKeputusanPage })))
const KasubPengajuanListPage = lazy(() => import('@/pages/kasub/KasubPengajuanListPage').then(m => ({ default: m.KasubPengajuanListPage })))
const KasubPengajuanDetailPage = lazy(() => import('@/pages/kasub/KasubPengajuanDetailPage').then(m => ({ default: m.KasubPengajuanDetailPage })))
const ReviewAntreanPage = lazy(() => import('@/pages/review/ReviewAntreanPage').then(m => ({ default: m.ReviewAntreanPage })))
const ReviewAsesmenDetailPage = lazy(() => import('@/pages/review/ReviewAsesmenDetailPage').then(m => ({ default: m.ReviewAsesmenDetailPage })))
const StaffAsesmenListPage = lazy(() => import('@/pages/staff/StaffAsesmenListPage').then(m => ({ default: m.StaffAsesmenListPage })))
const StaffAsesmenDetailPage = lazy(() => import('@/pages/staff/StaffAsesmenDetailPage').then(m => ({ default: m.StaffAsesmenDetailPage })))
const MitigasiPusatPage = lazy(() => import('@/pages/mitigasi/MitigasiPusatPage').then(m => ({ default: m.MitigasiPusatPage })))
const NotFoundPage = lazy(() => import('@/pages/common/NotFoundPage').then(m => ({ default: m.NotFoundPage })))

// --- FALLBACK LOADING SPINNER / SKELETON (Merah–Emas) ---
const PageLoadingFallback: React.FC = () => (
  <div className="min-h-[50vh] flex flex-col items-center justify-center space-y-3 p-8">
    <div className="relative flex items-center justify-center">
      <div className="w-12 h-12 rounded-full border-2 border-slate-200 border-t-[#88131B] animate-spin" />
      <span className="absolute w-3 h-3 rounded-full bg-[#C59B27] animate-ping" />
    </div>
    <div className="text-center space-y-1">
      <p className="text-xs font-bold uppercase tracking-wider text-[#88131B]">Memuat Modul SIMRIS...</p>
      <p className="text-[11px] text-slate-400">Pusdatin Kementerian Pertahanan RI</p>
    </div>
  </div>
)

export const AppRoutes: React.FC = () => {
  const { session, isAuthenticated } = useAuth()

  // Default redirect root `/`
  const defaultHome =
    isAuthenticated && session
      ? session.active_role === 'STAFF'
        ? '/staff/beranda'
        : '/dashboard'
      : '/login'

  const role = session?.active_role

  return (
    <Suspense fallback={<PageLoadingFallback />}>
      <Routes>
        {/* Root redirect */}
        <Route path="/" element={<Navigate to={defaultHome} replace />} />

        {/* Auth Public Routes */}
        <Route path="/login" element={<LoginPage defaultTab="login" />} />
        <Route path="/register" element={<LoginPage defaultTab="register" />} />
        <Route path="/menunggu-persetujuan" element={<MenungguPersetujuanPage />} />

        {/* ------------------------------------------------------------- */}
        {/* EXECUTIVE / ADMIN ROUTES (ExecutiveLayout)                    */}
        {/* ------------------------------------------------------------- */}
        <Route
          element={
            <ProtectedRoute requiredStaffLayout={false}>
              <ExecutiveLayout />
            </ProtectedRoute>
          }
        >
          <Route path="/dashboard" element={<ExecutiveDashboardPage />} />

          {/* Antrean Review Khusus Pimpinan (Kasub/Kabid/Kasatker) */}
          <Route
            path="/asesmen/antrean-review"
            element={
              role === 'KASUB' || role === 'KABID' || role === 'KASATKER' ? (
                <ReviewAntreanPage />
              ) : (
                <Navigate to="/dashboard" replace />
              )
            }
          />
          <Route
            path="/antrean-review"
            element={
              role === 'KASUB' || role === 'KABID' || role === 'KASATKER' ? (
                <ReviewAntreanPage />
              ) : (
                <Navigate to="/dashboard" replace />
              )
            }
          />
          <Route
            path="/review/asesmen/:id"
            element={
              role === 'KASUB' || role === 'KABID' || role === 'KASATKER' ? (
                <ReviewAsesmenDetailPage />
              ) : (
                <Navigate to="/dashboard" replace />
              )
            }
          />
          <Route
            path="/review/asesmen/:id/risiko/:risikoId"
            element={
              role === 'KASUB' || role === 'KABID' || role === 'KASATKER' ? (
                <RisikoDetailPage isStaffWorkspace={false} />
              ) : (
                <Navigate to="/dashboard" replace />
              )
            }
          />
          <Route
            path="/review/asesmen/:id/risiko/:risikoId/keputusan"
            element={
              role === 'KASUB' || role === 'KABID' || role === 'KASATKER' ? (
                <RisikoKeputusanPage isStaffWorkspace={false} />
              ) : (
                <Navigate to="/dashboard" replace />
              )
            }
          />

          {/* Manajemen Risiko */}
          <Route path="/periode-penilaian" element={<PeriodePenilaianPage />} />
          <Route path="/asesmen" element={<AsesmenListPage isStaffWorkspace={false} />} />
          <Route path="/asesmen-risiko" element={<AsesmenListPage isStaffWorkspace={false} />} />
          <Route path="/asesmen/:id" element={<AsesmenDetailPage isStaffWorkspace={false} />} />
          <Route path="/asesmen/:id/risiko/:risikoId" element={<RisikoDetailPage isStaffWorkspace={false} />} />
          <Route path="/asesmen/:id/risiko/:risikoId/penilaian" element={<RisikoPenilaianPage isStaffWorkspace={false} />} />
          <Route path="/asesmen/:id/risiko/:risikoId/keputusan" element={<RisikoKeputusanPage isStaffWorkspace={false} />} />
          <Route
            path="/kasub/pengajuan-risiko"
            element={
              role === 'KASUB' ? (
                <KasubPengajuanListPage />
              ) : (
                <Navigate to="/dashboard" replace />
              )
            }
          />
          <Route
            path="/kasub/pengajuan-risiko/:id"
            element={
              role === 'KASUB' ? (
                <KasubPengajuanDetailPage />
              ) : (
                <Navigate to="/dashboard" replace />
              )
            }
          />
          <Route
            path="/kasub/pengajuan-risiko/:id/risiko/:risikoId/penilaian"
            element={
              role === 'KASUB' ? (
                <RisikoPenilaianPage isStaffWorkspace={false} />
              ) : (
                <Navigate to="/dashboard" replace />
              )
            }
          />
          <Route path="/rencana-penanganan" element={<MitigasiPusatPage isStaffWorkspace={false} />} />
          <Route path="/penanganan/:id" element={<Navigate to="/rencana-penanganan" replace />} />

          {/* Metode & Master Risiko (SUPER_ADMIN) */}
          <Route
            path="/metode-risiko"
            element={
              role === 'SUPER_ADMIN' ? (
                <MetodeRisikoPage />
              ) : (
                <Navigate to="/dashboard" replace />
              )
            }
          />

          {/* Aset & Operasional */}
          <Route
            path="/aset"
            element={
              role === 'ADMIN_SATKER' ? (
                <Navigate to="/dashboard" replace />
              ) : (
                <AsetPage />
              )
            }
          />
          <Route
            path="/dokumen"
            element={
              role === 'ADMIN_SATKER' ? (
                <Navigate to="/dashboard" replace />
              ) : (
                <DokumenPage />
              )
            }
          />
          <Route
            path="/kontrol-keamanan"
            element={
              role === 'ADMIN_SATKER' ? (
                <Navigate to="/dashboard" replace />
              ) : (
                <KontrolSopPage />
              )
            }
          />
          <Route
            path="/kontrol-sop"
            element={
              role === 'ADMIN_SATKER' ? (
                <Navigate to="/dashboard" replace />
              ) : (
                <KontrolSopPage />
              )
            }
          />
          <Route
            path="/master-aset"
            element={
              role === 'ADMIN_SATKER' ? (
                <Navigate to="/dashboard" replace />
              ) : (
                <MasterAsetPage />
              )
            }
          />
          <Route
            path="/master/aset"
            element={
              role === 'ADMIN_SATKER' ? (
                <Navigate to="/dashboard" replace />
              ) : (
                <MasterAsetPage />
              )
            }
          />

          {/* Tata Kelola & Administrasi Organisasi */}
          <Route path="/unit-organisasi" element={<UnitOrganisasiPage />} />
          <Route
            path="/pegawai"
            element={
              role === 'SUPER_ADMIN' || role === 'ADMIN_SATKER' ? (
                <PegawaiPage />
              ) : (
                <Navigate to="/dashboard" replace />
              )
            }
          />
          <Route
            path="/administrasi/pegawai"
            element={
              role === 'SUPER_ADMIN' || role === 'ADMIN_SATKER' ? (
                <PegawaiPage />
              ) : (
                <Navigate to="/dashboard" replace />
              )
            }
          />
          <Route
            path="/mutasi"
            element={
              role !== 'SUPER_ADMIN' ? (
                <MutasiPage />
              ) : (
                <Navigate to="/dashboard" replace />
              )
            }
          />
          <Route
            path="/pengajuan-pemindahan"
            element={
              role !== 'SUPER_ADMIN' ? (
                <MutasiPage />
              ) : (
                <Navigate to="/dashboard" replace />
              )
            }
          />
          <Route
            path="/administrasi/pengguna"
            element={
              role === 'SUPER_ADMIN' || role === 'ADMIN_SATKER' ? (
                <AdministrasiPenggunaPage />
              ) : (
                <Navigate to="/dashboard" replace />
              )
            }
          />

          {/* Log Audit Immutable (Khusus SUPER_ADMIN) */}
          <Route
            path="/log-audit"
            element={
              role === 'SUPER_ADMIN' ? (
                <LogAuditPage />
              ) : (
                <Navigate to="/dashboard" replace />
              )
            }
          />

          {/* Profil Pengguna */}
          <Route path="/profil" element={<ProfilPage />} />
        </Route>

        {/* ------------------------------------------------------------- */}
        {/* STAFF WORKSPACE ROUTES (StaffLayout)                          */}
        {/* ------------------------------------------------------------- */}
        <Route
          element={
            <ProtectedRoute requiredStaffLayout={true}>
              <StaffLayout />
            </ProtectedRoute>
          }
        >
          <Route path="/staff/beranda" element={<StaffBerandaPage />} />
          <Route path="/staff/asesmen" element={<StaffAsesmenListPage />} />
          <Route path="/staff/asesmen/:id" element={<StaffAsesmenDetailPage />} />
          <Route path="/staff/asesmen/:id/risiko/:risikoId" element={<RisikoDetailPage isStaffWorkspace={true} />} />
          <Route path="/staff/asesmen/:id/risiko/:risikoId/penilaian" element={<RisikoPenilaianPage isStaffWorkspace={true} />} />
          <Route path="/staff/asesmen/:id/risiko/:risikoId/keputusan" element={<Navigate to="/staff/asesmen" replace />} />
          <Route path="/staff/mitigasi" element={<MitigasiPusatPage isStaffWorkspace={true} />} />
          <Route path="/staff/referensi" element={<StaffReferensiPage />} />
          <Route path="/staff/mutasi" element={<StaffMutasiPage />} />
          <Route path="/staff/profil" element={<ProfilPage />} />
        </Route>

        {/* Fallback 404 Not Found Page */}
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  )
}

export default AppRoutes
