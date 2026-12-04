import { QueryClient } from '@tanstack/react-query'
import { setupRealtimeSync } from '@/lib/realtime'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 10000, // 10 detik: hindari refetch berulang saat berpindah fokus cepat
      refetchOnWindowFocus: false, // Hemat beban server; mutasi tetap memicu update instan via invalidateSimrisDomains + BroadcastChannel
      refetchOnReconnect: true, // Otomatis sync begitu jaringan pulih
      refetchIntervalInBackground: false, // Hemat resource saat tab tidak aktif
      retry: 1,
    },
  },
})

// Pasang sinkronisasi antar-tab seketika
setupRealtimeSync(queryClient)
