/**
 * Risk Treatment Page (Penanganan Risiko)
 * 
 * ERD-Compliant implementation following SIMRIS Consolidated ERD:
 * - Displays RENCANA_PENANGANAN (Treatment Plans) for STAFF's Satker
 * - Shows relationships to RISIKO, PROGRES_PENANGANAN, RISIKO_KONTROL, PENANGANAN_SOP
 * - Maintains entity separation as per ERD structure
 * 
 * This is NOT a flattened risk treatment view - each entity is properly separated
 */

import { useEffect, useState, useCallback } from 'react';
import { Plus, Pencil, Trash2, Eye, FileText, Shield, ClipboardCheck, TrendingUp, AlertTriangle } from 'lucide-react';
import { rencanaPenangananService, progresService, kontrolService, sopService } from '@/services/penanganan.service';
import { risikoService } from '@/services/asesmen.service';
import { useAuth } from '@/contexts/AuthContext';
import type {
  RencanaPenanganan,
  ProgresPenanganan,
  RisikoKontrol,
  PenangananSOP,
  Risiko,
  StrategiPenanganan,
  StatusRencana
} from '@/types/risk.types';
import type { BadgeVariant } from '@/types/badge.types';
import { PageHeader } from '@/components/common/PageHeader';
import { SearchInput } from '@/components/common/SearchInput';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { PageLoader } from '@/components/ui/LoadingSpinner';
import { EmptyState } from '@/components/ui/EmptyState';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Select } from '@/components/ui/Select';
import { Modal } from '@/components/ui/Modal';
import { Input } from '@/components/ui/Input';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ProgressModal } from './ProgressModal';
import { EvidenceModal } from './EvidenceModal';
import { ControlAssignmentModal } from './ControlAssignmentModal';
import { PenangananSopModal } from './PenangananSopModal';
import { MOCK_KONTROL_KEAMANAN, MOCK_SOP } from '@/services/penanganan.service';

// ============================================================================
// Type Definitions & Helpers
// ============================================================================

const schema = z.object({
  id_risiko: z.string().min(1, 'Risiko harus dipilih'),
  strategi: z.string().min(1, 'Strategi harus dipilih'),
  deskripsi: z.string()
    .min(1, 'Deskripsi tidak boleh kosong')
    .min(5, 'Deskripsi minimal 5 karakter')
    .refine(val => val.trim().length > 0, 'Deskripsi tidak boleh hanya berisi spasi'),
  tgl_mulai: z.string()
    .min(1, 'Tanggal mulai harus diisi')
    .refine(val => /^\d{4}-\d{2}-\d{2}$/.test(val), 'Format tanggal tidak valid (YYYY-MM-DD)'),
  tgl_target: z.string()
    .min(1, 'Tanggal target harus diisi')
    .refine(val => /^\d{4}-\d{2}-\d{2}$/.test(val), 'Format tanggal tidak valid (YYYY-MM-DD)'),
  pic: z.string()
    .min(1, 'PIC harus diisi')
    .min(3, 'Nama PIC minimal 3 karakter')
    .refine(val => val.trim().length > 0, 'PIC tidak boleh hanya berisi spasi'),
  anggaran: z.coerce.number()
    .min(0, 'Anggaran tidak boleh negatif')
    .finite('Anggaran harus berupa angka valid'),
  status: z.string().min(1, 'Status harus dipilih'),
  catatan: z.string().optional(),
})
  .refine(data => {
    const mulai = new Date(data.tgl_mulai);
    const target = new Date(data.tgl_target);
    return mulai < target;
  }, {
    message: 'Tanggal mulai harus sebelum tanggal target',
    path: ['tgl_target']
  });

type FormValues = z.infer<typeof schema>;

interface TreatmentWithRelations extends RencanaPenanganan {
  risiko?: Risiko;
  progress_items?: ProgresPenanganan[];
  latest_progress?: ProgresPenanganan;
  controls?: RisikoKontrol[];
  sops?: PenangananSOP[];
  computed_progress: number; // Calculated from progress entries
}

function statusVariant(s: StatusRencana): BadgeVariant {
  return {
    belum_mulai: 'neutral',
    sedang_berjalan: 'info',
    selesai: 'success',
    tertunda: 'warning'
  }[s] as BadgeVariant;
}

function statusLabel(s: StatusRencana) {
  return {
    belum_mulai: 'Belum Mulai',
    sedang_berjalan: 'Sedang Berjalan',
    selesai: 'Selesai',
    tertunda: 'Tertunda'
  }[s];
}

function strategiLabel(s: StrategiPenanganan) {
  return {
    mitigasi: 'Mitigasi',
    hindari: 'Hindari',
    transfer: 'Transfer',
    terima: 'Terima'
  }[s];
}

function formatCurrency(value: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
  }).format(value);
}

function formatDate(dateString: string): string {
  return new Date(dateString).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
}

function calculateProgress(progressEntries: ProgresPenanganan[]): number {
  if (progressEntries.length === 0) return 0;
  const latest = progressEntries.sort((a, b) => 
    new Date(b.tgl_progres).getTime() - new Date(a.tgl_progres).getTime()
  )[0];
  return latest?.persen_selesai || 0;
}

function ProgressBar({ value, showLabel = true }: { value: number; showLabel?: boolean }) {
  const color = value >= 100 
    ? 'bg-green-500' 
    : value >= 60 
    ? 'bg-blue-500' 
    : value >= 30 
    ? 'bg-amber-400' 
    : 'bg-red-500';
  
  return (
    <div className="w-28">
      {showLabel && (
        <div className="mb-1 flex items-center justify-between gap-1">
          <span className="text-xs font-medium text-text-secondary">{value}%</span>
        </div>
      )}
      <div className="h-2 w-full rounded-full bg-border">
        <div 
          className={`h-2 rounded-full transition-all ${color}`} 
          style={{ width: `${Math.min(value, 100)}%` }} 
        />
      </div>
    </div>
  );
}

// ============================================================================
// Detail View Component
// ============================================================================

interface DetailViewProps {
  plan: TreatmentWithRelations;
  onClose: () => void;
  onOpenEvidence?: (progresId: number) => void;
  onOpenControl?: (plan: TreatmentWithRelations) => void;
  onOpenSop?: (plan: TreatmentWithRelations) => void;
}

function TreatmentDetailView({ 
  plan, 
  onClose,
  onOpenEvidence,
  onOpenControl,
  onOpenSop
}: DetailViewProps) {
  return (
    <Modal 
      open={true} 
      onClose={onClose} 
      title="Detail Rencana Penanganan" 
      size="xl"
      footer={
        <Button variant="secondary" onClick={onClose}>Tutup</Button>
      }
    >
      <div className="space-y-6">
        {/* Basic Information */}
        <div>
          <h3 className="mb-3 text-sm font-semibold text-text-primary">Informasi Dasar</h3>
          <div className="grid grid-cols-2 gap-4 rounded-lg border border-border bg-surface-muted/30 p-4">
            <div>
              <p className="text-xs text-text-muted">ID Rencana</p>
              <p className="mt-1 text-sm font-medium text-text-primary">{plan.id_rencana}</p>
            </div>
            <div>
              <p className="text-xs text-text-muted">Status</p>
              <div className="mt-1">
                <Badge variant={statusVariant(plan.status)}>{statusLabel(plan.status)}</Badge>
              </div>
            </div>
            <div>
              <p className="text-xs text-text-muted">Strategi</p>
              <div className="mt-1">
                <Badge variant="neutral">{strategiLabel(plan.strategi)}</Badge>
              </div>
            </div>
            <div>
              <p className="text-xs text-text-muted">PIC</p>
              <p className="mt-1 text-sm text-text-primary">{plan.pic}</p>
            </div>
            <div>
              <p className="text-xs text-text-muted">Tanggal Mulai</p>
              <p className="mt-1 text-sm text-text-primary">{formatDate(plan.tgl_mulai)}</p>
            </div>
            <div>
              <p className="text-xs text-text-muted">Tanggal Target</p>
              <p className="mt-1 text-sm text-text-primary">{formatDate(plan.tgl_target)}</p>
            </div>
            <div>
              <p className="text-xs text-text-muted">Anggaran</p>
              <p className="mt-1 text-sm font-medium text-text-primary">{formatCurrency(plan.anggaran)}</p>
            </div>
            <div>
              <p className="text-xs text-text-muted">Progres</p>
              <div className="mt-1">
                <ProgressBar value={plan.computed_progress} />
              </div>
            </div>
          </div>
        </div>

        {/* Risiko Information */}
        {plan.risiko && (
          <div>
            <h3 className="mb-3 text-sm font-semibold text-text-primary">Risiko Terkait</h3>
            <div className="rounded-lg border border-border bg-surface-muted/30 p-4">
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1">
                  <p className="text-sm font-medium text-text-primary">{plan.risiko.kode}</p>
                  <p className="mt-1 text-xs text-text-muted">{plan.risiko.skenario}</p>
                  <div className="mt-2 flex items-center gap-2">
                    <Badge variant="neutral" size="sm">ID: {plan.risiko.id}</Badge>
                    {plan.risiko.ancaman_nama && (
                      <Badge variant="neutral" size="sm">{plan.risiko.ancaman_nama}</Badge>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Description */}
        <div>
          <h3 className="mb-3 text-sm font-semibold text-text-primary">Deskripsi Rencana</h3>
          <div className="rounded-lg border border-border bg-surface-muted/30 p-4">
            <p className="text-sm text-text-secondary">{plan.deskripsi}</p>
            {plan.catatan && (
              <div className="mt-3 border-t border-border pt-3">
                <p className="text-xs font-medium text-text-muted">Catatan:</p>
                <p className="mt-1 text-sm text-text-secondary">{plan.catatan}</p>
              </div>
            )}
          </div>
        </div>

        {/* Progress Timeline */}
        {/* Progress History */}
        {plan.progress_items && plan.progress_items.length > 0 && (
          <div>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-text-primary">
                <TrendingUp className="h-4 w-4" />
                Riwayat Progres ({plan.progress_items.length})
              </h3>
              <Button
                size="sm"
                variant="tertiary"
                onClick={() => {
                  setEditingProgress(null);
                  setSelectedPlanForProgress(plan);
                  setProgressModalOpen(true);
                }}
              >
                <Plus className="h-3 w-3" />
                Tambah
              </Button>
            </div>
            <div className="space-y-2">
              {plan.progress_items
                .sort((a, b) => new Date(b.tanggal_progres).getTime() - new Date(a.tanggal_progres).getTime())
                .map((prog) => (
                  <div key={prog.id} className="rounded-lg border border-border bg-surface-muted/30 p-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex-1">
                        <div className="flex items-center gap-2">
                          <ProgressBar value={prog.progres_persen} showLabel={false} />
                          <span className="text-sm font-medium text-text-primary">{prog.progres_persen}%</span>
                        </div>
                        <p className="mt-2 text-sm text-text-secondary">{prog.deskripsi_progres}</p>
                        <div className="mt-2 flex items-center justify-between text-xs">
                          <span className="text-text-muted">{prog.dicatat_oleh_nama}</span>
                          <span className="text-text-muted">{formatDate(prog.tanggal_progres)}</span>
                        </div>
                      </div>
                      <div className="flex gap-1">
                        <button
                          onClick={() => onOpenEvidence?.(prog.id)}
                          className="rounded p-1 text-text-secondary hover:bg-surface-muted hover:text-accent-primary"
                          title="Bukti"
                        >
                          <FileText className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => {
                            setEditingProgress(prog);
                            setSelectedPlanForProgress(plan);
                            setProgressModalOpen(true);
                          }}
                          className="rounded p-1 text-text-secondary hover:bg-surface-muted"
                          title="Edit"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => setDeleteProgressId(prog.id)}
                          className="rounded p-1 text-text-secondary hover:bg-surface-muted hover:text-status-critical"
                          title="Hapus"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        )}

        {/* Security Controls */}
        {plan.controls && plan.controls.length > 0 && (
          <div>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-text-primary">
                <Shield className="h-4 w-4" />
                Kontrol Keamanan ({plan.controls.length})
              </h3>
              <Button
                size="sm"
                variant="tertiary"
                onClick={() => onOpenControl?.(plan)}
              >
                <Plus className="h-3 w-3" />
                Assign
              </Button>
            </div>
            <div className="grid gap-2">
              {plan.controls.map((ctrl) => (
                <div key={ctrl.id_risiko_kontrol} className="rounded-lg border border-border bg-surface-muted/30 p-3">
                  <div className="flex items-center justify-between">
                    <div className="flex-1">
                      <p className="text-sm font-medium text-text-primary">Control: {ctrl.id_kontrol}</p>
                      <div className="mt-1 flex items-center gap-2">
                        <Badge 
                          variant={
                            ctrl.status_implementasi === 'implemented' ? 'success' :
                            ctrl.status_implementasi === 'in_progress' ? 'info' :
                            'neutral'
                          }
                          size="sm"
                        >
                          {ctrl.status_implementasi === 'implemented' ? 'Implemented' :
                           ctrl.status_implementasi === 'in_progress' ? 'In Progress' :
                           'Planned'}
                        </Badge>
                        {ctrl.efektivitas && (
                          <Badge 
                            variant={
                              ctrl.efektivitas === 'high' ? 'success' :
                              ctrl.efektivitas === 'medium' ? 'warning' :
                              'critical'
                            }
                            size="sm"
                          >
                            Efektivitas: {ctrl.efektivitas}
                          </Badge>
                        )}
                      </div>
                    </div>
                    <span className="text-xs text-text-muted">{ctrl.penanggung_jawab}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* SOPs */}
        {plan.sops && plan.sops.length > 0 && (
          <div>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-text-primary">
                <ClipboardCheck className="h-4 w-4" />
                SOP Terkait ({plan.sops.length})
              </h3>
              <Button
                size="sm"
                variant="tertiary"
                onClick={() => onOpenSop?.(plan)}
              >
                <Plus className="h-3 w-3" />
                Link
              </Button>
            </div>
            <div className="grid gap-2">
              {plan.sops.map((sopLink) => (
                <div key={sopLink.id_penanganan_sop} className="rounded-lg border border-border bg-surface-muted/30 p-3">
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <p className="text-sm font-medium text-text-primary">SOP: {sopLink.id_sop}</p>
                      <p className="mt-1 text-xs text-text-secondary">{sopLink.relevansi}</p>
                      <div className="mt-2">
                        <Badge 
                          variant={
                            sopLink.status_adopsi === 'diterapkan' ? 'success' :
                            sopLink.status_adopsi === 'dalam_review' ? 'info' :
                            'neutral'
                          }
                          size="sm"
                        >
                          {sopLink.status_adopsi === 'diterapkan' ? 'Diterapkan' :
                           sopLink.status_adopsi === 'dalam_review' ? 'Dalam Review' :
                           'Direncanakan'}
                        </Badge>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

// ============================================================================
// Main Component
// ============================================================================

export function RiskTreatmentPage() {
  const { user } = useAuth();
  const [plans, setPlans] = useState<TreatmentWithRelations[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [availableRisks, setAvailableRisks] = useState<Risiko[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [detailView, setDetailView] = useState<TreatmentWithRelations | null>(null);
  const [editTarget, setEditTarget] = useState<RencanaPenanganan | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<RencanaPenanganan | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Progress CRUD states
  const [progressModalOpen, setProgressModalOpen] = useState(false);
  const [selectedPlanForProgress, setSelectedPlanForProgress] = useState<RencanaPenanganan | null>(null);
  const [editingProgress, setEditingProgress] = useState<ProgresPenanganan | null>(null);
  const [deleteProgressId, setDeleteProgressId] = useState<number | null>(null);
  const [progressSaving, setProgressSaving] = useState(false);
  const [progressDeleting, setProgressDeleting] = useState(false);

  // Evidence Modal states
  const [evidenceModalOpen, setEvidenceModalOpen] = useState(false);
  const [selectedProgresIdForEvidence, setSelectedProgresIdForEvidence] = useState<number | null>(null);

  // Control Assignment Modal states
  const [controlModalOpen, setControlModalOpen] = useState(false);
  const [selectedRiskoForControl, setSelectedRiskoForControl] = useState<number | null>(null);

  // SOP Linking Modal states
  const [sopModalOpen, setSopModalOpen] = useState(false);
  const [selectedPlanForSop, setSelectedPlanForSop] = useState<RencanaPenanganan | null>(null);

  // Validate authenticated user identity
  const hasValidIdentity = user?.id && user?.pegawai?.nama;
  const hasValidUnit = user?.unit?.id;

  // Validate user role - only STAFF can access this module
  const isStaff = user?.role?.kode === 'STAFF';
  const hasValidRole = isStaff;

  // Check all authorization requirements
  const isAuthorized = hasValidIdentity && hasValidUnit && hasValidRole;

  // Summary statistics
  const [summary, setSummary] = useState({
    total: 0,
    belum_mulai: 0,
    sedang_berjalan: 0,
    selesai: 0,
    terlambat: 0
  });

  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { 
      status: 'belum_mulai', 
      strategi: 'mitigasi', 
      anggaran: 0 
    },
  });

  const fetchData = useCallback(async () => {
    // Validate STAFF role - block non-STAFF access
    if (!hasValidRole) {
      setAuthError('Hanya pengguna dengan role STAFF yang dapat mengakses modul ini.');
      setLoading(false);
      return;
    }

    // Validate authenticated user identity before fetching
    if (!hasValidIdentity || !hasValidUnit) {
      setAuthError('Identitas atau unit pengguna tidak tersedia. Silakan login kembali.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setAuthError(null);
    try {
      // Fetch treatment plans - pass both userId and userUnitId for unit-scoped filtering
      const plansData = await rencanaPenangananService.getAll(user.id, user.unit!.id);
      
      // Fetch related data for each plan
      const enrichedPlans: TreatmentWithRelations[] = await Promise.all(
        plansData.map(async (plan) => {
          // Risiko ID is number type now
          const [risiko, progressItems, controls, sops] = await Promise.all([
            risikoService.get(plan.risiko_id),
            progresService.getByRencana(plan.id, user.id, user.unit?.id),
            kontrolService.getByRisiko(plan.risiko_id, user.unit?.id),
            sopService.getByRencana(plan.id, user.unit?.id)
          ]);

          return {
            ...plan,
            risiko: risiko || undefined,
            progress_items: progressItems,
            latest_progress: progressItems[0] || undefined,
            controls,
            sops,
            computed_progress: calculateProgress(progressItems)
          };
        })
      );

      setPlans(enrichedPlans);

      // Fetch summary statistics - pass unit for filtering
      const summaryData = await rencanaPenangananService.getSummary(user.id, user.unit!.id);
      setSummary(summaryData);

      // Fetch available risks for form
      const risks = await risikoService.getAll();
      setAvailableRisks(risks);
    } catch (error) {
      console.error('Error fetching treatment plans:', error);
      setAuthError('Gagal memuat data. Silakan coba lagi.');
    } finally {
      setLoading(false);
    }
  }, [user, hasValidIdentity, hasValidUnit, hasValidRole]);

  useEffect(() => { 
    fetchData(); 
  }, [fetchData]);

  // Filter logic
  const filteredPlans = plans.filter((plan) => {
    const matchesSearch = !search || 
      plan.deskripsi.toLowerCase().includes(search.toLowerCase()) ||
      (plan.risiko?.kode && plan.risiko.kode.toLowerCase().includes(search.toLowerCase())) ||
      (plan.risiko?.skenario && plan.risiko.skenario.toLowerCase().includes(search.toLowerCase())) ||
      plan.pic.toLowerCase().includes(search.toLowerCase());
    
    const matchesStatus = !statusFilter || plan.status === statusFilter;
    
    return matchesSearch && matchesStatus;
  });

  const openAdd = () => { 
    setEditTarget(null); 
    reset({ 
      status: 'belum_mulai', 
      strategi: 'mitigasi', 
      anggaran: 0,
      id_risiko: availableRisks[0]?.id.toString() || '',
      deskripsi: '',
      tgl_mulai: '',
      tgl_target: '',
      pic: '',
      catatan: ''
    }); 
    setModalOpen(true); 
  };

  const openEdit = (plan: RencanaPenanganan) => {
    setEditTarget(plan);
    reset({
      id_risiko: plan.id_risiko,
      strategi: plan.strategi,
      deskripsi: plan.deskripsi,
      tgl_mulai: plan.tgl_mulai,
      tgl_target: plan.tgl_target,
      pic: plan.pic,
      anggaran: plan.anggaran,
      status: plan.status,
      catatan: plan.catatan || ''
    });
    setModalOpen(true);
  };

  const onSubmit = async (data: FormValues) => {
    // Clear any previous auth errors
    setAuthError(null);

    // Validate STAFF role
    if (!hasValidRole) {
      setAuthError('Hanya pengguna dengan role STAFF yang dapat melakukan operasi ini.');
      return;
    }

    // Validate authenticated user identity
    if (!hasValidIdentity) {
      setAuthError('Identitas pengguna tidak tersedia. Silakan login kembali.');
      return;
    }

    // Validate user unit assignment
    if (!hasValidUnit) {
      setAuthError('Unit pengguna tidak tersedia. Hubungi administrator sistem.');
      return;
    }

    // Validate that selected risk exists
    const selectedRisk = availableRisks.find(r => r.id.toString() === data.id_risiko);
    if (!selectedRisk) {
      setAuthError('Risiko yang dipilih tidak valid atau tidak dapat diakses.');
      return;
    }

    // Note: Backend MUST validate that Risiko belongs to user's unit
    // Frontend cannot reliably determine risk scope due to data structure

    try {
      const payload = {
        ...data,
        strategi: data.strategi as StrategiPenanganan,
        status: data.status as StatusRencana,
        catatan: data.catatan || null,
        dibuat_oleh: user!.id,
        dibuat_oleh_nama: user!.pegawai!.nama
      };

      if (editTarget) {
        // Update: Backend MUST validate authorization
        await rencanaPenangananService.update(editTarget.id_rencana, {
          id_risiko: data.id_risiko,
          deskripsi: data.deskripsi,
          strategi: data.strategi as StrategiPenanganan,
          status: data.status as StatusRencana,
          catatan: data.catatan || null,
          pic: data.pic,
          tgl_mulai: data.tgl_mulai,
          tgl_target: data.tgl_target,
          anggaran: data.anggaran
        } as Partial<RencanaPenanganan>);
      } else {
        // Create with identity
        await rencanaPenangananService.create(payload as Omit<RencanaPenanganan, 'id_rencana' | 'tgl_buat'>);
      }
      setModalOpen(false);
      await fetchData();
    } catch (error) {
      console.error('Error saving treatment plan:', error);
      setAuthError('Gagal menyimpan rencana penanganan. Silakan coba lagi.');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;

    // Validate STAFF role
    if (!hasValidRole) {
      setAuthError('Hanya pengguna dengan role STAFF yang dapat melakukan operasi ini.');
      return;
    }

    // Validate authenticated user identity
    if (!hasValidIdentity) {
      setAuthError('Identitas pengguna tidak tersedia. Silakan login kembali.');
      return;
    }

    if (!hasValidUnit) {
      setAuthError('Unit pengguna tidak tersedia. Hubungi administrator sistem.');
      return;
    }

    // Note: Backend MUST validate that user is creator or has permission to delete

    setDeleting(true);
    try {
      await rencanaPenangananService.delete(deleteTarget.id_rencana, user!.id);
      setDeleteTarget(null);
      await fetchData();
    } catch (error) {
      console.error('Error deleting treatment plan:', error);
      setAuthError('Gagal menghapus rencana penanganan. Silakan coba lagi.');
    } finally {
      setDeleting(false);
    }
  };

  const openDetail = (plan: TreatmentWithRelations) => {
    setDetailView(plan);
  };

  // ============================================================================
  // Progress CRUD Handlers
  // ============================================================================

  const handleProgressSubmit = async (data: { tanggal_progres: string; deskripsi_progres: string; progres_persen: number }, progressId?: number) => {
    if (!selectedPlanForProgress || !user?.id || !user?.unit?.id) {
      setAuthError('Validasi pengguna gagal. Silakan login kembali.');
      return;
    }

    setProgressSaving(true);
    try {
      const progressData: Omit<ProgresPenanganan, 'id' | 'dicatat_pada'> = {
        rencana_penanganan_id: selectedPlanForProgress.id,
        tanggal_progres: data.tanggal_progres,
        deskripsi_progres: data.deskripsi_progres,
        progres_persen: data.progres_persen,
        dicatat_oleh: user.id,
        dicatat_oleh_nama: user.pegawai?.nama || 'Unknown User'
      };

      if (progressId) {
        // Update existing progress
        await progresService.update(
          progressId,
          progressData,
          user.id,
          user.unit.id
        );
      } else {
        // Create new progress
        await progresService.create(
          progressData,
          user.id,
          user.unit.id
        );
      }

      setProgressModalOpen(false);
      setEditingProgress(null);
      setSelectedPlanForProgress(null);
      await fetchData();
    } catch (error) {
      console.error('Error saving progress:', error);
      setAuthError(error instanceof Error ? error.message : 'Gagal menyimpan progres. Silakan coba lagi.');
    } finally {
      setProgressSaving(false);
    }
  };

  const handleDeleteProgress = async () => {
    if (!deleteProgressId || !user?.id || !user?.unit?.id) {
      return;
    }

    setProgressDeleting(true);
    try {
      await progresService.delete(
        deleteProgressId,
        user.id,
        user.unit.id
      );
      setDeleteProgressId(null);
      await fetchData();
    } catch (error) {
      console.error('Error deleting progress:', error);
      setAuthError(error instanceof Error ? error.message : 'Gagal menghapus progres. Silakan coba lagi.');
    } finally {
      setProgressDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Auth Error Modal */}
      {authError && (
        <Modal
          open={true}
          onClose={() => setAuthError(null)}
          title="Tidak Dapat Mengakses"
          size="lg"
          footer={
            <Button variant="secondary" onClick={() => setAuthError(null)}>
              Tutup
            </Button>
          }
        >
          <div className="rounded bg-red-50 p-4 text-red-700">
            <p className="font-medium">Kesalahan Validasi</p>
            <p className="mt-2 text-sm">{authError}</p>
          </div>
        </Modal>
      )}

      <PageHeader 
        title="Penanganan Risiko" 
        description="Rencana penanganan risiko berdasarkan hasil asesmen dan penilaian"
        action={
          <Button leftIcon={<Plus className="h-4 w-4" />} onClick={openAdd}>
            Rencana Baru
          </Button>
        }
      />

      {/* Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Card padding="md">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-primary-50 p-2.5">
              <FileText className="h-5 w-5 text-primary-600" />
            </div>
            <div>
              <p className="text-xs text-text-muted">Total Rencana</p>
              <p className="text-2xl font-bold text-text-primary">{summary.total}</p>
            </div>
          </div>
        </Card>

        <Card padding="md">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-gray-100 p-2.5">
              <AlertTriangle className="h-5 w-5 text-gray-600" />
            </div>
            <div>
              <p className="text-xs text-text-muted">Belum Mulai</p>
              <p className="text-2xl font-bold text-text-primary">{summary.belum_mulai}</p>
            </div>
          </div>
        </Card>

        <Card padding="md">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-blue-50 p-2.5">
              <TrendingUp className="h-5 w-5 text-blue-600" />
            </div>
            <div>
              <p className="text-xs text-text-muted">Sedang Berjalan</p>
              <p className="text-2xl font-bold text-text-primary">{summary.sedang_berjalan}</p>
            </div>
          </div>
        </Card>

        <Card padding="md">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-green-50 p-2.5">
              <Shield className="h-5 w-5 text-green-600" />
            </div>
            <div>
              <p className="text-xs text-text-muted">Selesai</p>
              <p className="text-2xl font-bold text-text-primary">{summary.selesai}</p>
            </div>
          </div>
        </Card>

        <Card padding="md">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-red-50 p-2.5">
              <AlertTriangle className="h-5 w-5 text-red-600" />
            </div>
            <div>
              <p className="text-xs text-text-muted">Terlambat</p>
              <p className="text-2xl font-bold text-text-primary">{summary.terlambat}</p>
            </div>
          </div>
        </Card>
      </div>

      {/* Main Table */}
      <Card padding="none">
        <div className="flex flex-wrap gap-3 border-b border-border px-5 py-4">
          <SearchInput 
            value={search} 
            onChange={(v) => setSearch(v)} 
            placeholder="Cari rencana atau risiko..." 
            className="w-64" 
          />
          <Select 
            options={[
              { value: '', label: 'Semua Status' }, 
              { value: 'belum_mulai', label: 'Belum Mulai' }, 
              { value: 'sedang_berjalan', label: 'Sedang Berjalan' }, 
              { value: 'selesai', label: 'Selesai' }, 
              { value: 'tertunda', label: 'Tertunda' }
            ]} 
            value={statusFilter} 
            onChange={(e) => setStatusFilter(e.target.value)} 
            className="w-44 h-9 text-sm" 
          />
          <div className="ml-auto text-sm text-text-muted">
            Menampilkan {filteredPlans.length} dari {plans.length} rencana
          </div>
        </div>

        {loading ? (
          <PageLoader />
        ) : filteredPlans.length === 0 ? (
          <EmptyState 
            title={search || statusFilter ? "Tidak ada rencana yang sesuai" : "Belum ada rencana penanganan"} 
            description={search || statusFilter ? "Coba ubah filter pencarian" : "Mulai dengan membuat rencana penanganan risiko"}
            action={!search && !statusFilter ? { label: 'Tambah Rencana', onClick: openAdd } : undefined} 
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-surface-muted">
                  <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-text-secondary">
                    Risiko & Rencana
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-text-secondary">
                    Strategi
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-text-secondary">
                    PIC
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-text-secondary">
                    Periode
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-text-secondary">
                    Anggaran
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-text-secondary">
                    Progres
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-text-secondary">
                    Status
                  </th>
                  <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-text-secondary">
                    Aksi
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredPlans.map((plan) => (
                  <tr key={plan.id_rencana} className="hover:bg-surface-muted/50">
                    <td className="px-5 py-3.5">
                      {plan.risiko && (
                        <p className="text-xs text-text-muted">{plan.risiko.kode}</p>
                      )}
                      <p className="mt-1 font-medium text-text-primary">{plan.deskripsi}</p>
                      <div className="mt-1 flex items-center gap-2">
                        {plan.progress_items && plan.progress_items.length > 0 && (
                          <span className="text-xs text-text-muted">
                            {plan.progress_items.length} update
                          </span>
                        )}
                        {plan.controls && plan.controls.length > 0 && (
                          <span className="text-xs text-text-muted">
                            • {plan.controls.length} kontrol
                          </span>
                        )}
                        {plan.sops && plan.sops.length > 0 && (
                          <span className="text-xs text-text-muted">
                            • {plan.sops.length} SOP
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <Badge variant="neutral">{strategiLabel(plan.strategi)}</Badge>
                    </td>
                    <td className="px-4 py-3.5 text-text-secondary">
                      {plan.pic}
                    </td>
                    <td className="px-4 py-3.5 text-text-secondary">
                      <div className="text-xs">
                        <div>{formatDate(plan.tgl_mulai)}</div>
                        <div className="text-text-muted">s/d {formatDate(plan.tgl_target)}</div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-text-secondary">
                      <span className="text-xs">{formatCurrency(plan.anggaran)}</span>
                    </td>
                    <td className="px-4 py-3.5">
                      <ProgressBar value={plan.computed_progress} />
                    </td>
                    <td className="px-4 py-3.5">
                      <Badge variant={statusVariant(plan.status)}>
                        {statusLabel(plan.status)}
                      </Badge>
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <div className="flex justify-end gap-1">
                        <button 
                          onClick={() => openDetail(plan)} 
                          className="rounded p-1.5 text-text-muted hover:bg-surface-muted"
                          title="Lihat detail"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        <button 
                          onClick={() => openEdit(plan)} 
                          className="rounded p-1.5 text-text-muted hover:bg-surface-muted"
                          title="Edit"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button 
                          onClick={() => setDeleteTarget(plan)} 
                          className="rounded p-1.5 text-text-muted hover:bg-red-50 hover:text-status-error"
                          title="Hapus"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Add/Edit Modal */}
      <Modal 
        open={modalOpen} 
        onClose={() => !isSubmitting && setModalOpen(false)} 
        title={editTarget ? 'Edit Rencana Penanganan' : 'Rencana Penanganan Baru'} 
        size="lg"
        persistent={isSubmitting}
        footer={
          <>
            {authError && (
              <div className="mr-auto text-xs text-status-error">
                {authError}
              </div>
            )}
            <Button variant="secondary" onClick={() => setModalOpen(false)} disabled={isSubmitting}>
              Batal
            </Button>
            <Button form="treatment-form" type="submit" loading={isSubmitting}>
              {editTarget ? 'Simpan Perubahan' : 'Buat Rencana'}
            </Button>
          </>
        }
      >
        <form id="treatment-form" onSubmit={handleSubmit(onSubmit)} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Select 
              label="Risiko" 
              required 
              options={availableRisks.map(r => ({ 
                value: r.id.toString(),
                label: `${r.kode} - ${r.skenario?.substring(0, 50)}...` 
              }))}
              error={errors.id_risiko?.message} 
              disabled={isSubmitting}
              {...register('id_risiko')} 
            />
          </div>

          <div className="sm:col-span-2">
            <Input 
              label="Deskripsi Rencana Penanganan" 
              required 
              error={errors.deskripsi?.message} 
              disabled={isSubmitting}
              {...register('deskripsi')} 
              placeholder="Jelaskan rencana penanganan yang akan dilakukan"
            />
          </div>

          <Select 
            label="Strategi Penanganan" 
            required 
            options={[
              { value: 'mitigasi', label: 'Mitigasi - Mengurangi dampak/kemungkinan' }, 
              { value: 'hindari', label: 'Hindari - Menghindari risiko sepenuhnya' }, 
              { value: 'transfer', label: 'Transfer - Mengalihkan risiko ke pihak lain' }, 
              { value: 'terima', label: 'Terima - Menerima risiko tanpa tindakan' }
            ]} 
            error={errors.strategi?.message} 
            disabled={isSubmitting}
            {...register('strategi')} 
          />

          <Input 
            label="PIC (Penanggung Jawab)" 
            required 
            error={errors.pic?.message} 
            disabled={isSubmitting}
            {...register('pic')} 
            placeholder="Nama/ID PIC"
          />

          <Input 
            label="Tanggal Mulai" 
            type="date" 
            required 
            error={errors.tgl_mulai?.message} 
            disabled={isSubmitting}
            {...register('tgl_mulai')} 
          />

          <Input 
            label="Tanggal Target Selesai" 
            type="date" 
            required 
            error={errors.tgl_target?.message} 
            disabled={isSubmitting}
            {...register('tgl_target')} 
          />

          <Input 
            label="Anggaran (Rp)" 
            type="number" 
            required 
            error={errors.anggaran?.message} 
            disabled={isSubmitting}
            {...register('anggaran')} 
            placeholder="0"
          />

          <Select 
            label="Status" 
            required 
            options={[
              { value: 'belum_mulai', label: 'Belum Mulai' }, 
              { value: 'sedang_berjalan', label: 'Sedang Berjalan' }, 
              { value: 'selesai', label: 'Selesai' }, 
              { value: 'tertunda', label: 'Tertunda' }
            ]} 
            error={errors.status?.message} 
            disabled={isSubmitting}
            {...register('status')} 
          />

          <div className="sm:col-span-2">
            <Input 
              label="Catatan (Opsional)" 
              error={errors.catatan?.message} 
              disabled={isSubmitting}
              {...register('catatan')} 
              placeholder="Catatan tambahan tentang rencana ini"
            />
          </div>
        </form>
      </Modal>

      {/* Detail View Modal */}
      {detailView && (
        <TreatmentDetailView 
          plan={detailView} 
          onClose={() => setDetailView(null)}
          onOpenEvidence={(progresId) => {
            setSelectedProgresIdForEvidence(progresId);
            setEvidenceModalOpen(true);
          }}
          onOpenControl={(plan) => {
            setSelectedRiskoForControl(plan.risiko_id);
            setControlModalOpen(true);
          }}
          onOpenSop={(plan) => {
            setSelectedPlanForSop(plan);
            setSopModalOpen(true);
          }}
        />
      )}

      {/* Delete Confirmation */}
      <ConfirmDialog 
        open={!!deleteTarget} 
        title="Hapus Rencana Penanganan" 
        message={`Yakin menghapus rencana penanganan "${deleteTarget?.deskripsi}"? Tindakan ini tidak dapat dibatalkan.`} 
        confirmLabel="Hapus" 
        loading={deleting} 
        onConfirm={handleDelete} 
        onCancel={() => setDeleteTarget(null)} 
      />

      {/* Progress Modal - Create/Edit */}
      <ProgressModal
        isOpen={progressModalOpen}
        onClose={() => {
          setProgressModalOpen(false);
          setEditingProgress(null);
          setSelectedPlanForProgress(null);
        }}
        plan={selectedPlanForProgress}
        editingProgress={editingProgress}
        onSubmit={handleProgressSubmit}
        isLoading={progressSaving}
      />

      {/* Delete Progress Confirmation */}
      {deleteProgressId !== null && (
        <ConfirmDialog
          open={deleteProgressId !== null}
          title="Hapus Progres"
          message="Apakah Anda yakin ingin menghapus catatan progres ini? Tindakan ini tidak dapat dibatalkan."
          confirmText="Hapus"
          cancelText="Batal"
          isDanger
          isLoading={progressDeleting}
          onConfirm={handleDeleteProgress}
          onCancel={() => setDeleteProgressId(null)}
        />
      )}

      {/* Evidence Modal */}
      {selectedProgresIdForEvidence !== null && (
        <EvidenceModal
          isOpen={evidenceModalOpen}
          onClose={() => {
            setEvidenceModalOpen(false);
            setSelectedProgresIdForEvidence(null);
          }}
          progresId={selectedProgresIdForEvidence}
          userId={user?.id}
          userUnitId={user?.unit?.id}
          onSuccess={() => fetchData()}
        />
      )}

      {/* Control Assignment Modal */}
      {selectedRiskoForControl !== null && (
        <ControlAssignmentModal
          isOpen={controlModalOpen}
          onClose={() => {
            setControlModalOpen(false);
            setSelectedRiskoForControl(null);
          }}
          riskoId={selectedRiskoForControl}
          userId={user?.id}
          userUnitId={user?.unit?.id}
          availableControls={MOCK_KONTROL_KEAMANAN}
          onSuccess={() => fetchData()}
        />
      )}

      {/* SOP Linking Modal */}
      {selectedPlanForSop && (
        <PenangananSopModal
          isOpen={sopModalOpen}
          onClose={() => {
            setSopModalOpen(false);
            setSelectedPlanForSop(null);
          }}
          rencanaId={selectedPlanForSop.id}
          userId={user?.id}
          userUnitId={user?.unit?.id}
          availableSops={MOCK_SOP}
          onSuccess={() => fetchData()}
        />
      )}
    </div>
  );
}
