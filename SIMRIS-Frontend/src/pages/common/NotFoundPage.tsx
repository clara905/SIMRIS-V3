import React from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '@/context/AuthContext'
import { Button } from '@/components/ui/button'
import { ShieldAlert, Home, ArrowLeft } from 'lucide-react'

export const NotFoundPage: React.FC = () => {
  const { session, isAuthenticated } = useAuth()
  const role = session?.active_role
  const homeUrl = isAuthenticated && role === 'STAFF' ? '/staff/beranda' : '/dashboard'

  return (
    <div className="min-h-screen bg-[#F8F9FA] flex items-center justify-center p-6">
      <div className="max-w-md w-full text-center space-y-6 bg-white p-8 sm:p-10 rounded-2xl border border-slate-200 shadow-sm relative overflow-hidden">
        <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-[#88131B] via-[#C59B27] to-[#88131B]" />

        <div className="w-16 h-16 rounded-2xl bg-red-50 text-[#88131B] flex items-center justify-center mx-auto border border-red-100 shadow-2xs">
          <ShieldAlert className="w-8 h-8" />
        </div>

        <div className="space-y-2">
          <span className="font-mono text-xs font-bold uppercase tracking-wider text-[#C59B27]">
            Galat 404 &bull; Halaman Tidak Ditemukan
          </span>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
            Akses Sumber Daya Terputus
          </h1>
          <p className="text-xs text-slate-500 leading-relaxed">
            Halaman atau berkas yang Anda cari tidak tersedia, telah dipindahkan, atau berada di luar lingkup wewenang navigasi sistem SIMRIS.
          </p>
        </div>

        <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
          <Button asChild className="w-full sm:w-auto bg-[#88131B] hover:bg-[#701016] text-white text-xs">
            <Link to={homeUrl}>
              <Home className="w-4 h-4 mr-1.5" />
              Kembali ke {role === 'STAFF' ? 'Beranda Staf' : 'Dashboard'}
            </Link>
          </Button>
          <Button asChild variant="outline" className="w-full sm:w-auto text-xs text-slate-600">
            <button type="button" onClick={() => window.history.back()}>
              <ArrowLeft className="w-4 h-4 mr-1.5" />
              Halaman Sebelumnya
            </button>
          </Button>
        </div>

        <div className="pt-4 border-t border-slate-100 text-[11px] text-slate-400">
          SIMRIS &bull; Pusdatin Kementerian Pertahanan RI
        </div>
      </div>
    </div>
  )
}

export default NotFoundPage
