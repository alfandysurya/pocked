import { useEffect, useRef, useState } from 'react'
import { formatIdr } from '../domain/money'

const reduced = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** Critically damped spring from the last shown value to the new one, in whole rupiah. */
export function useSpringNumber(target: number, durationMs = 800): number {
  const [shown, setShown] = useState(() => (reduced() ? target : 0))
  const from = useRef(target)
  const first = useRef(true)
  useEffect(() => {
    // First paint counts up from 0; later changes spring from the previous value
    const start = first.current ? 0 : from.current
    first.current = false
    if (reduced() || start === target || typeof requestAnimationFrame === 'undefined') { from.current = target; setShown(target); return }
    const t0 = performance.now()
    let raf = 0
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / durationMs)
      const k = 1 - (1 + 6 * t) * Math.exp(-6 * t) // critically damped: fast start, soft landing
      const v = t >= 1 ? target : Math.round(start + (target - start) * Math.min(1, k / (1 - 7 * Math.exp(-6))))
      from.current = v
      setShown(v)
      if (t < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [target, durationMs])
  return shown
}

/** "Rp 1.250.000" that springs to new values. Screen readers get the final value only. */
export function AnimatedAmount({ value, className }: { value: number; className?: string }) {
  const shown = useSpringNumber(value)
  return (
    <span className={className}>
      <span aria-hidden>{formatIdr(shown)}</span>
      <span className="sr-only">{formatIdr(value)}</span>
    </span>
  )
}
