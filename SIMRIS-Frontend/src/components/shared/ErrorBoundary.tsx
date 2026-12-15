import React from 'react'
import { AlertTriangle, Home, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'

interface ErrorBoundaryState {
  hasError: boolean
}

/**
 * Penangkap error global agar kegagalan memuat modul atau error runtime
 * tidak membuat aplikasi berubah menjadi layar putih (whitescreen).
 */
export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props)
    this.state = {
      hasError: false,
    }
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return {
      hasError: true,
    }
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    console.error('SIMRIS UI ErrorBoundary:', error, info)
  }

  handleReload = () => {
    window.location.reload()
  }

  handleGoHome = () => {
    this.setState({ hasError: false })
    window.location.assign('/')
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F8F9FA] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 shadow-sm p-8 text-center space-y-5 relative overflow-hidden">
            <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-[#88131B] via-[#C59B27] to-[#88131B]" />

            <div className="w-14 h-14 rounded-2xl bg-amber-50 text-amber-700 border border-amber-200 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-7 h-7" />
            </div>

            <div className="space-y-2">
              <h1 className="text-lg font-extrabold text-slate-900">
                Halaman Tidak Dapat Ditampilkan
              </h1>
              <p className="text-xs text-slate-600 leading-relaxed">
                Terjadi kendala saat memuat halaman ini. Silakan muat ulang halaman atau kembali ke beranda.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-1">
              <Button
                type="button"
                onClick={this.handleReload}
                className="w-full sm:w-auto bg-[#88131B] hover:bg-[#701016] text-white text-xs"
              >
                <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
                Muat Ulang Halaman
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={this.handleGoHome}
                className="w-full sm:w-auto text-xs text-slate-700"
              >
                <Home className="w-3.5 h-3.5 mr-1.5" />
                Kembali ke Beranda
              </Button>
            </div>
          </div>
        </div>
      )
    }

    return this.props.children
  }
}
