import React, { useState, useEffect, useRef, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import * as z from 'zod'
import ReCAPTCHA from 'react-google-recaptcha'
import {
  signInWithEmailAndPassword,
  sendEmailVerification,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth'
import { useAuth } from '@/context/AuthContext'
import { auth, isFirebaseConfigured } from '@/lib/firebase'
import { api, getApiErrorMessage } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Alert, AlertDescription } from '@/components/ui/alert'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { toast } from 'sonner'
import type {
  ApiResponse,
  CheckNipResponseData,
  PrepareEmailVerificationResponseData,
  RegisterAccountResponseData,
} from '@/types/simris'
import {
  ShieldAlert,
  Lock,
  Mail,
  KeyRound,
  Eye,
  EyeOff,
  Zap,
  ArrowRight,
  AlertCircle,
  Fingerprint,
  UserPlus,
  LogIn,
  CheckCircle2,
  Clock,
  Building2,
  User as UserIcon,
  AtSign,
  RotateCcw,
  MailCheck,
  RefreshCw,
  Send,
} from 'lucide-react'

const loginSchema = z.object({
  email: z.string().min(1, 'Email kedinasan wajib diisi').email('Format email tidak valid'),
  password: z.string().min(6, 'Kata sandi minimal 6 karakter'),
})

type LoginFormValues = z.infer<typeof loginSchema>

interface LoginBannerState {
  variant: 'gold' | 'error'
  title: string
  message: string
}

const DEV_ACCOUNTS = [
  { username: 'db8-super_admin', label: 'Super Admin', role: 'SUPER_ADMIN', desc: 'Akses penuh seluruh sistem & master global' },
  { username: 'db8-admin_satker', label: 'Admin Satker', role: 'ADMIN_SATKER', desc: 'Pengelola tunggal pegawai & akun internal satker' },
  { username: 'db8-kasatker', label: 'Kasatker', role: 'KASATKER', desc: 'Kepala Satker — Pengesahan Asesmen & Siklus' },
  { username: 'db8-kabid', label: 'Kabid', role: 'KABID', desc: 'Kepala Bidang — Review Asesmen Tingkat Bidang' },
  { username: 'db8-kasub', label: 'Kasub', role: 'KASUB', desc: 'Kasubbidang — Reviu Asesmen & Master Operasional' },
  { username: 'db8-staff-a', label: 'Staff A', role: 'STAFF', desc: 'Staf Operasional — Pembuat Asesmen & Mitigasi' },
  { username: 'db8-staff-b', label: 'Staff B', role: 'STAFF', desc: 'Staf Unit Pembanding' },
]

function mapFirebaseAuthError(err: any): string | null {
  const code = err?.code as string | undefined
  if (!code || !code.startsWith('auth/')) return null
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Email kedinasan atau kata sandi Firebase tidak cocok.'
    case 'auth/email-already-in-use':
      return 'Alamat email ini sudah digunakan pada layanan autentikasi. Silakan masuk melalui tab Masuk.'
    case 'auth/invalid-email':
      return 'Format alamat email tidak valid.'
    case 'auth/weak-password':
      return 'Kata sandi terlalu lemah (minimal 6 karakter).'
    case 'auth/too-many-requests':
      return 'Terlalu banyak permintaan ke Firebase. Silakan tunggu beberapa saat lalu coba lagi.'
    default:
      return err?.message || 'Gagal memproses autentikasi Firebase.'
  }
}

interface PasswordToggleButtonProps {
  visible: boolean
  onToggle: () => void
}

const PasswordToggleButton: React.FC<PasswordToggleButtonProps> = ({ visible, onToggle }) => (
  <button
    type="button"
    onClick={onToggle}
    aria-label={visible ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
    title={visible ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
    className="absolute inset-y-0 right-0 z-10 pr-3 flex items-center text-slate-400 hover:text-slate-600 transition focus:outline-none cursor-pointer"
  >
    {visible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
  </button>
)

interface LoginPageProps {
  defaultTab?: 'login' | 'register'
}

export const LoginPage: React.FC<LoginPageProps> = ({ defaultTab = 'login' }) => {
  const { loginWithFirebase, loginDev, sendResetPassword } = useAuth()
  const navigate = useNavigate()

  const [activeTab, setActiveTab] = useState<'login' | 'register'>(defaultTab)
  useEffect(() => {
    setActiveTab(defaultTab)
  }, [defaultTab])

  const [isSubmitting, setIsSubmitting] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [loginBanner, setLoginBanner] = useState<LoginBannerState | null>(null)
  const [logoError, setLogoError] = useState(false)
  const recaptchaSiteKey = (import.meta.env.VITE_RECAPTCHA_SITE_KEY as string | undefined)?.trim() || ''
  const recaptchaRef = useRef<ReCAPTCHA | null>(null)
  const [recaptchaToken, setRecaptchaToken] = useState<string | null>(null)
  const [recaptchaError, setRecaptchaError] = useState<string | null>(null)

  // Dev & Reset Password Modals
  const [isDevDialogOpen, setIsDevDialogOpen] = useState(false)
  const [devLoadingUser, setDevLoadingUser] = useState<string | null>(null)
  const [isResetDialogOpen, setIsResetDialogOpen] = useState(false)
  const [resetEmail, setResetEmail] = useState('')
  const [isResetting, setIsResetting] = useState(false)

  // --- STATE TAB PENDAFTARAN 3-TAHAP ---
  const [regNipInput, setRegNipInput] = useState('')
  const [isCheckingNip, setIsCheckingNip] = useState(false)
  const [nipCheckError, setNipCheckError] = useState<string | null>(null)
  const [verifiedPegawai, setVerifiedPegawai] = useState<CheckNipResponseData | null>(null)

  const [regForm, setRegForm] = useState({
    username: '',
    email: '',
    password: '',
    confirmPassword: '',
  })
  const [showRegPass, setShowRegPass] = useState(false)
  const [showRegConfirmPass, setShowRegConfirmPass] = useState(false)
  const [regError, setRegError] = useState<string | null>(null)
  const [isPreparingVerification, setIsPreparingVerification] = useState(false)
  const [isAwaitingEmailVerification, setIsAwaitingEmailVerification] = useState(false)
  const [isCheckingVerification, setIsCheckingVerification] = useState(false)
  const [isResendingVerification, setIsResendingVerification] = useState(false)
  const [regSuccessData, setRegSuccessData] = useState<RegisterAccountResponseData | null>(null)

  const verificationCheckLockRef = useRef(false)

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    mode: 'onSubmit',
    defaultValues: {
      email: '',
      password: '',
    },
  })

  const loginEmailValue = watch('email')

  const switchTab = (tab: 'login' | 'register') => {
    if (tab === 'login' && isAwaitingEmailVerification && auth) {
      void signOut(auth).catch(() => {})
      setIsAwaitingEmailVerification(false)
    }
    setActiveTab(tab)
    setLoginBanner(null)
    navigate(tab === 'register' ? '/register' : '/login', { replace: true })
  }

  // --- HELPER SUBMIT REGISTRATION SETELAH EMAIL TERVERIFIKASI ---
  const submitVerifiedRegistration = useCallback(
    async (firebaseUser: FirebaseUser, nip: string, username: string) => {
      const idToken = await firebaseUser.getIdToken(true)
      const res = await api.post<ApiResponse<RegisterAccountResponseData>>('/auth/register', {
        id_token: idToken,
        nip,
        username,
      })

      if (auth) {
        await signOut(auth).catch(() => {})
      }
      setIsAwaitingEmailVerification(false)
      setRegError(null)
      setRegSuccessData(res.data.data)
      toast.success('Email terverifikasi! Pengajuan akun berhasil dikirim ke Admin Satker.')
    },
    []
  )

  const checkEmailVerificationStatus = useCallback(
    async (isManualClick = false) => {
      if (!auth?.currentUser || !verifiedPegawai || verificationCheckLockRef.current) {
        return
      }

      verificationCheckLockRef.current = true
      if (isManualClick) {
        setIsCheckingVerification(true)
      }

      try {
        await auth.currentUser.reload()
        if (!auth.currentUser?.emailVerified) {
          if (isManualClick) {
            toast.info(
              'Email belum terdeteksi terverifikasi. Pastikan Anda telah mengklik tautan verifikasi di Gmail.'
            )
          }
          return
        }

        await submitVerifiedRegistration(
          auth.currentUser,
          verifiedPegawai.nip,
          regForm.username.trim()
        )
      } catch (err: any) {
        const fbMsg = mapFirebaseAuthError(err)
        const msg = fbMsg || getApiErrorMessage(err, 'Gagal menyelesaikan pendaftaran akun.')
        setRegError(msg)
        setIsAwaitingEmailVerification(false)
        if (auth) {
          await signOut(auth).catch(() => {})
        }
      } finally {
        verificationCheckLockRef.current = false
        if (isManualClick) {
          setIsCheckingVerification(false)
        }
      }
    },
    [verifiedPegawai, regForm.username, submitVerifiedRegistration]
  )

  // Auto-polling setiap 3 detik saat menunggu verifikasi email di Gmail (Tahap 3)
  useEffect(() => {
    if (activeTab !== 'register' || !isAwaitingEmailVerification || regSuccessData) {
      return
    }

    const intervalId = window.setInterval(() => {
      void checkEmailVerificationStatus(false)
    }, 3000)

    return () => {
      window.clearInterval(intervalId)
    }
  }, [activeTab, isAwaitingEmailVerification, regSuccessData, checkEmailVerificationStatus])

  // --- HANDLER SIGN IN ---
  const onSubmitLogin = async (data: LoginFormValues) => {
    setLoginBanner(null)
    setRecaptchaError(null)

    if (recaptchaSiteKey && !recaptchaToken) {
      setRecaptchaError('Silakan centang verifikasi Google reCAPTCHA terlebih dahulu.')
      return
    }

    if (!isFirebaseConfigured) {
      toast.info(
        'Konfigurasi Firebase belum aktif di lokal. Silakan gunakan tombol ⚡ Mode Pengembangan (Akun Demo) di bagian bawah.',
        { duration: 4500 }
      )
      return
    }

    setIsSubmitting(true)
    try {
      await loginWithFirebase(data.email.trim(), data.password, recaptchaToken ?? undefined)
    } catch (err: any) {
      recaptchaRef.current?.reset()
      setRecaptchaToken(null)
      const firebaseMsg = mapFirebaseAuthError(err)
      if (firebaseMsg) {
        setLoginBanner({
          variant: 'error',
          title: 'Autentikasi Gagal',
          message: firebaseMsg,
        })
        return
      }

      const code = err?.response?.data?.code as string | undefined
      const statusPengajuan = err?.response?.data?.status_pengajuan as string | undefined

      if (code === 'ACCOUNT_INACTIVE') {
        if (statusPengajuan === 'DITOLAK') {
          setLoginBanner({
            variant: 'error',
            title: 'Pengajuan Akun Ditolak',
            message: 'Pengajuan akun Anda ditolak. Silakan hubungi Admin Satker.',
          })
        } else {
          setLoginBanner({
            variant: 'gold',
            title: 'Menunggu Persetujuan Admin Satker',
            message: 'Akun Anda sedang menunggu persetujuan dan penetapan peran oleh Admin Satker.',
          })
        }
        return
      }

      const recaptchaFieldError = err?.response?.data?.errors?.recaptcha_token?.[0] as string | undefined
      if (recaptchaFieldError) {
        setRecaptchaError(recaptchaFieldError)
      }

      const serverMsg = getApiErrorMessage(err, 'Gagal melakukan autentikasi.')
      toast.error(serverMsg)
      setLoginBanner({
        variant: 'error',
        title:
          code === 'NIP_NOT_REGISTERED'
            ? 'NIP Belum Terhubung'
            : code === 'EMPLOYEE_INACTIVE'
            ? 'Kepegawaian Nonaktif'
            : err?.response?.status === 422
            ? 'Validasi Gagal'
            : 'Gagal Masuk',
        message: serverMsg,
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleDevLogin = async (username: string) => {
    setDevLoadingUser(username)
    setLoginBanner(null)
    try {
      await loginDev(username)
      setIsDevDialogOpen(false)
    } catch (err: any) {
      setLoginBanner({
        variant: 'error',
        title: 'Gagal Login Mode Pengembangan',
        message: getApiErrorMessage(err, 'Gagal login mode pengujian.'),
      })
    } finally {
      setDevLoadingUser(null)
    }
  }

  const openResetDialog = () => {
    if (!resetEmail && loginEmailValue) {
      setResetEmail(loginEmailValue)
    }
    setIsResetDialogOpen(true)
  }

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!resetEmail.trim()) return

    if (!isFirebaseConfigured) {
      toast.info('Fitur reset password memerlukan konfigurasi Firebase aktif di server.')
      setIsResetDialogOpen(false)
      return
    }

    setIsResetting(true)
    try {
      await sendResetPassword(resetEmail.trim())
      setIsResetDialogOpen(false)
      setResetEmail('')
    } catch (err: any) {
      const fbMsg = mapFirebaseAuthError(err)
      setLoginBanner({
        variant: 'error',
        title: 'Gagal Mengirim Tautan Kata Sandi',
        message: fbMsg || getApiErrorMessage(err, 'Gagal mengirim email reset password.'),
      })
    } finally {
      setIsResetting(false)
    }
  }

  // --- HANDLER REGISTER TAHAP 1: CEK NIP ---
  const handleCheckNip = async (e: React.FormEvent) => {
    e.preventDefault()
    setNipCheckError(null)
    setRegError(null)

    const cleanNip = regNipInput.replace(/\D/g, '').slice(0, 18)
    if (!cleanNip) {
      setNipCheckError('NIP / NRP wajib diisi terlebih dahulu.')
      return
    }

    setIsCheckingNip(true)
    try {
      const res = await api.get<ApiResponse<CheckNipResponseData>>('/auth/check-nip', {
        params: { nip: cleanNip },
      })
      setVerifiedPegawai(res.data.data)
      toast.success('NIP terdaftar ditemukan. Lanjutkan ke verifikasi email.')
    } catch (err: any) {
      setVerifiedPegawai(null)
      setNipCheckError(getApiErrorMessage(err, 'NIP/NRP tidak dapat diverifikasi.'))
    } finally {
      setIsCheckingNip(false)
    }
  }

  const handleResetNip = () => {
    if (auth) {
      void signOut(auth).catch(() => {})
    }
    setIsAwaitingEmailVerification(false)
    setVerifiedPegawai(null)
    setNipCheckError(null)
    setRegError(null)
    setRegForm({
      username: '',
      email: '',
      password: '',
      confirmPassword: '',
    })
    setShowRegPass(false)
    setShowRegConfirmPass(false)
  }

  // --- HANDLER REGISTER TAHAP 2: SIAPKAN & KIRIM VERIFIKASI EMAIL FIREBASE ---
  const handlePrepareVerification = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!verifiedPegawai) return

    setRegError(null)

    const username = regForm.username.trim()
    const email = regForm.email.trim()
    const { password, confirmPassword } = regForm

    if (!/^[a-zA-Z0-9_-]{3,60}$/.test(username)) {
      setRegError('Username wajib 3–60 karakter (huruf, angka, garis bawah, atau tanda hubung).')
      return
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setRegError('Format email kedinasan (Gmail) tidak valid.')
      return
    }
    if (password.length < 6) {
      setRegError('Kata sandi minimal 6 karakter.')
      return
    }
    if (password !== confirmPassword) {
      setRegError('Konfirmasi kata sandi tidak cocok.')
      return
    }

    if (!isFirebaseConfigured || !auth) {
      setRegError('Konfigurasi Firebase belum aktif di frontend (.env.local) untuk verifikasi email.')
      return
    }

    setIsPreparingVerification(true)
    try {
      const prepRes = await api.post<ApiResponse<PrepareEmailVerificationResponseData>>(
        '/auth/prepare-email-verification',
        {
          nip: verifiedPegawai.nip,
          username,
          email,
          password,
        }
      )

      const { already_verified } = prepRes.data.data
      const cred = await signInWithEmailAndPassword(auth, email, password)

      if (already_verified || cred.user.emailVerified) {
        await submitVerifiedRegistration(cred.user, verifiedPegawai.nip, username)
        return
      }

      await sendEmailVerification(cred.user)
      setIsAwaitingEmailVerification(true)
      toast.success(`Tautan verifikasi telah dikirim ke ${email}.`)
    } catch (err: any) {
      if (auth) {
        await signOut(auth).catch(() => {})
      }
      const fbMsg = mapFirebaseAuthError(err)
      setRegError(fbMsg || getApiErrorMessage(err, 'Gagal memulai verifikasi email Firebase.'))
    } finally {
      setIsPreparingVerification(false)
    }
  }

  // --- HANDLER REGISTER TAHAP 3: KIRIM ULANG & BATALKAN ---
  const handleResendVerification = async () => {
    if (!auth?.currentUser) {
      setRegError('Sesi verifikasi berakhir. Silakan ulangi langkah verifikasi email.')
      setIsAwaitingEmailVerification(false)
      return
    }

    setIsResendingVerification(true)
    try {
      await sendEmailVerification(auth.currentUser)
      toast.success(`Tautan verifikasi berhasil dikirim ulang ke ${regForm.email.trim()}.`)
    } catch (err: any) {
      const fbMsg = mapFirebaseAuthError(err)
      toast.error(fbMsg || 'Gagal mengirim ulang email verifikasi.')
    } finally {
      setIsResendingVerification(false)
    }
  }

  const handleCancelEmailVerification = async () => {
    if (auth) {
      await signOut(auth).catch(() => {})
    }
    setIsAwaitingEmailVerification(false)
    setRegError(null)
  }

  const handleFinishRegistration = () => {
    setRegSuccessData(null)
    setVerifiedPegawai(null)
    setIsAwaitingEmailVerification(false)
    setRegNipInput('')
    setNipCheckError(null)
    setRegError(null)
    setRegForm({ username: '', email: '', password: '', confirmPassword: '' })
    setShowRegPass(false)
    setShowRegConfirmPass(false)
    switchTab('login')
  }

  const showDevTrigger =
    import.meta.env.DEV && import.meta.env.VITE_ENABLE_DEV_LOGIN === 'true'

  return (
    <div className="min-h-screen w-full flex flex-col lg:flex-row lg:h-screen lg:overflow-hidden bg-[#F8F9FA] select-none">
      {/* ------------------------------------------------------------- */}
      {/* PANEL KIRI: Cyber-Defense Visual (45% lebar di desktop)       */}
      {/* ------------------------------------------------------------- */}
      <div className="relative w-full lg:w-[45%] bg-gradient-to-br from-[#5C080E] via-[#7A0C12] to-[#2B0407] flex flex-col items-center justify-center p-8 sm:p-12 lg:p-16 text-white overflow-hidden shrink-0">
        <div
          className="absolute inset-0 pointer-events-none opacity-8"
          style={{
            backgroundImage: `
              linear-gradient(to right, rgba(255,255,255,0.08) 1px, transparent 1px),
              linear-gradient(to bottom, rgba(255,255,255,0.08) 1px, transparent 1px)
            `,
            backgroundSize: '36px 36px',
          }}
        />

        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-80 h-80 rounded-full bg-[#C59B27]/15 blur-3xl pointer-events-none" />
        <div className="hidden lg:block absolute top-0 right-0 w-[1.5px] h-full bg-gradient-to-b from-transparent via-[#C59B27]/50 to-transparent" />

        <div className="relative z-10 flex flex-col items-center text-center max-w-sm">
          <div className="relative flex items-center justify-center mb-8">
            <div className="absolute -inset-4 rounded-full border border-[#C59B27]/25 animate-[spin_12s_linear_infinite] pointer-events-none" />
            <div className="absolute -inset-2 rounded-full border border-[#E8C96A]/20 pointer-events-none" />

            <div className="relative w-28 h-28 rounded-2xl bg-gradient-to-b from-white/10 to-white/5 backdrop-blur-md border border-[#E5C96B]/40 p-3 shadow-xl flex items-center justify-center">
              {!logoError ? (
                <img
                  src="/images/logo-kemhan.png"
                  alt="Logo Kementerian Pertahanan RI"
                  onError={() => setLogoError(true)}
                  className="w-full h-full object-contain filter drop-shadow-md"
                />
              ) : (
                <div className="flex flex-col items-center justify-center text-amber-200">
                  <ShieldAlert className="w-12 h-12 text-[#E8C96A]" />
                </div>
              )}
            </div>
          </div>

          <h1 className="text-4xl sm:text-5xl font-extrabold tracking-[0.2em] text-white uppercase leading-none drop-shadow-sm pl-2">
            SIMRIS
          </h1>

          <p className="mt-3 text-xs uppercase tracking-[0.25em] text-[#E8C96A] font-medium leading-relaxed">
            Pusdatin Kementerian Pertahanan RI
          </p>

          <div className="mt-6 inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/5 backdrop-blur-md border border-[#C59B27]/25 text-white/80 text-[11px] font-medium tracking-wide shadow-xs">
            <span className="w-1.5 h-1.5 rounded-full bg-[#E8C96A] animate-pulse" />
            <span>ISO/IEC 27005 &bull; 27001</span>
          </div>
        </div>

        <div className="absolute bottom-6 left-0 right-0 text-center text-[10px] text-white/40 tracking-wider">
          Sistem Manajemen Risiko Keamanan Informasi
        </div>
      </div>

      {/* ------------------------------------------------------------- */}
      {/* PANEL KANAN: Masuk & Daftar Akun Baru (55% di desktop)        */}
      {/* ------------------------------------------------------------- */}
      <div className="relative w-full lg:w-[55%] flex flex-col justify-center items-center px-6 py-8 sm:px-12 lg:px-16 overflow-y-auto">
        <div className="w-full max-w-md mx-auto space-y-5 my-auto">
          {/* Switcher Tab Kapsul */}
          <div className="inline-flex w-full p-1 rounded-full bg-slate-200/70 border border-slate-200 shadow-inner">
            <button
              type="button"
              onClick={() => switchTab('login')}
              className={`flex-1 flex items-center justify-center gap-2 py-2 px-4 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                activeTab === 'login'
                  ? 'bg-[#7A0C12] text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <LogIn className="w-3.5 h-3.5" />
              Masuk
            </button>
            <button
              type="button"
              onClick={() => switchTab('register')}
              className={`flex-1 flex items-center justify-center gap-2 py-2 px-4 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                activeTab === 'register'
                  ? 'bg-[#7A0C12] text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <UserPlus className="w-3.5 h-3.5" />
              Daftar Akun Baru
            </button>
          </div>

          {/* ================= TAB MASUK ================= */}
          {activeTab === 'login' && (
            <div className="space-y-5">
              <div className="space-y-1">
                <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
                  Selamat Datang
                </h2>
                <p className="text-sm text-slate-500 font-normal">
                  Masuk menggunakan akun kedinasan yang telah terdaftar.
                </p>
              </div>

              {/* Status Banner (Gold untuk MENUNGGU, Red untuk error/DITOLAK) */}
              {loginBanner && (
                <div
                  className={`p-3.5 rounded-2xl border text-xs flex items-start gap-2.5 shadow-2xs ${
                    loginBanner.variant === 'gold'
                      ? 'bg-[#FCF8E8] border-[#E5C96B] text-[#7A5408]'
                      : 'bg-red-50 border-red-200 text-red-900'
                  }`}
                >
                  {loginBanner.variant === 'gold' ? (
                    <Clock className="w-4 h-4 text-[#C59B27] shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  )}
                  <div className="space-y-0.5">
                    <p className="font-bold">{loginBanner.title}</p>
                    <p className="leading-relaxed opacity-90">{loginBanner.message}</p>
                  </div>
                </div>
              )}

              <form onSubmit={handleSubmit(onSubmitLogin)} className="space-y-4">
                {/* 1. Email Kedinasan */}
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700">
                    Email Kedinasan <span className="text-red-600">*</span>
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                      <Mail className="w-4 h-4" />
                    </div>
                    <Input
                      type="email"
                      placeholder="nama.pegawai@gmail.com"
                      {...register('email')}
                      className={`h-11 pl-10 pr-3 rounded-xl border-slate-200 bg-white text-sm select-text focus:border-[#88131B] focus:ring-2 focus:ring-[#88131B]/15 transition-all shadow-2xs ${
                        errors.email ? 'border-red-500 focus:border-red-500 focus:ring-red-100' : ''
                      }`}
                    />
                  </div>
                  {errors.email && (
                    <p className="text-[11px] text-red-600 font-medium pl-1">{errors.email.message}</p>
                  )}
                </div>

                {/* 2. Kata Sandi */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-700">
                      Kata Sandi <span className="text-red-600">*</span>
                    </label>
                    <button
                      type="button"
                      onClick={openResetDialog}
                      className="text-xs text-[#88131B] hover:text-[#6E0E15] font-semibold transition hover:underline cursor-pointer"
                    >
                      Lupa Kata Sandi?
                    </button>
                  </div>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                      <Lock className="w-4 h-4" />
                    </div>
                    <Input
                      type={showPassword ? 'text' : 'password'}
                      placeholder="&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;"
                      {...register('password')}
                      className={`h-11 pl-10 pr-10 rounded-xl border-slate-200 bg-white text-sm select-text focus:border-[#88131B] focus:ring-2 focus:ring-[#88131B]/15 transition-all shadow-2xs ${
                        errors.password ? 'border-red-500 focus:border-red-500 focus:ring-red-100' : ''
                      }`}
                    />
                    <PasswordToggleButton
                      visible={showPassword}
                      onToggle={() => setShowPassword((prev) => !prev)}
                    />
                  </div>
                  {errors.password && (
                    <p className="text-[11px] text-red-600 font-medium pl-1">{errors.password.message}</p>
                  )}
                </div>

                {recaptchaSiteKey && (
                  <div className="space-y-1.5 pt-1">
                    <div className="flex justify-center overflow-x-auto">
                      <ReCAPTCHA
                        ref={recaptchaRef}
                        sitekey={recaptchaSiteKey}
                        onChange={(token) => {
                          setRecaptchaToken(token)
                          setRecaptchaError(null)
                        }}
                        onExpired={() => {
                          setRecaptchaToken(null)
                          setRecaptchaError('Verifikasi reCAPTCHA kedaluwarsa. Silakan centang ulang.')
                        }}
                        onErrored={() => {
                          setRecaptchaToken(null)
                          setRecaptchaError('Gagal memuat Google reCAPTCHA. Periksa koneksi internet Anda.')
                        }}
                      />
                    </div>
                    {recaptchaError && (
                      <p className="text-[11px] text-red-600 font-medium text-center">{recaptchaError}</p>
                    )}
                  </div>
                )}

                <div className="pt-1">
                  <Button
                    type="submit"
                    disabled={isSubmitting || (Boolean(recaptchaSiteKey) && !recaptchaToken)}
                    className="w-full h-11 rounded-xl bg-gradient-to-r from-[#88131B] to-[#6E0E15] hover:brightness-110 text-white font-semibold text-sm shadow-md shadow-[#88131B]/20 border border-transparent hover:border-[#E8C96A]/40 transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    {isSubmitting ? 'Memproses...' : 'Masuk'}
                  </Button>
                </div>
              </form>

              {showDevTrigger && (
                <div className="pt-2 flex justify-center">
                  <button
                    type="button"
                    onClick={() => setIsDevDialogOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-100 hover:bg-slate-200/80 text-slate-600 hover:text-slate-900 border border-slate-200 text-xs font-medium transition cursor-pointer"
                  >
                    <Zap className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                    <span>Mode Pengembangan (Akun Demo)</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* ================= TAB DAFTAR AKUN BARU (3 TAHAP) ================= */}
          {activeTab === 'register' && (
            <div className="space-y-5">
              {regSuccessData ? (
                /* Kartu Konfirmasi Pengajuan Terkirim */
                <div className="bg-white border border-[#E5C96B] rounded-2xl p-6 shadow-sm space-y-5">
                  <div className="flex flex-col items-center text-center space-y-2">
                    <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center">
                      <CheckCircle2 className="w-6 h-6" />
                    </div>
                    <h2 className="text-lg font-extrabold text-slate-900">
                      Pengajuan Akun Terkirim
                    </h2>
                    <Badge className="bg-[#FCF8E8] text-[#7A5408] border border-[#E5C96B] text-[10px] font-bold px-3 py-1 rounded-full">
                      MENUNGGU PERSETUJUAN ADMIN SATKER
                    </Badge>
                  </div>

                  <div className="bg-slate-50 rounded-xl border border-slate-200/80 p-4 space-y-2.5 text-xs">
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-400">NIP / NRP</span>
                      <span className="font-mono font-bold text-slate-900">{regSuccessData.nip}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-400">Nama Pegawai</span>
                      <span className="font-semibold text-slate-900 text-right">{regSuccessData.nama}</span>
                    </div>
                    {(regSuccessData.email || regForm.email) && (
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-400">Email Terverifikasi</span>
                        <span className="font-medium text-slate-800 text-right">
                          {regSuccessData.email || regForm.email}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-400">Unit Kerja</span>
                      <span className="font-medium text-slate-700 text-right">
                        {verifiedPegawai?.unit_nama || '-'}
                      </span>
                    </div>
                  </div>

                  <p className="text-xs text-slate-500 text-center leading-relaxed">
                    Email Anda sudah terverifikasi dan kata sandi telah tersimpan. Akun Anda akan aktif setelah disetujui Admin Satker.
                  </p>

                  <Button
                    type="button"
                    onClick={handleFinishRegistration}
                    className="w-full h-10 rounded-xl bg-[#7A0C12] hover:bg-[#5C080D] text-white text-xs font-semibold cursor-pointer"
                  >
                    Kembali ke Halaman Masuk
                  </Button>
                </div>
              ) : (
                <>
                  <div className="space-y-1">
                    <h2 className="text-2xl font-extrabold tracking-tight text-slate-900">
                      Daftar Akun Baru
                    </h2>
                    <p className="text-xs text-slate-500">
                      Pastikan NIP/NRP telah terdaftar. Buat kredensial akun dan verifikasi email Gmail Anda untuk mengajukan pendaftaran.
                    </p>
                  </div>

                  {/* TAHAP 1: Verifikasi NIP / NRP */}
                  <form onSubmit={handleCheckNip} className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-semibold text-slate-700">
                        Langkah 1 — Verifikasi NIP / NRP <span className="text-red-600">*</span>
                      </label>
                      {verifiedPegawai && (
                        <button
                          type="button"
                          onClick={handleResetNip}
                          className="text-[11px] font-semibold text-[#7A0C12] hover:underline flex items-center gap-1 cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Ganti NIP
                        </button>
                      )}
                    </div>

                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                          <Fingerprint className="w-4 h-4" />
                        </div>
                        <Input
                          type="text"
                          inputMode="numeric"
                          maxLength={18}
                          disabled={Boolean(verifiedPegawai) || isCheckingNip}
                          placeholder="18 digit NIP/NRP"
                          value={regNipInput}
                          onChange={(e) => {
                            setRegNipInput(e.target.value.replace(/\D/g, '').slice(0, 18))
                            setNipCheckError(null)
                          }}
                          className="h-10 pl-9 rounded-xl border-slate-200 bg-white text-xs font-mono"
                        />
                      </div>
                      {!verifiedPegawai && (
                        <Button
                          type="submit"
                          disabled={isCheckingNip || !regNipInput}
                          className="h-10 px-4 rounded-xl bg-[#7A0C12] hover:bg-[#5C080D] text-white text-xs font-semibold shrink-0 cursor-pointer"
                        >
                          {isCheckingNip ? 'Memeriksa...' : 'Periksa NIP'}
                        </Button>
                      )}
                    </div>

                    {nipCheckError && (
                      <Alert variant="destructive" className="py-2.5 px-3 border-red-200 bg-red-50 text-red-900 rounded-xl">
                        <div className="flex items-start gap-2">
                          <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                          <AlertDescription className="text-xs leading-snug">{nipCheckError}</AlertDescription>
                        </div>
                      </Alert>
                    )}
                  </form>

                  {/* Kartu Pratinjau Data Kepegawaian (Setelah NIP Terverifikasi) */}
                  {verifiedPegawai && (
                    <div className="space-y-4 animate-in fade-in-50 duration-200">
                      <div className="p-3.5 rounded-2xl bg-[#FCF8E8]/80 border border-[#E5C96B] space-y-2 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-[#7A5408] flex items-center gap-1.5">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                            Data Kepegawaian Terverifikasi
                          </span>
                          <Badge variant="outline" className="text-[10px] bg-white border-[#E5C96B] text-[#7A5408]">
                            {verifiedPegawai.jenis_kepegawaian}
                          </Badge>
                        </div>
                        <div className="grid grid-cols-1 gap-1 pt-1 text-slate-700">
                          <div className="flex items-center gap-1.5">
                            <UserIcon className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span className="font-semibold text-slate-900">{verifiedPegawai.nama}</span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Building2 className="w-3.5 h-3.5 text-[#7A0C12] shrink-0" />
                            <span>
                              {verifiedPegawai.unit_nama}{' '}
                              <span className="text-slate-400">({verifiedPegawai.unit_jenis})</span>
                            </span>
                          </div>
                        </div>
                      </div>

                      {!isAwaitingEmailVerification ? (
                        /* TAHAP 2: Buat Kredensial & Verifikasi Email Firebase */
                        <form onSubmit={handlePrepareVerification} className="space-y-3">
                          <div className="text-xs font-semibold text-slate-700">
                            Langkah 2 — Buat Kredensial &amp; Kirim Verifikasi Email
                          </div>

                          {regError && (
                            <Alert variant="destructive" className="py-2.5 px-3 border-red-200 bg-red-50 text-red-900 rounded-xl">
                              <div className="flex items-start gap-2">
                                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                                <AlertDescription className="text-xs leading-snug">{regError}</AlertDescription>
                              </div>
                            </Alert>
                          )}

                          <div className="space-y-1">
                            <label className="text-[11px] font-semibold text-slate-700">
                              Username <span className="text-red-600">*</span>
                            </label>
                            <div className="relative">
                              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                                <AtSign className="w-3.5 h-3.5" />
                              </div>
                              <Input
                                required
                                minLength={3}
                                maxLength={60}
                                placeholder="contoh: budi_santoso"
                                value={regForm.username}
                                onChange={(e) =>
                                  setRegForm((prev) => ({
                                    ...prev,
                                    username: e.target.value.replace(/[^a-zA-Z0-9_-]/g, ''),
                                  }))
                                }
                                className="h-10 pl-9 rounded-xl text-xs font-mono bg-white select-text"
                              />
                            </div>
                          </div>

                          <div className="space-y-1">
                            <label className="text-[11px] font-semibold text-slate-700">
                              Email Kedinasan (Gmail) <span className="text-red-600">*</span>
                            </label>
                            <div className="relative">
                              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                                <Mail className="w-3.5 h-3.5" />
                              </div>
                              <Input
                                type="email"
                                required
                                placeholder="nama.pegawai@gmail.com"
                                value={regForm.email}
                                onChange={(e) => setRegForm((prev) => ({ ...prev, email: e.target.value }))}
                                className="h-10 pl-9 rounded-xl text-xs bg-white select-text"
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div className="space-y-1">
                              <label className="text-[11px] font-semibold text-slate-700">
                                Kata Sandi <span className="text-red-600">*</span>
                              </label>
                              <div className="relative">
                                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                                  <Lock className="w-3.5 h-3.5" />
                                </div>
                                <Input
                                  type={showRegPass ? 'text' : 'password'}
                                  required
                                  minLength={6}
                                  placeholder="Min. 6 karakter"
                                  value={regForm.password}
                                  onChange={(e) => setRegForm((prev) => ({ ...prev, password: e.target.value }))}
                                  className="h-10 pl-9 pr-9 rounded-xl text-xs bg-white select-text"
                                />
                                <PasswordToggleButton
                                  visible={showRegPass}
                                  onToggle={() => setShowRegPass((prev) => !prev)}
                                />
                              </div>
                            </div>

                            <div className="space-y-1">
                              <label className="text-[11px] font-semibold text-slate-700">
                                Konfirmasi Kata Sandi <span className="text-red-600">*</span>
                              </label>
                              <div className="relative">
                                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                                  <Lock className="w-3.5 h-3.5" />
                                </div>
                                <Input
                                  type={showRegConfirmPass ? 'text' : 'password'}
                                  required
                                  minLength={6}
                                  placeholder="Ulangi kata sandi"
                                  value={regForm.confirmPassword}
                                  onChange={(e) =>
                                    setRegForm((prev) => ({ ...prev, confirmPassword: e.target.value }))
                                  }
                                  className="h-10 pl-9 pr-9 rounded-xl text-xs bg-white select-text"
                                />
                                <PasswordToggleButton
                                  visible={showRegConfirmPass}
                                  onToggle={() => setShowRegConfirmPass((prev) => !prev)}
                                />
                              </div>
                            </div>
                          </div>

                          <Button
                            type="submit"
                            disabled={isPreparingVerification}
                            className="w-full h-11 rounded-xl bg-gradient-to-r from-[#88131B] to-[#6E0E15] hover:brightness-110 text-white font-semibold text-xs shadow-md shadow-[#88131B]/20 cursor-pointer mt-1"
                          >
                            {isPreparingVerification
                              ? 'Menyiapkan Verifikasi Email...'
                              : 'Daftar & Kirim Verifikasi Email'}
                          </Button>
                        </form>
                      ) : (
                        /* LANGKAH 3: Verifikasi Email di Gmail */
                        <div className="bg-white border border-[#E5C96B] rounded-2xl p-5 shadow-xs space-y-4">
                          <div className="flex items-start gap-3">
                            <div className="w-10 h-10 rounded-xl bg-[#FCF8E8] border border-[#E5C96B] text-[#7A5408] flex items-center justify-center shrink-0">
                              <MailCheck className="w-5 h-5" />
                            </div>
                            <div className="space-y-1">
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-extrabold text-slate-900">
                                  Langkah 3 — Verifikasi Email di Gmail
                                </span>
                                <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
                              </div>
                              <p className="text-xs text-slate-600 leading-relaxed">
                                Tautan verifikasi dari Firebase telah dikirim ke{' '}
                                <span className="font-semibold text-slate-900">{regForm.email.trim()}</span>. Buka Gmail Anda dan klik tautan tersebut untuk melanjutkan pengajuan akun.
                              </p>
                            </div>
                          </div>

                          {regError && (
                            <Alert variant="destructive" className="py-2.5 px-3 border-red-200 bg-red-50 text-red-900 rounded-xl">
                              <div className="flex items-start gap-2">
                                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                                <AlertDescription className="text-xs leading-snug">{regError}</AlertDescription>
                              </div>
                            </Alert>
                          )}

                          <div className="space-y-2 pt-1">
                            <Button
                              type="button"
                              disabled={isCheckingVerification}
                              onClick={() => void checkEmailVerificationStatus(true)}
                              className="w-full h-10 rounded-xl bg-gradient-to-r from-[#88131B] to-[#6E0E15] hover:brightness-110 text-white text-xs font-semibold cursor-pointer gap-2"
                            >
                              <RefreshCw className={`w-3.5 h-3.5 ${isCheckingVerification ? 'animate-spin' : ''}`} />
                              {isCheckingVerification ? 'Memeriksa Status...' : 'Saya Sudah Klik Tautan Verifikasi'}
                            </Button>

                            <div className="grid grid-cols-2 gap-2">
                              <Button
                                type="button"
                                variant="outline"
                                disabled={isResendingVerification}
                                onClick={handleResendVerification}
                                className="h-9 rounded-xl text-[11px] font-semibold border-slate-200 text-slate-700 cursor-pointer gap-1.5"
                              >
                                <Send className="w-3 h-3" />
                                {isResendingVerification ? 'Mengirim...' : 'Kirim Ulang Tautan Verifikasi'}
                              </Button>

                              <Button
                                type="button"
                                variant="outline"
                                onClick={handleCancelEmailVerification}
                                className="h-9 rounded-xl text-[11px] font-semibold border-slate-200 text-slate-600 hover:text-red-700 cursor-pointer gap-1.5"
                              >
                                <RotateCcw className="w-3 h-3" />
                                Ganti Email / Batalkan
                              </Button>
                            </div>
                          </div>

                          <p className="text-[11px] text-slate-400 text-center">
                            Sistem memeriksa status verifikasi email Anda secara otomatis setiap 3 detik.
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* ------------------------------------------------------------- */}
      {/* MODAL DEV QUICK SWITCH (7 AKUN DEMO)                          */}
      {/* ------------------------------------------------------------- */}
      <Dialog open={isDevDialogOpen} onOpenChange={setIsDevDialogOpen}>
        <DialogContent className="sm:max-w-xl rounded-2xl p-6">
          <DialogHeader className="space-y-1">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-xl bg-amber-50 text-amber-600">
                <Zap className="w-4 h-4" />
              </div>
              <DialogTitle className="text-lg font-bold text-slate-900">
                Pilih Akun Pengujian Cepat
              </DialogTitle>
            </div>
            <DialogDescription className="text-xs text-slate-500">
              Pilih salah satu profil peran berikut untuk langsung masuk ke sistem SIMRIS tanpa kredensial Firebase.
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 max-h-[60vh] overflow-y-auto">
            {DEV_ACCOUNTS.map((acc) => (
              <button
                key={acc.username}
                type="button"
                disabled={devLoadingUser !== null}
                onClick={() => handleDevLogin(acc.username)}
                className="flex items-center justify-between p-3 rounded-xl border border-slate-200 hover:border-[#88131B]/40 hover:bg-[#FDF2F3]/60 text-left transition group disabled:opacity-50 cursor-pointer"
              >
                <div className="truncate pr-2">
                  <div className="text-xs font-bold text-slate-800 group-hover:text-[#88131B] flex items-center gap-1.5">
                    {acc.label}
                    <span className="text-[10px] font-mono font-normal text-slate-400">
                      {acc.username}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 truncate mt-0.5">
                    {acc.desc}
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-[#88131B] group-hover:translate-x-0.5 transition shrink-0" />
              </button>
            ))}
          </div>

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsDevDialogOpen(false)}
            >
              Tutup
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ------------------------------------------------------------- */}
      {/* MODAL BUAT / LUPA KATA SANDI                                  */}
      {/* ------------------------------------------------------------- */}
      <Dialog open={isResetDialogOpen} onOpenChange={setIsResetDialogOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl p-6">
          <DialogHeader className="space-y-1">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-xl bg-[#FDF2F3] text-[#88131B]">
                <KeyRound className="w-4 h-4" />
              </div>
              <DialogTitle className="text-lg font-bold text-slate-900">
                Buat / Atur Ulang Kata Sandi
              </DialogTitle>
            </div>
            <DialogDescription className="text-xs text-slate-500">
              Masukkan alamat email kedinasan terdaftar. Sistem akan mengirimkan tautan untuk membuat atau menyetel ulang kata sandi Anda.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleResetPassword} className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">Email Akun</label>
              <Input
                type="email"
                required
                placeholder="nama.pegawai@gmail.com"
                value={resetEmail}
                onChange={(e) => setResetEmail(e.target.value)}
                className="h-11 rounded-xl"
              />
            </div>
            <DialogFooter className="gap-2 sm:gap-0 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsResetDialogOpen(false)}
              >
                Batal
              </Button>
              <Button
                type="submit"
                disabled={isResetting}
                size="sm"
                className="bg-[#88131B] hover:bg-[#6E0E15] text-white"
              >
                {isResetting ? 'Mengirim...' : 'Kirim Tautan'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
