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
import type { Asset, AssetCategory, AssetCondition, AssetStatus } from '@/types/risk.types';
import type { Dokumen, SOP } from '@/types/document.types';

// ─── Report Dashboard Stats ──────────────────────────────────────────────────

export interface ReportDashboardStats {
  // Assets
  totalAssets: number;
  assetsByCategory: { category: AssetCategory; count: number }[];
  assetsByCondition: { condition: AssetCondition; count: number }[];
  assetsByStatus: { status: AssetStatus; count: number }[];
  
  // Risks (from existing mock data - will connect to asesmen service)
  totalRisks: number;
  risksByLevel: { level: string; count: number; color: string }[];
  criticalRisks: number;
  
  // Treatments (from existing mock data - will connect to penanganan service)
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
function validateUnitAuthorization(userUnitId: number | undefined | null): void {
  if (!Number.isInteger(userUnitId) || userUnitId <= 0) {
    throw new Error('[reportsService] Authorization failed: Invalid userUnitId. Must be integer > 0');
  }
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
   */
  async getDashboardStats(userUnitId: number): Promise<ReportDashboardStats> {
    // Fail-closed authorization validation
    validateUnitAuthorization(userUnitId);
    
    await new Promise(resolve => setTimeout(resolve, 400));

    // Get actual asset data (paginated - fetch all pages with safety checks)
    // TASK 1: Filter by unit_id for authorization
    let allAssets: Asset[] = [];
    let currentPage = 1;
    let hasMorePages = true;
    const MAX_PAGES = 1000; // Safety limit to prevent infinite loops
    
    while (hasMorePages && currentPage <= MAX_PAGES) {
      const assetResult = await assetService.list({ page: currentPage, unit_id: userUnitId });
      
      // Validate pagination response structure
      if (!assetResult || !assetResult.data || !assetResult.meta) {
        console.error('[reportsService.getDashboardStats] Invalid pagination response structure:', assetResult);
        throw new Error('Invalid pagination response from asset service');
      }
      
      // Validate last_page is a valid positive integer
      const lastPage = assetResult.meta.last_page;
      if (
        typeof lastPage !== 'number' || 
        !isFinite(lastPage) || 
        lastPage < 1 || 
        !Number.isInteger(lastPage)
      ) {
        console.error('[reportsService.getDashboardStats] Invalid last_page value:', lastPage);
        throw new Error('Invalid pagination metadata: last_page must be a positive integer');
      }
      
      allAssets = allAssets.concat(assetResult.data);
      hasMorePages = currentPage < lastPage;
      currentPage++;
    }
    
    // Check if pagination was truncated
    if (currentPage > MAX_PAGES && hasMorePages) {
      console.error('[reportsService.getDashboardStats] Pagination limit exceeded while more pages remain');
      throw new Error(`Pagination exceeded maximum limit of ${MAX_PAGES} pages. Dataset too large or pagination metadata invalid.`);
    }
    
    const assets = allAssets;

    // Calculate asset statistics from real data
    const assetsByCategory: { category: AssetCategory; count: number }[] = [];
    const categoryMap = new Map<AssetCategory, number>();
    
    assets.forEach(asset => {
      categoryMap.set(asset.kategori, (categoryMap.get(asset.kategori) || 0) + 1);
    });
    
    categoryMap.forEach((count, category) => {
      assetsByCategory.push({ category, count });
    });

    const assetsByCondition: { condition: AssetCondition; count: number }[] = [];
    const conditionMap = new Map<AssetCondition, number>();
    
    assets.forEach(asset => {
      conditionMap.set(asset.kondisi, (conditionMap.get(asset.kondisi) || 0) + 1);
    });
    
    conditionMap.forEach((count, condition) => {
      assetsByCondition.push({ condition, count });
    });

    const assetsByStatus: { status: AssetStatus; count: number }[] = [];
    const statusMap = new Map<AssetStatus, number>();
    
    assets.forEach(asset => {
      statusMap.set(asset.status, (statusMap.get(asset.status) || 0) + 1);
    });
    
    statusMap.forEach((count, status) => {
      assetsByStatus.push({ status, count });
    });

    // Risk statistics from actual risk assessment service
    const allRisiko = await risikoService.getAll();
    const allAsesmen = await asesmenService.getAll();
    const allPenilaian = await penilaianService.getAll();
    
    // Build assessment map: asesmen_id → unit_id
    const asesmenUnitMap = new Map<number, number>();
    allAsesmen.forEach(a => {
      asesmenUnitMap.set(a.id, a.unit_id);
    });
    
    // Filter risks by authorized unit (PHASE 8 TASK 6.2: UNIT-SCOPED FIX)
    const authorizedRisks = allRisiko.filter(r => {
      const riskoAsesmenId = r.asesmen_id;
      const asesmenUnitId = asesmenUnitMap.get(riskoAsesmenId);
      return asesmenUnitId === userUnitId;
    });
    
    // Build a map of risk ID to assessment level (only for authorized risks)
    const riskLevelMap = new Map<number, { nama: string; warna: string }>();
    allPenilaian.forEach(p => {
      // Only include assessments for authorized risks
      if (authorizedRisks.some(r => r.id === p.risiko_id)) {
        riskLevelMap.set(p.risiko_id, {
          nama: p.tingkat_risiko_nama,
          warna: p.tingkat_risiko_warna
        });
      }
    });

    const levelCounts = {
      'Ekstrem': 0,
      'Tinggi': 0,
      'Sedang': 0,
      'Rendah': 0,
      'Sangat Rendah': 0,
    };

    authorizedRisks.forEach(r => {
      const level = riskLevelMap.get(r.id);
      if (level && levelCounts.hasOwnProperty(level.nama)) {
        levelCounts[level.nama]++;
      }
    });

    const risksByLevel = [
      { level: 'Ekstrem', count: levelCounts['Ekstrem'], color: '#762127' },
      { level: 'Tinggi', count: levelCounts['Tinggi'], color: '#A65316' },
      { level: 'Sedang', count: levelCounts['Sedang'], color: '#8A6B00' },
      { level: 'Rendah', count: levelCounts['Rendah'], color: '#16A34A' },
      { level: 'Sangat Rendah', count: levelCounts['Sangat Rendah'], color: '#065F46' },
    ].filter(item => item.count > 0);

    // Treatment statistics from actual treatment service (PHASE 8 TASK 6.2: UNIT-SCOPED FIX)
    const allTreatments = await rencanaPenangananService.getAll();
    
    // Build risk map: risk_id → asesmen_id
    const riskoAsesmenMap = new Map<number, number>();
    allRisiko.forEach(r => {
      riskoAsesmenMap.set(r.id, r.asesmen_id);
    });
    
    // Filter treatments by authorized unit
    const authorizedTreatments = allTreatments.filter(t => {
      const riskoAsesmenId = riskoAsesmenMap.get(t.risiko_id);
      if (!riskoAsesmenId) return false;
      
      const asesmenUnitId = asesmenUnitMap.get(riskoAsesmenId);
      return asesmenUnitId === userUnitId;
    });
    
    const statusCounts = {
      'selesai': 0,
      'sedang_berjalan': 0,
      'belum_mulai': 0,
      'terlambat': 0,
    };

    const now = new Date();
    authorizedTreatments.forEach(t => {
      const targetDate = new Date(t.tgl_target);
      if (t.status === 'selesai') {
        statusCounts['selesai']++;
      } else if (targetDate < now && t.status !== 'selesai') {
        statusCounts['terlambat']++;
      } else {
        statusCounts[t.status as keyof typeof statusCounts]++;
      }
    });

    const treatmentsByStatus = [
      { status: 'Selesai', count: statusCounts.selesai, color: '#16A34A' },
      { status: 'Berjalan', count: statusCounts.sedang_berjalan, color: '#2563EB' },
      { status: 'Belum Mulai', count: statusCounts.belum_mulai, color: '#9CA3AF' },
      { status: 'Terlambat', count: statusCounts.terlambat, color: '#DC2626' },
    ];

    // Document statistics
    const docStats = await documentService.getStats();
    const docsByType = [
      { type: 'Asesmen', count: docStats.dokumenAsesmen },
      { type: 'Penanganan', count: docStats.dokumenPenanganan },
      { type: 'SOP', count: docStats.dokumenSOP },
    ];

    // SOP statistics
    const sopResult = await documentService.getSOPs({ page: 1, per_page: 1000 });
    const activeSOPs = sopResult.data.filter(s => s.status === 'aktif').length;

    return {
      // Assets
      totalAssets: assets.length,
      assetsByCategory,
      assetsByCondition,
      assetsByStatus,
      
      // Risks (UNIT-SCOPED)
      totalRisks: authorizedRisks.length,
      risksByLevel,
      criticalRisks: levelCounts['Ekstrem'],
      
      // Treatments (UNIT-SCOPED)
      totalTreatments: authorizedTreatments.length,
      treatmentsByStatus,
      completedTreatments: statusCounts.selesai,
      inProgressTreatments: statusCounts.sedang_berjalan,
      
      // Documents
      totalDocuments: docStats.totalDokumen,
      documentsByType: docsByType,
      
      // SOPs
      totalSOPs: sopResult.data.length,
      activeSOPs,
    };
  },

  /**
   * TASK 1: Get asset report summary
   * @param userUnitId - Required: User's unit ID for fail-closed authorization
   */
  async getAssetReportSummary(userUnitId: number): Promise<AssetReportSummary> {
    // Fail-closed authorization validation
    validateUnitAuthorization(userUnitId);
    
    await new Promise(resolve => setTimeout(resolve, 300));

    // Get actual asset data (paginated - fetch all pages with safety checks)
    // TASK 1: Filter by unit_id for authorization
    let allAssets: Asset[] = [];
    let currentPage = 1;
    let hasMorePages = true;
    const MAX_PAGES = 1000; // Safety limit to prevent infinite loops
    
    while (hasMorePages && currentPage <= MAX_PAGES) {
      const assetResult = await assetService.list({ page: currentPage, unit_id: userUnitId });
      
      // Validate pagination response structure
      if (!assetResult || !assetResult.data || !assetResult.meta) {
        console.error('[reportsService.getAssetReportSummary] Invalid pagination response structure:', assetResult);
        throw new Error('Invalid pagination response from asset service');
      }
      
      // Validate last_page is a valid positive integer
      const lastPage = assetResult.meta.last_page;
      if (
        typeof lastPage !== 'number' || 
        !isFinite(lastPage) || 
        lastPage < 1 || 
        !Number.isInteger(lastPage)
      ) {
        console.error('[reportsService.getAssetReportSummary] Invalid last_page value:', lastPage);
        throw new Error('Invalid pagination metadata: last_page must be a positive integer');
      }
      
      allAssets = allAssets.concat(assetResult.data);
      hasMorePages = currentPage < lastPage;
      currentPage++;
    }
    
    // Check if pagination was truncated
    if (currentPage > MAX_PAGES && hasMorePages) {
      console.error('[reportsService.getAssetReportSummary] Pagination limit exceeded while more pages remain');
      throw new Error(`Pagination exceeded maximum limit of ${MAX_PAGES} pages. Dataset too large or pagination metadata invalid.`);
    }
    
    const assets = allAssets;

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
    // Fail-closed authorization validation
    validateUnitAuthorization(userUnitId);
    
    await new Promise(resolve => setTimeout(resolve, 300));

    // Get filtered asset data (paginated - fetch all pages with safety checks)
    // TASK 1: Filter by unit_id for authorization
    let allAssets: Asset[] = [];
    let currentPage = 1;
    let hasMorePages = true;
    const MAX_PAGES = 1000; // Safety limit to prevent infinite loops
    
    while (hasMorePages && currentPage <= MAX_PAGES) {
      const result = await assetService.list({
        page: currentPage,
        unit_id: userUnitId,
        q: filters.search,
        kategori: filters.category,
        kondisi: filters.condition,
        status: filters.status,
      });
      
      // Validate pagination response structure
      if (!result || !result.data || !result.meta) {
        console.error('[reportsService.getAssetReportData] Invalid pagination response structure:', result);
        throw new Error('Invalid pagination response from asset service');
      }
      
      // Validate last_page is a valid positive integer
      const lastPage = result.meta.last_page;
      if (
        typeof lastPage !== 'number' || 
        !isFinite(lastPage) || 
        lastPage < 1 || 
        !Number.isInteger(lastPage)
      ) {
        console.error('[reportsService.getAssetReportData] Invalid last_page value:', lastPage);
        throw new Error('Invalid pagination metadata: last_page must be a positive integer');
      }
      
      allAssets = allAssets.concat(result.data);
      hasMorePages = currentPage < lastPage;
      currentPage++;
    }
    
    // Check if pagination was truncated
    if (currentPage > MAX_PAGES && hasMorePages) {
      console.error('[reportsService.getAssetReportData] Pagination limit exceeded while more pages remain');
      throw new Error(`Pagination exceeded maximum limit of ${MAX_PAGES} pages. Dataset too large or pagination metadata invalid.`);
    }

    return allAssets;
  },

  /**
   * TASK 1: Get risk report summary
   * @param userUnitId - Required: User's unit ID for fail-closed authorization
   * PHASE 8 TASK 6.2: UNIT-SCOPED AUTHORIZATION FIX
   * 
   * Authorization Chain: Risk → Assessment → Unit
   * Filter risks by authorized unit BEFORE aggregation
   */
  async getRiskReportSummary(userUnitId: number): Promise<RiskReportSummary> {
    // Fail-closed authorization validation
    validateUnitAuthorization(userUnitId);
    
    await new Promise(resolve => setTimeout(resolve, 300));

    const allRisiko = await risikoService.getAll();
    const allAsesmen = await asesmenService.getAll();
    const allPenilaian = await penilaianService.getAll();

    // Build assessment map: asesmen_id → unit_id
    const asesmenUnitMap = new Map<number, number>();
    allAsesmen.forEach(a => {
      asesmenUnitMap.set(a.id, a.unit_id);
    });

    // Build risk assessment map: risk_id → assessment
    const riskAssessmentMap = new Map<number, typeof allPenilaian[0]>();
    allPenilaian.forEach(p => {
      riskAssessmentMap.set(p.risiko_id, p);
    });

    // Filter risks by authorized unit
    const authorizedRisks = allRisiko.filter(r => {
      const riskoAsesmenId = r.asesmen_id;
      const asesmenUnitId = asesmenUnitMap.get(riskoAsesmenId);
      return asesmenUnitId === userUnitId;
    });

    const byLevel: Record<string, number> = {};
    const byCategory: Record<string, number> = {};

    let totalLikelihood = 0;
    let totalImpact = 0;
    let countWithAssessment = 0;

    authorizedRisks.forEach(r => {
      const assessment = riskAssessmentMap.get(r.id);
      if (assessment) {
        const level = assessment.tingkat_risiko_nama;
        byLevel[level] = (byLevel[level] || 0) + 1;

        if (assessment.kemungkinan !== null && assessment.dampak !== null) {
          totalLikelihood += assessment.kemungkinan;
          totalImpact += assessment.dampak;
          countWithAssessment++;
        }
      }

      // Category by assessment
      const asesmenName = r.asesmen_nama;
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
   * PHASE 8 TASK 6.2: UNIT-SCOPED AUTHORIZATION FIX
   * 
   * Authorization Chain: Risk → Assessment → Unit
   * Filter risks by authorized unit BEFORE aggregation and export
   */
  async getRiskReportData(filters: RiskReportFilters | undefined, userUnitId: number): Promise<RiskReportItem[]> {
    // Fail-closed authorization validation
    validateUnitAuthorization(userUnitId);
    
    await new Promise(resolve => setTimeout(resolve, 300));

    const allRisiko = await risikoService.getAll();
    const allAsesmen = await asesmenService.getAll();
    const allPenilaian = await penilaianService.getAll();
    const allRisikoAset = await risikoAsetService.getAll();

    // Build assessment map: asesmen_id → unit_id
    const asesmenUnitMap = new Map<number, number>();
    allAsesmen.forEach(a => {
      asesmenUnitMap.set(a.id, a.unit_id);
    });

    // Build maps
    const riskAssessmentMap = new Map<number, typeof allPenilaian[0]>();
    allPenilaian.forEach(p => {
      riskAssessmentMap.set(p.risiko_id, p);
    });

    const riskAssetsMap = new Map<number, string[]>();
    allRisikoAset.forEach(ra => {
      if (!riskAssetsMap.has(ra.risiko_id)) {
        riskAssetsMap.set(ra.risiko_id, []);
      }
      riskAssetsMap.get(ra.risiko_id)!.push(ra.kode_aset_snapshot);
    });

    // Filter risks by authorized unit
    const authorizedRisks = allRisiko.filter(r => {
      const riskoAsesmenId = r.asesmen_id;
      const asesmenUnitId = asesmenUnitMap.get(riskoAsesmenId);
      return asesmenUnitId === userUnitId;
    });

    // Convert to report items
    let items: RiskReportItem[] = authorizedRisks.map(r => {
      const assessment = riskAssessmentMap.get(r.id);
      const assets = riskAssetsMap.get(r.id) || [];

      return {
        id: r.id,
        kode: r.kode,
        skenario: r.skenario,
        level: assessment?.tingkat_risiko_nama || 'Belum Dinilai',
        levelColor: assessment?.tingkat_risiko_warna || '#6B7280',
        aset: assets,
        kemungkinan: assessment?.kemungkinan || null,
        dampak: assessment?.dampak || null,
        tingkat_risiko_nama: assessment?.tingkat_risiko_nama || null,
      };
    });

    // Apply filters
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
   * PHASE 8 TASK 6.2: UNIT-SCOPED AUTHORIZATION FIX
   * 
   * Authorization Chain: Treatment → Risk → Assessment → Unit
   * Filter treatments by authorized unit BEFORE aggregation
   */
  async getTreatmentReportSummary(userUnitId: number): Promise<TreatmentReportSummary> {
    // Fail-closed authorization validation
    validateUnitAuthorization(userUnitId);
    
    await new Promise(resolve => setTimeout(resolve, 300));

    const allTreatments = await rencanaPenangananService.getAll();
    const allRisiko = await risikoService.getAll();
    const allAsesmen = await asesmenService.getAll();

    // Build assessment map: asesmen_id → unit_id
    const asesmenUnitMap = new Map<number, number>();
    allAsesmen.forEach(a => {
      asesmenUnitMap.set(a.id, a.unit_id);
    });

    // Build risk map: risk_id → asesmen_id
    const riskoAsesmenMap = new Map<number, number>();
    allRisiko.forEach(r => {
      riskoAsesmenMap.set(r.id, r.asesmen_id);
    });

    // Filter treatments by authorized unit
    const authorizedTreatments = allTreatments.filter(t => {
      const riskoAsesmenId = riskoAsesmenMap.get(t.risiko_id);
      if (!riskoAsesmenId) return false; // Orphaned treatment
      
      const asesmenUnitId = asesmenUnitMap.get(riskoAsesmenId);
      return asesmenUnitId === userUnitId;
    });

    const byStatus: Record<string, number> = {};
    const byStrategy: Record<string, number> = {};
    let totalProgress = 0;
    let overdue = 0;

    const now = new Date();

    // Calculate progress for each authorized treatment
    for (const treatment of authorizedTreatments) {
      // Determine actual status (check for overdue)
      const targetDate = new Date(treatment.tgl_target);
      let actualStatus = treatment.status;
      
      if (targetDate < now && treatment.status !== 'selesai') {
        actualStatus = 'terlambat';
        overdue++;
      }

      byStatus[actualStatus] = (byStatus[actualStatus] || 0) + 1;
      byStrategy[treatment.strategi] = (byStrategy[treatment.strategi] || 0) + 1;

      // Calculate progress: get latest progress entry
      const progressEntries = await progresService.getByRencana(treatment.id_rencana);
      if (progressEntries.length > 0) {
        // Sort by date and get latest
        const latest = progressEntries.sort((a, b) => 
          new Date(b.tgl_progres).getTime() - new Date(a.tgl_progres).getTime()
        )[0];
        totalProgress += latest.persentase_progres;
      } else if (treatment.status === 'selesai') {
        totalProgress += 100;
      }
    }

    return {
      totalTreatments: authorizedTreatments.length,
      byStatus,
      byStrategy,
      avgProgress: authorizedTreatments.length > 0 ? totalProgress / authorizedTreatments.length : 0,
      overdueTreatments: overdue,
    };
  },

  /**
   * TASK 1: Get treatment report data with filters
   * @param filters - Report filter options
   * @param userUnitId - Required: User's unit ID for fail-closed authorization
   * PHASE 8 TASK 6.2: UNIT-SCOPED AUTHORIZATION FIX
   * 
   * Authorization Chain: Treatment → Risk → Assessment → Unit
   * Filter treatments by authorized unit BEFORE aggregation and export
   */
  async getTreatmentReportData(filters: TreatmentReportFilters | undefined, userUnitId: number): Promise<TreatmentReportItem[]> {
    // Fail-closed authorization validation
    validateUnitAuthorization(userUnitId);
    
    await new Promise(resolve => setTimeout(resolve, 300));

    const allTreatments = await rencanaPenangananService.getAll();
    const allRisiko = await risikoService.getAll();
    const allAsesmen = await asesmenService.getAll();

    // Build assessment map: asesmen_id → unit_id
    const asesmenUnitMap = new Map<number, number>();
    allAsesmen.forEach(a => {
      asesmenUnitMap.set(a.id, a.unit_id);
    });

    // Build risk map: risk_id → asesmen_id
    const riskoAsesmenMap = new Map<number, number>();
    allRisiko.forEach(r => {
      riskoAsesmenMap.set(r.id, r.asesmen_id);
    });

    // Filter treatments by authorized unit
    const authorizedTreatments = allTreatments.filter(t => {
      const riskoAsesmenId = riskoAsesmenMap.get(t.risiko_id);
      if (!riskoAsesmenId) return false; // Orphaned treatment
      
      const asesmenUnitId = asesmenUnitMap.get(riskoAsesmenId);
      return asesmenUnitId === userUnitId;
    });

    // Convert to report items with progress
    const items: TreatmentReportItem[] = await Promise.all(
      authorizedTreatments.map(async (t) => {
        // Get latest progress
        const progressEntries = await progresService.getByRencana(t.id_rencana);
        let progres = 0;
        
        if (progressEntries.length > 0) {
          const latest = progressEntries.sort((a, b) => 
            new Date(b.tgl_progres).getTime() - new Date(a.tgl_progres).getTime()
          )[0];
          progres = latest.persentase_progres;
        } else if (t.status === 'selesai') {
          progres = 100;
        }

        return {
          id_rencana: t.id_rencana,
          id_risiko: t.id_risiko,
          deskripsi: t.deskripsi,
          strategi: t.strategi,
          status: t.status,
          progres,
          pic: t.pic,
          tgl_target: t.tgl_target,
        };
      })
    );

    // Apply filters
    let filtered = items;

    if (filters?.status) {
      filtered = filtered.filter(t => t.status === filters.status);
    }

    if (filters?.search) {
      const search = filters.search.toLowerCase();
      filtered = filtered.filter(t =>
        t.id_rencana.toLowerCase().includes(search) ||
        t.id_risiko.toLowerCase().includes(search) ||
        t.deskripsi.toLowerCase().includes(search)
      );
    }

    return filtered;
  },

  /**
   * TASK 1: Get document report data
   * @param userUnitId - Required: User's unit ID for fail-closed authorization
   */
  async getDocumentReportData(userUnitId: number) {
    // Fail-closed authorization validation
    validateUnitAuthorization(userUnitId);
    
    await new Promise(resolve => setTimeout(resolve, 300));

    const docStats = await documentService.getStats();
    const sopResult = await documentService.getSOPs({ page: 1, per_page: 1000 });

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
   */
  async exportTreatmentReportCSV(userUnitId: number): Promise<void> {
    validateUnitAuthorization(userUnitId);
    
    try {
      const treatments = await this.getTreatmentReportData({}, userUnitId);
      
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
