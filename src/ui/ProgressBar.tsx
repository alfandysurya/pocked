/** Spent part lime and hatched on a frosted track, overspend in danger. The fill springs in from
 *  the left on first paint (Apple-style) and springs to new widths. */
export function ProgressBar({ value, max, label, index = 0 }: { value: number; max: number; label: string; index?: number }) {
  const over = value > max
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0
  const width = `${over ? 100 : pct}%`
  const fill = over ? 'bg-danger' : 'hatch'
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value}
      className="relative h-3 w-full" style={{ ['--i' as string]: index }}>
      <div className="pk-frost relative h-full w-full overflow-hidden rounded-full">
        <div className="pk-spring-width h-full" style={{ width }}>
          <div className={`pk-grow-x h-full rounded-full ${fill}`} />
        </div>
      </div>
    </div>
  )
}
