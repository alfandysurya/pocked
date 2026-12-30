// The pieces of a Repeat setting, shared by budgets and expenses: the row in the form, the choices and the end date.
import { Card } from './Card'
import { Field, Segmented, TextInput } from './forms'
import type { Ymd } from '../domain/period'

export function RepeatRow({ value, onOpen }: { value: string; onOpen: () => void }) {
  return (
    <button type="button" aria-haspopup="dialog" onClick={onOpen}
      className="flex min-h-12 items-center justify-between gap-3 rounded-input border border-border px-4 text-left">
      <span className="text-sm font-medium">Repeat</span>
      <span className="flex min-w-0 items-center gap-2 text-sm text-muted"><span className="truncate">{value}</span><span aria-hidden>›</span></span>
    </button>
  )
}

export function RepeatOptions<T extends string>({ value, options, onChange }: { value: T; options: { mode: T; title: string; hint?: string }[]; onChange: (m: T) => void }) {
  return (
    <Card className="py-1">
      <div role="radiogroup" aria-label="Repeat" className="divide-y divide-border">
        {options.map((o) => (
          <button key={o.mode} type="button" role="radio" aria-checked={value === o.mode} aria-label={o.title} onClick={() => onChange(o.mode)}
            className="flex w-full items-center justify-between gap-3 py-3 text-left">
            <span><span className="block font-medium">{o.title}</span>{o.hint ? <span className="block text-xs text-muted">{o.hint}</span> : null}</span>
            <span aria-hidden className={`h-6 w-6 shrink-0 rounded-full ${value === o.mode ? 'border-[7px] border-lime' : 'border-2 border-border'}`} />
          </button>
        ))}
      </div>
    </Card>
  )
}

export function EndsFields({ ends, onEnds, date, onDate, min, hint }: { ends: boolean; onEnds: (v: boolean) => void; date: Ymd | null; onDate: (d: Ymd | null) => void; min: Ymd; hint: string }) {
  return (
    <>
      <div className="flex flex-col gap-1.5">
        <p className="text-sm font-medium">Ends</p>
        <Segmented label="Ends" value={ends ? 'date' : 'never'} onChange={(v) => onEnds(v === 'date')}
          options={[{ value: 'never', label: 'Never' }, { value: 'date', label: 'On a date' }]} />
      </div>
      {ends ? (
        <Field label="End date" hint={hint}>
          {(id) => <TextInput id={id} type="date" value={date ?? ''} min={min} max="2999-12-31" onChange={(e) => onDate(e.target.value || null)} />}
        </Field>
      ) : null}
    </>
  )
}
