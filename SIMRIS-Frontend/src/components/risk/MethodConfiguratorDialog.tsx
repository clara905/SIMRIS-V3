import React, { useEffect, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Sliders, Sparkles, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { api } from '@/lib/api'
import { invalidateSimrisDomains } from '@/lib/realtime'
import {
  buildFlexibleMatrixPreset,
  getSpbeScoreLevel,
  type FlexibleMethodConfigDraft,
} from '@/lib/spbeMatrix'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { cn } from '@/lib/utils'

interface MethodConfiguratorDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  versi: any
}

function hydrateDraftFromVersi(versi: any): FlexibleMethodConfigDraft {
  const kList = Array.isArray(versi?.skala_kemungkinan) ? versi.skala_kemungkinan : []
  const dList = Array.isArray(versi?.skala_dampak) ? versi.skala_dampak : []
  const tList = Array.isArray(versi?.tingkat_risiko) ? versi.tingkat_risiko : []
  const mList = Array.isArray(versi?.matriks) ? versi.matriks : []

  if (kList.length >= 2 && dList.length >= 2 && tList.length >= 1 && mList.length >= 4) {
    return {
      kemungkinan: [...kList]
        .sort((a, b) => Number(a.nilai) - Number(b.nilai))
        .map((k: any) => ({
          nilai: Number(k.nilai),
          nama: String(k.nama ?? `Kemungkinan ${k.nilai}`),
          deskripsi: String(k.deskripsi ?? ''),
        })),
      dampak: [...dList]
        .sort((a, b) => Number(a.nilai) - Number(b.nilai))
        .map((d: any) => ({
          nilai: Number(d.nilai),
          nama: String(d.nama ?? `Dampak ${d.nilai}`),
          deskripsi: String(d.deskripsi ?? ''),
        })),
      tingkat_risiko: [...tList]
        .sort((a, b) => Number(a.urutan ?? 0) - Number(b.urutan ?? 0))
        .map((t: any, idx: number) => ({
          kode: String(t.kode ?? `LEVEL_${idx + 1}`),
          nama: String(t.nama ?? t.kode ?? `Level ${idx + 1}`),
          urutan: Number(t.urutan ?? idx + 1),
        })),
      matriks: mList.map((m: any) => ({
        kemungkinan_nilai: Number(m.kemungkinan?.nilai ?? m.nilai_kemungkinan ?? 1),
        dampak_nilai: Number(m.dampak?.nilai ?? m.nilai_dampak ?? 1),
        tingkat_risiko_kode: String(
          m.tingkat_risiko?.kode ?? tList[0]?.kode ?? 'RENDAH'
        ),
        skor: Number(m.skor ?? 1),
        rekomendasi_keputusan:
          String(m.rekomendasi_keputusan ?? 'TERIMA').toUpperCase() === 'MODIFIKASI'
            ? 'MODIFIKASI'
            : 'TERIMA',
      })),
    }
  }

  return buildFlexibleMatrixPreset(5, 5, 'SPBE')
}

export const MethodConfiguratorDialog: React.FC<MethodConfiguratorDialogProps> = ({
  open,
  onOpenChange,
  versi,
}) => {
  const queryClient = useQueryClient()
  const [kSize, setKSize] = useState(5)
  const [dSize, setDSize] = useState(5)
  const [draft, setDraft] = useState<FlexibleMethodConfigDraft>(() =>
    buildFlexibleMatrixPreset(5, 5, 'SPBE')
  )

  useEffect(() => {
    if (open && versi) {
      const hydrated = hydrateDraftFromVersi(versi)
      setDraft(hydrated)
      setKSize(hydrated.kemungkinan.length)
      setDSize(hydrated.dampak.length)
    }
  }, [open, versi])

  const saveMutation = useMutation({
    mutationFn: async (payload: FlexibleMethodConfigDraft) => {
      const res = await api.put(`/metode-risiko/${versi.id}/konfigurasi`, payload)
      return res.data
    },
    onSuccess: () => {
      toast.success(
        `Konfigurasi matriks ${draft.kemungkinan.length}×${draft.dampak.length} berhasil disimpan.`
      )
      invalidateSimrisDomains(queryClient, ['metode-risiko', 'dashboard'])
      onOpenChange(false)
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Gagal menyimpan konfigurasi metode.')
    },
  })

  const applyDimensionPreset = (
    nextK: number,
    nextD: number,
    mode: 'SPBE' | 'LINEAR' = 'LINEAR'
  ) => {
    const safeK = Math.max(2, Math.min(10, Math.round(nextK)))
    const safeD = Math.max(2, Math.min(10, Math.round(nextD)))
    setKSize(safeK)
    setDSize(safeD)
    setDraft(buildFlexibleMatrixPreset(safeK, safeD, mode))
  }

  const maxScore = Math.max(
    1,
    ...draft.matriks.map((cell) => Number(cell.skor || 0))
  )

  const kValuesDesc = [...draft.kemungkinan]
    .map((k) => k.nilai)
    .sort((a, b) => b - a)
  const dValuesAsc = [...draft.dampak]
    .map((d) => d.nilai)
    .sort((a, b) => a - b)

  const updateCell = (
    kNilai: number,
    dNilai: number,
    patch: Partial<FlexibleMethodConfigDraft['matriks'][number]>
  ) => {
    setDraft((prev) => ({
      ...prev,
      matriks: prev.matriks.map((cell) =>
        cell.kemungkinan_nilai === kNilai && cell.dampak_nilai === dNilai
          ? { ...cell, ...patch }
          : cell
      ),
    }))
  }

  const addRiskTier = () => {
    const nextIdx = draft.tingkat_risiko.length + 1
    setDraft((prev) => ({
      ...prev,
      tingkat_risiko: [
        ...prev.tingkat_risiko,
        {
          kode: `TINGKAT_${nextIdx}`,
          nama: `Tingkat ${nextIdx}`,
          urutan: nextIdx,
        },
      ],
    }))
  }

  const removeRiskTier = (kode: string) => {
    if (draft.tingkat_risiko.length <= 1) return
    const fallbackKode =
      draft.tingkat_risiko.find((t) => t.kode !== kode)?.kode ??
      draft.tingkat_risiko[0].kode

    setDraft((prev) => ({
      ...prev,
      tingkat_risiko: prev.tingkat_risiko
        .filter((t) => t.kode !== kode)
        .map((t, idx) => ({ ...t, urutan: idx + 1 })),
      matriks: prev.matriks.map((m) =>
        m.tingkat_risiko_kode === kode
          ? { ...m, tingkat_risiko_kode: fallbackKode }
          : m
      ),
    }))
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-5xl max-h-[90vh] overflow-y-auto rounded-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Sliders className="w-4 h-4 text-[#7A0C12]" />
            Konfigurasi Metode Fleksibel ({draft.kemungkinan.length}×{draft.dampak.length})
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            Pilih dimensi matriks (3×3, 4×4, 5×5, atau kustom 2–10), sesuaikan skala, tingkat risiko, dan skor tiap sel.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5 py-2">
          {/* Preset Dimensi & Ukuran Kustom */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-800">
                Preset Dimensi Cepat
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => applyDimensionPreset(3, 3, 'LINEAR')}
                  className="h-7 rounded-full text-xs px-3"
                >
                  3×3 Standar
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => applyDimensionPreset(4, 4, 'LINEAR')}
                  className="h-7 rounded-full text-xs px-3"
                >
                  4×4 Standar
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => applyDimensionPreset(5, 5, 'SPBE')}
                  className="h-7 rounded-full text-xs px-3 border-amber-300 bg-amber-50/70 text-amber-900"
                >
                  <Sparkles className="w-3 h-3 mr-1" />
                  5×5 SPBE
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => applyDimensionPreset(5, 5, 'LINEAR')}
                  className="h-7 rounded-full text-xs px-3"
                >
                  5×5 Linear
                </Button>
              </div>
            </div>

            <div className="flex flex-wrap items-end gap-3 pt-1 border-t border-slate-200/80">
              <div>
                <label className="text-[11px] font-semibold text-slate-600 block">
                  Skala Kemungkinan (2–10)
                </label>
                <Input
                  type="number"
                  min={2}
                  max={10}
                  value={kSize}
                  onChange={(e) => setKSize(Number(e.target.value) || 2)}
                  className="h-8 w-28 mt-1 bg-white text-xs"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-600 block">
                  Skala Dampak (2–10)
                </label>
                <Input
                  type="number"
                  min={2}
                  max={10}
                  value={dSize}
                  onChange={(e) => setDSize(Number(e.target.value) || 2)}
                  className="h-8 w-28 mt-1 bg-white text-xs"
                />
              </div>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => applyDimensionPreset(kSize, dSize, 'LINEAR')}
                className="h-8 rounded-lg text-xs"
              >
                Terapkan Ukuran {Math.max(2, Math.min(10, kSize))}×
                {Math.max(2, Math.min(10, dSize))}
              </Button>
            </div>
          </div>

          {/* Skala Kemungkinan & Dampak */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl border border-slate-200 p-3 space-y-2 bg-white">
              <h4 className="text-xs font-bold text-slate-800">
                Skala Kemungkinan (1–{draft.kemungkinan.length})
              </h4>
              <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
                {draft.kemungkinan.map((k, idx) => (
                  <div key={k.nilai} className="grid grid-cols-[28px_1fr] gap-2 items-center">
                    <span className="h-7 rounded bg-slate-100 border border-slate-200 flex items-center justify-center text-xs font-bold tabular-nums">
                      {k.nilai}
                    </span>
                    <Input
                      value={k.nama}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          kemungkinan: prev.kemungkinan.map((item, i) =>
                            i === idx ? { ...item, nama: e.target.value } : item
                          ),
                        }))
                      }
                      placeholder={`Nama skala K${k.nilai}`}
                      className="h-7 text-xs"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 p-3 space-y-2 bg-white">
              <h4 className="text-xs font-bold text-slate-800">
                Skala Dampak (1–{draft.dampak.length})
              </h4>
              <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
                {draft.dampak.map((d, idx) => (
                  <div key={d.nilai} className="grid grid-cols-[28px_1fr] gap-2 items-center">
                    <span className="h-7 rounded bg-slate-100 border border-slate-200 flex items-center justify-center text-xs font-bold tabular-nums">
                      {d.nilai}
                    </span>
                    <Input
                      value={d.nama}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          dampak: prev.dampak.map((item, i) =>
                            i === idx ? { ...item, nama: e.target.value } : item
                          ),
                        }))
                      }
                      placeholder={`Nama skala D${d.nilai}`}
                      className="h-7 text-xs"
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Tingkat Risiko */}
          <div className="rounded-xl border border-slate-200 p-3 space-y-2 bg-white">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-slate-800">
                Tingkat Risiko ({draft.tingkat_risiko.length})
              </h4>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={addRiskTier}
                className="h-7 text-xs rounded-full px-2.5"
              >
                <Plus className="w-3 h-3 mr-1" /> Tambah Tingkat
              </Button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {draft.tingkat_risiko.map((t, idx) => (
                <div
                  key={`${t.kode}-${idx}`}
                  className="flex items-center gap-1.5 rounded-lg border border-slate-200 p-1.5 bg-slate-50/70"
                >
                  <Input
                    value={t.kode}
                    onChange={(e) => {
                      const oldKode = t.kode
                      const nextKode = e.target.value.toUpperCase().replace(/\s+/g, '_')
                      setDraft((prev) => ({
                        ...prev,
                        tingkat_risiko: prev.tingkat_risiko.map((item, i) =>
                          i === idx ? { ...item, kode: nextKode } : item
                        ),
                        matriks: prev.matriks.map((m) =>
                          m.tingkat_risiko_kode === oldKode
                            ? { ...m, tingkat_risiko_kode: nextKode }
                            : m
                        ),
                      }))
                    }}
                    placeholder="KODE"
                    className="h-7 text-[11px] font-mono w-28 bg-white"
                  />
                  <Input
                    value={t.nama}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        tingkat_risiko: prev.tingkat_risiko.map((item, i) =>
                          i === idx ? { ...item, nama: e.target.value } : item
                        ),
                      }))
                    }
                    placeholder="Nama tingkat"
                    className="h-7 text-xs bg-white flex-1"
                  />
                  {draft.tingkat_risiko.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeRiskTier(t.kode)}
                      className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                      title="Hapus tingkat"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Grid Editor Matriks K x D */}
          <div className="space-y-2">
            <h4 className="text-xs font-bold text-slate-800">
              Editor Sel Matriks ({draft.kemungkinan.length}×{draft.dampak.length}) — Skor, Tingkat &amp; Rekomendasi
            </h4>
            <div className="overflow-x-auto rounded-xl border border-slate-300 bg-white">
              <table className="w-full min-w-[600px] border-collapse text-center">
                <thead>
                  <tr className="bg-slate-100 text-slate-800">
                    <th className="border border-slate-300 px-2 py-1.5 text-[11px] font-bold w-24">
                      K \ D
                    </th>
                    {dValuesAsc.map((dVal) => {
                      const dObj = draft.dampak.find((item) => item.nilai === dVal)
                      return (
                        <th
                          key={`cfg-d-${dVal}`}
                          className="border border-slate-300 px-2 py-1.5 text-[11px] font-bold"
                        >
                          D{dVal} ({dObj?.nama || dVal})
                        </th>
                      )
                    })}
                  </tr>
                </thead>
                <tbody>
                  {kValuesDesc.map((kVal) => {
                    const kObj = draft.kemungkinan.find((item) => item.nilai === kVal)
                    return (
                      <tr key={`cfg-k-${kVal}`}>
                        <th className="border border-slate-300 bg-slate-100 px-2 py-1.5 text-[11px] font-bold text-slate-800">
                          K{kVal} ({kObj?.nama || kVal})
                        </th>
                        {dValuesAsc.map((dVal) => {
                          const cell = draft.matriks.find(
                            (m) =>
                              m.kemungkinan_nilai === kVal && m.dampak_nilai === dVal
                          )
                          const tingkatObj = draft.tingkat_risiko.find(
                            (t) => t.kode === cell?.tingkat_risiko_kode
                          )
                          const style = getSpbeScoreLevel(
                            cell?.skor ?? kVal * dVal,
                            tingkatObj,
                            maxScore,
                            draft.tingkat_risiko.length
                          )

                          return (
                            <td
                              key={`cfg-cell-${kVal}-${dVal}`}
                              className={cn(
                                'border border-slate-300 p-1.5 align-top',
                                style.cellClass
                              )}
                            >
                              <div className="space-y-1">
                                <input
                                  type="number"
                                  min={0}
                                  value={cell?.skor ?? 0}
                                  onChange={(e) =>
                                    updateCell(kVal, dVal, {
                                      skor: Math.max(0, Number(e.target.value) || 0),
                                    })
                                  }
                                  className="w-full h-6 rounded border border-slate-400/50 bg-white/90 text-slate-900 text-center text-xs font-extrabold tabular-nums"
                                  title="Skor sel"
                                />
                                <select
                                  value={cell?.tingkat_risiko_kode || ''}
                                  onChange={(e) =>
                                    updateCell(kVal, dVal, {
                                      tingkat_risiko_kode: e.target.value,
                                    })
                                  }
                                  className="w-full h-6 rounded border border-slate-400/50 bg-white/90 text-slate-900 text-[10px] font-semibold px-1"
                                >
                                  {draft.tingkat_risiko.map((t) => (
                                    <option key={t.kode} value={t.kode}>
                                      {t.nama}
                                    </option>
                                  ))}
                                </select>
                                <select
                                  value={cell?.rekomendasi_keputusan || 'TERIMA'}
                                  onChange={(e) =>
                                    updateCell(kVal, dVal, {
                                      rekomendasi_keputusan:
                                        e.target.value === 'MODIFIKASI'
                                          ? 'MODIFIKASI'
                                          : 'TERIMA',
                                    })
                                  }
                                  className="w-full h-5 rounded border border-slate-400/50 bg-white/90 text-slate-800 text-[10px] px-1"
                                >
                                  <option value="TERIMA">TERIMA</option>
                                  <option value="MODIFIKASI">MODIFIKASI</option>
                                </select>
                              </div>
                            </td>
                          )
                        })}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Batal
          </Button>
          <Button
            onClick={() => saveMutation.mutate(draft)}
            disabled={saveMutation.isPending}
            className="bg-[#7A0C12] hover:bg-[#5C080D] text-white"
          >
            {saveMutation.isPending
              ? 'Menyimpan...'
              : `Simpan Konfigurasi ${draft.kemungkinan.length}×${draft.dampak.length}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
