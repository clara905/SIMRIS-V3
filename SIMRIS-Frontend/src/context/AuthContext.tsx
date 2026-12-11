import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { signInWithEmailAndPassword, sendPasswordResetEmail, signOut } from 'firebase/auth'
import { auth, isFirebaseConfigured } from '@/lib/firebase'
import { api } from '@/lib/api'
import {
  clearAuthSession,
  getAuthSession,
  getAuthToken,
  persistAuthSession,
  updateTabAuthSession,
} from '@/lib/authStorage'
import { queryClient } from '@/lib/queryClient'
import type { AuthSessionData, RoleKode, ApiResponse } from '@/types/simris'
import { toast } from 'sonner'

interface AuthContextType {
  session: AuthSessionData | null
  isLoading: boolean
  isAuthenticated: boolean
  loginWithFirebase: (email: string, password: string, recaptchaToken?: string) => Promise<void>
  loginFirebase: (email: string, password: string, recaptchaToken?: string) => Promise<void>
  loginDev: (username: string) => Promise<void>
  sendResetPassword: (email: string) => Promise<void>
  refreshMe: () => Promise<void>
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<AuthSessionData | null>(() => getAuthSession())
  const [isLoading, setIsLoading] = useState<boolean>(true)
  const lastSyncRef = useRef<number>(0)
  const navigate = useNavigate()

  // Smart Role Redirect Helper
  const redirectAfterLogin = (role: RoleKode) => {
    if (role === 'STAFF') {
      navigate('/staff/beranda', { replace: true })
    } else {
      navigate('/dashboard', { replace: true })
    }
  }

  const fetchAndSyncSession = useCallback(async (token: string) => {
    const res = await api.get<ApiResponse<AuthSessionData>>('/auth/me')
    // Abaikan respons usang jika token tab berubah selama request berlangsung
    if (getAuthToken() !== token) return
    const fullData: AuthSessionData = {
      ...res.data.data,
      token,
    }
    lastSyncRef.current = Date.now()
    setSession(fullData)
    updateTabAuthSession(fullData)
  }, [])

  // Hydrate session on page load
  useEffect(() => {
    const token = getAuthToken()
    if (!token) {
      setIsLoading(false)
      return
    }

    fetchAndSyncSession(token)
      .catch((err) => {
        console.warn('Sesi kedaluwarsa atau server offline:', err)
        // Jika unauthenticated (401), interceptor sudah membersihkan storage
      })
      .finally(() => {
        setIsLoading(false)
      })
  }, [fetchAndSyncSession])

  // Sinkronkan ulang role aktif saat tab kembali fokus agar tidak stale jika role diubah di server
  useEffect(() => {
    const syncIfFocused = () => {
      if (document.visibilityState === 'hidden') return
      const token = getAuthToken()
      if (!token) return
      if (Date.now() - lastSyncRef.current < 10_000) return
      fetchAndSyncSession(token).catch(() => {})
    }

    window.addEventListener('focus', syncIfFocused)
    document.addEventListener('visibilitychange', syncIfFocused)
    return () => {
      window.removeEventListener('focus', syncIfFocused)
      document.removeEventListener('visibilitychange', syncIfFocused)
    }
  }, [fetchAndSyncSession])

  const refreshMe = async () => {
    const token = getAuthToken()
    if (!token) return
    await fetchAndSyncSession(token)
  }

  const saveAuthSession = (data: AuthSessionData) => {
    queryClient.clear()
    persistAuthSession(data)
    lastSyncRef.current = Date.now()
    setSession(data)
  }

  // 1. Firebase Email & Password Login
  const loginWithFirebase = async (email: string, password: string, recaptchaToken?: string) => {
    if (!isFirebaseConfigured || !auth) {
      throw new Error(
        'Firebase belum dikonfigurasi pada .env.local (VITE_FIREBASE_API_KEY kosong). Gunakan panel Mode Pengembangan untuk pengujian lokal tanpa Firebase.'
      )
    }

    const userCredential = await signInWithEmailAndPassword(auth, email, password)
    try {
      const idToken = await userCredential.user.getIdToken()

      const res = await api.post<ApiResponse<AuthSessionData>>('/auth/firebase', {
        id_token: idToken,
        ...(recaptchaToken
          ? {
              recaptcha_token: recaptchaToken,
              'g-recaptcha-response': recaptchaToken,
            }
          : {}),
      })

      saveAuthSession(res.data.data)
      toast.success('Autentikasi Firebase berhasil.')
      redirectAfterLogin(res.data.data.active_role)
    } catch (error) {
      await signOut(auth).catch(() => {})
      throw error
    }
  }

  // 2. Dev Quick Switch Login
  const loginDev = async (username: string) => {
    const res = await api.post<ApiResponse<AuthSessionData>>('/auth/dev-login', {
      username,
    })

    saveAuthSession(res.data.data)
    toast.success(`Berhasil login sebagai ${username} (${res.data.data.active_role})`)
    redirectAfterLogin(res.data.data.active_role)
  }

  // 3. Reset Password Firebase
  const sendResetPassword = async (email: string) => {
    if (!isFirebaseConfigured || !auth) {
      throw new Error('Firebase Auth belum dikonfigurasi pada .env.local.')
    }
    await sendPasswordResetEmail(auth, email)
    toast.success('Tautan reset password telah dikirim ke email Anda.')
  }

  // 4. Logout
  const logout = async () => {
    try {
      await api.post('/auth/logout').catch(() => {})
    } finally {
      if (auth) {
        await signOut(auth).catch(() => {})
      }
      clearAuthSession()
      queryClient.clear()
      setSession(null)
      navigate('/login', { replace: true })
      toast.info('Sesi Anda telah diakhiri.')
    }
  }

  return (
    <AuthContext.Provider
      value={{
        session,
        isLoading,
        isAuthenticated: Boolean(session?.token),
        loginWithFirebase,
        loginFirebase: loginWithFirebase,
        loginDev,
        sendResetPassword,
        refreshMe,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth harus digunakan di dalam AuthProvider')
  }
  return context
}
