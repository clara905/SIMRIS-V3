import React, { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query'
import { api, parseConflictError, parseValidationErrors } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import { LIVE_POLL_FAST, LIVE_POLL_NORMAL, invalidateSimrisDomains } from '@/lib/realtime'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { PaginationBar } from '@/components/shared/PaginationBar'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { toast } from 'sonner'
import {
  UserCheck,
  Users,
  Search,
  Shield,
  Check,
  X,
  History,
  Power,
  PowerOff,
  UserCog,
  Mail,
  Building,
} from 'lucide-react'
import type {
  ApiResponse,
  PaginatedResponse,
  User,
  PengajuanAkunStatus,
  RoleKode,
  UnitOrganisasi,
} from '@/types/simris'
import { sortUnitsHierarchically, formatUnitOptionLabel } from '@/lib/unitSort'

function extractPengajuanFields(item: any) {
  const pegawai = item?.pegawai ?? item?.user?.pegawai ?? null
  const user = item?.user ?? item?.akun ?? null
  const unit =
    item?.unit_penempatan ??
    item?.penempatan_aktif?.unit ??
    item?.active_placement?.unit ??
    item?.user?.pegawai?.active_placement?.unit ??
    item?.user?.pegawai?.penempatan_aktif?.unit ??
    item?.unit_organisasi ??
    null
  const tanggal =
    item?.tanggal_pengajuan ??
    item?.diajukan_pada ??
    item?.dibuat_pada ??
    item?.created_at ??
    null

  return { pegawai, user, unit, tanggal }
}

function formatPengajuanDateTime(tanggal: string | null | undefined): string {
  if (!tanggal) return '-'
  const date = new Date(tanggal)
  if (Number.isNaN(date.getTime())) return '-'
  return date.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export const AdministrasiPenggunaPage: React.FC = () => {
  const { session } = useAuth()
  const queryClient = useQueryClient()
  const role = session?.active_role || 'SUPER_ADMIN'

  const [searchParams, setSearchParams] = useSearchParams()
  const tabParam = searchParams.get('tab')

  // Tab State
  const [activeTab, setActiveTab] = useState<'users' | 'pengajuan'>(
    tabParam === 'pengajuan' ? 'pengajuan' : 'users'
  )

  useEffect(() => {
    if (tabParam === 'pengajuan') {
      setActiveTab('pengajuan')
    } else if (tabParam === 'users') {
      setActiveTab('users')
    }
  }, [tabParam])

  const handleTabChange = (val: string) => {
    const nextTab = val === 'pengajuan' ? 'pengajuan' : 'users'
    setActiveTab(nextTab)
    const nextParams = new URLSearchParams(searchParams)
    if (nextTab === 'pengajuan') {
      nextParams.set('tab', 'pengajuan')
    } else {
      nextParams.delete('tab')
    }
    setSearchParams(nextParams, { replace: true })
  }

  // Tab 1: Pengguna State
  const [userPage, setUserPage] = useState(1)
  const [userSearch, setUserSearch] = useState('')
  const [userRoleFilter, setUserRoleFilter] = useState<string>('ALL')
  const [userUnitFilter, setUserUnitFilter] = useState<string>('ALL')
  const [userStatusFilter, setUserStatusFilter] = useState<string>('ALL')

  // Tab 2: Pengajuan Akun State
  const [pengajuanPage, setPengajuanPage] = useState(1)
  const [pengajuanStatusFilter, setPengajuanStatusFilter] = useState<string>('MENUNGGU')

  // Detail Sheet State
  const [selectedUser, setSelectedUser] = useState<any | null>(null)
  const [isDetailOpen, setIsDetailOpen] = useState(false)

  // Role Assignment Modal State
  const [isRoleModalOpen, setIsRoleModalOpen] = useState(false)
  const [targetUser, setTargetUser] = useState<any | null>(null)
  const [selectedRoleCode, setSelectedRoleCode] = useState<string>('')
  const [selectedUnitScopeId, setSelectedUnitScopeId] = useState<string>('NONE')

  // Approve / Reject Pengajuan Modal State
  const [isApproveOpen, setIsApproveOpen] = useState(false)
  const [isRejectOpen, setIsRejectOpen] = useState(false)
  const [targetPengajuan, setTargetPengajuan] = useState<any | null>(null)
  const [approveRoleCode, setApproveRoleCode] = useState<string>('STAFF')
  const [approveUnitId, setApproveUnitId] = useState<string>('NONE')
  const [approveCatatan, setApproveCatatan] = useState<string>('')
  const [rejectCatatan, setRejectCatatan] = useState<string>('')

  // 1. Fetch Master Roles
  const { data: roles = [] } = useQuery({
    queryKey: ['master-roles'],
    queryFn: async () => {
      const res = await api.get<ApiResponse<any[]>>('/roles')
      return res.data.data
    },
  })

  // 2. Fetch Master Units
  const { data: rawUnits = [] } = useQuery({
    queryKey: ['master-units-for-users'],
    queryFn: async () => {
      const res = await api.get<ApiResponse<UnitOrganisasi[]>>('/unit-organisasi')
      return res.data.data
    },
  })

  const units = React.useMemo(() => sortUnitsHierarchically(rawUnits), [rawUnits])

  // 3. Fetch Users List
  const { data: usersData, isLoading: isUsersLoading } = useQuery({
    queryKey: ['admin-users-list', userPage, userSearch, userRoleFilter, userUnitFilter, userStatusFilter],
    placeholderData: keepPreviousData,
    refetchInterval: LIVE_POLL_FAST,
    queryFn: async () => {
      const params: Record<string, any> = { page: userPage }
      if (userSearch) params.q = userSearch
      if (userRoleFilter !== 'ALL') params.role_code = userRoleFilter
      if (userUnitFilter !== 'ALL') params.unit_id = userUnitFilter
      if (userStatusFilter !== 'ALL') params.aktif = userStatusFilter === 'AKTIF' ? 1 : 0
      const res = await api.get<PaginatedResponse<any>>('/administrasi/pengguna', { params })
      return res.data
    },
  })

  // 4. Fetch Pengajuan Akun List
  const { data: pengajuanData, isLoading: isPengajuanLoading } = useQuery({
    queryKey: ['admin-pengajuan-list', pengajuanPage, pengajuanStatusFilter],
    placeholderData: keepPreviousData,
    refetchInterval: LIVE_POLL_FAST,
    queryFn: async () => {
      const params: Record<string, any> = { page: pengajuanPage }
      if (pengajuanStatusFilter !== 'ALL') params.status = pengajuanStatusFilter
      const res = await api.get<PaginatedResponse<any>>('/administrasi/pengajuan-akun', { params })
      return res.data
    },
  })

  // 5. Fetch Riwayat Role Detail User
  const { data: userRoleHistory = [], isLoading: isRoleHistoryLoading } = useQuery({
    queryKey: ['admin-user-role-history', selectedUser?.id],
    enabled: Boolean(selectedUser?.id),
    placeholderData: keepPreviousData,
    refetchInterval: LIVE_POLL_FAST,
    queryFn: async () => {
      const res = await api.get<ApiResponse<any[]>>(`/administrasi/pengguna/${selectedUser!.id}/role`)
      return res.data.data
    },
  })

  // 6. Mutations
  const assignRoleMutation = useMutation({
    mutationFn: async ({ userId, payload }: { userId: number; payload: any }) => {
      return await api.put(`/administrasi/pengguna/${userId}/role`, payload)
    },
    onSuccess: () => {
      toast.success('Penugasan peran pengguna berhasil diperbarui.')
      invalidateSimrisDomains(queryClient, ['pengguna', 'dashboard', 'auth-me'])
      setIsRoleModalOpen(false)
      setTargetUser(null)
    },
    onError: (err) => {
      const conflict = parseConflictError(err)
      toast.error(conflict.message)
    },
  })

  const toggleUserStatusMutation = useMutation({
    mutationFn: async ({ userId, activate }: { userId: number; activate: boolean }) => {
      const endpoint = activate
        ? `/administrasi/pengguna/${userId}/aktifkan-kembali`
        : `/administrasi/pengguna/${userId}/nonaktifkan`
      return await api.patch(endpoint)
    },
    onSuccess: (_, vars) => {
      toast.success(vars.activate ? 'Akun pengguna berhasil diaktifkan kembali.' : 'Akun pengguna berhasil dinonaktifkan.')
      invalidateSimrisDomains(queryClient, ['pengguna', 'dashboard', 'auth-me'])
    },
    onError: (err) => {
      const conflict = parseConflictError(err)
      toast.error(conflict.message)
    },
  })

  const approvePengajuanMutation = useMutation({
    mutationFn: async ({ id, payload }: { id: number; payload: any }) => {
      return await api.post(`/administrasi/pengajuan-akun/${id}/setujui`, payload)
    },
    onSuccess: () => {
      toast.success('Pengajuan akun telah disetujui. Akun pengguna aktif.')
      invalidateSimrisDomains(queryClient, ['pengajuan-akun', 'pengguna', 'dashboard'])
      setIsApproveOpen(false)
      setTargetPengajuan(null)
    },
    onError: (err) => {
      const conflict = parseConflictError(err)
      toast.error(conflict.message)
    },
  })

  const rejectPengajuanMutation = useMutation({
    mutationFn: async ({ id, payload }: { id: number; payload: any }) => {
      return await api.post(`/administrasi/pengajuan-akun/${id}/tolak`, payload)
    },
    onSuccess: () => {
      toast.success('Pengajuan akun telah ditolak.')
      invalidateSimrisDomains(queryClient, ['pengajuan-akun', 'dashboard'])
      setIsRejectOpen(false)
      setTargetPengajuan(null)
    },
    onError: (err) => {
      const conflict = parseConflictError(err)
      toast.error(conflict.message)
    },
  })

  // Guard RBAC per target user
  const canModifyUser = (target: any) => {
    const targetRole = target?.active_role?.kode || target?.role_code
    if (role === 'SUPER_ADMIN') {
      return targetRole === 'ADMIN_SATKER'
    }
    if (role === 'ADMIN_SATKER') {
      return ['KASATKER', 'KABID', 'KASUB', 'STAFF'].includes(targetRole)
    }
    return false
  }

  const handleOpenAssignRole = (u: any) => {
    setTargetUser(u)
    const currentCode = u.active_role?.kode || (roles.length > 0 ? roles[0].kode : 'STAFF')
    setSelectedRoleCode(currentCode)
    setSelectedUnitScopeId(u.role_scope?.unit_id ? String(u.role_scope.unit_id) : 'NONE')
    setIsRoleModalOpen(true)
  }

  const handleSubmitAssignRole = (e: React.FormEvent) => {
    e.preventDefault()
    if (!targetUser) return
    assignRoleMutation.mutate({
      userId: targetUser.id,
      payload: {
        role_code: selectedRoleCode,
        unit_id: selectedUnitScopeId !== 'NONE' ? Number(selectedUnitScopeId) : null,
      },
    })
  }

  const handleOpenApprove = (p: any) => {
    const { unit } = extractPengajuanFields(p)
    setTargetPengajuan(p)
    setApproveRoleCode(role === 'SUPER_ADMIN' ? 'ADMIN_SATKER' : 'STAFF')
    setApproveUnitId(unit?.id ? String(unit.id) : p?.unit_id ? String(p.unit_id) : 'NONE')
    setApproveCatatan('')
    setIsApproveOpen(true)
  }

  const handleOpenReject = (p: any) => {
    setTargetPengajuan(p)
    setRejectCatatan('')
    setIsRejectOpen(true)
  }

  const handleSubmitApprove = (e: React.FormEvent) => {
    e.preventDefault()
    if (!targetPengajuan) return
    approvePengajuanMutation.mutate({
      id: targetPengajuan.id,
      payload: {
        role_code: approveRoleCode,
        unit_id: approveUnitId !== 'NONE' ? Number(approveUnitId) : null,
        catatan: approveCatatan || null,
      },
    })
  }

  const handleSubmitReject = (e: React.FormEvent) => {
    e.preventDefault()
    if (!targetPengajuan) return
    rejectPengajuanMutation.mutate({
      id: targetPengajuan.id,
      payload: {
        catatan: rejectCatatan,
      },
    })
  }

  const countMenunggu = pengajuanData?.meta?.total ?? 0
  const approveFields = targetPengajuan ? extractPengajuanFields(targetPengajuan) : null
  const rejectFields = targetPengajuan ? extractPengajuanFields(targetPengajuan) : null
  const assignableRoleOptions =
    role === 'SUPER_ADMIN'
      ? roles.filter((r) => r.kode === 'ADMIN_SATKER')
      : role === 'ADMIN_SATKER'
        ? roles.filter((r) => ['KASATKER', 'KABID', 'KASUB', 'STAFF'].includes(r.kode))
        : []
  const approveRoleOptions = assignableRoleOptions

  return (
    <div className="space-y-6">
      {/* HEADER SECTION */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <UserCheck className="w-5 h-5 text-[#88131B]" />
            <h2 className="text-xl font-bold tracking-tight text-slate-900">
              Pengajuan Akun &amp; Pengguna
            </h2>
          </div>
          <p className="text-xs text-slate-500">
            Pusat validasi permohonan akun login kedinasan dan pengelolaan peran pengguna SIMRIS
          </p>
        </div>
      </div>

      {/* 2 TABS UTAMA */}
      <Tabs value={activeTab} onValueChange={handleTabChange}>
        <TabsList className="bg-slate-100 p-1 rounded-xl">
          <TabsTrigger value="users" className="gap-2 text-xs font-semibold">
            <Users className="w-3.5 h-3.5" />
            <span>Daftar Pengguna Aktif</span>
          </TabsTrigger>
          <TabsTrigger value="pengajuan" className="gap-2 text-xs font-semibold relative">
            <UserCheck className="w-3.5 h-3.5" />
            <span>Permohonan Akun Baru</span>
            {countMenunggu > 0 && (
              <Badge variant="accent" className="text-[10px] px-1.5 py-0 font-bold ml-1">
                {countMenunggu}
              </Badge>
            )}
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: DAFTAR PENGGUNA */}
        <TabsContent value="users" className="space-y-4 pt-2">
          {/* Filter Bar Users */}
          <div className="flex flex-col sm:flex-row gap-3 bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                placeholder="Cari username, email, nama atau NIP..."
                value={userSearch}
                onChange={(e) => {
                  setUserSearch(e.target.value)
                  setUserPage(1)
                }}
                className="pl-9 h-9 text-xs"
              />
            </div>

            <div className="w-44">
              <Select
                value={userRoleFilter}
                onValueChange={(val) => {
                  setUserRoleFilter(val)
                  setUserPage(1)
                }}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Semua Peran" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Semua Peran</SelectItem>
                  {roles.map((r) => (
                    <SelectItem key={r.id} value={r.kode}>
                      {r.nama || r.kode}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="w-48">
              <Select
                value={userUnitFilter}
                onValueChange={(val) => {
                  setUserUnitFilter(val)
                  setUserPage(1)
                }}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Semua Unit" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Semua Unit</SelectItem>
                  {units.map((u) => (
                    <SelectItem key={u.id} value={String(u.id)}>
                      {formatUnitOptionLabel(u, false)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="w-36">
              <Select
                value={userStatusFilter}
                onValueChange={(val) => {
                  setUserStatusFilter(val)
                  setUserPage(1)
                }}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Status Aktif" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Semua Status</SelectItem>
                  <SelectItem value="AKTIF">Aktif</SelectItem>
                  <SelectItem value="NONAKTIF">Nonaktif</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Tabel Pengguna */}
          <Card className="border-slate-200 shadow-2xs overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-40">Identitas Akun</TableHead>
                  <TableHead>Pegawai Terkait</TableHead>
                  <TableHead className="w-40">Peran Aktif</TableHead>
                  <TableHead className="w-48">Cakupan Wilayah</TableHead>
                  <TableHead className="w-24">Status</TableHead>
                  <TableHead className="w-32 text-right">Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isUsersLoading ? (
                  <TableRow>
                    <TableCell colSpan={6} className="py-8 text-center text-xs text-slate-400">
                      Memuat daftar pengguna...
                    </TableCell>
                  </TableRow>
                ) : usersData?.data && usersData.data.length > 0 ? (
                  usersData.data.map((u: any) => {
                    const roleCode = u.active_role?.kode || u.role_code || 'STAFF'
                    const unitScope = u.role_scope?.unit_nama || u.unit_nama || '-'
                    const canEdit = canModifyUser(u)
                    return (
                      <TableRow key={u.id}>
                        <TableCell className="text-xs">
                          <div className="font-bold text-slate-900">{u.username}</div>
                          <div className="text-[11px] text-slate-500 font-normal">{u.email}</div>
                        </TableCell>
                        <TableCell className="text-xs">
                          <div className="font-medium text-slate-800">{u.pegawai?.nama || '-'}</div>
                          <div className="text-[10px] text-slate-400 font-mono">
                            {u.pegawai?.nip ? `NIP: ${u.pegawai.nip}` : ''}
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant="accent" className="text-[10px] font-bold">
                            {roleCode}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs text-slate-600 truncate max-w-xs">
                          {unitScope}
                        </TableCell>
                        <TableCell>
                          <StatusBadge status={u.aktif ? 'AKTIF' : 'NONAKTIF'} />
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                setSelectedUser(u)
                                setIsDetailOpen(true)
                              }}
                              className="h-7 w-7 p-0 text-slate-500 hover:text-slate-900"
                              title="Riwayat Peran"
                            >
                              <History className="w-3.5 h-3.5" />
                            </Button>

                            {canEdit && (
                              <>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => handleOpenAssignRole(u)}
                                  className="h-7 w-7 p-0 text-slate-500 hover:text-[#88131B]"
                                  title="Ubah Peran"
                                >
                                  <UserCog className="w-3.5 h-3.5" />
                                </Button>

                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => {
                                    const action = u.aktif ? 'menonaktifkan' : 'mengaktifkan kembali'
                                    if (confirm(`Apakah Anda yakin ingin ${action} akun ${u.username}?`)) {
                                      toggleUserStatusMutation.mutate({ userId: u.id, activate: !u.aktif })
                                    }
                                  }}
                                  className={`h-7 w-7 p-0 ${u.aktif ? 'text-slate-400 hover:text-red-600' : 'text-slate-400 hover:text-green-600'}`}
                                  title={u.aktif ? 'Nonaktifkan Akun' : 'Aktifkan Akun'}
                                >
                                  {u.aktif ? <PowerOff className="w-3.5 h-3.5" /> : <Power className="w-3.5 h-3.5" />}
                                </Button>
                              </>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    )
                  })
                ) : (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-8 text-xs text-slate-400">
                      Tidak ada pengguna yang sesuai dengan kriteria filter.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
            <PaginationBar meta={usersData?.meta} onPageChange={setUserPage} disabled={isUsersLoading} />
          </Card>
        </TabsContent>

        {/* TAB 2: PENGAJUAN AKUN BARU */}
        <TabsContent value="pengajuan" className="space-y-4 pt-2">
          {/* Filter Bar Pengajuan */}
          <div className="flex items-center justify-between bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
            <div className="w-48">
              <Select
                value={pengajuanStatusFilter}
                onValueChange={(val) => {
                  setPengajuanStatusFilter(val)
                  setPengajuanPage(1)
                }}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Semua Permohonan</SelectItem>
                  <SelectItem value="MENUNGGU">Menunggu Persetujuan</SelectItem>
                  <SelectItem value="DISETUJUI">Disetujui</SelectItem>
                  <SelectItem value="DITOLAK">Ditolak</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Tabel Pengajuan */}
          <Card className="border-slate-200 shadow-2xs overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-36">Tanggal Pengajuan</TableHead>
                  <TableHead>Identitas Calon Pengguna</TableHead>
                  <TableHead className="w-48">Unit Yang Dimohon</TableHead>
                  <TableHead className="w-28">Status</TableHead>
                  <TableHead className="w-48 text-right">Tindakan</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isPengajuanLoading ? (
                  <TableRow>
                    <TableCell colSpan={5} className="py-8 text-center text-xs text-slate-400">
                      Memuat daftar permohonan akun...
                    </TableCell>
                  </TableRow>
                ) : pengajuanData?.data && pengajuanData.data.length > 0 ? (
                  pengajuanData.data.map((p: any) => {
                    const isMenunggu = p.status === 'MENUNGGU'
                    const { pegawai, user, unit, tanggal } = extractPengajuanFields(p)
                    return (
                      <TableRow key={p.id}>
                        <TableCell className="text-xs text-slate-600 tabular-nums whitespace-nowrap">
                          {formatPengajuanDateTime(tanggal)}
                        </TableCell>
                        <TableCell className="text-xs space-y-1">
                          <div className="font-bold text-slate-900">
                            {pegawai?.nama || user?.username || '-'}
                          </div>
                          {(pegawai?.nip || pegawai?.jenis_kepegawaian) && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {pegawai?.nip && (
                                <span className="text-[11px] font-mono text-slate-600">
                                  {pegawai.nip}
                                </span>
                              )}
                              {pegawai?.jenis_kepegawaian && (
                                <Badge
                                  variant="outline"
                                  className="text-[10px] px-1.5 py-0 border-slate-200 text-slate-600 bg-slate-50"
                                >
                                  {pegawai.jenis_kepegawaian}
                                </Badge>
                              )}
                            </div>
                          )}
                          {(user?.email || user?.username) && (
                            <div className="text-[11px] text-slate-500">
                              {user?.email || '-'}
                              {user?.username && (
                                <span className="text-slate-400"> &bull; @{user.username}</span>
                              )}
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="text-xs text-slate-700">
                          <div className="font-medium text-slate-800">{unit?.nama || '-'}</div>
                          {(unit?.kode || unit?.jenis) && (
                            <div className="text-[10px] text-slate-400 font-mono">
                              {[unit?.kode, unit?.jenis].filter(Boolean).join(' • ')}
                            </div>
                          )}
                        </TableCell>
                        <TableCell>
                          <StatusBadge status={p.status} />
                        </TableCell>
                        <TableCell className="text-right">
                          {isMenunggu ? (
                            <div className="flex items-center justify-end gap-1.5">
                              <Button
                                size="sm"
                                onClick={() => handleOpenApprove(p)}
                                className="h-7 px-2.5 text-xs bg-green-600 hover:bg-green-700 text-white gap-1"
                              >
                                <Check className="w-3.5 h-3.5" /> Setujui
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => handleOpenReject(p)}
                                className="h-7 px-2.5 text-xs text-red-600 border-red-200 hover:bg-red-50 gap-1"
                              >
                                <X className="w-3.5 h-3.5" /> Tolak
                              </Button>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400 italic">Sudah diproses</span>
                          )}
                        </TableCell>
                      </TableRow>
                    )
                  })
                ) : (
                  <TableRow>
                    <TableCell colSpan={5} className="text-center py-8 text-xs text-slate-400">
                      Tidak ada permohonan akun dengan status tersebut.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
            <PaginationBar meta={pengajuanData?.meta} onPageChange={setPengajuanPage} disabled={isPengajuanLoading} />
          </Card>
        </TabsContent>
      </Tabs>

      {/* MODAL UBAH ROLE PENGGUNA */}
      <Dialog open={isRoleModalOpen} onOpenChange={setIsRoleModalOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl p-6">
          <DialogHeader className="space-y-1">
            <DialogTitle className="text-lg font-bold text-slate-900">
              Ubah Peran &amp; Cakupan Wilayah
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Tetapkan peran wewenang baru untuk akun <strong>{targetUser?.username}</strong>.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmitAssignRole} className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">Pilih Peran Baru</label>
              <Select value={selectedRoleCode} onValueChange={setSelectedRoleCode}>
                <SelectTrigger className="h-10 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {assignableRoleOptions.map((r) => (
                    <SelectItem key={r.id} value={r.kode}>
                      {r.nama || r.kode}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {selectedRoleCode !== 'STAFF' && (
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700">Cakupan Unit Organisasi</label>
                <Select value={selectedUnitScopeId} onValueChange={setSelectedUnitScopeId}>
                  <SelectTrigger className="h-10 text-xs">
                    <SelectValue placeholder="Pilih unit cakupan" />
                  </SelectTrigger>
                  <SelectContent>
                    {units.map((u) => (
                      <SelectItem key={u.id} value={String(u.id)}>
                        {formatUnitOptionLabel(u, true)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setIsRoleModalOpen(false)}>
                Batal
              </Button>
              <Button
                type="submit"
                disabled={assignRoleMutation.isPending}
                size="sm"
                className="bg-[#88131B] hover:bg-[#6E0E15] text-white"
              >
                {assignRoleMutation.isPending ? 'Menyimpan...' : 'Simpan Peran'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL SETUJUI PENGAJUAN AKUN */}
      <Dialog open={isApproveOpen} onOpenChange={setIsApproveOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl p-6">
          <DialogHeader className="space-y-1">
            <DialogTitle className="text-lg font-bold text-slate-900">
              Setujui Permohonan Akun
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Aktifkan akun{' '}
              <strong>
                {approveFields?.pegawai?.nama || approveFields?.user?.email || approveFields?.user?.username || '-'}
              </strong>{' '}
              dengan menetapkan peran yang sesuai.
            </DialogDescription>
          </DialogHeader>

          {approveFields && (
            <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3.5 space-y-1.5 text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">Nama Pegawai</span>
                <span className="font-semibold text-slate-900 text-right">
                  {approveFields.pegawai?.nama || approveFields.user?.username || '-'}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">NIP / NRP</span>
                <span className="font-mono font-semibold text-slate-800">
                  {approveFields.pegawai?.nip || '-'}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">Unit Penempatan</span>
                <span className="font-medium text-slate-700 text-right">
                  {approveFields.unit
                    ? `${approveFields.unit.nama}${approveFields.unit.jenis ? ` (${approveFields.unit.jenis})` : ''}`
                    : '-'}
                </span>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmitApprove} className="space-y-3.5 pt-1">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700">Tetapkan Peran</label>
              <Select value={approveRoleCode} onValueChange={setApproveRoleCode}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {approveRoleOptions.map((r) => (
                    <SelectItem key={r.id} value={r.kode}>
                      {r.nama || r.kode}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700">Unit Organisasi</label>
              <Select value={approveUnitId} onValueChange={setApproveUnitId}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Pilih unit (opsional)" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="NONE">Tanpa Unit Khusus</SelectItem>
                  {units.map((u) => (
                    <SelectItem key={u.id} value={String(u.id)}>
                      {formatUnitOptionLabel(u, true)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700">Catatan Persetujuan (Opsional)</label>
              <Input
                placeholder="Catatan kedinasan atau instruksi awal"
                value={approveCatatan}
                onChange={(e) => setApproveCatatan(e.target.value)}
                className="h-9 text-xs"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setIsApproveOpen(false)}>
                Batal
              </Button>
              <Button
                type="submit"
                disabled={approvePengajuanMutation.isPending}
                size="sm"
                className="bg-green-600 hover:bg-green-700 text-white"
              >
                {approvePengajuanMutation.isPending ? 'Memproses...' : 'Setujui Akun'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL TOLAK PENGAJUAN AKUN */}
      <Dialog open={isRejectOpen} onOpenChange={setIsRejectOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl p-6">
          <DialogHeader className="space-y-1">
            <DialogTitle className="text-lg font-bold text-slate-900">
              Tolak Permohonan Akun
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Wajib menyertakan alasan penolakan bagi pemohon{' '}
              <strong>
                {rejectFields?.pegawai?.nama || rejectFields?.user?.email || rejectFields?.user?.username || '-'}
              </strong>
              .
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmitReject} className="space-y-3.5 pt-2">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700">Alasan Penolakan</label>
              <Input
                required
                placeholder="Contoh: Identitas kepegawaian tidak valid atau belum terdaftar"
                value={rejectCatatan}
                onChange={(e) => setRejectCatatan(e.target.value)}
                className="h-9 text-xs"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setIsRejectOpen(false)}>
                Batal
              </Button>
              <Button
                type="submit"
                disabled={rejectPengajuanMutation.isPending || !rejectCatatan}
                size="sm"
                className="bg-red-600 hover:bg-red-700 text-white"
              >
                {rejectPengajuanMutation.isPending ? 'Menolak...' : 'Tolak Permohonan'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* DRAWER RIWAYAT PERAN DETAIL PENGGUNA */}
      <Sheet open={isDetailOpen} onOpenChange={setIsDetailOpen}>
        <SheetContent className="w-full sm:max-w-md p-6 overflow-y-auto">
          <SheetHeader className="space-y-1 pb-4 border-b border-slate-100">
            <SheetTitle className="text-lg font-bold text-slate-900">
              Detail Akun &amp; Riwayat Peran
            </SheetTitle>
          </SheetHeader>

          {selectedUser && (
            <div className="space-y-6 pt-4">
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200/80 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sm text-slate-900">{selectedUser.username}</span>
                  <StatusBadge status={selectedUser.aktif ? 'AKTIF' : 'NONAKTIF'} />
                </div>
                <div className="text-xs text-slate-500">{selectedUser.email}</div>
                {selectedUser.pegawai && (
                  <div className="pt-2 border-t border-slate-200/60 text-xs text-slate-700">
                    <div>{selectedUser.pegawai.nama}</div>
                    <div className="text-[11px] text-slate-400 font-mono">NIP: {selectedUser.pegawai.nip}</div>
                  </div>
                )}
              </div>

              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700">
                  <History className="w-4 h-4 text-[#88131B]" />
                  <span>Jejak Penugasan Peran</span>
                </div>

                {isRoleHistoryLoading ? (
                  <Skeleton className="h-28 w-full rounded-xl" />
                ) : userRoleHistory.length > 0 ? (
                  <div className="relative pl-6 space-y-3 before:absolute before:left-2 before:top-2 before:bottom-2 before:w-[2px] before:bg-slate-200">
                    {userRoleHistory.map((rh, i) => (
                      <div key={rh.id || i} className="relative space-y-0.5 text-xs">
                        <span className={`absolute -left-6 top-1 w-2.5 h-2.5 rounded-full ${i === 0 ? 'bg-[#88131B] ring-4 ring-[#88131B]/15' : 'bg-slate-300'}`} />
                        <div className="font-bold text-slate-900">
                          {rh.role?.nama || rh.role_kode || rh.role_nama}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {rh.unit_organisasi?.nama || rh.unit_nama || 'Cakupan Terbuka'}
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono">
                          {rh.created_at ? new Date(rh.created_at).toLocaleDateString('id-ID') : '-'}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-xs text-slate-400 italic py-2">
                    Belum ada riwayat perubahan peran.
                  </div>
                )}
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  )
}
