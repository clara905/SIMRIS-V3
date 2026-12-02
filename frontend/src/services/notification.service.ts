/**
 * Notification Service — STAFF (SATKER) role
 *
 * Dedicated mock notification service for Phase 8 frontend development.
 * All records below are explicitly marked as mock sample data (`is_mock: true`)
 * until backend notification endpoints are connected.
 *
 * Isolation & fail-closed rules:
 * - Requires authenticated user identity (`userId`), valid unit (`userUnitId`), and `STAFF` role.
 * - Filters notifications strictly by `user_id` and `unit_id`.
 * - Persists read/unread state in `localStorage` scoped by `${userId}:${userUnitId}`.
 */

import { ROLES } from '@/constants/roles';

// ─── Notification Types ──────────────────────────────────────────────────────

export type NotificationCategory =
  | 'asesmen_baru'
  | 'tenggat_asesmen'
  | 'penanganan_risiko'
  | 'progres_penanganan'
  | 'aset_perhatian'
  | 'dokumentasi_bukti';

export type NotificationPriority = 'penting' | 'peringatan' | 'info';

export interface StaffNotification {
  id: number;
  user_id: number;
  unit_id: number;
  judul: string;
  isi: string;
  kategori: NotificationCategory;
  tipe: NotificationPriority;
  dibaca: boolean;
  dibuat_pada: string; // ISO 8601 timestamp
  waktu: string;
  sumber_modul: string;
  tautan?: string;
  label_aksi?: string;
  is_mock: true;
}

export interface NotificationAuthContext {
  userId?: number | null;
  userUnitId?: number | null;
  roleKode?: string | null;
}

export const NOTIFICATION_CATEGORY_LABELS: Record<NotificationCategory, string> = {
  asesmen_baru: 'Asesmen Baru',
  tenggat_asesmen: 'Tenggat Asesmen',
  penanganan_risiko: 'Penanganan Risiko',
  progres_penanganan: 'Progres Penanganan',
  aset_perhatian: 'Tinjauan Aset',
  dokumentasi_bukti: 'Dokumentasi',
};

// ─── Constants & Storage ─────────────────────────────────────────────────────

export const MOCK_NOTIFICATIONS_STORAGE_KEY = 'mockNotifications';
export const NOTIFICATIONS_UPDATED_EVENT = 'simris:notifications-updated';
const STORAGE_SCHEMA_VERSION = 2;

const ALLOWED_NOTIFICATION_ROUTES = new Set<string>([
  '/dashboard',
  '/asesmen-risiko',
  '/penanganan-risiko',
  '/aset',
  '/dokumentasi',
  '/dokumentasi/library',
  '/sop',
  '/laporan',
  '/profil',
]);

// ─── Mock Sample Notifications (NOT real backend events) ─────────────────────
// Includes cross-user and cross-unit fixtures to enforce strict data isolation.

const MOCK_STAFF_NOTIFICATIONS: StaffNotification[] = [
  {
    id: 1,
    user_id: 3,
    unit_id: 1,
    judul: 'Tugas Asesmen Risiko Baru',
    isi: 'Anda ditugaskan untuk melengkapi asesmen risiko keamanan informasi periode Q4 2026.',
    kategori: 'asesmen_baru',
    tipe: 'info',
    dibaca: false,
    dibuat_pada: '2026-12-02T09:45:00+07:00',
    waktu: '40 menit lalu',
    sumber_modul: 'Asesmen Risiko',
    tautan: '/asesmen-risiko',
    label_aksi: 'Buka Asesmen Risiko',
    is_mock: true,
  },
  {
    id: 2,
    user_id: 3,
    unit_id: 1,
    judul: 'Tenggat Asesmen Mendekati',
    isi: 'Asesmen risiko sistem email internal harus diselesaikan dalam 3 hari sebelum batas waktu.',
    kategori: 'tenggat_asesmen',
    tipe: 'penting',
    dibaca: false,
    dibuat_pada: '2026-12-02T08:30:00+07:00',
    waktu: '2 jam lalu',
    sumber_modul: 'Asesmen Risiko',
    tautan: '/asesmen-risiko',
    label_aksi: 'Lihat Asesmen',
    is_mock: true,
  },
  {
    id: 3,
    user_id: 3,
    unit_id: 1,
    judul: 'Rencana Penanganan Diperbarui',
    isi: 'Rencana mitigasi enkripsi database dan kontrol akses memerlukan peninjauan Anda.',
    kategori: 'penanganan_risiko',
    tipe: 'info',
    dibaca: false,
    dibuat_pada: '2026-12-01T16:15:00+07:00',
    waktu: 'Kemarin, 16:15',
    sumber_modul: 'Penanganan Risiko',
    tautan: '/penanganan-risiko',
    label_aksi: 'Lihat Penanganan',
    is_mock: true,
  },
  {
    id: 4,
    user_id: 3,
    unit_id: 1,
    judul: 'Progres Penanganan Butuh Perhatian',
    isi: 'Progres implementasi firewall & kontrol akses mendekati batas waktu target.',
    kategori: 'progres_penanganan',
    tipe: 'peringatan',
    dibaca: false,
    dibuat_pada: '2026-12-01T11:20:00+07:00',
    waktu: 'Kemarin, 11:20',
    sumber_modul: 'Penanganan Risiko',
    tautan: '/penanganan-risiko',
    label_aksi: 'Perbarui Progres',
    is_mock: true,
  },
  {
    id: 5,
    user_id: 3,
    unit_id: 1,
    judul: 'Tinjauan Data Aset Diperlukan',
    isi: 'Aset UPS Data Center 10KVA dan AC Data Center perlu tindak lanjut pemeliharaan berkala.',
    kategori: 'aset_perhatian',
    tipe: 'peringatan',
    dibaca: true,
    dibuat_pada: '2026-11-30T14:00:00+07:00',
    waktu: '2 hari lalu',
    sumber_modul: 'Manajemen Aset',
    tautan: '/aset',
    label_aksi: 'Tinjau Aset',
    is_mock: true,
  },
  {
    id: 6,
    user_id: 3,
    unit_id: 1,
    judul: 'Kelengkapan Bukti Dokumentasi',
    isi: 'Lengkapi unggahan bukti hasil vulnerability assessment pada library dokumentasi.',
    kategori: 'dokumentasi_bukti',
    tipe: 'info',
    dibaca: true,
    dibuat_pada: '2026-11-29T10:10:00+07:00',
    waktu: '3 hari lalu',
    sumber_modul: 'Dokumentasi',
    tautan: '/dokumentasi/library',
    label_aksi: 'Buka Dokumentasi',
    is_mock: true,
  },
  // Cross-user / cross-unit mock records (must never leak to user 3 / unit 1)
  {
    id: 101,
    user_id: 4,
    unit_id: 2,
    judul: 'Tenggat Asesmen Unit Keuangan',
    isi: 'Notifikasi khusus Unit 2 (Bidang Keuangan) — tidak boleh terlihat oleh Unit 1.',
    kategori: 'tenggat_asesmen',
    tipe: 'penting',
    dibaca: false,
    dibuat_pada: '2026-12-02T09:00:00+07:00',
    waktu: '1 jam lalu',
    sumber_modul: 'Asesmen Risiko',
    tautan: '/asesmen-risiko',
    label_aksi: 'Buka Asesmen Risiko',
    is_mock: true,
  },
  {
    id: 102,
    user_id: 99,
    unit_id: 1,
    judul: 'Tugas Staff Lain di Unit 1',
    isi: 'Notifikasi milik pengguna lain di unit yang sama — tidak boleh terlihat oleh Budi.',
    kategori: 'aset_perhatian',
    tipe: 'info',
    dibaca: false,
    dibuat_pada: '2026-12-02T07:00:00+07:00',
    waktu: '3 jam lalu',
    sumber_modul: 'Manajemen Aset',
    tautan: '/aset',
    label_aksi: 'Tinjau Aset',
    is_mock: true,
  },
];

// ─── Persistence & Authorization Helpers ─────────────────────────────────────

interface ScopedNotificationState {
  version: number;
  statuses: Record<string, boolean>;
}

type StoredNotificationsMap = Record<string, ScopedNotificationState>;

function validateStaffNotificationAuth(auth?: NotificationAuthContext): {
  userId: number;
  userUnitId: number;
} {
  if (!auth || !Number.isInteger(auth.userId) || (auth.userId as number) <= 0) {
    throw new Error('Identitas pengguna tidak tersedia - akses notifikasi ditolak.');
  }
  if (!Number.isInteger(auth.userUnitId) || (auth.userUnitId as number) <= 0) {
    throw new Error('Unit pengguna tidak tersedia - akses notifikasi ditolak.');
  }
  if (auth.roleKode !== ROLES.STAFF) {
    throw new Error('Akses notifikasi ditolak: halaman ini khusus untuk role STAFF.');
  }
  return {
    userId: auth.userId as number,
    userUnitId: auth.userUnitId as number,
  };
}

function getStorageScopeKey(userId: number, userUnitId: number): string {
  return `${userId}:${userUnitId}`;
}

function getSafeLocalStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

function readStoredNotificationsMap(): StoredNotificationsMap {
  const storage = getSafeLocalStorage();
  if (!storage) return {};

  try {
    const raw = storage.getItem(MOCK_NOTIFICATIONS_STORAGE_KEY);
    if (!raw) return {};

    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return {};
    }

    const sanitized: StoredNotificationsMap = {};
    for (const [scopeKey, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (
        typeof value === 'object' &&
        value !== null &&
        !Array.isArray(value) &&
        (value as Record<string, unknown>).version === STORAGE_SCHEMA_VERSION &&
        typeof (value as Record<string, unknown>).statuses === 'object' &&
        (value as Record<string, unknown>).statuses !== null &&
        !Array.isArray((value as Record<string, unknown>).statuses)
      ) {
        const rawStatuses = (value as { statuses: Record<string, unknown> }).statuses;
        const validStatuses: Record<string, boolean> = {};

        for (const [idKey, statusVal] of Object.entries(rawStatuses)) {
          const parsedId = Number(idKey);
          if (
            /^\d+$/.test(idKey) &&
            Number.isInteger(parsedId) &&
            parsedId > 0 &&
            typeof statusVal === 'boolean'
          ) {
            validStatuses[idKey] = statusVal;
          }
        }

        sanitized[scopeKey] = {
          version: STORAGE_SCHEMA_VERSION,
          statuses: validStatuses,
        };
      }
    }
    return sanitized;
  } catch {
    // Handle corrupted, invalid, or outdated localStorage safely
    return {};
  }
}

function writeUserNotificationStatuses(
  userId: number,
  userUnitId: number,
  statuses: Record<string, boolean>,
): void {
  const storage = getSafeLocalStorage();
  if (!storage) return;

  try {
    const all = readStoredNotificationsMap();
    const scopeKey = getStorageScopeKey(userId, userUnitId);
    all[scopeKey] = {
      version: STORAGE_SCHEMA_VERSION,
      statuses,
    };
    storage.setItem(MOCK_NOTIFICATIONS_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // Ignore storage quota / security errors in mock mode
  }
}

function emitNotificationsUpdated(): void {
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent(NOTIFICATIONS_UPDATED_EVENT));
    }
  } catch {
    // Ignore in non-browser test environments
  }
}

function getScopedNotificationsSync(userId: number, userUnitId: number): StaffNotification[] {
  const stored = readStoredNotificationsMap();
  const scopeKey = getStorageScopeKey(userId, userUnitId);
  const storedStatuses = stored[scopeKey]?.statuses ?? {};

  return MOCK_STAFF_NOTIFICATIONS
    .filter((n) => n.user_id === userId && n.unit_id === userUnitId)
    .map((n) => {
      const idKey = String(n.id);
      const hasOverride = Object.prototype.hasOwnProperty.call(storedStatuses, idKey);
      return {
        ...n,
        dibaca: hasOverride ? storedStatuses[idKey] : n.dibaca,
        tautan: n.tautan && ALLOWED_NOTIFICATION_ROUTES.has(n.tautan) ? n.tautan : undefined,
      };
    })
    .sort((a, b) => new Date(b.dibuat_pada).getTime() - new Date(a.dibuat_pada).getTime());
}

function setSingleNotificationStatus(
  notificationId: number,
  readStatus: boolean,
  auth: NotificationAuthContext,
): StaffNotification[] {
  const { userId, userUnitId } = validateStaffNotificationAuth(auth);
  const scoped = getScopedNotificationsSync(userId, userUnitId);
  const target = scoped.find((n) => n.id === notificationId);

  if (!target) {
    throw new Error('Notifikasi tidak ditemukan atau akses ditolak.');
  }

  const stored = readStoredNotificationsMap();
  const scopeKey = getStorageScopeKey(userId, userUnitId);
  const nextStatuses: Record<string, boolean> = {
    ...(stored[scopeKey]?.statuses ?? {}),
    [String(notificationId)]: readStatus,
  };

  writeUserNotificationStatuses(userId, userUnitId, nextStatuses);
  emitNotificationsUpdated();

  return getScopedNotificationsSync(userId, userUnitId);
}

// ─── Service ─────────────────────────────────────────────────────────────────

function delay(ms = 150): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export const notificationService = {
  /**
   * Fetch notifications strictly scoped to authenticated STAFF user + unit.
   * Fails closed if user identity, unit, or STAFF role is missing or invalid.
   */
  async getNotifications(auth: NotificationAuthContext): Promise<StaffNotification[]> {
    const { userId, userUnitId } = validateStaffNotificationAuth(auth);
    await delay(150);
    return getScopedNotificationsSync(userId, userUnitId);
  },

  /**
   * Mark a single notification as read within caller's STAFF user + unit scope.
   */
  async markAsRead(
    notificationId: number,
    auth: NotificationAuthContext,
  ): Promise<StaffNotification[]> {
    return setSingleNotificationStatus(notificationId, true, auth);
  },

  /**
   * Mark a single notification as unread within caller's STAFF user + unit scope.
   */
  async markAsUnread(
    notificationId: number,
    auth: NotificationAuthContext,
  ): Promise<StaffNotification[]> {
    return setSingleNotificationStatus(notificationId, false, auth);
  },

  /**
   * Mark all notifications belonging to caller's STAFF user + unit as read.
   */
  async markAllAsRead(auth: NotificationAuthContext): Promise<StaffNotification[]> {
    const { userId, userUnitId } = validateStaffNotificationAuth(auth);
    const scoped = getScopedNotificationsSync(userId, userUnitId);

    const stored = readStoredNotificationsMap();
    const scopeKey = getStorageScopeKey(userId, userUnitId);
    const nextStatuses: Record<string, boolean> = {
      ...(stored[scopeKey]?.statuses ?? {}),
    };

    for (const item of scoped) {
      nextStatuses[String(item.id)] = true;
    }

    writeUserNotificationStatuses(userId, userUnitId, nextStatuses);
    emitNotificationsUpdated();

    return getScopedNotificationsSync(userId, userUnitId);
  },

  /**
   * Synchronously read unread count for Sidebar & Topbar badges.
   * Fails closed to 0 when user is not an authenticated STAFF user with a valid unit.
   */
  getUnreadCountSync(auth?: NotificationAuthContext): number {
    try {
      const { userId, userUnitId } = validateStaffNotificationAuth(auth);
      return getScopedNotificationsSync(userId, userUnitId).filter((n) => !n.dibaca).length;
    } catch {
      return 0;
    }
  },
};
