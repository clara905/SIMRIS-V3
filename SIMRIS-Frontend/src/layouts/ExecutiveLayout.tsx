import React, { useState } from 'react'
import { Outlet, NavLink, Link, useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '@/context/AuthContext'
import { ROLE_PERMISSIONS, isReviewerRole } from '@/lib/permissions'
import { BrandLogo } from '@/components/brand/BrandLogo'
import { NotificationBell } from '@/components/shared/NotificationBell'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import {
  LayoutDashboard,
  Inbox,
  Calendar,
  ShieldAlert,
  ClipboardList,
  Database,
  FileText,
  FileCheck2,
  Layers,
  Building2,
  Users,
  UserCheck,
  History,
  LogOut,
  Menu,
  Building,
  SlidersHorizontal,
  ChevronRight,
  Shield,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react'

export const ExecutiveLayout: React.FC = () => {
  const { session, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false)
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('simris_sidebar_collapsed') === 'true'
    } catch {
      return false
    }
  })

  const toggleSidebarCollapsed = () => {
    setIsSidebarCollapsed((prev) => {
      const next = !prev
      try {
        localStorage.setItem('simris_sidebar_collapsed', String(next))
      } catch {
        // ignore storage errors
      }
      return next
    })
  }

  const role = session?.active_role || 'SUPER_ADMIN'
  const permissions = ROLE_PERMISSIONS[role]
  const isReviewer = isReviewerRole(role)
  const canAccessAset = true
  const canAccessDokumen = role !== 'ADMIN_SATKER'

  // Active Pill Signature Look: Kapsul penuh rounded-full bg-[#7A0C12] text-white shadow-sm
  const getNavItemClass = (collapsed: boolean) => ({ isActive }: { isActive: boolean }) =>
    `group flex items-center ${
      collapsed ? 'justify-center px-0 w-11 h-11 mx-auto' : 'gap-3 px-4 py-2.5'
    } rounded-full text-xs font-medium transition-all ${
      isActive
        ? 'bg-[#7A0C12] text-white shadow-sm font-semibold'
        : 'text-slate-600 hover:text-slate-950 hover:bg-slate-100/80'
    }`

  const getSubNavItemClass = (collapsed: boolean) => ({ isActive }: { isActive: boolean }) =>
    `group flex items-center ${
      collapsed ? 'justify-center px-0 w-11 h-11 mx-auto' : 'gap-2.5 pl-9 pr-3.5 py-1.5'
    } rounded-full text-[12.5px] transition-all ${
      isActive
        ? 'bg-[#7A0C12] text-white shadow-xs font-semibold'
        : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100/70'
    }`

  // Helper untuk generate breadcrumb interaktif dari location
  interface BreadcrumbSegment {
    label: string
    to?: string
  }

  const getBreadcrumbs = (): BreadcrumbSegment[] => {
    const path = location.pathname
    const homeSegment: BreadcrumbSegment = { label: 'Beranda', to: '/dashboard' }

    if (path.startsWith('/dashboard')) {
      return [homeSegment, { label: 'Ringkasan Eksekutif' }]
    }
    if (path.startsWith('/kasub/pengajuan-risiko')) {
      return [homeSegment, { label: 'Manajemen Risiko', to: '/kasub/pengajuan-risiko' }, { label: 'Pengajuan Risiko Saya' }]
    }
    if (path.startsWith('/review/asesmen')) {
      return [homeSegment, { label: 'Antrean Review', to: '/asesmen/antrean-review' }, { label: 'Telaah Berkas Asesmen' }]
    }
    if (path.startsWith('/asesmen/antrean-review')) {
      return [homeSegment, { label: 'Manajemen Risiko', to: '/asesmen' }, { label: 'Antrean Review' }]
    }
    if (path.includes('/risiko/')) {
      return [homeSegment, { label: 'Manajemen Risiko', to: '/asesmen' }, { label: 'Detail Risiko' }]
    }
    if (path.startsWith('/asesmen-risiko') || path.startsWith('/asesmen')) {
      return [homeSegment, { label: 'Manajemen Risiko', to: '/asesmen' }, { label: 'Asesmen Risiko' }]
    }
    if (path.startsWith('/report-penilaian')) {
      return [homeSegment, { label: 'Manajemen Risiko', to: '/asesmen' }, { label: 'Report Penilaian' }]
    }
    if (path.startsWith('/periode-penilaian')) {
      return [homeSegment, { label: 'Manajemen Risiko', to: '/asesmen' }, { label: 'Periode Penilaian' }]
    }
    if (path.startsWith('/rencana-penanganan')) {
      return [homeSegment, { label: 'Manajemen Risiko', to: '/asesmen' }, { label: 'Rencana Penanganan' }]
    }
    if (path.startsWith('/metode-risiko')) {
      return [homeSegment, { label: 'Manajemen Risiko', to: '/asesmen' }, { label: 'Metode & Master Risiko' }]
    }
    if (path.startsWith('/aset')) {
      return [homeSegment, { label: 'Aset & Kepatuhan', to: '/aset' }, { label: 'Inventaris Aset' }]
    }
    if (path.startsWith('/master')) {
      return [
        homeSegment,
        { label: 'Aset & Kepatuhan', to: canAccessAset ? '/aset' : '/master/aset' },
        { label: 'Referensi Aset' },
      ]
    }
    if (path.startsWith('/dokumen')) {
      return [homeSegment, { label: 'Aset & Kepatuhan', to: '/aset' }, { label: 'Dokumen Bukti Dukung' }]
    }
    if (path.startsWith('/kontrol')) {
      return [
        homeSegment,
        { label: 'Aset & Kepatuhan', to: canAccessAset ? '/aset' : '/kontrol-keamanan' },
        { label: 'SOP Kontrol Keamanan' },
      ]
    }
    if (path.startsWith('/unit-organisasi')) {
      return [homeSegment, { label: 'Tata Kelola', to: '/unit-organisasi' }, { label: 'Unit Organisasi' }]
    }
    if (path.startsWith('/pegawai')) {
      return [homeSegment, { label: 'Tata Kelola', to: '/unit-organisasi' }, { label: 'Pegawai & Penempatan' }]
    }
    if (path.startsWith('/mutasi')) {
      return [homeSegment, { label: 'Tata Kelola', to: '/unit-organisasi' }, { label: 'Mutasi Pegawai' }]
    }
    if (path.startsWith('/administrasi')) {
      return [homeSegment, { label: 'Tata Kelola', to: '/unit-organisasi' }, { label: 'Pengguna & Akun' }]
    }
    if (path.startsWith('/log-audit')) {
      return [homeSegment, { label: 'Tata Kelola', to: '/unit-organisasi' }, { label: 'Log Audit' }]
    }
    if (path.startsWith('/profil')) {
      return [homeSegment, { label: 'Profil Saya' }]
    }
    return [homeSegment, { label: 'Panel Eksekutif' }]
  }

  const renderNavItems = (collapsed = false) => {
    const navItemClass = getNavItemClass(collapsed)
    const subNavItemClass = getSubNavItemClass(collapsed)
    const canAccessKontrolSop = role !== 'ADMIN_SATKER'
    const hasAsetKepatuhanItems =
      canAccessAset || permissions.canManageMasterAset || canAccessDokumen || canAccessKontrolSop

    return (
      <div className="space-y-4 text-xs">
        {/* 1. Dashboard Utama */}
        <div>
          <NavLink to="/dashboard" end className={navItemClass} title="Dashboard">
            {({ isActive }) => (
              <>
                <LayoutDashboard className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#E8C96A]' : 'text-slate-500 group-hover:text-slate-900'}`} />
                {!collapsed && <span className="flex-1">Dashboard</span>}
              </>
            )}
          </NavLink>
        </div>

        {/* 2. Antrean Review (Jika Reviewer) */}
        {isReviewer && (
          <div>
            <NavLink to="/asesmen/antrean-review" className={navItemClass} title="Antrean Review">
              {({ isActive }) => (
                <>
                  <Inbox className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#E8C96A]' : 'text-slate-500 group-hover:text-slate-900'}`} />
                  {!collapsed && (
                    <>
                      <span className="flex-1">Antrean Review</span>
                      <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                        isActive ? 'bg-[#E8C96A] text-[#5C080D]' : 'bg-[#FDF2F3] text-[#7A0C12]'
                      }`}>
                        {permissions.reviewTahap}
                      </span>
                    </>
                  )}
                </>
              )}
            </NavLink>
          </div>
        )}

        {/* 3. Kelompok: Manajemen Risiko */}
        <div className="space-y-1">
          {!collapsed && (
            <div className="px-3 pt-2 pb-1 text-[11px] font-bold tracking-tight text-slate-400">
              Manajemen Risiko
            </div>
          )}
          <NavLink to="/periode-penilaian" className={subNavItemClass} title="Periode Penilaian">
            {({ isActive }) => (
              <>
                <Calendar className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-[#E8C96A]' : 'text-slate-400'}`} />
                {!collapsed && <span>Periode Penilaian</span>}
              </>
            )}
          </NavLink>
          <NavLink to="/asesmen-risiko" className={subNavItemClass} title="Asesmen Risiko">
            {({ isActive }) => (
              <>
                <ShieldAlert className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-[#E8C96A]' : 'text-slate-400'}`} />
                {!collapsed && <span>Asesmen Risiko</span>}
              </>
            )}
          </NavLink>
          <NavLink to="/report-penilaian" className={subNavItemClass} title="Report Penilaian">
            {({ isActive }) => (
              <>
                <FileText className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-[#E8C96A]' : 'text-slate-400'}`} />
                {!collapsed && <span>Report Penilaian</span>}
              </>
            )}
          </NavLink>
          {role === 'KASUB' && (
            <NavLink to="/kasub/pengajuan-risiko" className={subNavItemClass} title="Pengajuan Risiko Kasubid">
              {({ isActive }) => (
                <>
                  <FileText className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-[#E8C96A]' : 'text-slate-400'}`} />
                  {!collapsed && <span>Pengajuan Risiko Kasubid</span>}
                </>
              )}
            </NavLink>
          )}
          <NavLink to="/rencana-penanganan" className={subNavItemClass} title="Rencana Penanganan">
            {({ isActive }) => (
              <>
                <ClipboardList className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-[#E8C96A]' : 'text-slate-400'}`} />
                {!collapsed && <span>Rencana Penanganan</span>}
              </>
            )}
          </NavLink>
          {role === 'SUPER_ADMIN' && (
            <NavLink to="/metode-risiko" className={subNavItemClass} title="Metode & Master Risiko">
              {({ isActive }) => (
                <>
                  <SlidersHorizontal className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-[#E8C96A]' : 'text-slate-400'}`} />
                  {!collapsed && <span>Metode & Master Risiko</span>}
                </>
              )}
            </NavLink>
          )}
        </div>

        {/* 4. Kelompok: Aset & Kepatuhan */}
        {hasAsetKepatuhanItems && (
          <div className="space-y-1">
            {!collapsed && (
              <div className="px-3 pt-2 pb-1 text-[11px] font-bold tracking-tight text-slate-400">
                Aset & Kepatuhan
              </div>
            )}
            {canAccessAset && (
              <NavLink to="/aset" className={subNavItemClass} title="Inventaris Aset">
                {({ isActive }) => (
                  <>
                    <Database className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-[#E8C96A]' : 'text-slate-400'}`} />
                    {!collapsed && <span>Inventaris Aset</span>}
                  </>
                )}
              </NavLink>
            )}
            {permissions.canManageMasterAset && (
              <NavLink to="/master/aset" className={subNavItemClass} title="Referensi Aset">
                {({ isActive }) => (
                  <>
                    <Layers className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-[#E8C96A]' : 'text-slate-400'}`} />
                    {!collapsed && <span>Referensi Aset</span>}
                  </>
                )}
              </NavLink>
            )}
            {canAccessDokumen && (
              <NavLink to="/dokumen" className={subNavItemClass} title="Bukti Dukung">
                {({ isActive }) => (
                  <>
                    <FileText className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-[#E8C96A]' : 'text-slate-400'}`} />
                    {!collapsed && <span>Bukti Dukung</span>}
                  </>
                )}
              </NavLink>
            )}
            {canAccessKontrolSop && (
              <NavLink to="/kontrol-keamanan" className={subNavItemClass} title="SOP Kontrol Keamanan">
                {({ isActive }) => (
                  <>
                    <FileCheck2 className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-[#E8C96A]' : 'text-slate-400'}`} />
                    {!collapsed && <span>SOP Kontrol Keamanan</span>}
                  </>
                )}
              </NavLink>
            )}
          </div>
        )}

        {/* 5. Kelompok: Tata Kelola Organisasi */}
        <div className="space-y-1">
          {!collapsed && (
            <div className="px-3 pt-2 pb-1 text-[11px] font-bold tracking-tight text-slate-400">
              Tata Kelola
            </div>
          )}
          <NavLink to="/unit-organisasi" className={subNavItemClass} title="Unit Organisasi">
            {({ isActive }) => (
              <>
                <Building2 className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-[#E8C96A]' : 'text-slate-400'}`} />
                {!collapsed && <span>Unit Organisasi</span>}
              </>
            )}
          </NavLink>
          {permissions.canManagePegawai && (
            <NavLink to="/pegawai" className={subNavItemClass} title="Pegawai & Penempatan">
              {({ isActive }) => (
                <>
                  <Users className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-[#E8C96A]' : 'text-slate-400'}`} />
                  {!collapsed && <span>Pegawai & Penempatan</span>}
                </>
              )}
            </NavLink>
          )}
          {(role === 'ADMIN_SATKER' || (role !== 'SUPER_ADMIN' && Boolean(session?.pegawai))) && (
            <NavLink to="/mutasi" className={subNavItemClass} title={role === 'ADMIN_SATKER' ? 'Pengajuan Mutasi' : 'Mutasi Saya'}>
              {({ isActive }) => (
                <>
                  <UserCheck className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-[#E8C96A]' : 'text-slate-400'}`} />
                  {!collapsed && <span>{role === 'ADMIN_SATKER' ? 'Pengajuan Mutasi' : 'Mutasi Saya'}</span>}
                </>
              )}
            </NavLink>
          )}
          {permissions.canManageAkun && (
            <NavLink to="/administrasi/pengguna" className={subNavItemClass} title="Pengguna & Akun">
              {({ isActive }) => (
                <>
                  <Shield className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-[#E8C96A]' : 'text-slate-400'}`} />
                  {!collapsed && <span>Pengguna & Akun</span>}
                </>
              )}
            </NavLink>
          )}
          {permissions.canAccessAuditLog && (
            <NavLink to="/log-audit" className={subNavItemClass} title="Log Audit">
              {({ isActive }) => (
                <>
                  <History className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-[#E8C96A]' : 'text-slate-400'}`} />
                  {!collapsed && <span>Log Audit</span>}
                </>
              )}
            </NavLink>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen flex bg-[#F6F6F8] text-slate-800 antialiased">
      {/* DESKTOP SIDEBAR: Collapsible */}
      <aside
        className={`hidden lg:flex flex-col fixed inset-y-0 left-0 z-30 bg-white border-r border-slate-100 shadow-[2px_0_12px_-4px_rgba(15,23,42,0.03)] transition-all duration-200 shrink-0 ${
          isSidebarCollapsed ? 'w-20' : 'w-64'
        }`}
      >
        {/* Header Sidebar: Logo Kemhan + Branding Rapi */}
        <div className={`h-20 flex items-center border-b border-slate-100/80 ${isSidebarCollapsed ? 'justify-center px-3' : 'px-6'}`}>
          <Link to="/dashboard" className="flex items-center gap-3" title="SIMRIS — Pusdatin Kemhan RI">
            <div className="w-10 h-10 rounded-2xl p-1 bg-white border border-[#E5C96B]/80 shadow-xs flex items-center justify-center shrink-0">
              <img
                src="/images/logo-kemhan.png"
                alt="Logo Kemhan"
                className="w-8 h-8 object-contain"
                onError={(e) => {
                  (e.target as HTMLElement).style.display = 'none'
                }}
              />
            </div>
            {!isSidebarCollapsed && (
              <div className="flex flex-col">
                <span className="font-extrabold tracking-tight text-[#7A0C12] text-base leading-none">
                  SIMRIS
                </span>
                <span className="text-[10px] font-medium text-slate-400 mt-0.5 tracking-wide">
                  Pusdatin Kemhan RI
                </span>
              </div>
            )}
          </Link>
        </div>

        {/* Scrollable Navigation */}
        <div className={`flex-1 overflow-y-auto py-5 scrollbar-thin ${isSidebarCollapsed ? 'px-2' : 'px-4'}`}>
          {renderNavItems(isSidebarCollapsed)}
        </div>

        {/* Footer Sidebar: User Profile Dropdown di Kiri Bawah */}
        <div className="p-3 border-t border-slate-100 bg-slate-50/60">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                title={isSidebarCollapsed ? session?.pegawai?.nama || session?.user?.username || 'Profil Saya' : undefined}
                className={`w-full flex items-center rounded-2xl hover:bg-white border border-transparent hover:border-slate-200 transition cursor-pointer group ${
                  isSidebarCollapsed ? 'justify-center p-2' : 'gap-3 p-2 text-left'
                }`}
              >
                <Avatar className="h-9 w-9 border-2 border-[#C59B27]/40 ring-1 ring-[#7A0C12]/20 shrink-0">
                  {session?.user?.foto_profil_url && (
                    <AvatarImage
                      src={session.user.foto_profil_url}
                      alt={session?.pegawai?.nama || session?.user?.username || 'Foto Profil'}
                      className="rounded-full object-cover"
                    />
                  )}
                  <AvatarFallback className="bg-[#7A0C12] text-[#F7E3A1] font-bold text-xs">
                    {(session?.pegawai?.nama || session?.user?.username || 'U')[0].toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                {!isSidebarCollapsed && (
                  <>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-bold text-slate-900 truncate">
                        {session?.pegawai?.nama || session?.user?.username || 'Pejabat Kemhan'}
                      </p>
                      <p className="text-[10px] text-slate-500 truncate">
                        {session?.role_scope?.nama || role}
                      </p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-slate-600 transition shrink-0" />
                  </>
                )}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" side="top" className="w-56 rounded-2xl p-1.5 shadow-lg border-slate-200">
              <DropdownMenuLabel className="px-2 py-1.5">
                <div className="text-xs font-bold text-slate-900">
                  {session?.pegawai?.nama || session?.user?.username}
                </div>
                <div className="text-[11px] text-slate-400 font-normal truncate">
                  {session?.user?.email}
                </div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => navigate('/profil')} className="text-xs rounded-xl cursor-pointer">
                Profil Saya
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={logout}
                className="text-xs text-rose-600 focus:text-rose-700 focus:bg-rose-50 rounded-xl flex items-center gap-2 cursor-pointer font-medium"
              >
                <LogOut className="w-3.5 h-3.5" />
                Keluar dari Sistem
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </aside>

      {/* MOBILE DRAWER */}
      <Sheet open={isMobileSidebarOpen} onOpenChange={setIsMobileSidebarOpen}>
        <SheetContent side="left" className="w-72 p-0 bg-white">
          <div className="h-20 flex items-center px-6 border-b border-slate-100">
            <BrandLogo compact />
          </div>
          <div className="flex-1 overflow-y-auto px-4 py-5" onClick={() => setIsMobileSidebarOpen(false)}>
            {renderNavItems(false)}
          </div>
        </SheetContent>
      </Sheet>

      {/* MAIN CONTAINER */}
      <div className={`flex-1 min-w-0 w-full max-w-full overflow-x-hidden flex flex-col min-h-screen transition-all duration-200 ${isSidebarCollapsed ? 'lg:pl-20' : 'lg:pl-64'}`}>
        {/* TOPBAR MINIMALIS TRANSPARAN (Menyatu dengan canvas #F6F6F8) */}
        <header className="sticky top-0 z-20 h-16 bg-[#F6F6F8]/80 backdrop-blur-md px-4 sm:px-8 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden text-slate-600 rounded-full"
              onClick={() => setIsMobileSidebarOpen(true)}
              title="Buka Sidebar"
            >
              <Menu className="w-5 h-5" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={toggleSidebarCollapsed}
              title={isSidebarCollapsed ? 'Buka Sidebar' : 'Tutup Sidebar'}
              className="hidden lg:inline-flex h-8 w-8 text-slate-500 hover:text-[#7A0C12] hover:bg-white rounded-full"
            >
              {isSidebarCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
            </Button>
            {/* Minimal Interactive Breadcrumb */}
            <nav className="hidden sm:flex items-center gap-1.5 text-xs text-slate-500 font-medium">
              {getBreadcrumbs().map((seg, idx, arr) => {
                const isLast = idx === arr.length - 1
                return (
                  <React.Fragment key={idx}>
                    {idx > 0 && <span className="text-slate-300">/</span>}
                    {isLast || !seg.to ? (
                      <span className="font-semibold text-slate-900">{seg.label}</span>
                    ) : (
                      <Link
                        to={seg.to}
                        className="text-slate-500 hover:text-[#7A0C12] transition-colors"
                      >
                        {seg.label}
                      </Link>
                    )}
                  </React.Fragment>
                )
              })}
            </nav>
          </div>

          {/* Sisi Kanan: Lonceng Notifikasi + Shortcut Kontekstual */}
          <div className="flex items-center gap-2.5">
            <NotificationBell />

            {isReviewer && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate('/asesmen/antrean-review')}
                className="rounded-full bg-white border-slate-200 text-xs text-slate-700 hover:border-[#C59B27] h-8 px-3.5 hidden sm:inline-flex shadow-2xs"
              >
                <Inbox className="w-3.5 h-3.5 mr-1.5 text-[#7A0C12]" />
                Antrean Review
              </Button>
            )}
          </div>
        </header>

        {/* CONTENT VIEWPORT DENGAN PADDING AIRY */}
        <main className="flex-1 min-w-0 w-full max-w-full overflow-x-hidden px-4 sm:px-8 pb-10">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
