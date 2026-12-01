import { useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { PageHeader } from '@/components/common/PageHeader';
import { Card, CardHeader } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';
import { AlertTriangle, CheckCircle, AlertCircle } from 'lucide-react';

export function SettingsPage() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<'profile' | 'account'>('profile');
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Profile form state
  const [formData, setFormData] = useState({
    nama: user?.pegawai?.nama || '',
    email: user?.email || '',
    nip: user?.pegawai?.nip || '',
  });

  const [errors, setErrors] = useState<Record<string, string>>({});

  if (!user) {
    return (
      <div className="flex min-h-[400px] items-center justify-center">
        <Card padding="md" className="max-w-md text-center">
          <AlertTriangle className="mx-auto h-12 w-12 text-status-error" />
          <h3 className="mt-4 text-lg font-semibold text-text-primary">Akses Ditolak</h3>
          <p className="mt-2 text-sm text-text-secondary">Anda harus login terlebih dahulu.</p>
        </Card>
      </div>
    );
  }

  const validateProfileForm = () => {
    const newErrors: Record<string, string> = {};

    if (!formData.nama || formData.nama.trim().length === 0) {
      newErrors.nama = 'Nama lengkap harus diisi';
    } else if (formData.nama.trim().length < 3) {
      newErrors.nama = 'Nama lengkap minimal 3 karakter';
    }

    if (!formData.email || formData.email.trim().length === 0) {
      newErrors.email = 'Email harus diisi';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
      newErrors.email = 'Format email tidak valid';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleProfileSave = async () => {
    if (!validateProfileForm()) return;

    setIsSaving(true);
    setMessage(null);

    try {
      // Simulate API delay
      await new Promise(resolve => setTimeout(resolve, 800));

      // Mock persistence: Store in localStorage with user ID
      const mockUserUpdates = JSON.parse(localStorage.getItem('mockUserUpdates') || '{}');
      mockUserUpdates[user.id] = {
        ...mockUserUpdates[user.id],
        pegawai: {
          ...user.pegawai,
          nama: formData.nama,
          nip: formData.nip,
        },
        email: formData.email,
        updated_at: new Date().toISOString(),
      };
      localStorage.setItem('mockUserUpdates', JSON.stringify(mockUserUpdates));

      setMessage({
        type: 'success',
        text: 'Profil berhasil diperbarui',
      });

      setIsEditing(false);

      // Clear message after 3 seconds
      setTimeout(() => setMessage(null), 3000);
    } catch (err) {
      setMessage({
        type: 'error',
        text: 'Gagal menyimpan profil. Silakan coba lagi.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
    if (errors[name]) {
      setErrors(prev => ({ ...prev, [name]: '' }));
    }
  };

  const handleEditToggle = () => {
    if (isEditing) {
      // Reset form when canceling edit
      setFormData({
        nama: user?.pegawai?.nama || '',
        email: user?.email || '',
        nip: user?.pegawai?.nip || '',
      });
      setErrors({});
    }
    setIsEditing(!isEditing);
    setMessage(null);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Profil & Pengaturan Akun"
        description="Kelola informasi profil dan pengaturan akun Anda"
      />

      {/* Tab Navigation */}
      <div className="flex gap-2 border-b border-border">
        <button
          onClick={() => { setActiveTab('profile'); setIsEditing(false); setMessage(null); }}
          className={`px-4 py-2 font-medium transition-colors ${
            activeTab === 'profile'
              ? 'border-b-2 border-brand text-brand'
              : 'text-text-secondary hover:text-text-primary'
          }`}
        >
          Profil
        </button>
        <button
          onClick={() => { setActiveTab('account'); setIsEditing(false); setMessage(null); }}
          className={`px-4 py-2 font-medium transition-colors ${
            activeTab === 'account'
              ? 'border-b-2 border-brand text-brand'
              : 'text-text-secondary hover:text-text-primary'
          }`}
        >
          Pengaturan Akun
        </button>
      </div>

      {/* Profile Tab */}
      {activeTab === 'profile' && (
        <div className="space-y-6">
          {/* Success/Error Message */}
          {message && (
            <div className={`flex items-start gap-3 rounded-lg p-4 ${
              message.type === 'success'
                ? 'border border-status-success/30 bg-status-success/5'
                : 'border border-status-error/30 bg-status-error/5'
            }`}>
              {message.type === 'success' ? (
                <CheckCircle className="h-5 w-5 shrink-0 text-status-success" />
              ) : (
                <AlertCircle className="h-5 w-5 shrink-0 text-status-error" />
              )}
              <p className={`text-sm ${
                message.type === 'success'
                  ? 'text-status-success'
                  : 'text-status-error'
              }`}>
                {message.text}
              </p>
            </div>
          )}

          {/* Info Card */}
          <Card padding="md">
            <CardHeader title="Informasi Profil" description="Data profil Anda dalam sistem" className="mb-6" />

            <div className="space-y-6">
              {/* Protected Fields (Read-only) */}
              <div className="space-y-4">
                <h4 className="text-sm font-semibold text-text-primary">Informasi Sistem (Tidak dapat diubah)</h4>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-sm font-medium text-text-secondary mb-1">Username</label>
                    <div className="rounded-md bg-surface-muted px-3 py-2 text-sm text-text-primary">
                      {user.username}
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-text-secondary mb-1">Role</label>
                    <div className="rounded-md bg-surface-muted px-3 py-2 text-sm text-text-primary flex items-center justify-between">
                      {user.role?.nama || 'N/A'}
                      <Badge variant="neutral" size="sm">{user.role?.kode}</Badge>
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-text-secondary mb-1">Unit / Satuan Kerja</label>
                    <div className="rounded-md bg-surface-muted px-3 py-2 text-sm text-text-primary">
                      {user.unit?.nama || 'Tidak ada unit'}
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-text-secondary mb-1">Status Akun</label>
                    <div className="rounded-md bg-surface-muted px-3 py-2 text-sm text-text-primary flex items-center gap-2">
                      <span className="inline-block h-2 w-2 rounded-full bg-green-500"></span>
                      {user.aktif ? 'Aktif' : 'Non-Aktif'}
                    </div>
                  </div>
                </div>
              </div>

              {/* Editable Fields */}
              {!isEditing ? (
                <div className="space-y-4">
                  <h4 className="text-sm font-semibold text-text-primary">Informasi Pribadi</h4>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="block text-sm font-medium text-text-secondary mb-1">Nama Lengkap</label>
                      <div className="rounded-md bg-surface-muted px-3 py-2 text-sm text-text-primary">
                        {formData.nama || 'Tidak diisi'}
                      </div>
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-text-secondary mb-1">NIP (Nomor Induk Pegawai)</label>
                      <div className="rounded-md bg-surface-muted px-3 py-2 text-sm text-text-primary">
                        {formData.nip || 'Tidak diisi'}
                      </div>
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-sm font-medium text-text-secondary mb-1">Email</label>
                      <div className="rounded-md bg-surface-muted px-3 py-2 text-sm text-text-primary">
                        {formData.email}
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <h4 className="text-sm font-semibold text-text-primary">Edit Informasi Pribadi</h4>

                  <Input
                    label="Nama Lengkap"
                    name="nama"
                    value={formData.nama}
                    onChange={handleInputChange}
                    error={errors.nama}
                    required
                  />

                  <Input
                    label="NIP (Nomor Induk Pegawai)"
                    name="nip"
                    value={formData.nip}
                    onChange={handleInputChange}
                  />

                  <Input
                    label="Email"
                    name="email"
                    type="email"
                    value={formData.email}
                    onChange={handleInputChange}
                    error={errors.email}
                    required
                  />
                </div>
              )}

              {/* Action Buttons */}
              <div className="border-t border-border pt-6 flex gap-2">
                {!isEditing ? (
                  <Button
                    variant="primary"
                    onClick={handleEditToggle}
                  >
                    Edit Profil
                  </Button>
                ) : (
                  <>
                    <Button
                      variant="primary"
                      onClick={handleProfileSave}
                      disabled={isSaving}
                    >
                      {isSaving ? 'Menyimpan...' : 'Simpan Perubahan'}
                    </Button>
                    <Button
                      variant="outline"
                      onClick={handleEditToggle}
                      disabled={isSaving}
                    >
                      Batal
                    </Button>
                  </>
                )}
              </div>
            </div>
          </Card>

          {/* Important Notice */}
          <Card padding="md" className="border-l-[3px] border-l-amber-600 bg-amber-50/50">
            <div className="flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 shrink-0 text-amber-700" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-amber-900">Catatan Penting</p>
                <p className="mt-1 text-xs text-amber-800">
                  Role dan unit Anda ditentukan oleh administrator. Jika terjadi perubahan, silakan hubungi administrator sistem.
                </p>
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* Account Settings Tab */}
      {activeTab === 'account' && (
        <div className="space-y-6">
          <Card padding="md">
            <CardHeader title="Pengaturan Keamanan" description="Kelola pengaturan keamanan akun Anda" className="mb-6" />

            <div className="space-y-6">
              <div className="rounded-lg border border-border bg-surface-muted p-4">
                <h4 className="text-sm font-semibold text-text-primary mb-2">Ubah Password</h4>
                <p className="text-xs text-text-secondary mb-4">
                  Fitur ubah password sedang dalam pengembangan. Backend authentication masih menggunakan sistem mock.
                </p>
                <Button variant="outline" disabled>
                  Ubah Password (Tidak Tersedia)
                </Button>
              </div>

              <div className="rounded-lg border border-border bg-surface-muted p-4">
                <h4 className="text-sm font-semibold text-text-primary mb-2">Verifikasi Dua Faktor</h4>
                <p className="text-xs text-text-secondary mb-4">
                  Tingkatkan keamanan akun Anda dengan verifikasi dua faktor.
                </p>
                <Button variant="outline" disabled>
                  Aktifkan 2FA (Tidak Tersedia)
                </Button>
              </div>

              <div className="rounded-lg border border-border bg-surface-muted p-4">
                <h4 className="text-sm font-semibold text-text-primary mb-2">Riwayat Login</h4>
                <p className="text-xs text-text-secondary mb-4">
                  Lihat riwayat login terakhir Anda.
                </p>
                <Button variant="outline" disabled>
                  Lihat Riwayat (Tidak Tersedia)
                </Button>
              </div>
            </div>
          </Card>

          {/* Limitations Notice */}
          <Card padding="md" className="border-l-[3px] border-l-blue-600 bg-blue-50/50">
            <div className="flex items-start gap-3">
              <AlertCircle className="h-5 w-5 shrink-0 text-blue-700" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-blue-900">Fitur Backend Diperlukan</p>
                <p className="mt-1 text-xs text-blue-800">
                  Pengaturan keamanan lanjutan memerlukan implementasi backend. Hubungi administrator untuk informasi lebih lanjut.
                </p>
              </div>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
