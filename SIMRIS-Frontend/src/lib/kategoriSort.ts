export interface KategoriAsetNode {
  id: number
  parent_id: number | null
  kode: string
  nama: string
}

export interface HierarchicalKategori<T extends KategoriAsetNode = KategoriAsetNode> {
  item: T
  isChild: boolean
  parent?: T
}

/**
 * Mengurutkan kategori aset secara hierarkis maksimal 2 tingkat:
 * Kategori Utama (root) diikuti langsung oleh subkategori-nya berdasarkan kode.
 */
export function sortKategoriTwoLevel<T extends KategoriAsetNode>(
  categories: T[]
): HierarchicalKategori<T>[] {
  if (!categories || categories.length === 0) return []

  const compareByKode = (a: T, b: T): number => {
    const kodeCmp = (a.kode || '').localeCompare(b.kode || '', undefined, {
      numeric: true,
      sensitivity: 'base',
    })
    if (kodeCmp !== 0) return kodeCmp
    return (a.nama || '').localeCompare(b.nama || '', undefined, {
      numeric: true,
      sensitivity: 'base',
    })
  }

  const byId = new Map<number, T>()
  const childrenByParent = new Map<number, T[]>()

  categories.forEach((cat) => byId.set(cat.id, cat))
  categories.forEach((cat) => {
    if (cat.parent_id !== null && cat.parent_id !== undefined && byId.has(cat.parent_id)) {
      const list = childrenByParent.get(cat.parent_id) ?? []
      list.push(cat)
      childrenByParent.set(cat.parent_id, list)
    }
  })

  const roots = categories
    .filter((cat) => cat.parent_id === null || cat.parent_id === undefined || !byId.has(cat.parent_id))
    .sort(compareByKode)

  const result: HierarchicalKategori<T>[] = []
  const visited = new Set<number>()

  for (const root of roots) {
    if (visited.has(root.id)) continue
    visited.add(root.id)
    result.push({ item: root, isChild: false })

    const children = (childrenByParent.get(root.id) ?? []).slice().sort(compareByKode)
    for (const child of children) {
      if (visited.has(child.id)) continue
      visited.add(child.id)
      result.push({ item: child, isChild: true, parent: root })
    }
  }

  categories
    .filter((cat) => !visited.has(cat.id))
    .sort(compareByKode)
    .forEach((cat) => {
      result.push({
        item: cat,
        isChild: cat.parent_id !== null && cat.parent_id !== undefined,
        parent: cat.parent_id ? byId.get(cat.parent_id) : undefined,
      })
    })

  return result
}

export function formatKategoriOptionLabel(
  item: KategoriAsetNode,
  isChild: boolean
): string {
  const prefix = isChild ? '└ ' : ''
  return `${prefix}${item.kode} — ${item.nama}`
}
