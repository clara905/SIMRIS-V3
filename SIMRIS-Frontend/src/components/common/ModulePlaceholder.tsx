import React from 'react'
import { Link } from 'react-router-dom'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Construction, ArrowLeft, Clock } from 'lucide-react'
import { useAuth } from '@/context/AuthContext'

interface ModulePlaceholderProps {
  title: string
  sprint: string
  description?: string
  backUrl?: string
}

export const ModulePlaceholder: React.FC<ModulePlaceholderProps> = ({
  title,
  sprint,
  description = 'Modul ini dijadwalkan pada roadmap implementasi berikutnya sesuai spesifikasi Kontrak API SIMRIS.',
  backUrl,
}) => {
  const { session } = useAuth()
  const defaultBack = session?.active_role === 'STAFF' ? '/staff/beranda' : '/dashboard'
  const targetBack = backUrl || defaultBack

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-6">
      <Card className="border-dashed border-2 border-gray-300 bg-white/80">
        <CardHeader className="text-center pb-2">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-primary-soft text-primary mb-3">
            <Construction className="h-6 w-6" />
          </div>
          <div className="flex items-center justify-center gap-2">
            <CardTitle className="text-xl font-bold text-gray-900">{title}</CardTitle>
            <Badge variant="accent" className="text-[11px] font-semibold">{sprint}</Badge>
          </div>
          <CardDescription className="max-w-md mx-auto pt-1">
            {description}
          </CardDescription>
        </CardHeader>

        <CardContent className="text-center space-y-4 pt-4">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md bg-gray-100 text-xs text-gray-600">
            <Clock className="w-3.5 h-3.5 text-accent" />
            <span>Fase 1 (Sprint 1) Selesai: Arsitektur Utama, Auth, Dual-Layout, & Dashboard Live.</span>
          </div>

          <div className="pt-2">
            <Button asChild variant="outline" size="sm">
              <Link to={targetBack} className="inline-flex items-center gap-2">
                <ArrowLeft className="w-4 h-4" />
                Kembali ke Halaman Utama
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
