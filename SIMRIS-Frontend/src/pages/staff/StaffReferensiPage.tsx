import React, { useState } from 'react';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { LIVE_POLL_NORMAL } from '@/lib/realtime';
import { api } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { downloadAuthenticatedFile } from '@/lib/download';
import { toast } from 'sonner';
import { 
  Server, 
  FileText, 
  ShieldCheck, 
  Download, 
  Search, 
  Building2, 
  ExternalLink,
  Layers,
  CheckCircle2,
  AlertCircle
} from 'lucide-react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Skeleton } from '@/components/ui/skeleton';

export const StaffReferensiPage: React.FC = () => {
  const { session } = useAuth();
  const [activeTab, setActiveTab] = useState<'aset' | 'dokumen' | 'kontrol'>('aset');
  const [searchQuery, setSearchQuery] = useState('');

  // 1. QUERY ASET UNIT
  const { data: asetResponse, isLoading: isAsetLoading } = useQuery({
    queryKey: ['staff-aset', searchQuery],
    placeholderData: keepPreviousData,
    refetchInterval: LIVE_POLL_NORMAL,
    queryFn: async () => {
      const res = await api.get('/aset', {
        params: { q: searchQuery || undefined, per_page: 50 },
      });
      return res.data;
    },
    enabled: activeTab === 'aset',
  });

  // 2. QUERY DOKUMEN UNIT
  const { data: dokumenResponse, isLoading: isDokumenLoading } = useQuery({
    queryKey: ['staff-dokumen', searchQuery],
    placeholderData: keepPreviousData,
    refetchInterval: LIVE_POLL_NORMAL,
    queryFn: async () => {
      const res = await api.get('/dokumen', {
        params: { q: searchQuery || undefined, per_page: 50 },
      });
      return res.data;
    },
    enabled: activeTab === 'dokumen',
  });

  // 3. QUERY KONTROL & SOP UNIT
  const { data: kontrolResponse, isLoading: isKontrolLoading } = useQuery({
    queryKey: ['staff-kontrol', searchQuery],
    placeholderData: keepPreviousData,
    refetchInterval: LIVE_POLL_NORMAL,
    queryFn: async () => {
      const res = await api.get('/kontrol-keamanan', {
        params: { q: searchQuery || undefined, per_page: 50 },
      });
      return res.data;
    },
    enabled: activeTab === 'kontrol',
  });

  const { data: sopResponse, isLoading: isSopLoading } = useQuery({
    queryKey: ['staff-sop'],
    placeholderData: keepPreviousData,
    refetchInterval: LIVE_POLL_NORMAL,
    queryFn: async () => {
      const res = await api.get('/sop', { params: { per_page: 50 } });
      return res.data;
    },
    enabled: activeTab === 'kontrol',
  });

  const asetList = asetResponse?.data || [];
  const dokumenList = dokumenResponse?.data || [];
  const kontrolList = kontrolResponse?.data || [];
  const sopList = sopResponse?.data || [];

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Header Banner */}
      <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-[#88131B] uppercase tracking-wider mb-1">
            <Building2 className="w-4 h-4" />
            Unit Organisasi: {session?.role_scope?.unit_nama || 'Unit Kerja Anda'}
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900">Referensi & Inventaris Satker</h1>
          <p className="text-sm text-gray-500 mt-1">
            Katalog aset TIK, arsip dokumen kebijakan resmi, dan standar kontrol operasional di unit Anda.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="text-xs bg-[#C59B27]/10 text-[#88131B] border-[#C59B27]/30 px-3 py-1">
            Akses Referensi Internal
          </Badge>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-gray-200 bg-white px-4 rounded-t-lg shadow-2xs">
        <button
          onClick={() => { setActiveTab('aset'); setSearchQuery(''); }}
          className={`py-3.5 px-4 text-sm font-medium border-b-2 transition-colors flex items-center gap-2 ${
            activeTab === 'aset'
              ? 'border-[#88131B] text-[#88131B]'
              : 'border-transparent text-gray-500 hover:text-gray-700'
          }`}
        >
          <Server className="w-4 h-4" />
          Aset Unit ({asetList.length})
        </button>
        <button
          onClick={() => { setActiveTab('dokumen'); setSearchQuery(''); }}
          className={`py-3.5 px-4 text-sm font-medium border-b-2 transition-colors flex items-center gap-2 ${
            activeTab === 'dokumen'
              ? 'border-[#88131B] text-[#88131B]'
              : 'border-transparent text-gray-500 hover:text-gray-700'
          }`}
        >
          <FileText className="w-4 h-4" />
          Dokumen & Regulasi ({dokumenList.length})
        </button>
        <button
          onClick={() => { setActiveTab('kontrol'); setSearchQuery(''); }}
          className={`py-3.5 px-4 text-sm font-medium border-b-2 transition-colors flex items-center gap-2 ${
            activeTab === 'kontrol'
              ? 'border-[#88131B] text-[#88131B]'
              : 'border-transparent text-gray-500 hover:text-gray-700'
          }`}
        >
          <ShieldCheck className="w-4 h-4" />
          Kontrol Keamanan & SOP
        </button>
      </div>

      {/* Search Bar */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-2.5 text-gray-400" />
          <Input
            placeholder={`Cari ${activeTab}...`}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9 bg-white"
          />
        </div>
      </div>

      {/* TAB 1: ASET UNIT */}
      {activeTab === 'aset' && (
        <Card className="border border-gray-200 shadow-2xs">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-32">Kode Aset</TableHead>
                  <TableHead>Nama Perangkat / Sistem</TableHead>
                  <TableHead className="w-36">Kategori</TableHead>
                  <TableHead className="w-28">Kondisi</TableHead>
                  <TableHead className="w-36">Lokasi</TableHead>
                  <TableHead className="w-28 text-center">Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isAsetLoading ? (
                  <TableRow><TableCell colSpan={6}><Skeleton className="h-24 w-full" /></TableCell></TableRow>
                ) : asetList.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-10 text-gray-500">
                      Tidak ada aset yang terdaftar pada unit organisasi Anda.
                    </TableCell>
                  </TableRow>
                ) : (
                  asetList.map((a: any) => (
                    <TableRow key={a.idx}>
                      <TableCell className="font-mono text-xs font-semibold text-gray-900">
                        {a.kode_aset}
                      </TableCell>
                      <TableCell>
                        <div className="font-medium text-xs text-gray-900">{a.nama}</div>
                        {a.merk && (
                          <div className="text-[11px] text-gray-500">{a.merk} {a.nomor_seri ? `• SN: ${a.nomor_seri}` : ''}</div>
                        )}
                      </TableCell>
                      <TableCell className="text-xs text-gray-600">
                        {a.kategori?.nama || '-'}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={`text-[10px] ${
                            a.kondisi === 'BAIK'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                              : a.kondisi === 'RUSAK_RINGAN'
                              ? 'bg-amber-50 text-amber-700 border-amber-300'
                              : 'bg-rose-50 text-rose-700 border-rose-300'
                          }`}
                        >
                          {a.kondisi}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs text-gray-600">
                        {a.lokasi || '-'}
                      </TableCell>
                      <TableCell className="text-center">
                        <Badge
                          variant="outline"
                          className={`text-[10px] ${
                            a.status === 'AKTIF'
                              ? 'bg-blue-50 text-blue-700 border-blue-300'
                              : 'bg-gray-50 text-gray-600 border-gray-300'
                          }`}
                        >
                          {a.status}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </Card>
      )}

      {/* TAB 2: DOKUMEN UNIT */}
      {activeTab === 'dokumen' && (
        <Card className="border border-gray-200 shadow-2xs">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-32">Nomor Dokumen</TableHead>
                  <TableHead>Judul Dokumen & Regulasi</TableHead>
                  <TableHead className="w-32">Tipe</TableHead>
                  <TableHead className="w-24">Versi</TableHead>
                  <TableHead className="w-36">Tanggal Terbit</TableHead>
                  <TableHead className="w-28 text-right">Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isDokumenLoading ? (
                  <TableRow><TableCell colSpan={6}><Skeleton className="h-24 w-full" /></TableCell></TableRow>
                ) : dokumenList.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-10 text-gray-500">
                      Tidak ada dokumen kebijakan atau pedoman di unit Anda.
                    </TableCell>
                  </TableRow>
                ) : (
                  dokumenList.map((d: any) => (
                    <TableRow key={d.id}>
                      <TableCell className="font-mono text-xs font-semibold text-gray-900">
                        {d.kode || d.nomor_dokumen || '-'}
                      </TableCell>
                      <TableCell>
                        <div className="font-medium text-xs text-gray-900">{d.judul}</div>
                        {d.nama_file_asli && (
                          <div className="text-[11px] text-gray-400 line-clamp-1">{d.nama_file_asli}</div>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="text-[10px] bg-slate-50 text-slate-700">
                          {d.jenis || d.tipe_dokumen || '-'}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs text-gray-600 font-mono">
                        {d.ekstensi ? `.${d.ekstensi}` : d.versi ? `v${d.versi}` : '-'}
                      </TableCell>
                      <TableCell className="text-xs text-gray-500">
                        {(d.dibuat_pada || d.tanggal_berlaku || d.created_at || '').slice(0, 10) || '-'}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            toast.info(`Mengunduh ${d.judul}...`);
                            downloadAuthenticatedFile(`/dokumen/${d.id}/download`, d.judul);
                          }}
                          className="h-8 px-2 text-[#88131B] hover:bg-[#88131B]/10"
                        >
                          <Download className="w-4 h-4 mr-1" /> Unduh
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </Card>
      )}

      {/* TAB 3: KONTROL & SOP */}
      {activeTab === 'kontrol' && (
        <div className="space-y-6">
          {/* Kontrol Keamanan */}
          <Card className="border border-gray-200 shadow-2xs">
            <CardHeader className="py-3 px-4 border-b">
              <CardTitle className="text-sm font-bold text-gray-900">Daftar Kontrol Keamanan Terpasang</CardTitle>
              <CardDescription className="text-xs">
                Mitigasi keamanan informasi yang aktif diterapkan di unit kerja.
              </CardDescription>
            </CardHeader>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-32">Kode Kontrol</TableHead>
                    <TableHead>Nama Kontrol</TableHead>
                    <TableHead className="w-32">Tipe</TableHead>
                    <TableHead className="w-28 text-center">Status</TableHead>
                    <TableHead>Standar Acuan</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isKontrolLoading ? (
                    <TableRow><TableCell colSpan={5}><Skeleton className="h-20 w-full" /></TableCell></TableRow>
                  ) : kontrolList.length === 0 ? (
                    <TableRow><TableCell colSpan={5} className="text-center py-6 text-gray-500">Belum ada kontrol terdaftar</TableCell></TableRow>
                  ) : (
                    kontrolList.map((k: any) => (
                      <TableRow key={k.id}>
                        <TableCell className="font-mono text-xs font-semibold">{k.kode || k.kode_kontrol || '-'}</TableCell>
                        <TableCell>
                          <div className="font-medium text-xs text-gray-900">{k.nama}</div>
                          {k.deskripsi && <div className="text-[11px] text-gray-500 line-clamp-1">{k.deskripsi}</div>}
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className="text-[10px] bg-slate-50 text-slate-700">
                            {k.jenis || k.tipe_kontrol || '-'}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-center">
                          <Badge
                            variant="outline"
                            className={`text-[10px] ${
                              k.aktif !== false
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                                : 'bg-slate-100 text-slate-600 border-slate-300'
                            }`}
                          >
                            {k.aktif !== false ? 'AKTIF' : 'NONAKTIF'}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs text-gray-600">
                          {k.standar?.nama || k.standar_kontrol?.nama || '-'}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </Card>

          {/* Standar Operasional Prosedur (SOP) */}
          <Card className="border border-gray-200 shadow-2xs">
            <CardHeader className="py-3 px-4 border-b">
              <CardTitle className="text-sm font-bold text-gray-900">Standar Operasional Prosedur (SOP)</CardTitle>
              <CardDescription className="text-xs">
                Pedoman operasional standar penanganan insiden dan keamanan sistem.
              </CardDescription>
            </CardHeader>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-32">Nomor SOP</TableHead>
                    <TableHead>Judul SOP</TableHead>
                    <TableHead className="w-24 text-center">Status</TableHead>
                    <TableHead className="w-48">Kategori</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isSopLoading ? (
                    <TableRow><TableCell colSpan={4}><Skeleton className="h-20 w-full" /></TableCell></TableRow>
                  ) : sopList.length === 0 ? (
                    <TableRow><TableCell colSpan={4} className="text-center py-6 text-gray-500">Belum ada SOP aktif</TableCell></TableRow>
                  ) : (
                    sopList.map((s: any) => {
                      const latestVersi = Array.isArray(s.versi) && s.versi.length > 0 ? s.versi[s.versi.length - 1] : null
                      const sopStatus = latestVersi?.status || (s.aktif !== false ? 'AKTIF' : 'NONAKTIF')
                      return (
                        <TableRow key={s.id}>
                          <TableCell className="font-mono text-xs font-semibold">{s.kode || s.nomor_sop || '-'}</TableCell>
                          <TableCell>
                            <div className="font-medium text-xs text-gray-900">{s.judul}</div>
                            {(s.deskripsi || s.tujuan) && (
                              <div className="text-[11px] text-gray-500 line-clamp-1">{s.deskripsi || s.tujuan}</div>
                            )}
                          </TableCell>
                          <TableCell className="text-center">
                            <Badge
                              variant="outline"
                              className={`text-[10px] ${
                                sopStatus === 'AKTIF'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                                  : 'bg-gray-50 text-gray-600 border-gray-300'
                              }`}
                            >
                              {sopStatus}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-xs text-gray-600">
                            {latestVersi ? `Versi ${latestVersi.nomor_versi}` : s.unit?.nama || 'Operasional'}
                          </TableCell>
                        </TableRow>
                      )
                    })
                  )}
                </TableBody>
              </Table>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
};

export default StaffReferensiPage;
