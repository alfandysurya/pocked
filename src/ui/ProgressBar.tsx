/** Spent part lime and hatched, remainder on the track, overspend in danger. */
export function ProgressBar({ value, max, label }: { value: number; max: number; label: string }) {
  const over = value > max
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value}
      className="h-3 w-full overflow-hidden rounded-full bg-track">
      <div className={over ? 'h-full bg-danger' : 'hatch h-full'} style={{ width: `${over ? 100 : pct}%` }} />
    </div>
  )
}
