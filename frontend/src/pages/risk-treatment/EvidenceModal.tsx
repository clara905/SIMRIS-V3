/**
 * Evidence Modal - Evidence Management (BUKTI_PENANGANAN)
 * Create/Delete evidence linking with unit-scoped authorization
 */

import { useEffect, useState } from 'react';
import { X, Plus, Trash2 } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Select';
import { Input } from '@/components/ui/Input';
import { Card } from '@/components/ui/Card';
import { PageLoader } from '@/components/ui/LoadingSpinner';
import { buktiService } from '@/services/penanganan.service';
import { MOCK_DOKUMEN } from '@/services/penanganan.service';
import type { BuktiPenanganan } from '@/types/risk.types';

interface EvidenceModalProps {
  isOpen: boolean;
  onClose: () => void;
  progresId: number;
  userId?: number;
  userUnitId?: number;
  onSuccess?: () => void;
}

export function EvidenceModal({
  isOpen,
  onClose,
  progresId,
  userId,
  userUnitId,
  onSuccess
}: EvidenceModalProps) {
  const [evidence, setEvidence] = useState<BuktiPenanganan[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedDocId, setSelectedDocId] = useState<string>('');
  const [jenisBukti, setJenisBukti] = useState('');
  const [deskripsi, setDeskripsi] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<number | null>(null);

  // Load evidence for this progress record
  useEffect(() => {
    if (!isOpen || !progresId || !userId || !userUnitId) return;

    const loadEvidence = async () => {
      setLoading(true);
      try {
        const data = await buktiService.getByProgres(progresId, userId, userUnitId);
        setEvidence(data);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Gagal memuat bukti');
      } finally {
        setLoading(false);
      }
    };

    loadEvidence();
  }, [isOpen, progresId, userId, userUnitId]);

  const handleAddEvidence = async () => {
    if (!selectedDocId || !jenisBukti || !userId || !userUnitId) {
      setError('Semua field harus diisi');
      return;
    }

    setLoading(true);
    try {
      const newEvidence = await buktiService.create(
        {
          progres_penanganan_id: progresId,
          rencana_penanganan_id: null,
          dokumen_id: parseInt(selectedDocId),
          dokumen_nama: MOCK_DOKUMEN.find(d => d.id === parseInt(selectedDocId))?.nama_file,
          jenis_bukti: jenisBukti,
          deskripsi: deskripsi || null,
          diunggah_oleh: userId,
          diunggah_pada: new Date().toISOString()
        },
        userId,
        userUnitId
      );

      setEvidence([...evidence, newEvidence]);
      setSelectedDocId('');
      setJenisBukti('');
      setDeskripsi('');
      setError(null);
      onSuccess?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menambah bukti');
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteEvidence = async (id: number) => {
    if (!userId || !userUnitId) return;

    setDeleting(id);
    try {
      await buktiService.delete(id, userId, userUnitId);
      setEvidence(evidence.filter(e => e.id !== id));
      setError(null);
      onSuccess?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus bukti');
    } finally {
      setDeleting(null);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose}>
      <div className="w-full max-w-2xl rounded-lg bg-surface p-6">
        {/* Header */}
        <div className="mb-6 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-text-primary">
            Bukti Penanganan (Progres #{progresId})
          </h2>
          <button
            onClick={onClose}
            disabled={loading}
            className="rounded p-1 text-text-secondary hover:bg-surface-muted disabled:opacity-50"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {/* Add Evidence Form */}
        <Card className="mb-6 bg-surface-muted/50 p-4">
          <h3 className="mb-4 text-sm font-medium text-text-primary">Tambah Bukti Baru</h3>
          
          <div className="space-y-3">
            <Select
              label="Dokumen"
              required
              options={MOCK_DOKUMEN.map(d => ({
                value: d.id.toString(),
                label: d.nama_file
              }))}
              value={selectedDocId}
              onChange={(e) => setSelectedDocId(e.target.value)}
              disabled={loading}
            />

            <Select
              label="Jenis Bukti"
              required
              options={[
                { value: 'dokumen_analisis', label: 'Dokumen Analisis' },
                { value: 'screenshot', label: 'Screenshot' },
                { value: 'laporan', label: 'Laporan' },
                { value: 'sertifikat', label: 'Sertifikat' },
                { value: 'lainnya', label: 'Lainnya' }
              ]}
              value={jenisBukti}
              onChange={(e) => setJenisBukti(e.target.value)}
              disabled={loading}
            />

            <Input
              label="Deskripsi (Opsional)"
              value={deskripsi}
              onChange={(e) => setDeskripsi(e.target.value)}
              placeholder="Catatan tentang bukti ini..."
              disabled={loading}
            />

            <Button
              onClick={handleAddEvidence}
              disabled={loading || !selectedDocId || !jenisBukti}
              variant="primary"
              leftIcon={<Plus className="h-4 w-4" />}
            >
              {loading ? 'Menambahkan...' : 'Tambah Bukti'}
            </Button>
          </div>
        </Card>

        {/* Evidence List */}
        <div>
          <h3 className="mb-3 text-sm font-medium text-text-primary">
            Bukti Terlampir ({evidence.length})
          </h3>

          {loading && evidence.length === 0 ? (
            <PageLoader />
          ) : evidence.length === 0 ? (
            <p className="text-sm text-text-muted">Belum ada bukti untuk progres ini</p>
          ) : (
            <div className="space-y-2">
              {evidence.map((item) => (
                <Card key={item.id} className="flex items-center justify-between p-3">
                  <div className="flex-1">
                    <p className="text-sm font-medium text-text-primary">
                      {item.dokumen_nama}
                    </p>
                    <p className="mt-1 text-xs text-text-muted">
                      {item.jenis_bukti}
                      {item.deskripsi && ` - ${item.deskripsi}`}
                    </p>
                  </div>
                  <button
                    onClick={() => handleDeleteEvidence(item.id)}
                    disabled={deleting === item.id}
                    className="rounded p-1 text-text-secondary hover:bg-surface-muted hover:text-status-critical disabled:opacity-50"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </Card>
              ))}
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="mt-6 flex gap-3">
          <Button variant="secondary" onClick={onClose} disabled={loading}>
            Tutup
          </Button>
        </div>
      </div>
    </Modal>
  );
}
