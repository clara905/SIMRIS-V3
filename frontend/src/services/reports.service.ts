/**
 * Reports & Analytics Service
 * 
 * TASK 1 - AUTHORIZATION UPDATE:
 * All 8 report methods now require userUnitId parameter with fail-closed validation.
 * Implements strict unit-based authorization (Number.isInteger(userUnitId) && userUnitId > 0)
 * 
 * Methods updated:
 * 1. getDashboardStats(userUnitId)
 * 2. getAssetReportSummary(userUnitId)
 * 3. getAssetReportData(filters, userUnitId)
 * 4. getRiskReportSummary(userUnitId)
 * 5. getRiskReportData(filters, userUnitId)
 * 6. getTreatmentReportSummary(userUnitId)
 * 7. getTreatmentReportData(filters, userUnitId)
 * 8. getDocumentReportData(userUnitId)
 * 
 * Consolidates data from existing modules:
 * - Asset Management (asset.service.ts)
 * - Risk Assessment (asesmen.service.ts - MOCK_RISIKO, MOCK_PENILAIAN, MOCK_RISIKO_ASET)
 * - Risk Treatment (penanganan.service.ts - MOCK_RENCANA_PENANGANAN)
 * - Documentation & SOP (document.service.ts)
 * 
 * All data is derived from existing service mock data.
 * No duplicate datasets. No invented statistics.
 * ERD-compliant relationships maintained.
 */

import { assetService } from './asset.service';
import { documentService } from './document.service';
import { asesmenService, risikoService, penilaianService, risikoAsetService } from './asesmen.service';
import { rencanaPenangananService, progresService } from './penanganan.service';
import type {
  AsesmenRisiko,
  Asset,
  AssetCategory,
  AssetCondition,
  AssetStatus,
  PenilaianRisiko,
  RencanaPenanganan,
  Risiko,
} from '@/types/risk.types';

// ─── Report Dashboard Stats ──────────────────────────────────────────────────

export interface ReportDashboardStats {
  // Assets
  totalAssets: number;
  assetsByCategory: { category: AssetCategory; count: number }[];
  assetsByCondition: { condition: AssetCondition; count: number }[];
  assetsByStatus: { status: AssetStatus; count: number }[];
  
  // Risks (unit-scoped via Assessment -> Unit)
  totalRisks: number;
  risksByLevel: { level: string; count: number; color: string }[];
  criticalRisks: number;
  
  // Treatments (unit-scoped via Treatment -> Risk -> Assessment -> Unit)
  totalTreatments: number;
  treatmentsByStatus: { status: string; count: number; color: string }[];
  completedTreatments: number;
  inProgressTreatments: number;
  
  // Documents
  totalDocuments: number;
  documentsByType: { type: string; count: number }[];
  
  // SOPs
  totalSOPs: number;
  activeSOPs: number;

  // Non-fatal partial section errors (when at least one section loads)
  sectionErrors?: string[];
}

// ─── Asset Report Data ───────────────────────────────────────────────────────

export interface AssetReportSummary {
  totalAssets: number;
  byCategory: Record<string, number>;
  byCondition: Record<string, number>;
  byStatus: Record<string, number>;
  totalValue: number;
  avgCIA: { C: number; I: number; A: number };
}

export interface AssetReportFilters {
  search?: string;
  category?: string;
  condition?: string;
  status?: string;
  classification?: string;
}

// ─── Risk Assessment Report Data ─────────────────────────────────────────────

/**
 * Phase 8.1: Risk report data now uses actual RISIKO + PENILAIAN_RISIKO from asesmen.service.ts
 * No duplicate mock data. Real ERD-compliant relationships.
 */

export interface RiskReportSummary {
  totalRisks: number;
  byLevel: Record<string, number>;
  byCategory: Record<string, number>;
  avgLikelihood: number;
  avgImpact: number;
}

export interface RiskReportItem {
  id: number;
  kode: string;
  skenario: string;
  level: string; // 'Ekstrem', 'Tinggi', 'Sedang', 'Rendah', 'Sangat Rendah' from PENILAIAN_RISIKO
  levelColor: string;
  aset: string[]; // Asset codes from RISIKO_ASET
  kemungkinan: number | null;
  dampak: number | null;
  tingkat_risiko_nama: string | null;
}

export interface RiskReportFilters {
  level?: string;
  search?: string;
}

// ─── Treatment Report Data ───────────────────────────────────────────────────

/**
 * Phase 8.1: Treatment report data now uses actual RENCANA_PENANGANAN from penanganan.service.ts
 * No duplicate mock data. Real ERD-compliant relationships.
 */

export interface TreatmentReportSummary {
  totalTreatments: number;
  byStatus: Record<string, number>;
  byStrategy: Record<string, number>;
  avgProgress: number;
  overdueTreatments: number;
}

export interface TreatmentReportItem {
  id_rencana: string; // Primary key from RENCANA_PENANGANAN
  id_risiko: string;
  deskripsi: string;
  strategi: string;
  status: string;
  progres?: number;
  pic: string;
  tgl_target: string;
}

export interface TreatmentReportFilters {
  status?: string;
  search?: string;
}

// ─── Authorization Helpers ───────────────────────────────────────────────────

/**
 * TASK 1: Validate unit authorization with fail-closed policy
 * @param userUnitId - The user's unit ID to authorize
 * @throws Error if userUnitId is invalid (not integer or <= 0)
 */
function validateUnitAuthorization(userUnitId: number | undefined | null): asserts userUnitId is number {
  if (!Number.isInteger(userUnitId) || (userUnitId as number) <= 0) {
    throw new Error('[reportsService] Authorization failed: Invalid userUnitId. Must be integer > 0');
  }
}

function validateUserAuthorization(userId: number | undefined | null): asserts userId is number {
  if (!Number.isInteger(userId) || (userId as number) <= 0) {
    throw new Error('[reportsService] Authorization failed: Invalid userId. Must be integer > 0');
  }
}

function isAuthorizationError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  return (
    msg.includes('authorization') ||
    msg.includes('user unit') ||
    msg.includes('user id required') ||
    msg.includes('akses ditolak') ||
    msg.includes('unauthorized') ||
    msg.includes('access denied') ||
    msg.includes('different unit')
  );
}

// ─── Shared Unit-Scoped Data Fetchers ────────────────────────────────────────

async function fetchAuthorizedAssets(
  filters: Omit<AssetReportFilters, 'classification'>,
  userUnitId: number,
  callerName: string,
): Promise<Asset[]> {
  let allAssets: Asset[] = [];
  let currentPage = 1;
  let hasMorePages = true;
  const MAX_PAGES = 1000;

  while (hasMorePages && currentPage <= MAX_PAGES) {
    const result = await assetService.list({
      page: currentPage,
      userUnitId,
      q: filters.search || undefined,
      kategori: filters.category || undefined,
      kondisi: filters.condition || undefined,
      status: filters.status || undefined,
    });

    if (!result || !result.data || !result.meta) {
      console.error(`[${callerName}] Invalid pagination response structure:`, result);
      throw new Error('Invalid pagination response from asset service');
    }

    const lastPage = result.meta.last_page;
    if (
      typeof lastPage !== 'number' ||
      !isFinite(lastPage) ||
      lastPage < 1 ||
      !Number.isInteger(lastPage)
    ) {
      console.error(`[${callerName}] Invalid last_page value:`, lastPage);
      throw new Error('Invalid pagination metadata: last_page must be a positive integer');
    }

    allAssets = allAssets.concat(result.data);
    hasMorePages = currentPage < lastPage;
    currentPage++;
  }

  if (currentPage > MAX_PAGES && hasMorePages) {
    console.error(`[${callerName}] Pagination limit exceeded while more pages remain`);
    throw new Error(`Pagination exceeded maximum limit of ${MAX_PAGES} pages. Dataset too large or pagination metadata invalid.`);
  }

  // Defense-in-depth unit check
  return allAssets.filter((a) => a.unit_id === userUnitId);
}

async function fetchAuthorizedUnitRisks(
  userUnitId: number,
  includeAssets = false,
): Promise<{
  risks: Risiko[];
  assessmentsByRiskId: Map<number, PenilaianRisiko>;
  assetsByRiskId: Map<number, string[]>;
}> {
  const allAssessments: AsesmenRisiko[] = [];
  let currentPage = 1;
  let hasMorePages = true;
  const MAX_PAGES = 1000;

  while (hasMorePages && currentPage <= MAX_PAGES) {
    const res = await asesmenService.list({ page: currentPage });
    if (!res || !res.data || !res.meta) {
      throw new Error('Invalid pagination response from asesmen service');
    }

    const lastPage = res.meta.last_page;
    if (
      typeof lastPage !== 'number' ||
      !isFinite(lastPage) ||
      lastPage < 1 ||
      !Number.isInteger(lastPage)
    ) {
      throw new Error('Invalid pagination metadata from asesmen service');
    }

    allAssessments.push(...res.data);
    hasMorePages = currentPage < lastPage;
    currentPage++;
  }

  // Filter assessments by authorized unit BEFORE fetching child risks
  const unitAssessments = allAssessments.filter((a) => a.unit_id === userUnitId);

  const riskLists = await Promise.all(
    unitAssessments.map((a) => risikoService.listByAsesmen(a.id)),
  );
  const authorizedRisks = riskLists.flat();

  const assessmentsByRiskId = new Map<number, PenilaianRisiko>();
  const assetsByRiskId = new Map<number, string[]>();

  await Promise.all(
    authorizedRisks.map(async (risk) => {
      const evaluations = await penilaianService.listByRisiko(risk.id);
      if (evaluations.length > 0) {
        const latest = [...evaluations].sort(
          (a, b) => new Date(b.dinilai_pada).getTime() - new Date(a.dinilai_pada).getTime(),
        )[0];
        assessmentsByRiskId.set(risk.id, latest);
      }

      if (includeAssets) {
        const riskAssets = await risikoAsetService.listByRisiko(risk.id);
        assetsByRiskId.set(
          risk.id,
          riskAssets.map((ra) => ra.kode_aset_snapshot),
        );
      }
    }),
  );

  return { risks: authorizedRisks, assessmentsByRiskId, assetsByRiskId };
}

async function fetchAuthorizedTreatmentsWithProgress(
  userUnitId: number,
  userId: number | undefined,
): Promise<Array<{ treatment: RencanaPenanganan; progressPct: number; actualStatus: string }>> {
  validateUserAuthorization(userId);
  const authorizedTreatments = await rencanaPenangananService.getAll(userId, userUnitId);
  const now = new Date();

  return Promise.all(
    authorizedTreatments.map(async (treatment) => {
      const targetDate = new Date(treatment.tanggal_selesai_rencana);
      const actualStatus =
        treatment.status !== 'selesai' && targetDate < now ? 'terlambat' : treatment.status;

      const progressEntries = await progresService.getByRencana(treatment.id, userId, userUnitId);
      let progressPct = 0;
      if (progressEntries.length > 0) {
        const latest = [...progressEntries].sort(
          (a, b) => new Date(b.tanggal_progres).getTime() - new Date(a.tanggal_progres).getTime(),
        )[0];
        progressPct = latest.progres_persen;
      } else if (treatment.status === 'selesai') {
        progressPct = 100;
      } else {
        progressPct = treatment.progres_persen ?? 0;
      }

      return { treatment, progressPct, actualStatus };
    }),
  );
}

// ─── TASK 3: CSV Export Utilities ──────────────────────────────────────────

/**
 * Escape CSV field value: wrap in quotes if contains comma, quotes, or newlines
 */
function escapeCSVField(value: any): string {
  if (value === null || value === undefined) return '';
  
  const str = String(value);
  
  // If contains comma, quotes, or newlines, wrap in quotes and escape internal quotes
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  
  return str;
}

/**
 * Convert array of objects to CSV string with UTF-8 BOM for Excel
 */
function convertToCSV(data: any[], headers: string[]): string {
  if (!data || data.length === 0) {
    return 'No data available';
  }
  
  // Build CSV header row
  const csvHeader = headers.map(h => escapeCSVField(h)).join(',');
  
  // Build CSV data rows
  const csvRows = data.map(row => 
    headers.map(header => escapeCSVField(row[header])).join(',')
  );
  
  // Combine header and rows
  const csvContent = [csvHeader, ...csvRows].join('\n');
  
  // Add UTF-8 BOM for Excel compatibility
  const BOM = '\uFEFF';
  return BOM + csvContent;
}

/**
 * Trigger browser download of CSV file
 */
function downloadCSV(csvContent: string, filename: string): void {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  
  link.setAttribute('href', url);
  link.setAttribute('download', filename);
  link.style.visibility = 'hidden';
  
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  
  URL.revokeObjectURL(url);
}

// ─── Service Functions ───────────────────────────────────────────────────────

export const reportsService = {
  /**
   * TASK 1: Get comprehensive dashboard statistics
   * @param userUnitId - Required: User's unit ID for fail-closed authorization
   * @param userId - Required: Authenticated user ID for unit-scoped treatment queries
   */
  async getDashboardStats(userUnitId: number, userId?: number): Promise<ReportDashboardStats> {
    // Fail-closed authorization validation
    validateUnitAuthorization(userUnitId);
    validateUserAuthorization(userId);
    
    await new Promise(resolve => setTimeout(resolve, 400));

    const [assetsRes, risksRes, treatmentsRes, docsRes] = await Promise.allSettled([
      fetchAuthorizedAssets({}, userUnitId, 'reportsService.getDashboardStats'),
      fetchAuthorizedUnitRisks(userUnitId, false),
      rencanaPenangananService.getAll(userId, userUnitId),
      Promise.all([
        documentService.getStats(userUnitId),
        documentService.getSOPs({ page: 1, per_page: 1000, userUnitId }),
      ]),
    ]);

    // Fail-closed: any authorization failure must immediately abort the entire dashboard
    for (const res of [assetsRes, risksRes, treatmentsRes, docsRes]) {
      if (res.status === 'rejected' && isAuthorizationError(res.reason)) {
        throw res.reason;
      }
    }

    const sectionErrors: string[] = [];

    // 1. Assets
    let assets: Asset[] = [];
    if (assetsRes.status === 'fulfilled') {
      assets = assetsRes.value;
    } else {
      console.error('[reportsService.getDashboardStats] Asset section failed:', assetsRes.reason);
      sectionErrors.push('Laporan Aset');
    }

    const categoryMap = new Map<AssetCategory, number>();
    const conditionMap = new Map<AssetCondition, number>();
    const statusMap = new Map<AssetStatus, number>();
    assets.forEach(asset => {
      categoryMap.set(asset.kategori, (categoryMap.get(asset.kategori) || 0) + 1);
      conditionMap.set(asset.kondisi, (conditionMap.get(asset.kondisi) || 0) + 1);
      statusMap.set(asset.status, (statusMap.get(asset.status) || 0) + 1);
    });

    const assetsByCategory = Array.from(categoryMap.entries()).map(([category, count]) => ({ category, count }));
    const assetsByCondition = Array.from(conditionMap.entries()).map(([condition, count]) => ({ condition, count }));
    const assetsByStatus = Array.from(statusMap.entries()).map(([status, count]) => ({ status, count }));

    // 2. Risks (UNIT-SCOPED)
    let authorizedRisks: Risiko[] = [];
    let assessmentsByRiskId = new Map<number, PenilaianRisiko>();
    if (risksRes.status === 'fulfilled') {
      authorizedRisks = risksRes.value.risks;
      assessmentsByRiskId = risksRes.value.assessmentsByRiskId;
    } else {
      console.error('[reportsService.getDashboardStats] Risk section failed:', risksRes.reason);
      sectionErrors.push('Laporan Risiko');
    }

    const levelCounts: Record<string, number> = {
      'Ekstrem': 0,
      'Tinggi': 0,
      'Sedang': 0,
      'Rendah': 0,
      'Sangat Rendah': 0,
    };

    authorizedRisks.forEach(r => {
      const evaluation = assessmentsByRiskId.get(r.id);
      if (evaluation && Object.prototype.hasOwnProperty.call(levelCounts, evaluation.tingkat_risiko_nama ?? '')) {
        levelCounts[evaluation.tingkat_risiko_nama!]++;
      }
    });

    const risksByLevel = [
      { level: 'Ekstrem', count: levelCounts['Ekstrem'], color: '#762127' },
      { level: 'Tinggi', count: levelCounts['Tinggi'], color: '#A65316' },
      { level: 'Sedang', count: levelCounts['Sedang'], color: '#8A6B00' },
      { level: 'Rendah', count: levelCounts['Rendah'], color: '#16A34A' },
      { level: 'Sangat Rendah', count: levelCounts['Sangat Rendah'], color: '#065F46' },
    ].filter(item => item.count > 0);

    // 3. Treatments (UNIT-SCOPED)
    let authorizedTreatments: RencanaPenanganan[] = [];
    if (treatmentsRes.status === 'fulfilled') {
      authorizedTreatments = treatmentsRes.value;
    } else {
      console.error('[reportsService.getDashboardStats] Treatment section failed:', treatmentsRes.reason);
      sectionErrors.push('Laporan Penanganan');
    }

    const statusCounts = {
      selesai: 0,
      sedang_berjalan: 0,
      belum_dimulai: 0,
      terlambat: 0,
    };

    const now = new Date();
    authorizedTreatments.forEach(t => {
      const targetDate = new Date(t.tanggal_selesai_rencana);
      if (t.status === 'selesai') {
        statusCounts.selesai++;
      } else if (targetDate < now) {
        statusCounts.terlambat++;
      } else if (Object.prototype.hasOwnProperty.call(statusCounts, t.status)) {
        statusCounts[t.status as keyof typeof statusCounts]++;
      }
    });

    const treatmentsByStatus = [
      { status: 'Selesai', count: statusCounts.selesai, color: '#16A34A' },
      { status: 'Berjalan', count: statusCounts.sedang_berjalan, color: '#2563EB' },
      { status: 'Belum Mulai', count: statusCounts.belum_dimulai, color: '#9CA3AF' },
      { status: 'Terlambat', count: statusCounts.terlambat, color: '#DC2626' },
    ];

    // 4. Documents & SOPs (UNIT-SCOPED)
    let totalDocuments = 0;
    let docsByType: { type: string; count: number }[] = [
      { type: 'Asesmen', count: 0 },
      { type: 'Penanganan', count: 0 },
      { type: 'SOP', count: 0 },
    ];
    let totalSOPs = 0;
    let activeSOPs = 0;

    if (docsRes.status === 'fulfilled') {
      const [docStats, sopResult] = docsRes.value;
      totalDocuments = docStats.totalDokumen;
      docsByType = [
        { type: 'Asesmen', count: docStats.dokumenAsesmen },
        { type: 'Penanganan', count: docStats.dokumenPenanganan },
        { type: 'SOP', count: docStats.dokumenSOP },
      ];
      totalSOPs = sopResult.data.length;
      activeSOPs = sopResult.data.filter(s => s.status === 'aktif').length;
    } else {
      console.error('[reportsService.getDashboardStats] Documentation section failed:', docsRes.reason);
      sectionErrors.push('Laporan Dokumentasi & SOP');
    }

    // If all 4 sections failed, treat as a full dashboard load failure
    if (sectionErrors.length === 4) {
      throw new Error('Semua sumber data laporan gagal dimuat.');
    }

    return {
      totalAssets: assets.length,
      assetsByCategory,
      assetsByCondition,
      assetsByStatus,
      totalRisks: authorizedRisks.length,
      risksByLevel,
      criticalRisks: levelCounts['Ekstrem'],
      totalTreatments: authorizedTreatments.length,
      treatmentsByStatus,
      completedTreatments: statusCounts.selesai,
      inProgressTreatments: statusCounts.sedang_berjalan,
      totalDocuments,
      documentsByType: docsByType,
      totalSOPs,
      activeSOPs,
      ...(sectionErrors.length > 0 ? { sectionErrors } : {}),
    };
  },

  /**
   * TASK 1: Get asset report summary
   * @param userUnitId - Required: User's unit ID for fail-closed authorization
   */
  async getAssetReportSummary(userUnitId: number): Promise<AssetReportSummary> {
    validateUnitAuthorization(userUnitId);
    
    await new Promise(resolve => setTimeout(resolve, 300));

    const assets = await fetchAuthorizedAssets({}, userUnitId, 'reportsService.getAssetReportSummary');

    const byCategory: Record<string, number> = {};
    const byCondition: Record<string, number> = {};
    const byStatus: Record<string, number> = {};
    let totalValue = 0;
    let totalC = 0, totalI = 0, totalA = 0;

    assets.forEach(asset => {
      byCategory[asset.kategori] = (byCategory[asset.kategori] || 0) + 1;
      byCondition[asset.kondisi] = (byCondition[asset.kondisi] || 0) + 1;
      byStatus[asset.status] = (byStatus[asset.status] || 0) + 1;
      totalValue += asset.nilai_aset;
      totalC += asset.kerahasiaan;
      totalI += asset.integritas;
      totalA += asset.ketersediaan;
    });

    return {
      totalAssets: assets.length,
      byCategory,
      byCondition,
      byStatus,
      totalValue,
      avgCIA: {
        C: assets.length > 0 ? totalC / assets.length : 0,
        I: assets.length > 0 ? totalI / assets.length : 0,
        A: assets.length > 0 ? totalA / assets.length : 0,
      },
    };
  },

  /**
   * TASK 1: Get filtered assets for reports
   * @param filters - Report filter options
   * @param userUnitId - Required: User's unit ID for fail-closed authorization
   */
  async getAssetReportData(filters: AssetReportFilters, userUnitId: number) {
    validateUnitAuthorization(userUnitId);
    
    await new Promise(resolve => setTimeout(resolve, 300));

    return fetchAuthorizedAssets(filters, userUnitId, 'reportsService.getAssetReportData');
  },

  /**
   * TASK 1: Get risk report summary
   * @param userUnitId - Required: User's unit ID for fail-closed authorization
   */
  async getRiskReportSummary(userUnitId: number): Promise<RiskReportSummary> {
    validateUnitAuthorization(userUnitId);
    
    await new Promise(resolve => setTimeout(resolve, 300));

    const { risks: authorizedRisks, assessmentsByRiskId } = await fetchAuthorizedUnitRisks(userUnitId, false);

    const byLevel: Record<string, number> = {};
    const byCategory: Record<string, number> = {};

    let totalLikelihood = 0;
    let totalImpact = 0;
    let countWithAssessment = 0;

    authorizedRisks.forEach(r => {
      const assessment = assessmentsByRiskId.get(r.id);
      if (assessment) {
        const level = assessment.tingkat_risiko_nama ?? 'Belum Dinilai';
        byLevel[level] = (byLevel[level] || 0) + 1;

        if (assessment.kemungkinan !== null && assessment.dampak !== null) {
          totalLikelihood += assessment.kemungkinan;
          totalImpact += assessment.dampak;
          countWithAssessment++;
        }
      }

      const asesmenName = r.asesmen_nama ?? `Asesmen #${r.asesmen_id}`;
      byCategory[asesmenName] = (byCategory[asesmenName] || 0) + 1;
    });

    return {
      totalRisks: authorizedRisks.length,
      byLevel,
      byCategory,
      avgLikelihood: countWithAssessment > 0 ? totalLikelihood / countWithAssessment : 0,
      avgImpact: countWithAssessment > 0 ? totalImpact / countWithAssessment : 0,
    };
  },

  /**
   * TASK 1: Get risk report data with filters
   * @param filters - Report filter options
   * @param userUnitId - Required: User's unit ID for fail-closed authorization
   */
  async getRiskReportData(filters: RiskReportFilters | undefined, userUnitId: number): Promise<RiskReportItem[]> {
    validateUnitAuthorization(userUnitId);
    
    await new Promise(resolve => setTimeout(resolve, 300));

    const { risks: authorizedRisks, assessmentsByRiskId, assetsByRiskId } = await fetchAuthorizedUnitRisks(
      userUnitId,
      true,
    );

    let items: RiskReportItem[] = authorizedRisks.map(r => {
      const assessment = assessmentsByRiskId.get(r.id);
      const assets = assetsByRiskId.get(r.id) || [];

      return {
        id: r.id,
        kode: r.kode,
        skenario: r.skenario,
        level: assessment?.tingkat_risiko_nama || 'Belum Dinilai',
        levelColor: assessment?.tingkat_risiko_warna || '#6B7280',
        aset: assets,
        kemungkinan: assessment?.kemungkinan ?? null,
        dampak: assessment?.dampak ?? null,
        tingkat_risiko_nama: assessment?.tingkat_risiko_nama || null,
      };
    });

    if (filters?.level) {
      items = items.filter(r => r.level === filters.level);
    }

    if (filters?.search) {
      const search = filters.search.toLowerCase();
      items = items.filter(r =>
        r.kode.toLowerCase().includes(search) ||
        r.skenario.toLowerCase().includes(search)
      );
    }

    return items;
  },

  /**
   * TASK 1: Get treatment report summary
   * @param userUnitId - Required: User's unit ID for fail-closed authorization
   * @param userId - Required: Authenticated user ID
   */
  async getTreatmentReportSummary(userUnitId: number, userId?: number): Promise<TreatmentReportSummary> {
    validateUnitAuthorization(userUnitId);
    
    await new Promise(resolve => setTimeout(resolve, 300));

    const entries = await fetchAuthorizedTreatmentsWithProgress(userUnitId, userId);

    const byStatus: Record<string, number> = {};
    const byStrategy: Record<string, number> = {};
    let totalProgress = 0;
    let overdue = 0;

    for (const { treatment, progressPct, actualStatus } of entries) {
      if (actualStatus === 'terlambat') {
        overdue++;
      }
      byStatus[actualStatus] = (byStatus[actualStatus] || 0) + 1;
      byStrategy[treatment.strategi] = (byStrategy[treatment.strategi] || 0) + 1;
      totalProgress += progressPct;
    }

    return {
      totalTreatments: entries.length,
      byStatus,
      byStrategy,
      avgProgress: entries.length > 0 ? totalProgress / entries.length : 0,
      overdueTreatments: overdue,
    };
  },

  /**
   * TASK 1: Get treatment report data with filters
   * @param filters - Report filter options
   * @param userUnitId - Required: User's unit ID for fail-closed authorization
   * @param userId - Required: Authenticated user ID
   */
  async getTreatmentReportData(
    filters: TreatmentReportFilters | undefined,
    userUnitId: number,
    userId?: number,
  ): Promise<TreatmentReportItem[]> {
    validateUnitAuthorization(userUnitId);
    
    await new Promise(resolve => setTimeout(resolve, 300));

    const entries = await fetchAuthorizedTreatmentsWithProgress(userUnitId, userId);

    let items: TreatmentReportItem[] = entries.map(({ treatment: t, progressPct, actualStatus }) => ({
      id_rencana: t.kode,
      id_risiko: t.risiko_kode || `Risiko #${t.risiko_id}`,
      deskripsi: t.deskripsi || t.nama,
      strategi: t.strategi,
      status: actualStatus,
      progres: progressPct,
      pic: t.penanggung_jawab_nama || `Pegawai #${t.penanggung_jawab_id}`,
      tgl_target: t.tanggal_selesai_rencana,
    }));

    if (filters?.status) {
      items = items.filter(t => t.status === filters.status);
    }

    if (filters?.search) {
      const search = filters.search.toLowerCase();
      items = items.filter(t =>
        t.id_rencana.toLowerCase().includes(search) ||
        t.id_risiko.toLowerCase().includes(search) ||
        t.deskripsi.toLowerCase().includes(search)
      );
    }

    return items;
  },

  /**
   * TASK 1: Get document report data
   * @param userUnitId - Required: User's unit ID for fail-closed authorization
   */
  async getDocumentReportData(userUnitId: number) {
    validateUnitAuthorization(userUnitId);
    
    await new Promise(resolve => setTimeout(resolve, 300));

    const [docStats, sopResult] = await Promise.all([
      documentService.getStats(userUnitId),
      documentService.getSOPs({ page: 1, per_page: 1000, userUnitId }),
    ]);

    return {
      totalDocuments: docStats.totalDokumen,
      documentsByType: [
        { type: 'Asesmen', count: docStats.dokumenAsesmen },
        { type: 'Penanganan', count: docStats.dokumenPenanganan },
        { type: 'SOP', count: docStats.dokumenSOP },
      ],
      recentDocuments: docStats.recentDocuments,
      totalSOPs: sopResult.data.length,
      activeSOPs: sopResult.data.filter(s => s.status === 'aktif').length,
      sops: sopResult.data,
    };
  },

  // ─── TASK 3: CSV Export Methods ──────────────────────────────────────────

  /**
   * TASK 3: Export asset report data to CSV
   * @param userUnitId - Required: User's unit ID for fail-closed authorization
   */
  async exportAssetReportCSV(userUnitId: number): Promise<void> {
    validateUnitAuthorization(userUnitId);
    
    try {
      const assets = await this.getAssetReportData({}, userUnitId);
      
      const data = assets.map(a => ({
        'Kode': a.kode,
        'Nama Aset': a.nama,
        'Kategori': a.kategori,
        'Pemilik': a.pemilik,
        'Lokasi': a.lokasi,
        'Kondisi': a.kondisi,
        'Status': a.status,
        'Nilai (Rp)': a.nilai_aset.toLocaleString('id-ID'),
        'Kerahasiaan': a.kerahasiaan,
        'Integritas': a.integritas,
        'Ketersediaan': a.ketersediaan,
      }));
      
      const headers = Object.keys(data[0] || {});
      const csv = convertToCSV(data, headers);
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, -5);
      downloadCSV(csv, `laporan-aset-${timestamp}.csv`);
    } catch (err) {
      console.error('[reportsService.exportAssetReportCSV] Export failed:', err);
      throw new Error('Gagal mengekspor laporan aset');
    }
  },

  /**
   * TASK 3: Export risk report data to CSV
   * @param userUnitId - Required: User's unit ID for fail-closed authorization
   */
  async exportRiskReportCSV(userUnitId: number): Promise<void> {
    validateUnitAuthorization(userUnitId);
    
    try {
      const risks = await this.getRiskReportData({}, userUnitId);
      
      const data = risks.map(r => ({
        'Kode': r.kode,
        'Skenario': r.skenario,
        'Level': r.level,
        'Likelihood': r.kemungkinan ?? '-',
        'Impact': r.dampak ?? '-',
        'Aset Terkait': r.aset.join('; '),
      }));
      
      const headers = Object.keys(data[0] || {});
      const csv = convertToCSV(data, headers);
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, -5);
      downloadCSV(csv, `laporan-risiko-${timestamp}.csv`);
    } catch (err) {
      console.error('[reportsService.exportRiskReportCSV] Export failed:', err);
      throw new Error('Gagal mengekspor laporan risiko');
    }
  },

  /**
   * TASK 3: Export treatment report data to CSV
   * @param userUnitId - Required: User's unit ID for fail-closed authorization
   * @param userId - Required: Authenticated user ID
   */
  async exportTreatmentReportCSV(userUnitId: number, userId?: number): Promise<void> {
    validateUnitAuthorization(userUnitId);
    
    try {
      const treatments = await this.getTreatmentReportData({}, userUnitId, userId);
      
      const data = treatments.map(t => ({
        'ID Treatment': t.id_rencana,
        'ID Risiko': t.id_risiko,
        'Deskripsi': t.deskripsi,
        'Strategi': t.strategi,
        'PIC': t.pic,
        'Status': t.status,
        'Progress (%)': t.progres ?? 0,
        'Target': t.tgl_target,
      }));
      
      const headers = Object.keys(data[0] || {});
      const csv = convertToCSV(data, headers);
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, -5);
      downloadCSV(csv, `laporan-penanganan-${timestamp}.csv`);
    } catch (err) {
      console.error('[reportsService.exportTreatmentReportCSV] Export failed:', err);
      throw new Error('Gagal mengekspor laporan penanganan');
    }
  },
};
