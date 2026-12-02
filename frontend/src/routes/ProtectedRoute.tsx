import { Link, Navigate, Outlet } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { PageLoader } from '@/components/ui/LoadingSpinner';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import type { RoleCode } from '@/constants/roles';

interface ProtectedRouteProps {
  allowedRoles?: RoleCode[];
}

export function ProtectedRoute({ allowedRoles }: ProtectedRouteProps = {}) {
  const { user, isAuthenticated, isLoading } = useAuth();

  if (isLoading) return <PageLoader />;
  if (!isAuthenticated) return <Navigate to="/login" replace />;

  if (allowedRoles && (!user?.role?.kode || !allowedRoles.includes(user.role.kode as RoleCode))) {
    return (
      <div className="flex min-h-[320px] items-center justify-center">
        <Card padding="lg" className="max-w-md text-center">
          <ShieldAlert className="mx-auto h-10 w-10 text-status-error" aria-hidden="true" />
          <h2 className="mt-3 text-base font-semibold text-text-primary">Akses Ditolak</h2>
          <p className="mt-1.5 text-sm text-text-secondary">
            Anda tidak memiliki izin untuk mengakses halaman ini.
          </p>
          <div className="mt-5 flex justify-center">
            <Link to="/dashboard">
              <Button variant="primary" size="sm">
                Kembali ke Dashboard
              </Button>
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  return <Outlet />;
}
