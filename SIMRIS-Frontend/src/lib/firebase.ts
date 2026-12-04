import { initializeApp, getApps, type FirebaseApp } from 'firebase/app'
import { getAuth, type Auth } from 'firebase/auth'

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
}

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
  firebaseConfig.authDomain &&
  firebaseConfig.projectId
)

let app: FirebaseApp | null = null
let auth: Auth | null = null

if (isFirebaseConfigured) {
  try {
    app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig)
    auth = getAuth(app)
  } catch (err) {
    console.warn('[Firebase] Gagal menginisialisasi Firebase SDK:', err)
  }
} else {
  // Safe Firebase Init: Tidak melempar error agar aplikasi tetap 100% normal tanpa env Firebase
  console.info('[Firebase] Kredensial Firebase belum diisi di .env.local. Mode Firebase Email/Password akan menampilkan notifikasi panduan, sedangkan Dev Quick Login berfungsi penuh.')
}

export { app, auth }
