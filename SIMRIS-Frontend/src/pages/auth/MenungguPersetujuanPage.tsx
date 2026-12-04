import React from 'react'
import { useSearchParams, Link } from 'react-router-dom'
import { BrandLogo } from '@/components/brand/BrandLogo'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Clock, AlertTriangle, ArrowLeft, ShieldCheck } from 'lucide-react'

export const MenungguPersetujuanPage: React.FC = () => {
  const [searchParams] = useSearchParams()
  const statusPengajuan = searchParams.get('status_pengajuan') || 'MENUNGGU'
  const message =
    searchParams.get('message') ||
    'Akun Anda belum aktif. Pengajuan akun Anda sedang dalam proses peninjauan oleh Administrator.'

  const isDitolak = statusPengajuan === 'DITOLAK'

  return (
    <div className="min-h-screen w-full flex flex-col items-center justify-center p-4 bg-[#F8F9FA]">
      <div className="w-full max-w-lg space-y-6">
        <div className="flex justify-center">
          <BrandLogo />
        </div>

        <Card className="border-gray-200 shadow-sm text-center">
          <CardHeader className="space-y-3 pb-4">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-primary-soft">
              {isDitolak ? (
                <AlertTriangle className="h-7 w-7 text-red-600" />
              ) : (
                <Clock className="h-7 w-7 text-accent" />
              )}
            </div>

            <div className="space-y-1">
              <CardTitle className="text-xl font-bold text-gray-900">
                {isDitolak ? 'Pengajuan Akun Ditolak' : 'Menunggu Persetujuan Akun'}
              </CardTitle>
              <CardDescription>
                Pusat Registrasi & Validasi Akun Kedinasan SIMRIS
              </CardDescription>
            </div>

            <div>
              <Badge
                variant={isDitolak ? 'destructive' : 'accent'}
                className="px-3 py-1 text-xs font-semibold uppercase tracking-wider"
              >
                Status: {statusPengajuan}
              </Badge>
            </div>
          </CardHeader>

          <CardContent className="space-y-6 text-sm text-gray-600">
            <p className="leading-relaxed bg-gray-50 border border-gray-100 p-4 rounded-lg text-xs sm:text-sm">
              {message}
            </p>

            <div className="text-xs text-gray-500 space-y-2 border-t border-gray-100 pt-4 text-left">
              <div className="flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                <span>
                  Sesuai kebijakan pengamanan Kemhan RI, hak akses sistem informasi diberikan berjenjang oleh pejabat berwenang (Admin Satker / Super Admin).
                </span>
              </div>
              <div className="flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                <span>
                  Jika membutuhkan aktivasi segera untuk tugas kedinasan, silakan hubungi Administrator Satker terkait dengan melampirkan identitas kepegawaian.
                </span>
              </div>
            </div>

            <div className="pt-2">
              <Button asChild variant="outline" className="w-full">
                <Link to="/login" className="flex items-center justify-center gap-2">
                  <ArrowLeft className="w-4 h-4" />
                  Kembali ke Halaman Masuk
                </Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
