import React from 'react'
import { CheckCircle2, RotateCcw } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { getAsesmenReviewCycleState } from '@/lib/reviewCycle'

interface AsesmenProgressStepperProps {
  asesmen: any
}

/**
 * Visual stepper progres siklus review asesmen (menyesuaikan jalur Staff vs pengajuan mandiri Kasubid).
 */
export const AsesmenProgressStepper: React.FC<AsesmenProgressStepperProps> = ({ asesmen }) => {
  const creatorIsKasub = Boolean(asesmen?.creator_is_kasub)
  const reviewCycle = getAsesmenReviewCycleState(asesmen)
  const status = String(asesmen?.status ?? '').toUpperCase()

  const steps = creatorIsKasub
    ? [
        { key: 'DRAFT', label: 'Draft Input' },
        { key: 'DIREVIU', label: 'Diajukan ke Kabid' },
        { key: 'REVIEW_KABID', label: 'Review Kabid' },
        { key: 'DISAHKAN', label: 'Disahkan Kasatker' },
      ]
    : [
        { key: 'DRAFT', label: 'Draft Input' },
        { key: 'DIAJUKAN', label: 'Diajukan' },
        { key: 'REVIEW_KASUB', label: 'Review Kasub' },
        { key: 'REVIEW_KABID', label: 'Review Kabid' },
        { key: 'DISAHKAN', label: 'Disahkan Kasatker' },
      ]

  const getStepState = (stepKey: string) => {
    if (status === 'DIKEMBALIKAN') return 'returned'
    if (status === 'DISAHKAN') return 'completed'
    if (stepKey === 'DRAFT') return 'completed'
    if (stepKey === 'DIAJUKAN' && ['DIAJUKAN', 'DIREVIU', 'DISAHKAN'].includes(status)) return 'completed'
    if (stepKey === 'DIREVIU' && ['DIREVIU', 'DISAHKAN'].includes(status)) return 'completed'
    if (stepKey === 'REVIEW_KASUB' && ['DIREVIU', 'DISAHKAN'].includes(status)) return 'completed'
    if (stepKey === 'REVIEW_KABID' && status === 'DIREVIU' && reviewCycle.hasKabidApproved) return 'completed'
    return 'pending'
  }

  return (
    <Card className="border border-slate-200 shadow-2xs bg-white">
      <CardContent className="p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2 overflow-x-auto pb-1">
          {steps.map((s, idx) => {
            const st = getStepState(s.key)
            return (
              <React.Fragment key={s.key}>
                <div className="flex items-center gap-2 shrink-0">
                  <div
                    className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold border transition-all ${
                      st === 'completed'
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : st === 'returned'
                          ? 'bg-amber-500 text-white border-amber-500'
                          : 'bg-slate-100 text-slate-500 border-slate-300'
                    }`}
                  >
                    {st === 'completed' ? (
                      <CheckCircle2 className="w-4 h-4" />
                    ) : st === 'returned' ? (
                      <RotateCcw className="w-3.5 h-3.5" />
                    ) : (
                      idx + 1
                    )}
                  </div>
                  <span
                    className={`text-xs font-semibold ${
                      st === 'completed'
                        ? 'text-emerald-800'
                        : st === 'returned'
                          ? 'text-amber-800'
                          : 'text-slate-500'
                    }`}
                  >
                    {s.label}
                  </span>
                </div>
                {idx < steps.length - 1 && (
                  <div className="flex-1 min-w-[24px] h-[2px] bg-slate-200" />
                )}
              </React.Fragment>
            )
          })}
        </div>
      </CardContent>
    </Card>
  )
}
