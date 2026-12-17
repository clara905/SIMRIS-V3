import { QueryClient } from '@tanstack/react-query'

// Konstanta interval polling adaptif (dalam milidetik)
export const LIVE_POLL_NOTIF = 3000 // 3 detik untuk notifikasi instan tanpa reload
export const LIVE_POLL_FAST = 4000 // 4 detik untuk layar operasional, antrean review, risiko, mitigasi, dashboard
export const LIVE_POLL_NORMAL = 15000 // 15 detik untuk inventaris & master

export type SimrisDomain =
  | 'dashboard'
  | 'asesmen'
  | 'risiko'
  | 'rencana-penanganan'
  | 'antrean-review'
  | 'aset'
  | 'dokumen'
  | 'kontrol-keamanan'
  | 'sop'
  | 'metode-risiko'
  | 'unit-organisasi'
  | 'pegawai'
  | 'pengguna'
  | 'pengajuan-akun'
  | 'pengajuan-pemindahan'
  | 'log-audit'
  | 'periode-penilaian'
  | 'auth-me'
  | 'notifikasi'

// Pemetaan domain ke queryKey TanStack Query
const DOMAIN_QUERY_KEY_MAP: Record<SimrisDomain, string[]> = {
  dashboard: [
    'dashboard-summary',
    'dashboard-heatmap',
    'dashboard-asesmen-terbaru',
    'dashboard-kasatker-',
    'staff-dashboard-summary',
    'staff-heatmap',
  ],
  asesmen: [
    'asesmen-list',
    'asesmen-detail',
    'asesmen-risiko-list',
    'asesmen-rencana-list',
    'asesmen-rencana-penanganan',
    'staff-asesmen-terbaru',
    'staff-asesmen-recent',
  ],
  risiko: ['risiko-detail', 'risiko-penilaian', 'risiko-evaluasi', 'risiko-soa', 'asesmen-risiko-list'],
  'rencana-penanganan': ['mitigasi-rencana-list', 'rencana-detail-timeline', 'asesmen-rencana-list', 'asesmen-rencana-penanganan'],
  'antrean-review': ['antrean-review'],
  aset: ['aset-list', 'aset-detail', 'aset-penugasan', 'staff-aset', 'dashboard-aset-recent', 'aset-unit-dropdown', 'aset-units-list'],
  dokumen: ['dokumen', 'dokumen-list', 'staff-dokumen', 'dokumen-unit-mitigasi', 'dokumen-unit-dropdown'],
  'kontrol-keamanan': ['kontrol-list', 'staff-kontrol', 'kontrol-keamanan-dropdown'],
  sop: ['sop-list', 'staff-sop'],
  'metode-risiko': [
    'metode-risiko',
    'metode-risiko-config',
    'metode-risiko-versions',
    'metode-risiko-frozen-dropdown',
    'sumber-ancaman',
    'jenis-ancaman',
    'ancaman',
    'jenis-kerentanan',
    'kerentanan',
    'standar-kontrol',
  ],
  'unit-organisasi': ['unit-organisasi', 'filter-units', 'units-list', 'units-filter-list'],
  pegawai: ['pegawai', 'pegawai-list', 'pegawai-dropdown', 'pegawai-mitigasi-dropdown'],
  pengguna: ['users-list', 'dashboard-users-count'],
  'pengajuan-akun': ['pengajuan-akun-list'],
  'pengajuan-pemindahan': ['pengajuan-pemindahan-list', 'staff-mutasi-list'],
  'log-audit': ['log-audit-list', 'dashboard-log-audit-terbaru'],
  'periode-penilaian': ['periode-penilaian', 'filter-periode', 'periode-penilaian-dropdown', 'staff-periode-aktif'],
  'auth-me': ['auth-me', 'user-session'],
  notifikasi: ['notifikasi'],
}

// Inisialisasi BroadcastChannel untuk sinkronisasi instan antar-tab browser
let syncChannel: BroadcastChannel | null = null

if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
  try {
    syncChannel = new BroadcastChannel('simris-sync')
  } catch (e) {
    console.warn('BroadcastChannel not supported or blocked in this environment', e)
  }
}

/**
 * Setup listener BroadcastChannel, focus, visibility, & online pada QueryClient
 * agar perubahan dari tab atau sesi user lain langsung meng-invalidate query terkait tanpa reload.
 */
export function setupRealtimeSync(queryClient: QueryClient) {
  if (syncChannel) {
    syncChannel.onmessage = (event: MessageEvent<{ domains: SimrisDomain[]; sender: string }>) => {
      if (event.data && Array.isArray(event.data.domains)) {
        invalidateLocalQueries(queryClient, event.data.domains)
      }
    }
  }

  if (typeof window === 'undefined' || typeof document === 'undefined') return

  let lastSyncAt = 0
  const triggerForegroundSync = () => {
    const now = Date.now()
    if (now - lastSyncAt < 800) return
    lastSyncAt = now
    queryClient.invalidateQueries({ refetchType: 'active' })
  }

  window.addEventListener('focus', triggerForegroundSync)
  window.addEventListener('online', triggerForegroundSync)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      triggerForegroundSync()
    }
  })
}

/**
 * Invalidate query lokal di tab ini
 */
function invalidateLocalQueries(queryClient: QueryClient, domains: SimrisDomain[]) {
  const keysToInvalidate = new Set<string>()

  domains.forEach((dom) => {
    const keys = DOMAIN_QUERY_KEY_MAP[dom] || [dom]
    keys.forEach((k) => keysToInvalidate.add(k))
  })

  keysToInvalidate.forEach((key) => {
    queryClient.invalidateQueries({
      predicate: (query) => {
        const queryKeyFirstPart = query.queryKey[0]
        return typeof queryKeyFirstPart === 'string' && queryKeyFirstPart.startsWith(key)
      },
    })
  })
}

/**
 * Panggil helper ini pada mutasi onSuccess:
 * 1. Meng-invalidate query di tab aktif seketika.
 * 2. Mengirim sinyal ke seluruh tab lain di browser yang sama lewat BroadcastChannel.
 */
export function invalidateSimrisDomains(queryClient: QueryClient, domains: SimrisDomain[]) {
  const expandedDomains: SimrisDomain[] = domains.includes('notifikasi')
    ? domains
    : [...domains, 'notifikasi']

  // 1. Invalidate lokal
  invalidateLocalQueries(queryClient, expandedDomains)

  // 2. Broadcast ke tab lain
  if (syncChannel) {
    try {
      syncChannel.postMessage({
        domains: expandedDomains,
        sender: typeof window !== 'undefined' ? window.name || 'simris-tab' : 'tab',
        timestamp: Date.now(),
      })
    } catch (e) {
      console.warn('Failed to broadcast sync event', e)
    }
  }
}
