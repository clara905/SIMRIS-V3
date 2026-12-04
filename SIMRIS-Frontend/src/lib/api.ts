import axios, { AxiosError } from 'axios'
import { toast } from 'sonner'
import type { ApiErrorResponse } from '@/types/simris'

const baseURL = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000/api/v1'

export const api = axios.create({
  baseURL,
  headers: {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  },
})

// Request interceptor: Attach Sanctum Bearer token & handle FormData multipart boundary
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('simris_token')
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }

  if (config.data instanceof FormData) {
    if (typeof config.headers?.delete === 'function') {
      config.headers.delete('Content-Type')
    } else if (config.headers) {
      delete config.headers['Content-Type']
    }
  }

  return config
})

/**
 * Sanitasi pesan error agar tidak membocorkan SQL / Internal Server Error mentah
 */
export function sanitizeErrorMessage(rawMessage?: string): string {
  if (!rawMessage) {
    return 'Layanan server sedang tidak dapat dijangkau. Pastikan server backend & database aktif.'
  }

  const sensitiveKeywords = [
    'SQLSTATE',
    'Connection refused',
    'QueryException',
    'Database',
    'select *',
    'insert into',
    'update `',
    'delete from',
    'at vendor/',
    'Illuminate\\',
    'PDOException',
    'stack trace',
  ]

  const containsSensitive = sensitiveKeywords.some((keyword) =>
    rawMessage.toLowerCase().includes(keyword.toLowerCase())
  )

  if (containsSensitive) {
    return 'Layanan server sedang tidak dapat dijangkau. Pastikan server backend & database aktif.'
  }

  return rawMessage
}

/**
 * Ekstraksi pesan error API terstruktur:
 * 1. Prioritaskan pesan validasi dari `response.data.errors` (gabungkan jika > 1 field)
 * 2. Gunakan `response.data.message` dari server
 * 3. Fallback ke `error.message` hanya jika tidak ada respons dari server (atau bukan string status mentah Axios)
 */
export function getApiErrorMessage(
  error: unknown,
  fallback: string = 'Terjadi kesalahan saat memproses permintaan.'
): string {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as ApiErrorResponse | undefined

    if (data?.errors && typeof data.errors === 'object') {
      const validationMessages = Array.from(
        new Set(
          Object.values(data.errors)
            .flat()
            .map((msg) => (typeof msg === 'string' ? sanitizeErrorMessage(msg).trim() : ''))
            .filter(Boolean)
        )
      )

      if (validationMessages.length === 1) {
        return validationMessages[0]
      }
      if (validationMessages.length > 1) {
        return validationMessages.slice(0, 2).join(' • ')
      }
    }

    if (data?.message && typeof data.message === 'string' && data.message.trim() !== '') {
      return sanitizeErrorMessage(data.message)
    }

    if (!error.response && error.message) {
      return sanitizeErrorMessage(error.message)
    }

    return fallback
  }

  if (error instanceof Error && error.message) {
    return sanitizeErrorMessage(error.message)
  }

  return fallback
}

// Global response interceptor
api.interceptors.response.use(
  (response) => response,
  (error: AxiosError<ApiErrorResponse>) => {
    const status = error.response?.status
    const errorData = error.response?.data
    const isAuthPublicRoute =
      window.location.pathname === '/login' ||
      window.location.pathname === '/register' ||
      Boolean(error.config?.url?.includes('/auth/firebase')) ||
      Boolean(error.config?.url?.includes('/auth/register'))

    if (status === 401) {
      localStorage.removeItem('simris_token')
      localStorage.removeItem('simris_session')
      if (!isAuthPublicRoute) {
        window.location.href = '/login'
      }
    } else if (status === 403) {
      if (errorData?.code === 'ACCOUNT_INACTIVE') {
        if (!isAuthPublicRoute) {
          const queryParams = new URLSearchParams()
          if (errorData.status_pengajuan) {
            queryParams.set('status_pengajuan', errorData.status_pengajuan)
          }
          if (errorData.message) {
            queryParams.set('message', sanitizeErrorMessage(errorData.message))
          }
          window.location.href = `/menunggu-persetujuan?${queryParams.toString()}`
        }
      } else if (!isAuthPublicRoute) {
        toast.error(getApiErrorMessage(error, 'Akses ditolak: Anda tidak memiliki wewenang untuk tindakan ini.'))
      }
    } else if (status && status >= 500) {
      toast.error('Layanan server sedang tidak dapat dijangkau. Pastikan server backend & database aktif.')
    }

    return Promise.reject(error)
  }
)

/**
 * Utility parser for 409 Conflict (e.g., ActivePicConflictException)
 */
export function parseConflictError(error: unknown): {
  message: string
  rencanaAktif?: Array<{ id: number; kode: string; asesmen_id: number }>
} {
  if (axios.isAxiosError(error) && error.response?.status === 409) {
    const data = error.response.data as ApiErrorResponse
    return {
      message: sanitizeErrorMessage(data.message) || 'Terjadi konflik integritas data.',
      rencanaAktif: data.rencana_aktif,
    }
  }
  return {
    message: getApiErrorMessage(error, 'Terjadi konflik data.'),
  }
}

/**
 * Utility parser for 422 Unprocessable Content
 */
export function parseValidationErrors(error: unknown): Record<string, string> {
  const result: Record<string, string> = {}
  if (axios.isAxiosError(error) && error.response?.status === 422) {
    const data = error.response.data as ApiErrorResponse
    if (data.errors) {
      for (const [field, messages] of Object.entries(data.errors)) {
        if (Array.isArray(messages) && messages.length > 0) {
          result[field] = sanitizeErrorMessage(messages[0])
        }
      }
    }
  }
  return result
}
