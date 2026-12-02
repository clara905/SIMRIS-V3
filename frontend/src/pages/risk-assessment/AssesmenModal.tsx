import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Modal } from '@/components/ui/Modal';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Button } from '@/components/ui/Button';
import { asesmenService } from '@/services/asesmen.service';
import { useAuth } from '@/contexts/AuthContext';
import type { AsesmenRisiko } from '@/types/risk.types';

// ─── Mock Data for Dropdowns ─────────────────────────────────────────────────

const MOCK_SERI = [
  { value: '1', label: 'Seri Q4 2026' },
];

const MOCK_METODE = [
  { value: '1', label: 'ISO 31000:2018' },
];

const MOCK_UNIT = [
  { value: '1', label: 'Satuan Kerja Utama' },
  { value: '2', label: 'Bidang Keuangan' },
];

const STATUS_OPTIONS = [
  { value: 'draft', label: 'Draft' },
  { value: 'active', label: 'Aktif' },
  { value: 'completed', label: 'Selesai' },
  { value: 'archived', label: 'Arsip' },
];

// ─── Validation Schema ───────────────────────────────────────────────────────

const schema = z.object({
  kode: z.string().min(1, 'Kode wajib diisi.'),
  nama: z.string().min(1, 'Nama asesmen wajib diisi.'),
  deskripsi: z.string().optional().nullable(),
  seri_asesmen_id: z.coerce.number().min(1, 'Seri asesmen wajib dipilih.'),
  versi_metode_risiko_id: z.coerce.number().min(1, 'Metode risiko wajib dipilih.'),
  unit_id: z.coerce.number().min(1, 'Unit wajib dipilih.'),
  status: z.enum(['draft', 'active', 'completed', 'archived']),
});

type FormValues = z.infer<typeof schema>;

// ─── Component ───────────────────────────────────────────────────────────────

interface AssesmenModalProps {
  open: boolean;
  onClose: () => void;
  initialData: AsesmenRisiko | null;
  onSaved: () => void;
}

export function AssesmenModal({ open, onClose, initialData, onSaved }: AssesmenModalProps) {
  const isEdit = initialData !== null;
  const { user } = useAuth();
  const [authError, setAuthError] = useState<string | null>(null);

  // Validate authenticated user
  const hasValidIdentity = user?.id && user?.pegawai?.nama;
  const hasValidUnit = user?.unit?.id;

  // For STAFF role, enforce unit restriction
  const isStaff = user?.role?.kode === 'STAFF';
  const userUnitId = user?.unit?.id;

  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      status: 'draft',
      seri_asesmen_id: 1,
      versi_metode_risiko_id: 1,
      unit_id: userUnitId,  // No fallback - will be undefined if not available
    },
  });

  useEffect(() => {
    if (open && initialData) {
      reset({
        kode: initialData.kode,
        nama: initialData.nama,
        deskripsi: initialData.deskripsi ?? '',
        seri_asesmen_id: initialData.seri_asesmen_id,
        versi_metode_risiko_id: initialData.versi_metode_risiko_id,
        unit_id: initialData.unit_id,
        status: initialData.status,
      });
    } else if (open) {
      reset({
        status: 'draft',
        seri_asesmen_id: 1,
        versi_metode_risiko_id: 1,
        unit_id: userUnitId,
      });
    }
  }, [open, initialData, reset, userUnitId]);

  const onSubmit = async (data: FormValues) => {
    // Clear any previous auth errors
    setAuthError(null);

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

    // For STAFF, validate unit restriction
    if (isStaff && data.unit_id !== userUnitId) {
      setAuthError('Anda hanya dapat membuat asesmen dalam unit Anda sendiri.');
      return;
    }

    try {
      // Build payload with authenticated user identity
      const payload = {
        kode: data.kode,
        nama: data.nama,
        deskripsi: data.deskripsi || null,
        seri_asesmen_id: data.seri_asesmen_id,
        versi_metode_risiko_id: data.versi_metode_risiko_id,
        unit_id: data.unit_id,
        status: data.status,
        dibuat_oleh: user.id,
        dibuat_oleh_nama: user.pegawai!.nama,
      };

      if (isEdit && initialData) {
        // For updates, only send fields that can be changed
        await asesmenService.update(initialData.id, {
          kode: data.kode,
          nama: data.nama,
          deskripsi: data.deskripsi || null,
          seri_asesmen_id: data.seri_asesmen_id,
          versi_metode_risiko_id: data.versi_metode_risiko_id,
          unit_id: data.unit_id,
          status: data.status,
        });
      } else {
        // For creation, include creator information
        await asesmenService.create(payload);
      }
      onSaved();
    } catch (error) {
      setAuthError('Gagal menyimpan asesmen. Silakan coba lagi.');
      console.error('Submit failed:', error);
    }
  };

  // Show auth error message if validation fails
  if (open && (authError || !hasValidIdentity || !hasValidUnit)) {
    return (
      <Modal
        open={open}
        onClose={onClose}
        title="Tidak Dapat Membuat Asesmen"
        size="lg"
        footer={
          <Button variant="secondary" onClick={onClose}>
            Tutup
          </Button>
        }
      >
        <div className="rounded bg-red-50 p-4 text-red-700">
          <p className="font-medium">Kesalahan Validasi</p>
          <p className="mt-2 text-sm">
            {authError ||
              (!hasValidIdentity && 'Identitas pengguna tidak tersedia. Silakan login kembali.') ||
              (!hasValidUnit && 'Unit pengguna tidak tersedia. Hubungi administrator sistem.')}
          </p>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? 'Edit Asesmen Risiko' : 'Tambah Asesmen Risiko Baru'}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Batal
          </Button>
          <Button form="asesmen-form" type="submit" loading={isSubmitting}>
            {isEdit ? 'Simpan Perubahan' : 'Tambah Asesmen'}
          </Button>
        </>
      }
    >
      <form id="asesmen-form" onSubmit={handleSubmit(onSubmit)} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {/* Row 1 */}
        <Input
          label="Kode Asesmen"
          required
          error={errors.kode?.message}
          {...register('kode')}
          placeholder="ASM-2026-001"
        />
        <Input
          label="Nama Asesmen"
          required
          error={errors.nama?.message}
          {...register('nama')}
          placeholder="Asesmen Risiko Keamanan Informasi"
        />

        {/* Row 2 */}
        <Select
          label="Seri Asesmen"
          required
          options={MOCK_SERI}
          error={errors.seri_asesmen_id?.message}
          {...register('seri_asesmen_id')}
        />
        <Select
          label="Metode Risiko"
          required
          options={MOCK_METODE}
          error={errors.versi_metode_risiko_id?.message}
          {...register('versi_metode_risiko_id')}
        />

        {/* Row 3 */}
        {isStaff ? (
          // For STAFF: show unit as read-only text
          <div>
            <label className="mb-2 block text-sm font-medium text-text-primary">
              Unit Organisasi
            </label>
            <div className="rounded border border-border bg-surface-muted px-3 py-2 text-sm text-text-secondary">
              {user?.unit?.nama || 'Unit tidak tersedia'}
            </div>
            <input type="hidden" {...register('unit_id')} value={userUnitId} />
          </div>
        ) : (
          // For non-STAFF: show unit selector
          <Select
            label="Unit Organisasi"
            required
            options={MOCK_UNIT}
            error={errors.unit_id?.message}
            {...register('unit_id')}
          />
        )}
        <Select
          label="Status"
          required
          options={STATUS_OPTIONS}
          error={errors.status?.message}
          {...register('status')}
        />

        {/* Row 4 - Full Width */}
        <div className="sm:col-span-2">
          <Input
            label="Deskripsi"
            error={errors.deskripsi?.message}
            {...register('deskripsi')}
            placeholder="Deskripsi singkat asesmen (opsional)"
          />
        </div>
      </form>
    </Modal>
  );
}
