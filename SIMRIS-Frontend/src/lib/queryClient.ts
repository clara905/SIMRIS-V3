import { QueryClient } from '@tanstack/react-query'
import { setupRealtimeSync } from '@/lib/realtime'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 2000, // 2 detik: data tetap responsif dan selalu segar tanpa reload manual
      refetchOnWindowFocus: true, // Otomatis sinkron saat kembali ke tab/jendela aplikasi
      refetchOnReconnect: true, // Otomatis sync begitu jaringan pulih
      refetchIntervalInBackground: false, // Hemat resource saat tab tidak aktif (kecuali notifikasi penting)
      retry: 1,
    },
  },
})

// Pasang sinkronisasi antar-tab seketika
setupRealtimeSync(queryClient)
