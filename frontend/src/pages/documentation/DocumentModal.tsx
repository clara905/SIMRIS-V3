import React, { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Modal } from '@/components/ui/Modal';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Button } from '@/components/ui/Button';
import { useAuth } from '@/contexts/AuthContext';
import { documentService } from '@/services/document.service';
import type { Dokumen, TipeDokumen } from '@/types/document.types';
import { formatFileSize } from '@/types/document.types';

// ─── Validation Schema ───────────────────────────────────────────────────────

const schema = z.object({
  kode_dokumen: z.string().min(1, 'Kode dokumen wajib diisi.'),
  judul: z.string().min(1, 'Judul dokumen wajib diisi.'),
  tipe_dokumen: z.string().min(1, 'Tipe dokumen wajib dipilih.'),
  nama_file_asli: z.string().optional(),
  ekstensi: z.string().optional(),
  mime_type: z.string().optional().nullable(),
  ukuran_byte: z.coerce.number().min(0).optional(),
});

type FormValues = z.infer<typeof schema>;

// ─── Options ─────────────────────────────────────────────────────────────────

const TIPE_DOKUMEN_OPTIONS = [
  { value: '', label: 'Pilih tipe dokumen...' },
  { value: 'asesmen', label: 'Asesmen' },
  { value: 'penanganan', label: 'Penanganan' },
  { value: 'kondisi_aset', label: 'Kondisi Aset' },
  { value: 'sop', label: 'SOP' },
  { value: 'kontrol', label: 'Kontrol' },
  { value: 'laporan', label: 'Laporan' },
  { value: 'lainnya', label: 'Lainnya' },
];

// ─── Component ───────────────────────────────────────────────────────────────

interface DocumentModalProps {
  open: boolean;
  onClose: () => void;
  initialData: Dokumen | null;
  onSaved: () => void;
}

export function DocumentModal({ open, onClose, initialData, onSaved }: DocumentModalProps) {
  const { user } = useAuth();
  const userUnitId = user?.unit?.id;
  const isEdit = initialData !== null;
  const [selectedFile, setSelectedFile] = React.useState<File | null>(null);

  const { register, handleSubmit, reset, setError, formState: { errors, isSubmitting } } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      tipe_dokumen: 'lainnya',
    },
  });

  useEffect(() => {
    if (open && initialData) {
      reset({
        kode_dokumen: initialData.kode_dokumen,
        judul: initialData.judul,
        tipe_dokumen: initialData.tipe_dokumen,
        nama_file_asli: initialData.nama_file_asli,
        ekstensi: initialData.ekstensi,
        mime_type: initialData.mime_type,
        ukuran_byte: initialData.ukuran_byte,
      });
      setSelectedFile(null);
    } else if (open) {
      reset({
        tipe_dokumen: 'lainnya',
      });
      setSelectedFile(null);
    }
  }, [open, initialData, reset]);

  const onSubmit = async (data: FormValues) => {
    if (!userUnitId) {
      setError('kode_dokumen', { message: 'Identitas unit tidak ditemukan - silakan login kembali' });
      return;
    }

    try {
      const payload: Omit<Dokumen, 'id' | 'diunggah_pada'> = {
        kode_dokumen: data.kode_dokumen,
        judul: data.judul,
        tipe_dokumen: data.tipe_dokumen as TipeDokumen,
        unit_pemilik: userUnitId,
        nama_file_asli: selectedFile?.name || data.nama_file_asli || '',
        ekstensi: selectedFile?.name.split('.').pop() || data.ekstensi || '',
        mime_type: selectedFile?.type || data.mime_type || null,
        ukuran_byte: selectedFile?.size || data.ukuran_byte || 0,
        path_penyimpanan: null,
        checksum: null,
        status_scan: 'pending',
        diunggah_oleh: user?.id || 1,
        diunggah_oleh_nama: user?.email || 'User',
      };

      if (isEdit && initialData) {
        await documentService.update(initialData.id, payload, userUnitId);
      } else {
        await documentService.create(payload, userUnitId);
      }
      onSaved();
    } catch (error) {
      if (error instanceof Error && error.message.includes('sudah digunakan')) {
        setError('kode_dokumen', { message: error.message });
      } else if (error instanceof Error && error.message.includes('akses ditolak')) {
        setError('kode_dokumen', { message: 'Dokumen milik unit lain - tidak dapat diubah' });
      } else {
        throw error;
      }
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? 'Edit Dokumen' : 'Tambah Dokumen Baru'}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Batal
          </Button>
          <Button form="document-form" type="submit" loading={isSubmitting}>
            {isEdit ? 'Simpan Perubahan' : 'Tambah Dokumen'}
          </Button>
        </>
      }
    >
      <form id="document-form" onSubmit={handleSubmit(onSubmit)} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {/* Row 1 */}
        <Input 
          label="Kode Dokumen" 
          required 
          error={errors.kode_dokumen?.message} 
          {...register('kode_dokumen')} 
          placeholder="DOK-ASM-001" 
        />
        <Input 
          label="Judul Dokumen" 
          required 
          error={errors.judul?.message} 
          {...register('judul')} 
          placeholder="Laporan Asesmen Risiko" 
        />

        {/* Row 2 */}
        <Select 
          label="Tipe Dokumen" 
          required 
          options={TIPE_DOKUMEN_OPTIONS}
          error={errors.tipe_dokumen?.message} 
          {...register('tipe_dokumen')} 
        />

        {/* File Upload */}
        <div className="sm:col-span-2">
          <label className="block text-sm font-medium text-text-primary mb-2">
            File Dokumen (Mock - untuk demo)
          </label>
          <input
            type="file"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                setSelectedFile(file);
              }
            }}
            className="block w-full text-sm text-text-muted
              file:mr-4 file:py-2 file:px-4
              file:rounded file:border-0
              file:text-sm file:font-medium
              file:bg-brand/10 file:text-brand
              hover:file:bg-brand/20"
          />
          {selectedFile && (
            <div className="mt-2 p-2 bg-blue-50 rounded border border-blue-200">
              <p className="text-sm text-text-primary">
                <strong>File dipilih:</strong> {selectedFile.name}
              </p>
              <p className="text-xs text-text-muted">
                Ukuran: {formatFileSize(selectedFile.size)} | Tipe: {selectedFile.type}
              </p>
              <p className="text-xs text-blue-700 mt-1">
                ℹ️ File tidak akan disimpan di server (mode mock). Ini adalah demo pengalaman pengguna.
              </p>
            </div>
          )}
        </div>
      </form>
    </Modal>
  );
}
