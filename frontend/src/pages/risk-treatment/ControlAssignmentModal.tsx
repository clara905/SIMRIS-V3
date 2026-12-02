/**
 * Control Assignment Modal - Security Control Management (RISIKO_KONTROL)
 * Create/Update/Delete control assignments with unit-scoped authorization
 */

import { useEffect, useState } from 'react';
import { X, Plus, Pencil, Trash2 } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Select';
import { Card } from '@/components/ui/Card';
import { PageLoader } from '@/components/ui/LoadingSpinner';
import { Badge } from '@/components/ui/Badge';
import { kontrolService } from '@/services/penanganan.service';
import type { RisikoKontrol, KontrolKeamanan } from '@/types/risk.types';

interface ControlAssignmentModalProps {
  isOpen: boolean;
  onClose: () => void;
  riskoId: number;
  userId?: number;
  userUnitId?: number;
  availableControls?: KontrolKeamanan[];
  onSuccess?: () => void;
}

type StatusImplementasi = 'belum_diterapkan' | 'sebagian' | 'penuh';
type Efektivitas = 'rendah' | 'sedang' | 'tinggi';

export function ControlAssignmentModal({
  isOpen,
  onClose,
  riskoId,
  userId,
  userUnitId,
  availableControls = [],
  onSuccess
}: ControlAssignmentModalProps) {
  const [assignments, setAssignments] = useState<RisikoKontrol[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedControlId, setSelectedControlId] = useState<string>('');
  const [status, setStatus] = useState<StatusImplementasi>('belum_diterapkan');
  const [efektivitas, setEfektivitas] = useState<Efektivitas | ''>('');
  const [catatan, setCatatan] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<number | null>(null);

  // Load assignments for this risk
  useEffect(() => {
    if (!isOpen || !riskoId || !userId || !userUnitId) return;

    const loadAssignments = async () => {
      setLoading(true);
      try {
        const data = await kontrolService.getByRisiko(riskoId, userUnitId);
        setAssignments(data);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Gagal memuat kontrol');
      } finally {
        setLoading(false);
      }
    };

    loadAssignments();
  }, [isOpen, riskoId, userId, userUnitId]);

  const handleAddAssignment = async () => {
    if (!selectedControlId || !userId || !userUnitId) {
      setError('Kontrol harus dipilih');
      return;
    }

    setLoading(true);
    try {
      const control = availableControls.find(c => c.id === parseInt(selectedControlId));
      const newAssignment = await kontrolService.create(
        {
          risiko_id: riskoId,
          kontrol_id: parseInt(selectedControlId),
          kontrol_kode: control?.kode,
          kontrol_nama: control?.nama,
          status_implementasi: status,
          efektivitas: efektivitas as Efektivitas | null,
          catatan: catatan || null
        },
        userId,
        userUnitId
      );

      setAssignments([...assignments, newAssignment]);
      setSelectedControlId('');
      setStatus('belum_diterapkan');
      setEfektivitas('');
      setCatatan('');
      setError(null);
      onSuccess?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menambah kontrol');
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteAssignment = async (id: number) => {
    if (!userId || !userUnitId) return;

    setDeleting(id);
    try {
      await kontrolService.delete(id, userId, userUnitId);
      setAssignments(assignments.filter(a => a.id !== id));
      setError(null);
      onSuccess?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus kontrol');
    } finally {
      setDeleting(null);
    }
  };

  const getStatusVariant = (s: StatusImplementasi) => {
    return s === 'penuh' ? 'success' : s === 'sebagian' ? 'warning' : 'neutral';
  };

  const getEfektivitasVariant = (e: Efektivitas | null | undefined) => {
    return e === 'tinggi' ? 'success' : e === 'sedang' ? 'warning' : 'neutral';
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose}>
      <div className="w-full max-w-3xl rounded-lg bg-surface p-6">
        {/* Header */}
        <div className="mb-6 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-text-primary">
            Kontrol Keamanan (Risiko #{riskoId})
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

        {/* Add Assignment Form */}
        <Card className="mb-6 bg-surface-muted/50 p-4">
          <h3 className="mb-4 text-sm font-medium text-text-primary">Tambah Kontrol</h3>
          
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select
              label="Kontrol Keamanan"
              required
              options={availableControls.map(c => ({
                value: c.id.toString(),
                label: `${c.kode} - ${c.nama}`
              }))}
              value={selectedControlId}
              onChange={(e) => setSelectedControlId(e.target.value)}
              disabled={loading}
            />

            <Select
              label="Status Implementasi"
              options={[
                { value: 'belum_diterapkan', label: 'Belum Diterapkan' },
                { value: 'sebagian', label: 'Sebagian' },
                { value: 'penuh', label: 'Penuh' }
              ]}
              value={status}
              onChange={(e) => setStatus(e.target.value as StatusImplementasi)}
              disabled={loading}
            />

            <Select
              label="Efektivitas (Opsional)"
              options={[
                { value: '', label: 'Tidak Dinilai' },
                { value: 'rendah', label: 'Rendah' },
                { value: 'sedang', label: 'Sedang' },
                { value: 'tinggi', label: 'Tinggi' }
              ]}
              value={efektivitas}
              onChange={(e) => setEfektivitas(e.target.value as Efektivitas | '')}
              disabled={loading}
            />

            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-text-primary">
                Catatan (Opsional)
              </label>
              <textarea
                value={catatan}
                onChange={(e) => setCatatan(e.target.value)}
                placeholder="Tambahkan catatan tentang implementasi kontrol..."
                className="mt-1 w-full rounded border border-border bg-surface px-3 py-2 text-sm text-text-primary placeholder-text-muted focus:border-accent-primary focus:outline-none disabled:opacity-50"
                disabled={loading}
                rows={2}
              />
            </div>

            <Button
              onClick={handleAddAssignment}
              disabled={loading || !selectedControlId}
              variant="primary"
              leftIcon={<Plus className="h-4 w-4" />}
              className="sm:col-span-2"
            >
              {loading ? 'Menambahkan...' : 'Tambah Kontrol'}
            </Button>
          </div>
        </Card>

        {/* Assignment List */}
        <div>
          <h3 className="mb-3 text-sm font-medium text-text-primary">
            Kontrol Terassign ({assignments.length})
          </h3>

          {loading && assignments.length === 0 ? (
            <PageLoader />
          ) : assignments.length === 0 ? (
            <p className="text-sm text-text-muted">Belum ada kontrol untuk risiko ini</p>
          ) : (
            <div className="space-y-2">
              {assignments.map((item) => (
                <Card key={item.id} className="p-3">
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <p className="text-sm font-medium text-text-primary">
                        {item.kontrol_kode} - {item.kontrol_nama}
                      </p>
                      <div className="mt-2 flex gap-2 flex-wrap">
                        <Badge variant={getStatusVariant(item.status_implementasi)} size="sm">
                          {item.status_implementasi === 'penuh' ? 'Penuh' :
                           item.status_implementasi === 'sebagian' ? 'Sebagian' : 'Belum'}
                        </Badge>
                        {item.efektivitas && (
                          <Badge variant={getEfektivitasVariant(item.efektivitas)} size="sm">
                            {item.efektivitas === 'tinggi' ? 'Tinggi' :
                             item.efektivitas === 'sedang' ? 'Sedang' : 'Rendah'}
                          </Badge>
                        )}
                      </div>
                      {item.catatan && (
                        <p className="mt-2 text-xs text-text-muted">{item.catatan}</p>
                      )}
                    </div>
                    <button
                      onClick={() => handleDeleteAssignment(item.id)}
                      disabled={deleting === item.id}
                      className="rounded p-1 text-text-secondary hover:bg-surface-muted hover:text-status-critical disabled:opacity-50"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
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
