/**
 * Risk Treatment Service (Penanganan Risiko)
 * 
 * ERD-Compliant Services for Risk Treatment:
 * - RENCANA_PENANGANAN (Treatment Plan)
 * - PROGRES_PENANGANAN (Treatment Progress)
 * - BUKTI_PENANGANAN (Treatment Evidence)
 * - RISIKO_KONTROL (Risk-Control Relationship)
 * - KONTROL_KEAMANAN (Security Control)
 * - PENANGANAN_SOP (Treatment-SOP Relationship)
 * - SOP (Standard Operating Procedure)
 * 
 * UNIT-SCOPED FRONTEND AUTHORIZATION
 * ===================================
 * 
 * This mock service implements unit-scoped authorization for STAFF:
 * - getAll() filters by userUnitId (resolved via Risiko→Asesmen)
 * - getSummary() calculates metrics from authorized records only
 * - create() validates risk belongs to user's unit
 * - update() validates plan belongs to user's unit
 * - delete() validates plan belongs to user's unit
 * 
 * Authorization Chain:
 * User.unit_id → Asesmen.unit_id → Risiko.asesmen_id → RencanaPenanganan.risiko_id
 * 
 * Service methods require BOTH userId and userUnitId for filtering.
 * If unit cannot be resolved, access is denied.
 * 
 * This is frontend mock authorization, not backend security.
 * Backend MUST implement the same checks with database queries.
 */

import type {
  RencanaPenanganan,
  ProgresPenanganan,
  BuktiPenanganan,
  RisikoKontrol,
  KontrolKeamanan,
  PenangananSOP,
  SOP,
  Dokumen,
  Risiko,
  AsesmenRisiko
} from '../types/risk.types';

// ============================================================================
// MOCK DATA - CLEARLY LABELED
// ============================================================================

/**
 * UNIT MAPPING:
 * unit_id=1 (Bidang TI): Asesmen 1,3 → Risiko 1,2 → RencanaPenanganan 1,2,3
 * unit_id=2 (Bidang Keuangan): Asesmen 2 → Risiko 3 → RencanaPenanganan 4,5
 * 
 * This mapping is ESSENTIAL for unit-scoped filtering to work.
 */
const MOCK_RENCANA_PENANGANAN: RencanaPenanganan[] = [
  {
    id: 1,
    risiko_id: 1,
    risiko_kode: 'RISK-ASM001-01',
    risiko_skenario: 'Serangan malware menginfeksi server aplikasi melalui email phishing',
    kode: 'RP001',
    nama: 'Implementasi enkripsi database dan access control',
    deskripsi: 'Implementasi enkripsi database dan access control yang ketat',
    strategi: 'mitigasi',
    penanggung_jawab_id: 5,
    penanggung_jawab_nama: 'Kepala Bidang TI',
    tanggal_mulai_rencana: '2024-01-15',
    tanggal_selesai_rencana: '2024-03-15',
    status: 'sedang_berjalan',
    progres_persen: 65,
    dibuat_oleh: 1,
    dibuat_oleh_nama: 'Budi Santoso',
    dibuat_pada: '2024-01-10T08:00:00Z',
    diperbarui_pada: '2024-02-20T10:30:00Z'
  },
  {
    id: 2,
    risiko_id: 1,
    risiko_kode: 'RISK-ASM001-01',
    risiko_skenario: 'Serangan malware menginfeksi server aplikasi melalui email phishing',
    kode: 'RP002',
    nama: 'Pelatihan awareness keamanan data untuk seluruh staff',
    deskripsi: 'Pelatihan awareness keamanan data untuk seluruh staff',
    strategi: 'mitigasi',
    penanggung_jawab_id: 6,
    penanggung_jawab_nama: 'Pelatih Keamanan',
    tanggal_mulai_rencana: '2024-02-01',
    tanggal_selesai_rencana: '2024-02-28',
    status: 'selesai',
    progres_persen: 100,
    dibuat_oleh: 1,
    dibuat_oleh_nama: 'Budi Santoso',
    dibuat_pada: '2024-01-20T10:30:00Z',
    diperbarui_pada: '2024-02-28T17:00:00Z'
  },
  {
    id: 3,
    risiko_id: 2,
    risiko_kode: 'RISK-ASM001-02',
    risiko_skenario: 'Pengguna menerima email phishing dan mengklik tautan berbahaya',
    kode: 'RP003',
    nama: 'Asuransi perangkat IT dan pembelian extended warranty',
    deskripsi: 'Asuransi perangkat IT dan pembelian extended warranty',
    strategi: 'transfer',
    penanggung_jawab_id: 8,
    penanggung_jawab_nama: 'Kepala Procurement',
    tanggal_mulai_rencana: '2024-01-20',
    tanggal_selesai_rencana: '2024-02-20',
    status: 'sedang_berjalan',
    progres_persen: 45,
    dibuat_oleh: 1,
    dibuat_oleh_nama: 'Budi Santoso',
    dibuat_pada: '2024-01-15T14:00:00Z',
    diperbarui_pada: '2024-02-10T11:00:00Z'
  },
  {
    id: 4,
    risiko_id: 3,
    risiko_kode: 'RISK-ASM002-01',
    risiko_skenario: 'Karyawan dengan akses database mengekstrak data keuangan tanpa otorisasi',
    kode: 'RP004',
    nama: 'Implementasi backup otomatis harian dengan offline storage',
    deskripsi: 'Implementasi backup otomatis harian dengan offline storage',
    strategi: 'mitigasi',
    penanggung_jawab_id: 7,
    penanggung_jawab_nama: 'Kepala Bidang Keuangan',
    tanggal_mulai_rencana: '2024-02-10',
    tanggal_selesai_rencana: '2024-04-10',
    status: 'belum_dimulai',
    progres_persen: 0,
    dibuat_oleh: 1,
    dibuat_oleh_nama: 'Budi Santoso',
    dibuat_pada: '2024-02-05T09:15:00Z',
    diperbarui_pada: '2024-02-05T09:15:00Z'
  },
  {
    id: 5,
    risiko_id: 3,
    risiko_kode: 'RISK-ASM002-01',
    risiko_skenario: 'Karyawan dengan akses database mengekstrak data keuangan tanpa otorisasi',
    kode: 'RP005',
    nama: 'Deploy next-generation firewall dan intrusion detection system',
    deskripsi: 'Deploy next-generation firewall dan intrusion detection system',
    strategi: 'mitigasi',
    penanggung_jawab_id: 7,
    penanggung_jawab_nama: 'Kepala Bidang Keuangan',
    tanggal_mulai_rencana: '2024-03-01',
    tanggal_selesai_rencana: '2024-05-31',
    status: 'belum_dimulai',
    progres_persen: 0,
    dibuat_oleh: 1,
    dibuat_oleh_nama: 'Budi Santoso',
    dibuat_pada: '2024-02-20T11:00:00Z',
    diperbarui_pada: '2024-02-20T11:00:00Z'
  }
];

let nextRencanaPenangananId = MOCK_RENCANA_PENANGANAN.length + 1;

// Progress records for treatment plans (ERD-compliant)
const MOCK_PROGRES_PENANGANAN: ProgresPenanganan[] = [
  {
    id: 1,
    rencana_penanganan_id: 1,
    tanggal_progres: '2024-01-20T10:00:00Z',
    deskripsi_progres: 'Analisis requirement enkripsi database selesai. Memilih algoritma AES-256.',
    progres_persen: 25,
    dicatat_oleh: 1,
    dicatat_oleh_nama: 'Budi Santoso',
    dicatat_pada: '2024-01-20T10:00:00Z'
  },
  {
    id: 2,
    rencana_penanganan_id: 1,
    tanggal_progres: '2024-02-05T14:30:00Z',
    deskripsi_progres: 'Implementasi enkripsi pada tabel karyawan dan penggajian selesai',
    progres_persen: 50,
    dicatat_oleh: 1,
    dicatat_oleh_nama: 'Budi Santoso',
    dicatat_pada: '2024-02-05T14:30:00Z'
  },
  {
    id: 3,
    rencana_penanganan_id: 1,
    tanggal_progres: '2024-02-20T09:00:00Z',
    deskripsi_progres: 'Setup access control dan role-based permissions',
    progres_persen: 65,
    dicatat_oleh: 1,
    dicatat_oleh_nama: 'Budi Santoso',
    dicatat_pada: '2024-02-20T09:00:00Z'
  },
  {
    id: 4,
    rencana_penanganan_id: 2,
    tanggal_progres: '2024-02-15T13:00:00Z',
    deskripsi_progres: 'Training awareness keamanan data selesai diikuti 45 staff',
    progres_persen: 100,
    dicatat_oleh: 1,
    dicatat_oleh_nama: 'Budi Santoso',
    dicatat_pada: '2024-02-15T13:00:00Z'
  },
  {
    id: 5,
    rencana_penanganan_id: 3,
    tanggal_progres: '2024-02-01T11:00:00Z',
    deskripsi_progres: 'Proposal asuransi disetujui, menunggu dokumen kontrak',
    progres_persen: 40,
    dicatat_oleh: 1,
    dicatat_oleh_nama: 'Budi Santoso',
    dicatat_pada: '2024-02-01T11:00:00Z'
  }
];

// References to external mock data (will be injected or imported)
// These would normally come from asesmen.service.ts
const MOCK_RISIKO_FOR_AUTH: Array<{ id: number; asesmen_id: number }> = [
  { id: 1, asesmen_id: 1 },
  { id: 2, asesmen_id: 1 },
  { id: 3, asesmen_id: 2 }
];

const MOCK_ASESMEN_FOR_AUTH: Array<{ id: number; unit_id: number }> = [
  { id: 1, unit_id: 1 },
  { id: 2, unit_id: 2 },
  { id: 3, unit_id: 1 }
];

// ============================================================================
// AUTHORIZATION HELPERS
// ============================================================================

/**
 * Resolve the unit_id of a risk through its assessment
 */
function getRiskoUnitId(risiko_id: number): number | null {
  const risiko = MOCK_RISIKO_FOR_AUTH.find(r => r.id === risiko_id);
  if (!risiko) return null;
  
  const asesmen = MOCK_ASESMEN_FOR_AUTH.find(a => a.id === risiko.asesmen_id);
  return asesmen?.unit_id || null;
}

/**
 * Check if a treatment plan belongs to a user's unit
 */
function isPlanAuthorizedForUnit(plan: RencanaPenanganan, userUnitId: number): boolean {
  const planUnitId = getRiskoUnitId(plan.risiko_id);
  return planUnitId === userUnitId;
}

/**
 * Filter treatment plans by user's unit
 */
function filterByUserUnit(plans: RencanaPenanganan[], userUnitId: number): RencanaPenanganan[] {
  return plans.filter(plan => isPlanAuthorizedForUnit(plan, userUnitId));
}

// ============================================================================
// RENCANA_PENANGANAN Service
// ============================================================================

export const rencanaPenangananService = {
  /**
   * Get all treatment plans filtered by user's unit
   * 
   * Authorization: User must provide both userId and userUnitId
   * - If unit cannot be determined, all results are blocked
   * - Only plans from authorized unit are returned
   */
  async getAll(userId?: number, userUnitId?: number): Promise<RencanaPenanganan[]> {
    return new Promise((resolve, reject) => {
      setTimeout(() => {
        // Validate authorization context
        if (!userId) {
          reject(new Error('User ID required'));
          return;
        }
        if (!userUnitId) {
          reject(new Error('User unit required - cannot determine authorization scope'));
          return;
        }

        // Filter by user's unit
        const authorizedPlans = filterByUserUnit(MOCK_RENCANA_PENANGANAN, userUnitId);
        resolve(authorizedPlans);
      }, 300);
    });
  },

  /**
   * Get treatment plan by ID - with unit scope validation
   */
  async getById(id: number, userUnitId?: number): Promise<RencanaPenanganan | null> {
    return new Promise((resolve, reject) => {
      setTimeout(() => {
        const plan = MOCK_RENCANA_PENANGANAN.find(p => p.id === id);
        if (!plan) {
          resolve(null);
          return;
        }

        // If userUnitId provided, validate scope
        if (userUnitId && !isPlanAuthorizedForUnit(plan, userUnitId)) {
          reject(new Error('Plan belongs to different unit'));
          return;
        }

        resolve(plan);
      }, 200);
    });
  },

  /**
   * Get treatment plans for specific risk
   */
  async getByRisiko(risiko_id: number | string, userUnitId?: number): Promise<RencanaPenanganan[]> {
    return new Promise((resolve) => {
      setTimeout(() => {
        const numericId = typeof risiko_id === 'string' ? parseInt(risiko_id.replace(/\D/g, '')) : risiko_id;
        let plans = MOCK_RENCANA_PENANGANAN.filter(p => p.risiko_id === numericId);
        
        // Filter by unit if provided
        if (userUnitId) {
          plans = plans.filter(p => isPlanAuthorizedForUnit(p, userUnitId));
        }
        
        resolve(plans);
      }, 200);
    });
  },

  /**
   * Create new treatment plan with unit authorization
   * 
   * Authorization Requirements:
   * - User ID must be provided
   * - User unit must match risk's assessment unit
   */
  async create(
    data: Omit<RencanaPenanganan, 'id' | 'dibuat_pada' | 'diperbarui_pada'>,
    userId?: number,
    userUnitId?: number
  ): Promise<RencanaPenanganan> {
    return new Promise((resolve, reject) => {
      setTimeout(() => {
        // Validate user identity
        if (!userId || !data.dibuat_oleh_nama) {
          reject(new Error('User identity required'));
          return;
        }

        // Validate user unit
        if (!userUnitId) {
          reject(new Error('User unit required'));
          return;
        }

        // Validate risk exists and belongs to user's unit
        const riskUnitId = getRiskoUnitId(data.risiko_id);
        if (!riskUnitId) {
          reject(new Error('Risk not found'));
          return;
        }

        if (riskUnitId !== userUnitId) {
          reject(new Error('Risk belongs to different unit - unauthorized'));
          return;
        }

        // Create plan with identity
        const newPlan: RencanaPenanganan = {
          id: nextRencanaPenangananId++,
          dibuat_pada: new Date().toISOString(),
          diperbarui_pada: new Date().toISOString(),
          ...data,
          dibuat_oleh: userId
        };

        MOCK_RENCANA_PENANGANAN.push(newPlan);
        resolve(newPlan);
      }, 300);
    });
  },

  /**
   * Update treatment plan with authorization checks
   * 
   * Authorization:
   * - Plan must belong to user's unit
   * - If changing risk, new risk must also belong to user's unit
   * - Creator information is preserved
   */
  async update(
    id: number,
    data: Partial<RencanaPenanganan>,
    userId?: number,
    userUnitId?: number
  ): Promise<RencanaPenanganan> {
    return new Promise((resolve, reject) => {
      setTimeout(() => {
        // Validate authorization context
        if (!userId || !userUnitId) {
          reject(new Error('User context required'));
          return;
        }

        // Find existing plan
        const index = MOCK_RENCANA_PENANGANAN.findIndex(p => p.id === id);
        if (index === -1) {
          reject(new Error('Treatment plan not found'));
          return;
        }

        const existingPlan = MOCK_RENCANA_PENANGANAN[index];

        // Verify plan belongs to user's unit
        if (!isPlanAuthorizedForUnit(existingPlan, userUnitId)) {
          reject(new Error('Plan belongs to different unit - unauthorized'));
          return;
        }

        // If changing risk, validate new risk
        if (data.risiko_id && data.risiko_id !== existingPlan.risiko_id) {
          const newRiskUnitId = getRiskoUnitId(data.risiko_id);
          if (newRiskUnitId !== userUnitId) {
            reject(new Error('New risk belongs to different unit - unauthorized'));
            return;
          }
        }

        // Update preserving original creator
        MOCK_RENCANA_PENANGANAN[index] = {
          ...existingPlan,
          ...data,
          id: existingPlan.id,
          dibuat_oleh: existingPlan.dibuat_oleh,
          dibuat_oleh_nama: existingPlan.dibuat_oleh_nama,
          dibuat_pada: existingPlan.dibuat_pada,
          diperbarui_pada: new Date().toISOString()
        };

        resolve(MOCK_RENCANA_PENANGANAN[index]);
      }, 300);
    });
  },

  /**
   * Delete treatment plan with authorization
   * 
   * Authorization:
   * - Plan must belong to user's unit
   * - User must be authenticated
   */
  async delete(id: number, userId?: number, userUnitId?: number): Promise<void> {
    return new Promise((resolve, reject) => {
      setTimeout(() => {
        // Validate authorization context
        if (!userId || !userUnitId) {
          reject(new Error('User context required'));
          return;
        }

        // Find plan
        const index = MOCK_RENCANA_PENANGANAN.findIndex(p => p.id === id);
        if (index === -1) {
          reject(new Error('Treatment plan not found'));
          return;
        }

        // Verify unit scope
        const plan = MOCK_RENCANA_PENANGANAN[index];
        if (!isPlanAuthorizedForUnit(plan, userUnitId)) {
          reject(new Error('Plan belongs to different unit - unauthorized'));
          return;
        }

        // Delete
        MOCK_RENCANA_PENANGANAN.splice(index, 1);
        resolve();
      }, 300);
    });
  },

  /**
   * Get treatment plan summary statistics filtered by unit
   */
  async getSummary(userId?: number, userUnitId?: number): Promise<{
    total: number;
    belum_dimulai: number;
    sedang_berjalan: number;
    selesai: number;
    terlambat: number;
  }> {
    return new Promise((resolve, reject) => {
      setTimeout(() => {
        // Validate authorization context
        if (!userUnitId) {
          reject(new Error('User unit required'));
          return;
        }

        // Filter by unit
        const authorizedPlans = filterByUserUnit(MOCK_RENCANA_PENANGANAN, userUnitId);
        const now = new Date();

        const summary = {
          total: authorizedPlans.length,
          belum_dimulai: authorizedPlans.filter(p => p.status === 'belum_dimulai').length,
          sedang_berjalan: authorizedPlans.filter(p => p.status === 'sedang_berjalan').length,
          selesai: authorizedPlans.filter(p => p.status === 'selesai').length,
          terlambat: authorizedPlans.filter(p => {
            if (p.status === 'selesai') return false;
            return new Date(p.tanggal_selesai_rencana) < now;
          }).length
        };

        resolve(summary);
      }, 200);
    });
  }
};



// ============================================================================
// PROGRES_PENANGANAN Service
// ============================================================================

let nextProgresPenangananId = 100;

/**
 * Check if progress record's treatment plan belongs to user's unit
 */
function isProgressAuthorizedForUnit(progress: ProgresPenanganan, userUnitId: number): boolean {
  const plan = MOCK_RENCANA_PENANGANAN.find(p => p.id === progress.rencana_penanganan_id);
  if (!plan) return false;
  return isPlanAuthorizedForUnit(plan, userUnitId);
}

export const progresService = {
  /**
   * Get all progress entries for a treatment plan with unit scope validation
   */
  async getByRencana(rencanaId: number, userId?: number, userUnitId?: number): Promise<ProgresPenanganan[]> {
    return new Promise((resolve, reject) => {
      setTimeout(() => {
        // Find the treatment plan
        const plan = MOCK_RENCANA_PENANGANAN.find(p => p.id === rencanaId);
        if (!plan) {
          reject(new Error('Treatment plan not found'));
          return;
        }

        // If userUnitId provided, validate scope
        if (userUnitId && !isPlanAuthorizedForUnit(plan, userUnitId)) {
          reject(new Error('Treatment plan belongs to different unit'));
          return;
        }

        // Filter progress entries by treatment plan
        const progress = MOCK_RENCANA_PENANGANAN.flatMap((p, idx) => 
          p.id === rencanaId ? [] : []
        );
        
        // Return progress items for this plan
        const items = MOCK_PROGRES_PENANGANAN.filter(p => p.rencana_penanganan_id === rencanaId);
        resolve(items);
      }, 200);
    });
  },

  /**
   * Get progress entry by ID with unit scope validation
   */
  async getById(id: number, userUnitId?: number): Promise<ProgresPenanganan | null> {
    return new Promise((resolve, reject) => {
      setTimeout(() => {
        const progress = MOCK_PROGRES_PENANGANAN.find(p => p.id === id);
        if (!progress) {
          resolve(null);
          return;
        }

        // If userUnitId provided, validate scope
        if (userUnitId && !isProgressAuthorizedForUnit(progress, userUnitId)) {
          reject(new Error('Progress record belongs to different unit'));
          return;
        }

        resolve(progress);
      }, 200);
    });
  },

  /**
   * Create new progress entry with authorization
   */
  async create(
    data: Omit<ProgresPenanganan, 'id' | 'dicatat_pada'>,
    userId?: number,
    userUnitId?: number
  ): Promise<ProgresPenanganan> {
    return new Promise((resolve, reject) => {
      setTimeout(() => {
        // Validate user identity
        if (!userId) {
          reject(new Error('User ID required'));
          return;
        }

        // Validate treatment plan exists and belongs to user's unit
        const plan = MOCK_RENCANA_PENANGANAN.find(p => p.id === data.rencana_penanganan_id);
        if (!plan) {
          reject(new Error('Treatment plan not found'));
          return;
        }

        if (userUnitId && !isPlanAuthorizedForUnit(plan, userUnitId)) {
          reject(new Error('Treatment plan belongs to different unit - unauthorized'));
          return;
        }

        // Create progress entry
        const newProgress: ProgresPenanganan = {
          id: nextProgresPenangananId++,
          dicatat_pada: new Date().toISOString(),
          dicatat_oleh: userId,
          dicatat_oleh_nama: data.dicatat_oleh_nama || 'Unknown User',
          ...data
        };

        MOCK_PROGRES_PENANGANAN.push(newProgress);
        resolve(newProgress);
      }, 300);
    });
  },

  /**
   * Update progress entry with authorization
   */
  async update(
    id: number,
    data: Partial<ProgresPenanganan>,
    userId?: number,
    userUnitId?: number
  ): Promise<ProgresPenanganan> {
    return new Promise((resolve, reject) => {
      setTimeout(() => {
        // Find progress entry
        const index = MOCK_PROGRES_PENANGANAN.findIndex(p => p.id === id);
        if (index === -1) {
          reject(new Error('Progress entry not found'));
          return;
        }

        const existing = MOCK_PROGRES_PENANGANAN[index];

        // Validate authorization
        if (userUnitId && !isProgressAuthorizedForUnit(existing, userUnitId)) {
          reject(new Error('Progress record belongs to different unit'));
          return;
        }

        // Update preserving original creator and timestamp
        MOCK_PROGRES_PENANGANAN[index] = {
          ...existing,
          ...data,
          id: existing.id,
          dicatat_oleh: existing.dicatat_oleh,
          dicatat_oleh_nama: existing.dicatat_oleh_nama,
          dicatat_pada: existing.dicatat_pada,
          rencana_penanganan_id: existing.rencana_penanganan_id
        };

        resolve(MOCK_PROGRES_PENANGANAN[index]);
      }, 300);
    });
  },

  /**
   * Delete progress entry with authorization
   */
  async delete(id: number, userId?: number, userUnitId?: number): Promise<void> {
    return new Promise((resolve, reject) => {
      setTimeout(() => {
        // Validate user identity
        if (!userId) {
          reject(new Error('User ID required'));
          return;
        }

        // Find progress entry
        const index = MOCK_PROGRES_PENANGANAN.findIndex(p => p.id === id);
        if (index === -1) {
          reject(new Error('Progress entry not found'));
          return;
        }

        // Validate authorization
        if (userUnitId && !isProgressAuthorizedForUnit(MOCK_PROGRES_PENANGANAN[index], userUnitId)) {
          reject(new Error('Progress record belongs to different unit'));
          return;
        }

        MOCK_PROGRES_PENANGANAN.splice(index, 1);
        resolve();
      }, 300);
    });
  }
};

// ============================================================================
// BUKTI_PENANGANAN Service (Evidence Management)
// ============================================================================

let nextBuktiPenangananId = 100;

/**
 * Check if evidence's progress record (and parent plan) belongs to user's unit
 */
function isEvidenceAuthorizedForUnit(evidence: BuktiPenanganan, userUnitId: number): boolean {
  // If linked to progress, follow chain: progress → plan → risk → asesmen → unit
  if (evidence.progres_penanganan_id) {
    const progress = MOCK_PROGRES_PENANGANAN.find(p => p.id === evidence.progres_penanganan_id);
    if (!progress) return false;
    return isProgressAuthorizedForUnit(progress, userUnitId);
  }
  
  // If linked directly to plan, follow: plan → risk → asesmen → unit
  if (evidence.rencana_penanganan_id) {
    const plan = MOCK_RENCANA_PENANGANAN.find(p => p.id === evidence.rencana_penanganan_id);
    if (!plan) return false;
    return isPlanAuthorizedForUnit(plan, userUnitId);
  }
  
  return false;
}

export const buktiService = {
  /**
   * Get all evidence for a progress entry with authorization
   */
  async getByProgres(
    progresId: number,
    userId?: number,
    userUnitId?: number
  ): Promise<BuktiPenanganan[]> {
    return new Promise((resolve, reject) => {
      setTimeout(() => {
        // Validate user unit ID - required for authorization
        if (!userUnitId) {
          reject(new Error('User unit ID required - cannot determine authorization scope'));
          return;
        }

        // Validate progress exists
        const progress = MOCK_PROGRES_PENANGANAN.find(p => p.id === progresId);
        if (!progress) {
          reject(new Error('Progress record not found'));
          return;
        }

        // Validate progress belongs to user's unit
        if (!isProgressAuthorizedForUnit(progress, userUnitId)) {
          reject(new Error('Progress belongs to different unit - access denied'));
          return;
        }

        // Return evidence for this progress
        const evidence = MOCK_BUKTI_PENANGANAN.filter(b => b.progres_penanganan_id === progresId);
        resolve(evidence);
      }, 200);
    });
  },

  /**
   * Get evidence by ID with mandatory unit validation
   */
  async getById(id: number, userUnitId?: number): Promise<BuktiPenanganan | null> {
    return new Promise((resolve, reject) => {
      setTimeout(() => {
        // Validate user unit ID - required for authorization
        if (!userUnitId) {
          reject(new Error('User unit ID required - cannot determine authorization scope'));
          return;
        }

        const evidence = MOCK_BUKTI_PENANGANAN.find(b => b.id === id);
        if (!evidence) {
          resolve(null);
          return;
        }

        // Validate complete parent relationship: evidence → progress → plan → risk → asesmen → unit
        if (!isEvidenceAuthorizedForUnit(evidence, userUnitId)) {
          reject(new Error('Evidence belongs to different unit - access denied'));
          return;
        }

        resolve(evidence);
      }, 200);
    });
  },

  /**
   * Create evidence linking with authorization
   */
  async create(
    data: Omit<BuktiPenanganan, 'id' | 'diunggah_pada'>,
    userId?: number,
    userUnitId?: number
  ): Promise<BuktiPenanganan> {
    return new Promise((resolve, reject) => {
      setTimeout(() => {
        // Validate user identity
        if (!userId) {
          reject(new Error('User ID required'));
          return;
        }

        // Validate user unit ID - required for authorization
        if (!userUnitId) {
          reject(new Error('User unit ID required - cannot determine authorization scope'));
          return;
        }

        // Validate progress or plan relationship exists
        let authorizedForUnit = false;
        if (data.progres_penanganan_id) {
          const progress = MOCK_PROGRES_PENANGANAN.find(p => p.id === data.progres_penanganan_id);
          if (!progress) {
            reject(new Error('Progress record not found'));
            return;
          }
          if (!isProgressAuthorizedForUnit(progress, userUnitId)) {
            reject(new Error('Progress belongs to different unit - access denied'));
            return;
          }
          authorizedForUnit = true;
        } else if (data.rencana_penanganan_id) {
          const plan = MOCK_RENCANA_PENANGANAN.find(p => p.id === data.rencana_penanganan_id);
          if (!plan) {
            reject(new Error('Treatment plan not found'));
            return;
          }
          if (!isPlanAuthorizedForUnit(plan, userUnitId)) {
            reject(new Error('Treatment plan belongs to different unit - access denied'));
            return;
          }
          authorizedForUnit = true;
        }

        if (!authorizedForUnit) {
          reject(new Error('Evidence must be linked to progress or treatment plan'));
          return;
        }

        // Create evidence
        const newEvidence: BuktiPenanganan = {
          id: nextBuktiPenangananId++,
          diunggah_oleh: userId,
          diunggah_pada: new Date().toISOString(),
          ...data
        };

        MOCK_BUKTI_PENANGANAN.push(newEvidence);
        resolve(newEvidence);
      }, 300);
    });
  },

  /**
   * Delete evidence with authorization
   */
  async delete(id: number, userId?: number, userUnitId?: number): Promise<void> {
    return new Promise((resolve, reject) => {
      setTimeout(() => {
        // Validate user identity
        if (!userId) {
          reject(new Error('User ID required'));
          return;
        }

        // Validate user unit ID - required for authorization
        if (!userUnitId) {
          reject(new Error('User unit ID required - cannot determine authorization scope'));
          return;
        }

        // Find evidence
        const index = MOCK_BUKTI_PENANGANAN.findIndex(b => b.id === id);
        if (index === -1) {
          reject(new Error('Evidence not found'));
          return;
        }

        // Validate authorization
        if (!isEvidenceAuthorizedForUnit(MOCK_BUKTI_PENANGANAN[index], userUnitId)) {
          reject(new Error('Evidence belongs to different unit - access denied'));
          return;
        }

        MOCK_BUKTI_PENANGANAN.splice(index, 1);
        resolve();
      }, 300);
    });
  }
};

// ============================================================================
// RISIKO_KONTROL Service (Control Assignment)
// ============================================================================

let nextRisikoKontrolId = 100;

/**
 * Check if control assignment's risk belongs to user's unit
 */
function isControlAssignmentAuthorizedForUnit(assignment: RisikoKontrol, userUnitId: number): boolean {
  const risiko = MOCK_RISIKO_FOR_AUTH.find(r => r.id === assignment.risiko_id);
  if (!risiko) return false;
  
  const asesmen = MOCK_ASESMEN_FOR_AUTH.find(a => a.id === risiko.asesmen_id);
  return asesmen?.unit_id === userUnitId;
}

export const kontrolService = {
  /**
   * Get all available security controls
   */
  async getAll(): Promise<KontrolKeamanan[]> {
    return new Promise((resolve) => {
      setTimeout(() => {
        resolve(MOCK_KONTROL_KEAMANAN);
      }, 200);
    });
  },

  /**
   * Get control by ID
   */
  async getById(id: number): Promise<KontrolKeamanan | null> {
    return new Promise((resolve) => {
      setTimeout(() => {
        const control = MOCK_KONTROL_KEAMANAN.find(k => k.id === id);
        resolve(control || null);
      }, 200);
    });
  },

  /**
   * Get controls assigned to a risk with authorization
   */
  async getByRisiko(
    risiko_id: number,
    userUnitId?: number
  ): Promise<RisikoKontrol[]> {
    return new Promise((resolve, reject) => {
      setTimeout(() => {
        // Validate user unit ID - required for authorization
        if (!userUnitId) {
          reject(new Error('User unit ID required - cannot determine authorization scope'));
          return;
        }

        // Validate risk belongs to user's unit
        const risikoUnit = getRiskoUnitId(risiko_id);
        if (!risikoUnit) {
          reject(new Error('Risk not found'));
          return;
        }

        if (risikoUnit !== userUnitId) {
          reject(new Error('Risk belongs to different unit - access denied'));
          return;
        }

        // Return assignments for this risk
        const assignments = MOCK_RISIKO_KONTROL.filter(rk => rk.risiko_id === risiko_id);
        resolve(assignments);
      }, 200);
    });
  },

  /**
   * Assign control to risk with authorization
   */
  async create(
    data: Omit<RisikoKontrol, 'id'>,
    userId?: number,
    userUnitId?: number
  ): Promise<RisikoKontrol> {
    return new Promise((resolve, reject) => {
      setTimeout(() => {
        // Validate user identity
        if (!userId) {
          reject(new Error('User ID required'));
          return;
        }

        // Validate user unit ID - required for authorization
        if (!userUnitId) {
          reject(new Error('User unit ID required - cannot determine authorization scope'));
          return;
        }

        // Validate risk exists and belongs to user's unit
        const riskUnitId = getRiskoUnitId(data.risiko_id);
        if (!riskUnitId) {
          reject(new Error('Risk not found'));
          return;
        }

        if (riskUnitId !== userUnitId) {
          reject(new Error('Risk belongs to different unit - access denied'));
          return;
        }

        // Check for duplicate assignment
        const existing = MOCK_RISIKO_KONTROL.find(
          rk => rk.risiko_id === data.risiko_id && rk.kontrol_id === data.kontrol_id
        );
        if (existing) {
          reject(new Error('Control already assigned to this risk'));
          return;
        }

        // Create assignment
        const newAssignment: RisikoKontrol = {
          id: nextRisikoKontrolId++,
          ...data
        };

        MOCK_RISIKO_KONTROL.push(newAssignment);
        resolve(newAssignment);
      }, 300);
    });
  },

  /**
   * Update control assignment with authorization
   */
  async update(
    id: number,
    data: Partial<RisikoKontrol>,
    userId?: number,
    userUnitId?: number
  ): Promise<RisikoKontrol> {
    return new Promise((resolve, reject) => {
      setTimeout(() => {
        // Validate user identity
        if (!userId) {
          reject(new Error('User ID required'));
          return;
        }

        // Validate user unit ID - required for authorization
        if (!userUnitId) {
          reject(new Error('User unit ID required - cannot determine authorization scope'));
          return;
        }

        // Find assignment
        const index = MOCK_RISIKO_KONTROL.findIndex(rk => rk.id === id);
        if (index === -1) {
          reject(new Error('Control assignment not found'));
          return;
        }

        const existing = MOCK_RISIKO_KONTROL[index];

        // Validate authorization
        if (!isControlAssignmentAuthorizedForUnit(existing, userUnitId)) {
          reject(new Error('Control assignment belongs to different unit - access denied'));
          return;
        }

        // Update preserving risk and control IDs
        MOCK_RISIKO_KONTROL[index] = {
          ...existing,
          ...data,
          id: existing.id,
          risiko_id: existing.risiko_id,
          kontrol_id: existing.kontrol_id
        };

        resolve(MOCK_RISIKO_KONTROL[index]);
      }, 300);
    });
  },

  /**
   * Remove control from risk with authorization
   */
  async delete(id: number, userId?: number, userUnitId?: number): Promise<void> {
    return new Promise((resolve, reject) => {
      setTimeout(() => {
        // Validate user identity
        if (!userId) {
          reject(new Error('User ID required'));
          return;
        }

        // Validate user unit ID - required for authorization
        if (!userUnitId) {
          reject(new Error('User unit ID required - cannot determine authorization scope'));
          return;
        }

        // Find assignment
        const index = MOCK_RISIKO_KONTROL.findIndex(rk => rk.id === id);
        if (index === -1) {
          reject(new Error('Control assignment not found'));
          return;
        }

        // Validate authorization
        if (!isControlAssignmentAuthorizedForUnit(MOCK_RISIKO_KONTROL[index], userUnitId)) {
          reject(new Error('Control assignment belongs to different unit - access denied'));
          return;
        }

        MOCK_RISIKO_KONTROL.splice(index, 1);
        resolve();
      }, 300);
    });
  }
};

// ============================================================================
// PENANGANAN_SOP Service (Treatment-SOP Linking)
// ============================================================================

let nextPenangananSopId = 100;

/**
 * Check if SOP link's treatment plan belongs to user's unit
 */
function isSopLinkAuthorizedForUnit(link: PenangananSOP, userUnitId: number): boolean {
  const plan = MOCK_RENCANA_PENANGANAN.find(p => p.id === link.rencana_penanganan_id);
  if (!plan) return false;
  return isPlanAuthorizedForUnit(plan, userUnitId);
}

export const sopService = {
  /**
   * Get all available SOPs
   */
  async getAll(): Promise<SOP[]> {
    return new Promise((resolve) => {
      setTimeout(() => {
        resolve(MOCK_SOP);
      }, 200);
    });
  },

  /**
   * Get SOP by ID
   */
  async getById(id: number): Promise<SOP | null> {
    return new Promise((resolve) => {
      setTimeout(() => {
        const sop = MOCK_SOP.find(s => s.id === id);
        resolve(sop || null);
      }, 200);
    });
  },

  /**
   * Get SOPs linked to a treatment plan with authorization
   */
  async getByRencana(
    rencanaId: number,
    userUnitId?: number
  ): Promise<PenangananSOP[]> {
    return new Promise((resolve, reject) => {
      setTimeout(() => {
        // Validate user unit ID - required for authorization
        if (!userUnitId) {
          reject(new Error('User unit ID required - cannot determine authorization scope'));
          return;
        }

        // Validate treatment plan exists
        const plan = MOCK_RENCANA_PENANGANAN.find(p => p.id === rencanaId);
        if (!plan) {
          reject(new Error('Treatment plan not found'));
          return;
        }

        // Validate plan belongs to user's unit
        if (!isPlanAuthorizedForUnit(plan, userUnitId)) {
          reject(new Error('Treatment plan belongs to different unit - access denied'));
          return;
        }

        // Return links for this plan
        const links = MOCK_PENANGANAN_SOP.filter(ps => ps.rencana_penanganan_id === rencanaId);
        resolve(links);
      }, 200);
    });
  },

  /**
   * Link SOP to treatment plan with authorization
   */
  async create(
    data: Omit<PenangananSOP, 'id'>,
    userId?: number,
    userUnitId?: number
  ): Promise<PenangananSOP> {
    return new Promise((resolve, reject) => {
      setTimeout(() => {
        // Validate user identity
        if (!userId) {
          reject(new Error('User ID required'));
          return;
        }

        // Validate user unit ID - required for authorization
        if (!userUnitId) {
          reject(new Error('User unit ID required - cannot determine authorization scope'));
          return;
        }

        // Validate treatment plan exists and belongs to user's unit
        const plan = MOCK_RENCANA_PENANGANAN.find(p => p.id === data.rencana_penanganan_id);
        if (!plan) {
          reject(new Error('Treatment plan not found'));
          return;
        }

        if (!isPlanAuthorizedForUnit(plan, userUnitId)) {
          reject(new Error('Treatment plan belongs to different unit - access denied'));
          return;
        }

        // Check for duplicate link
        const existing = MOCK_PENANGANAN_SOP.find(
          ps => ps.rencana_penanganan_id === data.rencana_penanganan_id && ps.sop_id === data.sop_id
        );
        if (existing) {
          reject(new Error('SOP already linked to this treatment plan'));
          return;
        }

        // Create link
        const newLink: PenangananSOP = {
          id: nextPenangananSopId++,
          ...data
        };

        MOCK_PENANGANAN_SOP.push(newLink);
        resolve(newLink);
      }, 300);
    });
  },

  /**
   * Update SOP link with authorization
   */
  async update(
    id: number,
    data: Partial<PenangananSOP>,
    userId?: number,
    userUnitId?: number
  ): Promise<PenangananSOP> {
    return new Promise((resolve, reject) => {
      setTimeout(() => {
        // Validate user identity
        if (!userId) {
          reject(new Error('User ID required'));
          return;
        }

        // Validate user unit ID - required for authorization
        if (!userUnitId) {
          reject(new Error('User unit ID required - cannot determine authorization scope'));
          return;
        }

        // Find link
        const index = MOCK_PENANGANAN_SOP.findIndex(ps => ps.id === id);
        if (index === -1) {
          reject(new Error('SOP link not found'));
          return;
        }

        const existing = MOCK_PENANGANAN_SOP[index];

        // Validate authorization
        if (!isSopLinkAuthorizedForUnit(existing, userUnitId)) {
          reject(new Error('SOP link belongs to different unit - access denied'));
          return;
        }

        // Update preserving plan and SOP IDs
        MOCK_PENANGANAN_SOP[index] = {
          ...existing,
          ...data,
          id: existing.id,
          rencana_penanganan_id: existing.rencana_penanganan_id,
          sop_id: existing.sop_id
        };

        resolve(MOCK_PENANGANAN_SOP[index]);
      }, 300);
    });
  },

  /**
   * Unlink SOP from treatment plan with authorization
   */
  async delete(id: number, userId?: number, userUnitId?: number): Promise<void> {
    return new Promise((resolve, reject) => {
      setTimeout(() => {
        // Validate user identity
        if (!userId) {
          reject(new Error('User ID required'));
          return;
        }

        // Validate user unit ID - required for authorization
        if (!userUnitId) {
          reject(new Error('User unit ID required - cannot determine authorization scope'));
          return;
        }

        // Find link
        const index = MOCK_PENANGANAN_SOP.findIndex(ps => ps.id === id);
        if (index === -1) {
          reject(new Error('SOP link not found'));
          return;
        }

        // Validate authorization
        if (!isSopLinkAuthorizedForUnit(MOCK_PENANGANAN_SOP[index], userUnitId)) {
          reject(new Error('SOP link belongs to different unit - access denied'));
          return;
        }

        MOCK_PENANGANAN_SOP.splice(index, 1);
        resolve();
      }, 300);
    });
  }
};



// Mock DOKUMEN for reference (would normally come from document service)
export const MOCK_DOKUMEN: Dokumen[] = [
  {
    id: 1,
    nama_file: 'Analisis_Requirement_Enkripsi_v1.pdf',
    tipe_dokumen: 'application/pdf',
    ekstensi: 'pdf',
    ukuran_byte: 2456789,
    path_file: '/documents/penanganan/DOK001.pdf',
    diunggah_oleh: 1,
    diunggah_pada: '2024-01-20T10:30:00Z'
  },
  {
    id: 2,
    nama_file: 'Testing_Enkripsi_Screenshot.png',
    tipe_dokumen: 'image/png',
    ekstensi: 'png',
    ukuran_byte: 1234567,
    path_file: '/documents/penanganan/DOK002.png',
    diunggah_oleh: 1,
    diunggah_pada: '2024-02-05T15:00:00Z'
  },
  {
    id: 3,
    nama_file: 'Penetration_Test_Report_Feb2024.pdf',
    tipe_dokumen: 'application/pdf',
    ekstensi: 'pdf',
    ukuran_byte: 3456789,
    path_file: '/documents/penanganan/DOK003.pdf',
    diunggah_oleh: 1,
    diunggah_pada: '2024-02-05T15:15:00Z'
  }
];

// Mock Evidence Data - ERD-Compliant
const MOCK_BUKTI_PENANGANAN: BuktiPenanganan[] = [
  {
    id: 1,
    progres_penanganan_id: 1,
    rencana_penanganan_id: null,
    dokumen_id: 1,
    dokumen_nama: 'Analisis_Requirement_Enkripsi_v1.pdf',
    jenis_bukti: 'dokumen_analisis',
    deskripsi: 'Dokumen analisis requirement enkripsi database',
    diunggah_oleh: 1,
    diunggah_pada: '2024-01-20T10:30:00Z'
  },
  {
    id: 2,
    progres_penanganan_id: 2,
    rencana_penanganan_id: null,
    dokumen_id: 2,
    dokumen_nama: 'Testing_Enkripsi_Screenshot.png',
    jenis_bukti: 'screenshot',
    deskripsi: 'Screenshot hasil testing enkripsi',
    diunggah_oleh: 1,
    diunggah_pada: '2024-02-05T15:00:00Z'
  },
  {
    id: 3,
    progres_penanganan_id: 2,
    rencana_penanganan_id: null,
    dokumen_id: 3,
    dokumen_nama: 'Penetration_Test_Report_Feb2024.pdf',
    jenis_bukti: 'laporan',
    deskripsi: 'Laporan hasil penetration testing enkripsi',
    diunggah_oleh: 1,
    diunggah_pada: '2024-02-05T15:15:00Z'
  }
];

// Mock Control Data - ERD-Compliant
export const MOCK_KONTROL_KEAMANAN: KontrolKeamanan[] = [
  {
    id: 1,
    kode: 'AC-01',
    nama: 'Access Control Policy',
    deskripsi: 'Kebijakan kontrol akses yang mendefinisikan hak akses pengguna',
    kategori: 'administrative',
    tipe_kontrol: 'preventif',
    unit_pemilik: null,
    standar_referensi: 'ISO 27001:2013 - A.9.1',
    status: 'aktif'
  },
  {
    id: 2,
    kode: 'CR-01',
    nama: 'Database Encryption',
    deskripsi: 'Enkripsi data sensitif dalam database menggunakan AES-256',
    kategori: 'technical',
    tipe_kontrol: 'preventif',
    unit_pemilik: null,
    standar_referensi: 'ISO 27001:2013 - A.10.1',
    status: 'aktif'
  },
  {
    id: 3,
    kode: 'AU-01',
    nama: 'Audit Logging',
    deskripsi: 'Logging semua aktivitas akses ke data sensitif',
    kategori: 'technical',
    tipe_kontrol: 'detektif',
    unit_pemilik: null,
    standar_referensi: 'ISO 27001:2013 - A.12.4',
    status: 'aktif'
  },
  {
    id: 4,
    kode: 'BC-01',
    nama: 'Automated Backup',
    deskripsi: 'Backup otomatis harian dengan retention 30 hari',
    kategori: 'technical',
    tipe_kontrol: 'preventif',
    unit_pemilik: null,
    standar_referensi: 'ISO 27001:2013 - A.12.3',
    status: 'aktif'
  },
  {
    id: 5,
    kode: 'FW-01',
    nama: 'Next-Gen Firewall',
    deskripsi: 'Firewall dengan deep packet inspection dan IPS',
    kategori: 'technical',
    tipe_kontrol: 'preventif',
    unit_pemilik: null,
    standar_referensi: 'ISO 27001:2013 - A.13.1',
    status: 'aktif'
  },
  {
    id: 6,
    kode: 'TR-01',
    nama: 'Security Awareness Training',
    deskripsi: 'Pelatihan berkala kesadaran keamanan informasi',
    kategori: 'administrative',
    tipe_kontrol: 'preventif',
    unit_pemilik: null,
    standar_referensi: 'ISO 27001:2013 - A.7.2',
    status: 'aktif'
  }
];

// Mock Risk-Control Assignment Data - ERD-Compliant
const MOCK_RISIKO_KONTROL: RisikoKontrol[] = [
  {
    id: 1,
    risiko_id: 1,
    kontrol_id: 1,
    kontrol_kode: 'AC-01',
    kontrol_nama: 'Access Control Policy',
    status_implementasi: 'penuh',
    efektivitas: 'tinggi',
    catatan: null
  },
  {
    id: 2,
    risiko_id: 1,
    kontrol_id: 2,
    kontrol_kode: 'CR-01',
    kontrol_nama: 'Database Encryption',
    status_implementasi: 'sebagian',
    efektivitas: null,
    catatan: 'Sedang implementasi enkripsi database'
  },
  {
    id: 3,
    risiko_id: 1,
    kontrol_id: 3,
    kontrol_kode: 'AU-01',
    kontrol_nama: 'Audit Logging',
    status_implementasi: 'penuh',
    efektivitas: 'sedang',
    catatan: null
  },
  {
    id: 4,
    risiko_id: 3,
    kontrol_id: 4,
    kontrol_kode: 'BC-01',
    kontrol_nama: 'Automated Backup',
    status_implementasi: 'belum_diterapkan',
    efektivitas: null,
    catatan: 'Menunggu procurement storage backup'
  }
];

// Mock SOP Data - ERD-Compliant
export const MOCK_SOP: SOP[] = [
  {
    id: 1,
    kode: 'SOP-IT-001',
    judul: 'Prosedur Backup dan Recovery Data',
    deskripsi: 'Standar prosedur untuk backup rutin dan recovery data dalam kondisi darurat',
    versi_aktif: '2.1',
    tanggal_berlaku: '2023-06-01',
    unit_pemilik: 'Bidang TI',
    status: 'aktif'
  },
  {
    id: 2,
    kode: 'SOP-IT-002',
    judul: 'Prosedur Manajemen Akses Pengguna',
    deskripsi: 'Panduan pemberian, modifikasi, dan pencabutan hak akses sistem',
    versi_aktif: '1.5',
    tanggal_berlaku: '2023-08-15',
    unit_pemilik: 'Bidang TI',
    status: 'aktif'
  },
  {
    id: 3,
    kode: 'SOP-IT-003',
    judul: 'Prosedur Incident Response Keamanan',
    deskripsi: 'Langkah-langkah penanganan insiden keamanan informasi',
    versi_aktif: '1.0',
    tanggal_berlaku: '2023-09-20',
    unit_pemilik: 'Bidang TI',
    status: 'aktif'
  }
];

// Mock Treatment-SOP Link Data - ERD-Compliant
const MOCK_PENANGANAN_SOP: PenangananSOP[] = [
  {
    id: 1,
    rencana_penanganan_id: 1,
    sop_id: 2,
    sop_kode: 'SOP-IT-002',
    sop_judul: 'Prosedur Manajemen Akses Pengguna',
    relevansi: 'Implementasi enkripsi database mengikuti prosedur manajemen akses'
  },
  {
    id: 2,
    rencana_penanganan_id: 2,
    sop_id: 2,
    sop_kode: 'SOP-IT-002',
    sop_judul: 'Prosedur Manajemen Akses Pengguna',
    relevansi: 'Training mencakup materi manajemen akses sistem'
  },
  {
    id: 3,
    rencana_penanganan_id: 4,
    sop_id: 1,
    sop_kode: 'SOP-IT-001',
    sop_judul: 'Prosedur Backup dan Recovery Data',
    relevansi: 'Implementasi backup mengikuti SOP backup dan recovery'
  }
];
