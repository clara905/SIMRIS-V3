/**
 * SOP Linking Modal - Standard Operating Procedure Linking (PENANGANAN_SOP)
 * Create/Update/Delete SOP links with unit-scoped authorization
 */

import { useEffect, useState } from 'react';
import { X, Plus, Pencil, Trash2 } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Select';
import { Input } from '@/components/ui/Input';
import { Card } from '@/components/ui/Card';
import { PageLoader } from '@/components/ui/LoadingSpinner';
import { sopService } from '@/services/penanganan.service';
import type { PenangananSOP, SOP } from '@/types/risk.types';

interface PenangananSopModalProps {
  isOpen: boolean;
  onClose: () => void;
  rencanaId: number;
  userId?: number;
  userUnitId?: number;
  availableSops?: SOP[];
  onSuccess?: () => void;
}

export function PenangananSopModal({
  isOpen,
  onClose,
  rencanaId,
  userId,
  userUnitId,
  availableSops = [],
  onSuccess
}: PenangananSopModalProps) {
  const [links, setLinks] = useState<PenangananSOP[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedSopId, setSelectedSopId] = useState<string>('');
  const [relevansi, setRelevansi] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<number | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingRelevansi, setEditingRelevansi] = useState('');

  // Load SOP links for this plan
  useEffect(() => {
    if (!isOpen || !rencanaId || !userId || !userUnitId) return;

    const loadLinks = async () => {
      setLoading(true);
      try {
        const data = await sopService.getByRencana(rencanaId, userUnitId);
        setLinks(data);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Gagal memuat SOP');
      } finally {
        setLoading(false);
      }
    };

    loadLinks();
  }, [isOpen, rencanaId, userId, userUnitId]);

  const handleAddLink = async () => {
    if (!selectedSopId || !relevansi || !userId || !userUnitId) {
      setError('SOP dan relevansi harus diisi');
      return;
    }

    setLoading(true);
    try {
      const sop = availableSops.find(s => s.id === parseInt(selectedSopId));
      const newLink = await sopService.create(
        {
          rencana_penanganan_id: rencanaId,
          sop_id: parseInt(selectedSopId),
          sop_kode: sop?.kode,
          sop_judul: sop?.judul,
          relevansi: relevansi
        },
        userId,
        userUnitId
      );

      setLinks([...links, newLink]);
      setSelectedSopId('');
      setRelevansi('');
      setError(null);
      onSuccess?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menambah SOP');
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateLink = async (id: number) => {
    if (!editingRelevansi || !userId || !userUnitId) {
      setError('Relevansi harus diisi');
      return;
    }

    setLoading(true);
    try {
      const link = links.find(l => l.id === id);
      if (!link) throw new Error('SOP link not found');

      const updated = await sopService.update(
        id,
        {
          relevansi: editingRelevansi
        },
        userId,
        userUnitId
      );

      setLinks(links.map(l => l.id === id ? updated : l));
      setEditingId(null);
      setEditingRelevansi('');
      setError(null);
      onSuccess?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengubah SOP');
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteLink = async (id: number) => {
    if (!userId || !userUnitId) return;

    setDeleting(id);
    try {
      await sopService.delete(id, userId, userUnitId);
      setLinks(links.filter(l => l.id !== id));
      setError(null);
      onSuccess?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus SOP');
    } finally {
      setDeleting(null);
    }
  };

  const startEdit = (link: PenangananSOP) => {
    setEditingId(link.id);
    setEditingRelevansi(link.relevansi);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditingRelevansi('');
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose}>
      <div className="w-full max-w-3xl rounded-lg bg-surface p-6">
        {/* Header */}
        <div className="mb-6 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-text-primary">
            Linking SOP (Rencana #{rencanaId})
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

        {/* Add Link Form */}
        <Card className="mb-6 bg-surface-muted/50 p-4">
          <h3 className="mb-4 text-sm font-medium text-text-primary">Tambah Linking SOP</h3>
          
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select
              label="Standar Operasi Prosedur"
              required
              options={availableSops.map(s => ({
                value: s.id.toString(),
                label: `${s.kode} - ${s.judul}`
              }))}
              value={selectedSopId}
              onChange={(e) => setSelectedSopId(e.target.value)}
              disabled={loading}
            />

            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-text-primary">
                Relevansi <span className="text-status-critical">*</span>
              </label>
              <textarea
                value={relevansi}
                onChange={(e) => setRelevansi(e.target.value)}
                placeholder="Jelaskan relevansi SOP dengan rencana penanganan ini..."
                className="mt-1 w-full rounded border border-border bg-surface px-3 py-2 text-sm text-text-primary placeholder-text-muted focus:border-accent-primary focus:outline-none disabled:opacity-50"
                disabled={loading}
                rows={2}
              />
            </div>

            <Button
              onClick={handleAddLink}
              disabled={loading || !selectedSopId || !relevansi}
              variant="primary"
              leftIcon={<Plus className="h-4 w-4" />}
              className="sm:col-span-2"
            >
              {loading ? 'Menambahkan...' : 'Tambah SOP'}
            </Button>
          </div>
        </Card>

        {/* SOP Links List */}
        <div>
          <h3 className="mb-3 text-sm font-medium text-text-primary">
            SOP Terkait ({links.length})
          </h3>

          {loading && links.length === 0 ? (
            <PageLoader />
          ) : links.length === 0 ? (
            <p className="text-sm text-text-muted">Belum ada SOP untuk rencana ini</p>
          ) : (
            <div className="space-y-2">
              {links.map((item) => (
                <Card key={item.id} className="p-3">
                  {editingId === item.id ? (
                    <div className="space-y-3">
                      <div>
                        <p className="text-sm font-medium text-text-primary mb-2">
                          {item.sop_kode} - {item.sop_judul}
                        </p>
                        <label className="block text-xs font-medium text-text-secondary mb-1">
                          Relevansi
                        </label>
                        <textarea
                          value={editingRelevansi}
                          onChange={(e) => setEditingRelevansi(e.target.value)}
                          className="w-full rounded border border-border bg-surface px-2 py-1 text-sm text-text-primary focus:border-accent-primary focus:outline-none"
                          rows={2}
                        />
                      </div>
                      <div className="flex gap-2">
                        <Button
                          onClick={() => handleUpdateLink(item.id)}
                          disabled={loading || !editingRelevansi}
                          variant="primary"
                          size="sm"
                        >
                          Simpan
                        </Button>
                        <Button
                          onClick={cancelEdit}
                          disabled={loading}
                          variant="secondary"
                          size="sm"
                        >
                          Batal
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-start justify-between">
                      <div className="flex-1">
                        <p className="text-sm font-medium text-text-primary">
                          {item.sop_kode} - {item.sop_judul}
                        </p>
                        <p className="mt-2 text-xs text-text-muted">
                          {item.relevansi}
                        </p>
                      </div>
                      <div className="flex gap-1">
                        <button
                          onClick={() => startEdit(item)}
                          disabled={deleting === item.id}
                          className="rounded p-1 text-text-secondary hover:bg-surface-muted hover:text-accent-primary disabled:opacity-50"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => handleDeleteLink(item.id)}
                          disabled={deleting === item.id}
                          className="rounded p-1 text-text-secondary hover:bg-surface-muted hover:text-status-critical disabled:opacity-50"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  )}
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
