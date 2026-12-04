import React, { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Modal } from '@/components/ui/Modal';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Button } from '@/components/ui/Button';
import { Textarea } from '@/components/ui/Textarea';
import { useAuth } from '@/contexts/AuthContext';
import { documentService } from '@/services/document.service';
import type { SOP } from '@/types/document.types';

// ─── Validation Schema ───────────────────────────────────────────────────────

const schema = z.object({
  kode: z.string().min(1, 'Kode SOP wajib diisi.'),
  judul: z.string().min(1, 'Judul SOP wajib diisi.'),
  deskripsi: z.string().optional().nullable(),
  versi_aktif: z.string().optional().nullable(),
  status: z.enum(['draft', 'aktif', 'revisi', 'nonaktif']),
  tanggal_terakhir_review: z.string().optional().nullable(),
});

type FormValues = z.infer<typeof schema>;

// ─── Options ─────────────────────────────────────────────────────────────────

const STATUS_OPTIONS = [
  { value: 'draft', label: 'Draft' },
  { value: 'aktif', label: 'Aktif' },
  { value: 'revisi', label: 'Revisi' },
  { value: 'nonaktif', label: 'Nonaktif' },
];

// ─── Component ───────────────────────────────────────────────────────────────

interface SOPModalProps {
  open: boolean;
  onClose: () => void;
  initialData: SOP | null;
  onSaved: () => void;
}

export function SOPModal({ open, onClose, initialData, onSaved }: SOPModalProps) {
  const { user } = useAuth();
  const userUnitId = user?.unitId;
  const isEdit = initialData !== null;

  // STAFF users cannot create or edit SOPs (only KABID can)
  const canCreateOrEdit = user?.role?.kode === 'KABID';

  const { register, handleSubmit, reset, setError, formState: { errors, isSubmitting } } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      status: 'draft',
    },
  });

  useEffect(() => {
    if (!canCreateOrEdit && open) {
      setError('kode', { message: 'Hanya role KABID yang dapat membuat atau mengubah SOP.' });
      return;
    }

    if (open && initialData) {
      reset({
        kode: initialData.kode,
        judul: initialData.judul,
        deskripsi: initialData.deskripsi,
        versi_aktif: initialData.versi_aktif,
        status: initialData.status,
        tanggal_terakhir_review: initialData.tanggal_terakhir_review,
      });
    } else if (open) {
      reset({
        status: 'draft',
      });
    }
  }, [open, initialData, reset, canCreateOrEdit, setError]);

  const onSubmit = async (data: FormValues) => {
    // Authorization check: only KABID can create/edit SOPs
    if (user?.role?.kode !== 'KABID') {
      setError('kode', { message: 'Anda tidak memiliki izin untuk membuat atau mengubah SOP. Hanya role KABID yang diizinkan.' });
      return;
    }

    if (!userUnitId) {
      setError('kode', { message: 'Identitas unit tidak ditemukan - silakan login kembali' });
      return;
    }

    try {
      if (isEdit && initialData) {
        // For update: exclude unit_pemilik (service will strip it anyway)
        const payload: Partial<Omit<SOP, 'id' | 'dibuat_pada' | 'diperbarui_pada' | 'unit_pemilik'>> = {
          kode: data.kode,
          judul: data.judul,
          deskripsi: data.deskripsi,
          versi_aktif: data.versi_aktif,
          status: data.status,
          tanggal_terakhir_review: data.tanggal_terakhir_review,
        };
        await documentService.updateSOP(initialData.id, payload, userUnitId);
      } else {
        // For create
        const payload: Omit<SOP, 'id' | 'dibuat_pada' | 'diperbarui_pada' | 'unit_pemilik'> = {
          kode: data.kode,
          judul: data.judul,
          deskripsi: data.deskripsi,
          versi_aktif: data.versi_aktif,
          status: data.status,
          tanggal_terakhir_review: data.tanggal_terakhir_review,
          dibuat_oleh: user?.id || 1,
          dibuat_oleh_nama: user?.email || 'User',
        };
        await documentService.createSOP(payload, userUnitId);
      }
      onSaved();
    } catch (error) {
      if (error instanceof Error && error.message.includes('sudah digunakan')) {
        setError('kode', { message: error.message });
      } else if (error instanceof Error && error.message.includes('akses ditolak')) {
        setError('kode', { message: 'SOP milik unit lain - tidak dapat diubah' });
      } else if (error instanceof Error && error.message.includes('Unit ID required')) {
        setError('kode', { message: 'Kesalahan autorisasi - silakan login kembali' });
      } else {
        throw error;
      }
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? 'Edit SOP' : 'Tambah SOP Baru'}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Batal
          </Button>
          <Button form="sop-form" type="submit" loading={isSubmitting}>
            {isEdit ? 'Simpan Perubahan' : 'Tambah SOP'}
          </Button>
        </>
      }
    >
      <form id="sop-form" onSubmit={handleSubmit(onSubmit)} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {/* Row 1 */}
        <Input 
          label="Kode SOP" 
          required 
          error={errors.kode?.message} 
          {...register('kode')} 
          placeholder="SOP-TI-001" 
        />
        <Select 
          label="Status" 
          required 
          options={STATUS_OPTIONS}
          error={errors.status?.message} 
          {...register('status')} 
        />

        {/* Row 2 */}
        <div className="sm:col-span-2">
          <Input 
            label="Judul SOP" 
            required 
            error={errors.judul?.message} 
            {...register('judul')} 
            placeholder="Prosedur Backup dan Recovery Data" 
          />
        </div>

        {/* Row 3 */}
        <div className="sm:col-span-2">
          <Textarea 
            label="Deskripsi" 
            error={errors.deskripsi?.message} 
            {...register('deskripsi')} 
            placeholder="Deskripsi singkat tentang SOP ini..." 
            rows={3}
          />
        </div>

        {/* Row 4 */}
        <Input 
          label="Versi Aktif" 
          error={errors.versi_aktif?.message} 
          {...register('versi_aktif')} 
          placeholder="2.0" 
        />
        <Input 
          label="Tanggal Review Terakhir" 
          type="date"
          error={errors.tanggal_terakhir_review?.message} 
          {...register('tanggal_terakhir_review')} 
        />

        {/* Info */}
        <div className="sm:col-span-2 p-3 bg-blue-50 dark:bg-blue-900/20 rounded border border-blue-200 dark:border-blue-800">
          <p className="text-xs text-blue-900 dark:text-blue-100">
            ℹ️ <strong>Unit Pemilik:</strong> SOP ini secara otomatis ditetapkan ke unit Anda (Unit {userUnitId}). Anda hanya dapat mengelola SOP milik unit Anda sendiri.
          </p>
        </div>
      </form>
    </Modal>
  );
}
