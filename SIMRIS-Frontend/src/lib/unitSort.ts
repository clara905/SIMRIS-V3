import type { UnitOrganisasi, UnitOrganisasiJenis } from '@/types/simris'

export const UNIT_JENIS_WEIGHT: Record<UnitOrganisasiJenis, number> = {
  SATKER: 1,
  BIDANG: 2,
  SUBBIDANG: 3,
}

export interface HierarchicalUnit extends UnitOrganisasi {
  depth: number
  hasChildren?: boolean
}

/**
 * Mengurutkan array UnitOrganisasi secara depth-first tree traversal:
 * Root (SATKER) -> Children (BIDANG) -> Grandchildren (SUBBIDANG).
 * Menyertakan depth (0 = root, 1 = anak, 2 = cucu) untuk kemudahan indentasi visual.
 */
export function sortUnitsHierarchically(units: UnitOrganisasi[]): HierarchicalUnit[] {
  if (!units || units.length === 0) return []

  const unitMap = new Map<number, UnitOrganisasi>()
  const childrenMap = new Map<number, UnitOrganisasi[]>()
  const allIds = new Set<number>()

  units.forEach((u) => {
    unitMap.set(u.id, u)
    allIds.add(u.id)
  })

  units.forEach((u) => {
    if (u.parent_id !== null && u.parent_id !== undefined && allIds.has(u.parent_id)) {
      const list = childrenMap.get(u.parent_id) || []
      list.push(u)
      childrenMap.set(u.parent_id, list)
    }
  })

  // Comparator fungsi pembantu untuk mengurutkan sibling
  const compareUnits = (a: UnitOrganisasi, b: UnitOrganisasi): number => {
    const weightA = UNIT_JENIS_WEIGHT[a.jenis] || 99
    const weightB = UNIT_JENIS_WEIGHT[b.jenis] || 99
    if (weightA !== weightB) return weightA - weightB

    // Urutkan berdasarkan kode secara natural (alfanumerik)
    const codeComp = (a.kode || '').localeCompare(b.kode || '', undefined, { numeric: true, sensitivity: 'base' })
    if (codeComp !== 0) return codeComp

    return (a.nama || '').localeCompare(b.nama || '', undefined, { numeric: true, sensitivity: 'base' })
  }

  // Cari unit root: parent_id null atau parent-nya tidak ada di dataset yang sedang difilter
  const roots: UnitOrganisasi[] = []
  units.forEach((u) => {
    if (u.parent_id === null || u.parent_id === undefined || !allIds.has(u.parent_id)) {
      roots.push(u)
    }
  })

  roots.sort(compareUnits)

  const result: HierarchicalUnit[] = []
  const visited = new Set<number>()

  function traverse(unit: UnitOrganisasi, depth: number) {
    if (visited.has(unit.id)) return
    visited.add(unit.id)

    const rawChildren = childrenMap.get(unit.id) || []
    const sortedChildren = [...rawChildren].sort(compareUnits)

    result.push({
      ...unit,
      depth,
      hasChildren: sortedChildren.length > 0,
    })

    sortedChildren.forEach((child) => {
      traverse(child, depth + 1)
    })
  }

  roots.forEach((root) => traverse(root, 0))

  // Tangani orphan atau sisa jika ada relasi melingkar yang belum ter-visit
  if (result.length < units.length) {
    units.forEach((u) => {
      if (!visited.has(u.id)) {
        traverse(u, 0)
      }
    })
  }

  return result
}

/**
 * Format label unit dengan indentasi teks untuk select dropdown:
 * Satker: "KODEX — Nama Satker"
 * Bidang: "└ KODEX — Nama Bidang"
 * Subbidang: "  └ KODEX — Nama Subbidang"
 */
export function formatUnitOptionLabel(unit: HierarchicalUnit, includeCode = true): string {
  let prefix = ''
  if (unit.depth === 1) {
    prefix = '└ '
  } else if (unit.depth > 1) {
    prefix = '  '.repeat(unit.depth - 1) + '└ '
  }
  if (!includeCode) return `${prefix}${unit.nama}`
  return `${prefix}${unit.kode} — ${unit.nama}`
}
