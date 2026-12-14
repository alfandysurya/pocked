import type { HTMLAttributes } from 'react'

/** White rounded card on the canvas: flat, bordered, 20 px padding. */
export function Card({ className = '', ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div {...rest} className={`rounded-card border border-border bg-surface p-5 ${className}`} />
}
