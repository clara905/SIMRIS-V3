import type { AuthSessionData } from '@/types/simris'

const TOKEN_KEY = 'simris_token'
const SESSION_KEY = 'simris_session'
const TAB_LOGGED_OUT_KEY = 'simris_tab_logged_out'

/**
 * Mengisolasi sesi autentikasi per-tab menggunakan sessionStorage agar login
 * role lain di tab berbeda (mis. Staff di Tab 1 & Kasub di Tab 2) tidak saling
 * menimpa Bearer token di tab yang sedang terbuka.
 *
 * Tab baru tetap mewarisi sesi terakhir dari localStorage satu kali saat inisialisasi
 * (kecuali tab tersebut baru saja logout / 401).
 */
function ensureTabHydrated(): void {
  try {
    if (sessionStorage.getItem(TOKEN_KEY)) {
      return
    }
    if (sessionStorage.getItem(TAB_LOGGED_OUT_KEY) === '1') {
      return
    }

    const sharedToken = localStorage.getItem(TOKEN_KEY)
    const sharedSession = localStorage.getItem(SESSION_KEY)
    if (sharedToken) {
      sessionStorage.setItem(TOKEN_KEY, sharedToken)
      if (sharedSession) {
        sessionStorage.setItem(SESSION_KEY, sharedSession)
      }
    }
  } catch {
    // Abaikan jika storage diblokir browser
  }
}

export function getAuthToken(): string | null {
  ensureTabHydrated()
  try {
    return sessionStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}

export function getAuthSession(): AuthSessionData | null {
  ensureTabHydrated()
  try {
    const raw = sessionStorage.getItem(SESSION_KEY)
    if (!raw) return null
    return JSON.parse(raw) as AuthSessionData
  } catch {
    return null
  }
}

export function persistAuthSession(data: AuthSessionData): void {
  const serialized = JSON.stringify(data)
  try {
    sessionStorage.removeItem(TAB_LOGGED_OUT_KEY)
    sessionStorage.setItem(TOKEN_KEY, data.token)
    sessionStorage.setItem(SESSION_KEY, serialized)
  } catch {
    // noop
  }
  try {
    localStorage.setItem(TOKEN_KEY, data.token)
    localStorage.setItem(SESSION_KEY, serialized)
  } catch {
    // noop
  }
}

export function updateTabAuthSession(data: AuthSessionData): void {
  const serialized = JSON.stringify(data)
  try {
    sessionStorage.setItem(TOKEN_KEY, data.token)
    sessionStorage.setItem(SESSION_KEY, serialized)
  } catch {
    // noop
  }
  try {
    // Hanya perbarui localStorage jika masih menyimpan token yang sama
    if (localStorage.getItem(TOKEN_KEY) === data.token) {
      localStorage.setItem(SESSION_KEY, serialized)
    }
  } catch {
    // noop
  }
}

export function clearAuthSession(): void {
  let tabToken: string | null = null
  try {
    tabToken = sessionStorage.getItem(TOKEN_KEY)
    sessionStorage.removeItem(TOKEN_KEY)
    sessionStorage.removeItem(SESSION_KEY)
    sessionStorage.setItem(TAB_LOGGED_OUT_KEY, '1')
  } catch {
    // noop
  }
  try {
    const sharedToken = localStorage.getItem(TOKEN_KEY)
    if (!tabToken || sharedToken === tabToken) {
      localStorage.removeItem(TOKEN_KEY)
      localStorage.removeItem(SESSION_KEY)
    }
  } catch {
    // noop
  }
}
