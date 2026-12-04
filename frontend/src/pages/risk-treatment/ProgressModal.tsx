/**
 * Progress Modal - Create/Edit Progress Records
 * Implements CRUD for PROGRES_PENANGANAN with unit-scoped authorization
 */

import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { X } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Card } from '@/components/ui/Card';
import type { ProgresPenanganan, RencanaPenanganan } from '@/types/risk.types';

// Validation schema for progress
const progressSchema = z.object({
  tanggal_progres: z.string()
    .min(1, 'Tanggal progres harus diisi')
    .refine(val => /^\d{4}-\d{2}-\d{2}$/.test(val), 'Format tanggal tidak valid (YYYY-MM-DD)')
    .refine(val => new Date(val) <= new Date(), 'Tanggal progres tidak boleh di masa depan'),
  deskripsi_progres: z.string()
    .min(10, 'Deskripsi minimal 10 karakter')
    .max(500, 'Deskripsi maksimal 500 karakter')
    .refine(val => val.trim().length >= 10, 'Deskripsi tidak boleh hanya berisi spasi'),
  progres_persen: z.coerce.number()
    .min(0, 'Progres minimal 0%')
    .max(100, 'Progres maksimal 100%')
    .finite('Progres harus berupa angka valid')
    .int('Progres harus berupa angka bulat')
});

type ProgressFormValues = z.infer<typeof progressSchema>;

interface ProgressModalProps {
  isOpen: boolean;
  onClose: () => void;
  plan: RencanaPenanganan | null;
  editingProgress: ProgresPenanganan | null;
  onSubmit: (data: ProgressFormValues, progressId?: number) => Promise<void>;
  isLoading?: boolean;
}

export function ProgressModal({
  isOpen,
  onClose,
  plan,
  editingProgress,
  onSubmit,
  isLoading = false
}: ProgressModalProps) {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
    setValue
  } = useForm<ProgressFormValues>({
    resolver: zodResolver(progressSchema)
  });

  // Prefill form when editing
  useEffect(() => {
    if (editingProgress) {
      setValue('tanggal_progres', editingProgress.tanggal_progres.split('T')[0]);
      setValue('deskripsi_progres', editingProgress.deskripsi_progres);
      setValue('progres_persen', editingProgress.progres_persen);
    } else {
      reset();
    }
  }, [editingProgress, setValue, reset]);

  const handleFormSubmit = async (data: ProgressFormValues) => {
    try {
      // Convert date string to ISO format with time
      const isoDate = new Date(data.tanggal_progres).toISOString();
      await onSubmit(
        { ...data, tanggal_progres: isoDate },
        editingProgress?.id
      );
      reset();
      onClose();
    } catch (error) {
      // Error handling in parent component
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose}>
      <div className="w-full max-w-2xl rounded-lg bg-surface p-6">
        {/* Header */}
        <div className="mb-6 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-text-primary">
            {editingProgress ? 'Edit Progres' : 'Tambah Progres'}
          </h2>
          <button
            onClick={onClose}
            disabled={isLoading}
            className="rounded p-1 text-text-secondary hover:bg-surface-muted disabled:opacity-50"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Plan Info */}
        {plan && (
          <Card className="mb-6 bg-surface-muted/50 p-3">
            <div>
              <p className="text-xs text-text-muted">Rencana Penanganan</p>
              <p className="text-sm font-medium text-text-primary">{plan.nama}</p>
              <p className="mt-1 text-xs text-text-secondary">{plan.deskripsi}</p>
            </div>
          </Card>
        )}

        {/* Form */}
        <form onSubmit={handleSubmit(handleFormSubmit)} className="space-y-4">
          {/* Tanggal Progres */}
          <div>
            <label className="block text-sm font-medium text-text-primary">
              Tanggal Progres *
            </label>
            <Input
              type="date"
              {...register('tanggal_progres')}
              disabled={isLoading}
              className="mt-1"
            />
            {errors.tanggal_progres && (
              <p className="mt-1 text-xs text-status-critical">
                {errors.tanggal_progres.message}
              </p>
            )}
          </div>

          {/* Progres Persen */}
          <div>
            <label className="block text-sm font-medium text-text-primary">
              Progres (%) *
            </label>
            <Input
              type="number"
              min="0"
              max="100"
              step="5"
              {...register('progres_persen')}
              disabled={isLoading}
              className="mt-1"
            />
            {errors.progres_persen && (
              <p className="mt-1 text-xs text-status-critical">
                {errors.progres_persen.message}
              </p>
            )}
          </div>

          {/* Deskripsi Progres */}
          <div>
            <label className="block text-sm font-medium text-text-primary">
              Deskripsi Progres *
            </label>
            <textarea
              {...register('deskripsi_progres')}
              disabled={isLoading}
              className="mt-1 w-full rounded-md border border-border bg-white p-2 text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-brand/20 focus:border-brand disabled:cursor-not-allowed disabled:bg-surface-muted disabled:opacity-60"
              rows={4}
              placeholder="Jelaskan progres penanganan risiko ini"
            />
            {errors.deskripsi_progres && (
              <p className="mt-1 text-xs text-status-critical">
                {errors.deskripsi_progres.message}
              </p>
            )}
          </div>

          {/* Buttons */}
          <div className="flex justify-end gap-2 pt-4 border-t border-border">
            <Button
              variant="secondary"
              onClick={onClose}
              disabled={isLoading}
            >
              Batal
            </Button>
            <Button
              type="submit"
              loading={isLoading}
              disabled={isLoading}
            >
              {editingProgress ? 'Simpan Perubahan' : 'Tambah Progres'}
            </Button>
          </div>
        </form>
      </div>
    </Modal>
  );
}
