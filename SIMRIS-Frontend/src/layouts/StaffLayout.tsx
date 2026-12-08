import React, { useState } from 'react'
import { Outlet, NavLink, Link, useNavigate } from 'react-router-dom'
import { useAuth } from '@/context/AuthContext'
import { LiveSyncBadge } from '@/components/shared/LiveSyncBadge'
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
  Home,
  ShieldAlert,
  ClipboardList,
  FolderArchive,
  UserCheck,
  Building,
  LogOut,
  Menu,
  ChevronDown,
} from 'lucide-react'

export const StaffLayout: React.FC = () => {
  const { session, logout } = useAuth()
  const navigate = useNavigate()
  const [mobileOpen, setMobileOpen] = useState(false)

  // Signature active pill look: kapsul penuh maroon #7A0C12 teks putih
  const navTabClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-2 px-4 py-2 rounded-full text-xs font-semibold transition-all ${
      isActive
        ? 'bg-[#7A0C12] text-white shadow-sm'
        : 'text-slate-600 hover:text-slate-950 hover:bg-white/80'
    }`

  const navItems = [
    { to: '/staff/beranda', label: 'Beranda', icon: Home },
    { to: '/staff/asesmen', label: 'Asesmen Risiko', icon: ShieldAlert },
    { to: '/staff/mitigasi', label: 'Mitigasi', icon: ClipboardList },
    { to: '/staff/referensi', label: 'Referensi Unit', icon: FolderArchive },
    { to: '/staff/mutasi', label: 'Mutasi Saya', icon: UserCheck },
  ]

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F6F8] text-slate-800 antialiased">
      {/* STICKY TOPBAR PORTAL STAFF */}
      <header className="sticky top-0 z-30 bg-[#F6F6F8]/85 backdrop-blur-md border-b border-slate-200/60">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 flex items-center justify-between h-20">
          {/* SISI KIRI: Brand Logo Kemhan */}
          <div className="flex items-center gap-4">
            <Link to="/staff/beranda" className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl p-1 bg-white border border-[#E5C96B]/80 shadow-xs flex items-center justify-center">
                <img
                  src="/images/logo-kemhan.png"
                  alt="Logo Kemhan"
                  className="w-8 h-8 object-contain"
                  onError={(e) => {
                    (e.target as HTMLElement).style.display = 'none'
                  }}
                />
              </div>
              <div className="flex flex-col">
                <span className="font-extrabold tracking-tight text-[#7A0C12] text-base leading-none">
                  SIMRIS
                </span>
                <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mt-0.5">
                  Portal Staff
                </span>
              </div>
            </Link>
          </div>

          {/* TENGAH: Nav Tabs Kapsul Horizontal Bersih (Desktop) */}
          <nav className="hidden md:flex items-center gap-1.5 p-1 bg-slate-200/50 rounded-full border border-slate-200/60 shadow-inner">
            {navItems.map((item) => {
              const Icon = item.icon
              return (
                <NavLink key={item.to} to={item.to} className={navTabClass}>
                  {({ isActive }) => (
                    <>
                      <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-[#E8C96A]' : 'text-slate-500'}`} />
                      <span>{item.label}</span>
                    </>
                  )}
                </NavLink>
              )
            })}
          </nav>

          {/* SISI KANAN: Pill LiveSync, NotificationBell, Unit & User Dropdown */}
          <div className="flex items-center gap-3">
            <div className="rounded-full bg-white border border-slate-200/80 px-3 py-1 shadow-2xs hidden sm:flex items-center gap-2">
              <LiveSyncBadge />
            </div>

            <NotificationBell />

            {session?.role_scope?.unit_nama && (
              <div className="hidden lg:flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-200 rounded-full text-xs text-slate-600 shadow-2xs max-w-[200px] truncate">
                <Building className="w-3.5 h-3.5 text-[#7A0C12] shrink-0" />
                <span className="truncate font-medium">{session.role_scope.unit_nama}</span>
              </div>
            )}

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="flex items-center gap-2 p-1 rounded-full hover:bg-white border border-transparent hover:border-slate-200 transition focus:outline-none cursor-pointer">
                  <Avatar className="h-9 w-9 border-2 border-[#C59B27]/40 ring-1 ring-[#7A0C12]/20">
                    {session?.user?.foto_profil_url && (
                      <AvatarImage
                        src={session.user.foto_profil_url}
                        alt={session?.pegawai?.nama || session?.user?.username || 'Foto Profil'}
                        className="rounded-full object-cover"
                      />
                    )}
                    <AvatarFallback className="bg-[#7A0C12] text-[#F7E3A1] font-bold text-xs">
                      {(session?.pegawai?.nama || session?.user?.username || 'S')[0].toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400 hidden sm:block" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56 rounded-2xl p-1.5 shadow-lg border-slate-200">
                <DropdownMenuLabel className="px-2 py-1.5">
                  <div className="text-xs font-bold text-slate-900">
                    {session?.pegawai?.nama || session?.user?.username}
                  </div>
                  <div className="text-[11px] text-slate-400 font-normal truncate">
                    {session?.user?.email}
                  </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => navigate('/staff/profil')} className="text-xs rounded-xl cursor-pointer">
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

            {/* Mobile Nav Button */}
            <Button
              variant="ghost"
              size="icon"
              className="md:hidden text-slate-600 rounded-full"
              onClick={() => setMobileOpen(true)}
            >
              <Menu className="w-5 h-5" />
            </Button>
          </div>
        </div>
      </header>

      {/* MOBILE DRAWER */}
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="right" className="w-72 p-6 bg-white">
          <div className="flex items-center gap-3 pb-6 border-b border-slate-100">
            <div className="w-9 h-9 rounded-xl p-1 bg-white border border-[#E5C96B]/80 flex items-center justify-center">
              <img src="/images/logo-kemhan.png" alt="Logo Kemhan" className="w-7 h-7 object-contain" />
            </div>
            <div>
              <p className="font-extrabold text-[#7A0C12] text-sm">SIMRIS Staff</p>
              <p className="text-[10px] text-slate-400">Pusdatin Kemhan RI</p>
            </div>
          </div>
          <div className="py-4 space-y-1.5" onClick={() => setMobileOpen(false)}>
            {navItems.map((item) => {
              const Icon = item.icon
              return (
                <NavLink key={item.to} to={item.to} className={navTabClass}>
                  {({ isActive }) => (
                    <>
                      <Icon className={`w-4 h-4 ${isActive ? 'text-[#E8C96A]' : 'text-slate-500'}`} />
                      <span>{item.label}</span>
                    </>
                  )}
                </NavLink>
              )
            })}
          </div>
        </SheetContent>
      </Sheet>

      {/* MAIN VIEWPORT */}
      <main className="flex-1 min-w-0 max-w-7xl w-full mx-auto overflow-x-hidden px-4 sm:px-8 py-6">
        <Outlet />
      </main>
    </div>
  )
}
