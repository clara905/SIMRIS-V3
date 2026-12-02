import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BellOff,
  Check,
  CheckCheck,
  CheckCircle2,
  FolderKanban,
  Info,
  MailOpen,
  ShieldAlert,
  X,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { Breadcrumb, PageHeader } from '@/components/common/PageHeader';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { PageLoader } from '@/components/ui/LoadingSpinner';
import { Select } from '@/components/ui/Select';
import { ROLES } from '@/constants/roles';
import { useAuth } from '@/contexts/AuthContext';
import {
  MOCK_NOTIFICATIONS_STORAGE_KEY,
  NOTIFICATION_CATEGORY_LABELS,
  notificationService,
  type NotificationCategory,
  type StaffNotification,
} from '@/services/notification.service';
import type { BadgeVariant } from '@/types/badge.types';
import { clsx } from '@/utils/clsx';

export type NotificationStatusFilter = 'all' | 'unread' | 'read';

interface ActionFeedback {
  type: 'success' | 'error';
  message: string;
}

function priorityVariant(tipe: StaffNotification['tipe']): BadgeVariant {
  return { penting: 'high', peringatan: 'warning', info: 'info' }[tipe] as BadgeVariant;
}

function priorityLabel(tipe: StaffNotification['tipe']): string {
  return { penting: 'Penting', peringatan: 'Peringatan', info: 'Info' }[tipe];
}

export function formatNotificationDateTime(isoDate: string, fallback: string): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return fallback;
  return parsed.toLocaleString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function filterStaffNotifications(
  notifications: StaffNotification[],
  statusFilter: NotificationStatusFilter,
  categoryFilter: 'all' | NotificationCategory,
): StaffNotification[] {
  return notifications.filter((notif) => {
    if (statusFilter === 'unread' && notif.dibaca) return false;
    if (statusFilter === 'read' && !notif.dibaca) return false;
    if (categoryFilter !== 'all' && notif.kategori !== categoryFilter) return false;
    return true;
  });
}

export function getEmptyNotificationCopy(
  totalCount: number,
  statusFilter: NotificationStatusFilter,
  categoryFilter: 'all' | NotificationCategory,
): { title: string; description: string; resetLabel?: string } {
  if (totalCount === 0) {
    return {
      title: 'Belum ada notifikasi',
      description: 'Pembaruan tugas asesmen, penanganan risiko, aset, dan dokumentasi unit Anda akan tampil di sini.',
    };
  }

  if (categoryFilter !== 'all') {
    const categoryLabel = NOTIFICATION_CATEGORY_LABELS[categoryFilter];
    return {
      title: 'Tidak ada notifikasi yang cocok',
      description: `Tidak ditemukan notifikasi untuk kategori "${categoryLabel}" pada filter status saat ini.`,
      resetLabel: 'Reset Filter',
    };
  }

  if (statusFilter === 'unread') {
    return {
      title: 'Semua notifikasi telah dibaca',
      description: 'Tidak ada notifikasi yang belum dibaca saat ini.',
      resetLabel: 'Lihat semua notifikasi',
    };
  }

  if (statusFilter === 'read') {
    return {
      title: 'Belum ada notifikasi yang dibaca',
      description: 'Notifikasi yang sudah Anda tandai sebagai dibaca akan muncul pada daftar ini.',
      resetLabel: 'Lihat semua notifikasi',
    };
  }

  return {
    title: 'Tidak ada notifikasi',
    description: 'Belum ada data notifikasi untuk ditampilkan.',
  };
}

export function NotificationsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [notifications, setNotifications] = useState<StaffNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<ActionFeedback | null>(null);
  const [statusFilter, setStatusFilter] = useState<NotificationStatusFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | NotificationCategory>('all');

  const authCtx = useMemo(
    () => ({
      userId: user?.id,
      userUnitId: user?.unit?.id,
      roleKode: user?.role?.kode,
    }),
    [user?.id, user?.unit?.id, user?.role?.kode],
  );

  const hasValidStaffContext =
    Boolean(user?.id) && Boolean(user?.unit?.id) && user?.role?.kode === ROLES.STAFF;

  const fetchNotifications = useCallback(async () => {
    if (!hasValidStaffContext) {
      setNotifications([]);
      setLoadError('Akses ditolak: halaman notifikasi hanya tersedia untuk akun STAFF dengan unit yang valid.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setLoadError(null);
    try {
      const items = await notificationService.getNotifications(authCtx);
      setNotifications(items);
    } catch (err) {
      setNotifications([]);
      setLoadError(
        err instanceof Error ? err.message : 'Gagal memuat daftar notifikasi.',
      );
    } finally {
      setLoading(false);
    }
  }, [hasValidStaffContext, authCtx]);

  useEffect(() => {
    void fetchNotifications();
  }, [fetchNotifications]);

  // Keep page synced when localStorage changes from another browser tab
  useEffect(() => {
    if (!hasValidStaffContext) return;

    const handleStorage = (e: StorageEvent) => {
      if (e.key === MOCK_NOTIFICATIONS_STORAGE_KEY || e.key === null) {
        void notificationService
          .getNotifications(authCtx)
          .then(setNotifications)
          .catch(() => {
            // Keep existing state if background sync fails
          });
      }
    };

    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener('storage', handleStorage);
    };
  }, [hasValidStaffContext, authCtx]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.dibaca).length,
    [notifications],
  );
  const readCount = notifications.length - unreadCount;

  const filteredNotifications = useMemo(
    () => filterStaffNotifications(notifications, statusFilter, categoryFilter),
    [notifications, statusFilter, categoryFilter],
  );

  const categoryOptions = useMemo(
    () => [
      { value: 'all', label: 'Semua Kategori' },
      ...(Object.entries(NOTIFICATION_CATEGORY_LABELS) as [NotificationCategory, string][]).map(
        ([value, label]) => ({ value, label }),
      ),
    ],
    [],
  );

  const handleMarkAsRead = useCallback(
    async (notificationId: number) => {
      setUpdating(true);
      setFeedback(null);
      try {
        const updated = await notificationService.markAsRead(notificationId, authCtx);
        setNotifications(updated);
        setFeedback({ type: 'success', message: 'Notifikasi ditandai sebagai sudah dibaca.' });
      } catch (err) {
        setFeedback({
          type: 'error',
          message: err instanceof Error ? err.message : 'Gagal menandai notifikasi sebagai dibaca.',
        });
      } finally {
        setUpdating(false);
      }
    },
    [authCtx],
  );

  const handleMarkAsUnread = useCallback(
    async (notificationId: number) => {
      setUpdating(true);
      setFeedback(null);
      try {
        const updated = await notificationService.markAsUnread(notificationId, authCtx);
        setNotifications(updated);
        setFeedback({ type: 'success', message: 'Notifikasi ditandai sebagai belum dibaca.' });
      } catch (err) {
        setFeedback({
          type: 'error',
          message: err instanceof Error ? err.message : 'Gagal mengubah status notifikasi.',
        });
      } finally {
        setUpdating(false);
      }
    },
    [authCtx],
  );

  const handleMarkAllAsRead = useCallback(async () => {
    setUpdating(true);
    setFeedback(null);
    try {
      const updated = await notificationService.markAllAsRead(authCtx);
      setNotifications(updated);
      setFeedback({ type: 'success', message: 'Semua notifikasi unit Anda ditandai sudah dibaca.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal menandai semua notifikasi.',
      });
    } finally {
      setUpdating(false);
    }
  }, [authCtx]);

  const handleOpenModule = useCallback(
    async (notif: StaffNotification) => {
      if (!notif.tautan) return;
      if (!notif.dibaca) {
        setUpdating(true);
        try {
          const updated = await notificationService.markAsRead(notif.id, authCtx);
          setNotifications(updated);
        } catch (err) {
          setFeedback({
            type: 'error',
            message: err instanceof Error ? err.message : 'Gagal memperbarui status notifikasi.',
          });
          setUpdating(false);
          return;
        } finally {
          setUpdating(false);
        }
      }
      navigate(notif.tautan);
    },
    [authCtx, navigate],
  );

  const resetFilters = () => {
    setStatusFilter('all');
    setCategoryFilter('all');
  };

  if (loading) return <PageLoader />;

  if (loadError) {
    return (
      <div className="space-y-5">
        <PageHeader
          title="Notifikasi"
          breadcrumb={
            <Breadcrumb
              items={[{ label: 'Dashboard', to: '/dashboard' }, { label: 'Notifikasi' }]}
            />
          }
        />
        <Card padding="lg" className="mx-auto max-w-lg text-center">
          <ShieldAlert className="mx-auto h-10 w-10 text-status-error" aria-hidden="true" />
          <h2 className="mt-3 text-base font-semibold text-text-primary">Notifikasi Tidak Tersedia</h2>
          <p className="mt-1.5 text-sm text-text-secondary">{loadError}</p>
          <div className="mt-5 flex justify-center gap-2">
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

  const emptyCopy = getEmptyNotificationCopy(notifications.length, statusFilter, categoryFilter);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Notifikasi"
        description="Pantau pembaruan tugas asesmen, penanganan risiko, aset, dan dokumentasi unit Anda."
        breadcrumb={
          <Breadcrumb
            items={[{ label: 'Dashboard', to: '/dashboard' }, { label: 'Notifikasi' }]}
          />
        }
        action={
          <Button
            type="button"
            variant="primary"
            size="sm"
            disabled={unreadCount === 0 || updating}
            leftIcon={<CheckCheck className="h-4 w-4" />}
            onClick={() => void handleMarkAllAsRead()}
          >
            Tandai semua dibaca
          </Button>
        }
      />

      {/* Summary Bar & Mock Data Notice */}
      <Card padding="sm" className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center rounded-md bg-surface-muted px-2.5 py-1 text-xs font-medium text-text-primary">
            Total: {notifications.length}
          </span>
          <span
            data-testid="page-unread-summary"
            className={clsx(
              'inline-flex items-center rounded-md px-2.5 py-1 text-xs font-semibold',
              unreadCount > 0
                ? 'bg-brand-muted text-brand-dark'
                : 'bg-surface-muted text-text-secondary',
            )}
          >
            {unreadCount} belum dibaca
          </span>
          <span className="inline-flex items-center rounded-md bg-surface-muted px-2.5 py-1 text-xs text-text-secondary">
            {readCount} sudah dibaca
          </span>
        </div>

        <div className="inline-flex items-center gap-1.5 rounded-md border border-gold-light bg-gold-muted px-2.5 py-1 text-[11px] font-medium text-amber-900">
          <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Data simulasi mock ({user?.unit?.nama ?? `Unit #${user?.unit?.id}`})</span>
        </div>
      </Card>

      {/* Action Feedback Banner (replaces alert()) */}
      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={clsx(
            'flex items-center justify-between gap-3 rounded-lg border px-4 py-2.5 text-sm',
            feedback.type === 'success'
              ? 'border-green-200 bg-green-50 text-green-800'
              : 'border-red-200 bg-red-50 text-status-error',
          )}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="rounded p-1 hover:bg-black/5"
            aria-label="Tutup pesan"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Filter Toolbar */}
      <Card padding="sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Filter status notifikasi">
            <button
              type="button"
              role="tab"
              aria-selected={statusFilter === 'all'}
              onClick={() => setStatusFilter('all')}
              className={clsx(
                'rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                statusFilter === 'all'
                  ? 'bg-brand-dark text-white'
                  : 'bg-surface-muted text-text-secondary hover:text-text-primary',
              )}
            >
              Semua ({notifications.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={statusFilter === 'unread'}
              onClick={() => setStatusFilter('unread')}
              className={clsx(
                'rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                statusFilter === 'unread'
                  ? 'bg-brand-dark text-white'
                  : 'bg-surface-muted text-text-secondary hover:text-text-primary',
              )}
            >
              Belum Dibaca ({unreadCount})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={statusFilter === 'read'}
              onClick={() => setStatusFilter('read')}
              className={clsx(
                'rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                statusFilter === 'read'
                  ? 'bg-brand-dark text-white'
                  : 'bg-surface-muted text-text-secondary hover:text-text-primary',
              )}
            >
              Sudah Dibaca ({readCount})
            </button>
          </div>

          <div className="w-full sm:w-56">
            <Select
              aria-label="Filter kategori notifikasi"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'all' | NotificationCategory)}
              options={categoryOptions}
            />
          </div>
        </div>
      </Card>

      {/* Notification List */}
      <Card padding="none" className="overflow-hidden">
        {filteredNotifications.length === 0 ? (
          <EmptyState
            icon={BellOff}
            title={emptyCopy.title}
            description={emptyCopy.description}
            action={
              emptyCopy.resetLabel
                ? {
                    label: emptyCopy.resetLabel,
                    onClick: resetFilters,
                  }
                : undefined
            }
          />
        ) : (
          <div className="divide-y divide-border">
            {filteredNotifications.map((notif) => {
              const isUnread = !notif.dibaca;
              return (
                <article
                  key={notif.id}
                  className={clsx(
                    'px-5 py-4 transition-colors',
                    isUnread
                      ? 'border-l-[3px] border-l-brand-dark bg-brand-subtle'
                      : 'bg-white hover:bg-surface-muted/40',
                  )}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      {isUnread && (
                        <span
                          className="h-2 w-2 shrink-0 rounded-full bg-brand-dark"
                          aria-label="Belum dibaca"
                          title="Belum dibaca"
                        />
                      )}
                      <h2
                        className={clsx(
                          'text-sm',
                          isUnread ? 'font-semibold text-text-primary' : 'font-medium text-text-secondary',
                        )}
                      >
                        {notif.judul}
                      </h2>
                    </div>

                    <Badge variant={priorityVariant(notif.tipe)} size="sm" className="shrink-0">
                      {priorityLabel(notif.tipe)}
                    </Badge>
                  </div>

                  {/* Metadata Badges: Category, Module Source, Status */}
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <span className="rounded bg-gold-muted px-2 py-0.5 text-[11px] font-medium text-amber-900">
                      {NOTIFICATION_CATEGORY_LABELS[notif.kategori]}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded bg-surface-muted px-2 py-0.5 text-[11px] text-text-secondary">
                      <FolderKanban className="h-3 w-3 text-text-muted" aria-hidden="true" />
                      {notif.sumber_modul}
                    </span>
                    <span
                      className={clsx(
                        'text-[11px] font-medium',
                        isUnread ? 'text-brand-dark' : 'text-text-muted',
                      )}
                    >
                      {isUnread ? '• Belum dibaca' : '• Sudah dibaca'}
                    </span>
                  </div>

                  {/* Description */}
                  <p className="mt-2 text-sm leading-relaxed text-text-secondary">
                    {notif.isi}
                  </p>

                  {/* Timestamp & Actions */}
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <time
                      dateTime={notif.dibuat_pada}
                      className="text-xs text-text-muted"
                      title={notif.waktu}
                    >
                      {formatNotificationDateTime(notif.dibuat_pada, notif.waktu)} ({notif.waktu})
                    </time>

                    <div className="flex flex-wrap items-center gap-2">
                      {isUnread ? (
                        <Button
                          type="button"
                          size="xs"
                          variant="ghost"
                          disabled={updating}
                          leftIcon={<Check className="h-3.5 w-3.5" />}
                          onClick={() => void handleMarkAsRead(notif.id)}
                        >
                          Tandai dibaca
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          size="xs"
                          variant="ghost"
                          disabled={updating}
                          leftIcon={<MailOpen className="h-3.5 w-3.5" />}
                          onClick={() => void handleMarkAsUnread(notif.id)}
                        >
                          Tandai belum dibaca
                        </Button>
                      )}

                      {notif.tautan && (
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          disabled={updating}
                          rightIcon={<ArrowRight className="h-3.5 w-3.5" />}
                          onClick={() => void handleOpenModule(notif)}
                        >
                          {notif.label_aksi ?? 'Buka Modul'}
                        </Button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
