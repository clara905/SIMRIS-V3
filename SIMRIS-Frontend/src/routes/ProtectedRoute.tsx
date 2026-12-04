import React from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '@/context/AuthContext'
import { isStaffRole } from '@/lib/permissions'
import { Skeleton } from '@/components/ui/skeleton'

interface ProtectedRouteProps {
  children: React.ReactNode
  requiredStaffLayout?: boolean
}

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({
  children,
  requiredStaffLayout = false,
}) => {
  const { session, isLoading, isAuthenticated } = useAuth()
  const location = useLocation()

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8F9FA] p-6">
        <div className="w-full max-w-md space-y-4">
          <Skeleton className="h-8 w-48 mx-auto" />
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      </div>
    )
  }

  if (!isAuthenticated || !session) {
    return <Navigate to="/login" state={{ from: location }} replace />
  }

  const isStaff = isStaffRole(session.active_role)

  // CROSS-LAYOUT GUARD:
  // 1. Jika rute meminta layout staff tapi role bukan STAFF, arahkan ke /dashboard
  if (requiredStaffLayout && !isStaff) {
    return <Navigate to="/dashboard" replace />
  }

  // 2. Jika user adalah STAFF dan mencoba membuka rute admin/executive, arahkan ke /staff/beranda
  if (!requiredStaffLayout && isStaff) {
    return <Navigate to="/staff/beranda" replace />
  }

  return <>{children}</>
}
