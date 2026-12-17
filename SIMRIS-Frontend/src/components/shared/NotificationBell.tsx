import React, { useState, useEffect, useRef } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { Bell, CheckCheck, Inbox, ExternalLink } from 'lucide-react'
import { toast } from 'sonner'
import { api } from '@/lib/api'
import { LIVE_POLL_NOTIF, SimrisDomain, invalidateSimrisDomains } from '@/lib/realtime'
import { useAuth } from '@/context/AuthContext'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { Button } from '@/components/ui/button'

export interface NotificationItem {
  id: string
  kategori: string
  judul: string
  pesan: string
  waktu: string
  url_executive: string
  url_staff: string
  prioritas: 'TINGGI' | 'SEDANG' | 'RENDAH'
}

function mapNotificationCategoriesToDomains(items: NotificationItem[]): SimrisDomain[] {
  const domains = new Set<SimrisDomain>(['dashboard'])
  items.forEach((item) => {
    const kat = (item.kategori || '').toUpperCase()
    if (kat.includes('ASESMEN') || kat.includes('REVIEW')) {
      domains.add('asesmen')
      domains.add('risiko')
      domains.add('antrean-review')
    }
    if (kat.includes('MITIGASI') || kat.includes('RENCANA')) {
      domains.add('rencana-penanganan')
      domains.add('asesmen')
    }
    if (kat.includes('AKUN')) {
      domains.add('pengajuan-akun')
      domains.add('pengguna')
    }
    if (kat.includes('MUTASI') || kat.includes('PEMINDAHAN')) {
      domains.add('pengajuan-pemindahan')
      domains.add('pegawai')
    }
  })
  return Array.from(domains)
}

export function NotificationBell() {
  const { session } = useAuth()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const user = session?.user
  const activeRole = session?.active_role
  const userId = user?.id ?? 'anonymous'
  const storageKey = `simris_read_notif_${userId}`

  // State daftar ID yang sudah dibaca
  const [readIds, setReadIds] = useState<string[]>(() => {
    try {
      const stored = localStorage.getItem(storageKey)
      const parsed = stored ? JSON.parse(stored) : []
      return Array.isArray(parsed) ? parsed : []
    } catch {
      return []
    }
  })

  // Update readIds dan reset tracker saat user/role berganti
  const seenIdsRef = useRef<Set<string>>(new Set())
  const prevSnapshotIdsRef = useRef<string>('')
  const prevItemsRef = useRef<NotificationItem[]>([])
  const isInitialFetchRef = useRef(true)

  useEffect(() => {
    seenIdsRef.current = new Set()
    prevSnapshotIdsRef.current = ''
    prevItemsRef.current = []
    isInitialFetchRef.current = true
    try {
      const stored = localStorage.getItem(storageKey)
      const parsed = stored ? JSON.parse(stored) : []
      setReadIds(Array.isArray(parsed) ? parsed : [])
    } catch {
      setReadIds([])
    }
  }, [storageKey, activeRole])

  const { data: notifications = [], isLoading: isNotifLoading } = useQuery<NotificationItem[]>({
    queryKey: ['notifikasi', user?.id, activeRole],
    queryFn: async () => {
      const res = await api.get('/notifikasi')
      return Array.isArray(res?.data?.data)
        ? res.data.data
        : Array.isArray(res?.data)
        ? res.data
        : []
    },
    refetchInterval: LIVE_POLL_NOTIF,
    refetchIntervalInBackground: true,
    enabled: !!session?.token && !!user?.id,
  })

  // Periksa perubahan & notifikasi baru saat polling lalu langsung sinkronkan data halaman
  useEffect(() => {
    const currentSignature = notifications.map((n) => n.id).join('|')

    if (isInitialFetchRef.current) {
      notifications.forEach((item) => seenIdsRef.current.add(item.id))
      prevSnapshotIdsRef.current = currentSignature
      prevItemsRef.current = notifications
      isInitialFetchRef.current = false
      return
    }

    // Jika daftar notifikasi berubah (ada item baru masuk atau selesai diproses), sinkronkan domain terkait tanpa reload
    if (currentSignature !== prevSnapshotIdsRef.current) {
      const changedItems = [...notifications, ...prevItemsRef.current]
      const domainsToRefresh = mapNotificationCategoriesToDomains(changedItems)
      prevSnapshotIdsRef.current = currentSignature
      prevItemsRef.current = notifications
      invalidateSimrisDomains(queryClient, domainsToRefresh)
    }

    if (notifications.length === 0) return

    // Cari notifikasi yang belum pernah ada di seenIdsRef dan belum dibaca
    const brandNewItems = notifications.filter(
      (item) => !seenIdsRef.current.has(item.id) && !readIds.includes(item.id)
    )

    if (brandNewItems.length > 0) {
      brandNewItems.forEach((item) => seenIdsRef.current.add(item.id))
      const firstNew = brandNewItems[0]
      if (brandNewItems.length === 1) {
        toast.info(firstNew.judul, {
          description: firstNew.pesan,
        })
      } else {
        toast.info('Notifikasi Baru', {
          description: `Ada ${brandNewItems.length} pemberitahuan baru yang memerlukan perhatian Anda.`,
        })
      }
    }
  }, [notifications, readIds, queryClient])

  const unreadCount = notifications.filter((item) => !readIds.includes(item.id)).length

  const markAsRead = (id: string) => {
    if (readIds.includes(id)) return
    const updated = [...readIds, id]
    setReadIds(updated)
    try {
      localStorage.setItem(storageKey, JSON.stringify(updated))
    } catch (e) {
      console.error('Failed to save read notification to localStorage', e)
    }
  }

  const markAllAsRead = () => {
    const allIds = Array.from(new Set([...readIds, ...notifications.map((n) => n.id)]))
    setReadIds(allIds)
    try {
      localStorage.setItem(storageKey, JSON.stringify(allIds))
    } catch (e) {
      console.error('Failed to save read notifications to localStorage', e)
    }
  }

  const handleItemClick = (item: NotificationItem) => {
    markAsRead(item.id)
    setOpen(false)
    const targetUrl = activeRole === 'STAFF' ? item.url_staff : item.url_executive
    if (targetUrl) {
      navigate(targetUrl)
    }
  }

  const formatRelativeTime = (isoString: string) => {
    try {
      const date = new Date(isoString)
      const now = new Date()
      const diffMs = now.getTime() - date.getTime()
      const diffMins = Math.floor(diffMs / (1000 * 60))
      const diffHours = Math.floor(diffMins / 60)
      const diffDays = Math.floor(diffHours / 24)

      if (diffMins < 1) return 'Baru saja'
      if (diffMins < 60) return `${diffMins}m yang lalu`
      if (diffHours < 24) return `${diffHours}j yang lalu`
      if (diffDays === 1) return 'Kemarin'
      if (diffDays < 7) return `${diffDays} hari lalu`
      return date.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })
    } catch {
      return ''
    }
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="Pemberitahuan Sistem"
          className="relative rounded-full bg-white border border-slate-200/80 p-2 text-slate-600 hover:text-[#7A0C12] hover:border-[#C59B27] transition shadow-2xs cursor-pointer focus:outline-none"
        >
          <Bell className="w-4 h-4" />
          {unreadCount > 0 && (
            <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#7A0C12] px-1 text-[10px] font-bold text-white ring-2 ring-white animate-in zoom-in-50">
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </button>
      </PopoverTrigger>

      <PopoverContent
        align="end"
        sideOffset={8}
        className="w-80 sm:w-96 rounded-3xl p-0 shadow-2xl border border-slate-200/80 bg-white overflow-hidden z-50"
      >
        {/* Header Popover */}
        <div className="flex items-center justify-between px-5 py-3.5 bg-slate-50/70 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-slate-900 tracking-tight">Notifikasi</span>
            {unreadCount > 0 && (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FDF2F3] text-[#7A0C12] border border-[#7A0C12]/10">
                {unreadCount} baru
              </span>
            )}
          </div>
          {unreadCount > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={markAllAsRead}
              className="h-7 px-2 text-[11px] font-medium text-slate-500 hover:text-[#7A0C12] rounded-full flex items-center gap-1 cursor-pointer"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              Tandai semua dibaca
            </Button>
          )}
        </div>

        {/* List Notifikasi */}
        <div className="max-h-[380px] overflow-y-auto divide-y divide-slate-100">
          {isNotifLoading ? (
            <div className="p-4 space-y-3">
              {Array.from({ length: 3 }).map((_, idx) => (
                <div key={idx} className="flex items-start gap-3">
                  <Skeleton className="w-2.5 h-2.5 rounded-full mt-1.5 shrink-0" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-3.5 w-3/4 rounded-md" />
                    <Skeleton className="h-3 w-full rounded-md" />
                  </div>
                </div>
              ))}
            </div>
          ) : notifications.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 px-4 text-center">
              <div className="w-10 h-10 rounded-2xl bg-slate-100 flex items-center justify-center mb-2.5 text-slate-400">
                <Inbox className="w-5 h-5" />
              </div>
              <p className="text-xs font-medium text-slate-700">Tidak ada notifikasi</p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Semua tugas dan telaah Anda saat ini sudah diperbarui.
              </p>
            </div>
          ) : (
            notifications.map((item) => {
              const isRead = readIds.includes(item.id)
              return (
                <div
                  key={item.id}
                  onClick={() => handleItemClick(item)}
                  className={`group relative flex items-start gap-3 p-4 transition-colors cursor-pointer hover:bg-slate-50/80 ${
                    !isRead ? 'bg-[#FFFBFB]/70' : 'bg-white'
                  }`}
                >
                  {/* Titik Status Belum Dibaca */}
                  <div className="pt-1.5 shrink-0">
                    <span
                      className={`block w-2 h-2 rounded-full transition-transform group-hover:scale-125 ${
                        !isRead ? 'bg-[#7A0C12] ring-4 ring-[#7A0C12]/10' : 'bg-slate-200'
                      }`}
                    />
                  </div>

                  {/* Konten Item */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-baseline justify-between gap-2">
                      <p
                        className={`text-xs truncate ${
                          !isRead ? 'font-bold text-slate-900' : 'font-semibold text-slate-700'
                        }`}
                      >
                        {item.judul}
                      </p>
                      <span className="text-[10px] text-slate-400 whitespace-nowrap shrink-0">
                        {formatRelativeTime(item.waktu)}
                      </span>
                    </div>

                    <p className="text-[11px] text-slate-500 line-clamp-2 mt-0.5 leading-relaxed">
                      {item.pesan}
                    </p>

                    <div className="flex items-center gap-2 mt-2">
                      <span
                        className={`inline-block text-[9px] font-bold px-1.5 py-0.5 rounded ${
                          item.prioritas === 'TINGGI'
                            ? 'bg-rose-50 text-rose-700 border border-rose-200/60'
                            : item.prioritas === 'SEDANG'
                            ? 'bg-amber-50 text-amber-700 border border-amber-200/60'
                            : 'bg-emerald-50 text-emerald-700 border border-emerald-200/60'
                        }`}
                      >
                        {item.kategori.replace(/_/g, ' ')}
                      </span>
                      <span className="text-[10px] text-slate-400 font-medium flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity text-[#7A0C12]">
                        Buka <ExternalLink className="w-2.5 h-2.5" />
                      </span>
                    </div>
                  </div>
                </div>
              )
            })
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}
