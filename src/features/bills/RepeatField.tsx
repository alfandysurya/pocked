import { useCallback, useState } from 'react'
import { Card } from '../../ui/Card'
import { Field, Select } from '../../ui/forms'
import { PillButton } from '../../ui/PillButton'
import { EndsFields, RepeatOptions, RepeatRow } from '../../ui/RepeatParts'
import { Sheet } from '../../ui/Sheet'
import { formatDate } from '../../domain/dates'
import type { Ymd } from '../../domain/period'
import { everyLabel, type Unit } from '../../domain/schedule'

/** How an expense repeats; null = it doesn't. */
export type ExpenseRepeat = { unit: Unit; every: number; endsOn: Ymd | null }
type Mode = 'none' | Unit | 'custom'

const modeOf = (r: ExpenseRepeat | null): Mode => (!r ? 'none' : r.every > 1 || r.endsOn ? 'custom' : r.unit)
const label = (r: ExpenseRepeat | null) => (!r ? 'Never' : `${everyLabel(r)}${r.endsOn ? `, until ${formatDate(r.endsOn)}` : ''}`)

/** The Repeat row of an expense. `optional` offers "Never", which makes it a one-off again. */
export function ExpenseRepeatField({ value, from, optional = false, onChange }: { value: ExpenseRepeat | null; from: Ymd; optional?: boolean; onChange: (r: ExpenseRepeat | null) => void }) {
  const [open, setOpen] = useState(false)
  const close = useCallback(() => setOpen(false), [])
  return (
    <>
      <RepeatRow value={label(value)} onOpen={() => setOpen(true)} />
      {open ? <ExpenseRepeatSheet value={value} from={from} optional={optional} onClose={close} onDone={(r) => { onChange(r); close() }} /> : null}
    </>
  )
}

function ExpenseRepeatSheet({ value, from, optional, onClose, onDone }: { value: ExpenseRepeat | null; from: Ymd; optional: boolean; onClose: () => void; onDone: (r: ExpenseRepeat | null) => void }) {
  const [mode, setMode] = useState<Mode>(modeOf(value))
  const [r, setR] = useState<ExpenseRepeat>(value ?? { unit: 'month', every: 1, endsOn: null })
  const [ends, setEnds] = useState(Boolean(value?.endsOn))
  const options: { mode: Mode; title: string }[] = [
    ...(optional ? [{ mode: 'none' as const, title: 'Never' }] : []),
    { mode: 'week', title: 'Every week' }, { mode: 'month', title: 'Every month' }, { mode: 'year', title: 'Every year' },
    { mode: 'custom', title: 'Custom' },
  ]
  const missingDate = mode === 'custom' && ends && (!r.endsOn || r.endsOn < from)
  const done = () => onDone(mode === 'none' ? null : mode === 'custom' ? { ...r, endsOn: ends ? r.endsOn : null } : { unit: mode, every: 1, endsOn: null })
  return (
    <Sheet title="Repeat" onClose={onClose}>
      <RepeatOptions value={mode} options={options} onChange={setMode} />
      {mode === 'custom' ? (
        <Card className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Repeat every">
              {(id) => (
                <Select id={id} value={r.every} onChange={(e) => setR({ ...r, every: Number(e.target.value) })}>
                  {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
                </Select>
              )}
            </Field>
            <Field label="Unit">
              {(id) => (
                <Select id={id} value={r.unit} onChange={(e) => setR({ ...r, unit: e.target.value as Unit })}>
                  {(['week', 'month', 'year'] as const).map((u) => <option key={u} value={u}>{u}{r.every > 1 ? 's' : ''}</option>)}
                </Select>
              )}
            </Field>
          </div>
          <EndsFields ends={ends} onEnds={setEnds} date={r.endsOn} onDate={(endsOn) => setR({ ...r, endsOn })} min={from} hint="No charge after this date." />
        </Card>
      ) : null}
      <PillButton type="button" block disabled={missingDate} onClick={done}>Done</PillButton>
    </Sheet>
  )
}
