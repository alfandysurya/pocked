import { useCallback, useState } from 'react'
import { PillButton } from '../../ui/PillButton'
import { Card } from '../../ui/Card'
import { Field, Select } from '../../ui/forms'
import { EndsFields, RepeatOptions, RepeatRow } from '../../ui/RepeatParts'
import { Sheet } from '../../ui/Sheet'
import { formatDate, formatRange } from '../../domain/dates'
import type { Period, Ymd } from '../../domain/period'

export type Repeat = { mode: 'once' | 'every' | 'custom'; every: number; endsOn: Ymd | null }

/** The setting as stored: every N periods, and the date the last period holds. "Just this period" ends in `current`. */
export const repeatValue = (r: Repeat, current: Period): { every: number; endsOn: Ymd | null } =>
  r.mode === 'once' ? { every: 1, endsOn: current.start } : r.mode === 'every' ? { every: 1, endsOn: null } : { every: r.every, endsOn: r.endsOn }

export function repeatFrom(every: number, endsOn: Ymd | null, current: Period | null): Repeat {
  if (endsOn && current && endsOn <= current.end) return { mode: 'once', every: 1, endsOn: null }
  return { mode: every > 1 || endsOn ? 'custom' : 'every', every, endsOn }
}

function label(r: Repeat): string {
  if (r.mode === 'once') return 'Just this period'
  const every = r.mode === 'custom' && r.every > 1 ? `Every ${r.every} periods` : 'Every period'
  return r.mode === 'custom' && r.endsOn ? `${every}, until ${formatDate(r.endsOn)}` : every
}

/** A row showing how the budget repeats; it opens the choices in a sheet, worded like Google Calendar. */
export function RepeatField({ value, current, onChange }: { value: Repeat; current: Period; onChange: (r: Repeat) => void }) {
  const [open, setOpen] = useState(false)
  const close = useCallback(() => setOpen(false), [])
  return (
    <>
      <RepeatRow value={label(value)} onOpen={() => setOpen(true)} />
      {open ? <RepeatSheet value={value} current={current} onClose={close} onDone={(r) => { onChange(r); close() }} /> : null}
    </>
  )
}

function RepeatSheet({ value, current, onClose, onDone }: { value: Repeat; current: Period; onClose: () => void; onDone: (r: Repeat) => void }) {
  const [r, setR] = useState(value)
  const [ends, setEnds] = useState(value.endsOn !== null)
  const options: { mode: Repeat['mode']; title: string; hint: string }[] = [
    { mode: 'once', title: 'Just this period', hint: `${formatRange(current.start, current.end)}, then it is archived` },
    { mode: 'every', title: 'Every period', hint: 'Each payday until you archive it' },
    { mode: 'custom', title: 'Custom', hint: 'Choose how often and when it ends' },
  ]
  const missingDate = r.mode === 'custom' && ends && (!r.endsOn || r.endsOn < current.start)
  return (
    <Sheet title="Repeat" onClose={onClose}>
      <RepeatOptions value={r.mode} options={options} onChange={(mode) => setR({ ...r, mode })} />
      {r.mode === 'custom' ? (
        <Card className="flex flex-col gap-4">
          <Field label="Repeat every" hint={r.every > 1 ? 'Counted from this period. The periods in between get no new amount.' : undefined}>
            {(id) => (
              <Select id={id} value={r.every} onChange={(e) => setR({ ...r, every: Number(e.target.value) })}>
                {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n === 1 ? 'Payday period' : `${n} payday periods`}</option>)}
              </Select>
            )}
          </Field>
          <EndsFields ends={ends} onEnds={setEnds} date={r.endsOn} onDate={(endsOn) => setR({ ...r, endsOn })} min={current.start}
            hint="The period with this date is the last one, then the budget is archived." />
        </Card>
      ) : null}
      <PillButton type="button" block disabled={missingDate} onClick={() => onDone({ ...r, endsOn: r.mode === 'custom' && ends ? r.endsOn : null })}>Done</PillButton>
    </Sheet>
  )
}
