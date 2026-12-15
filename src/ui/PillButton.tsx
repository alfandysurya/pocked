import type { ButtonHTMLAttributes } from 'react'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'
const styles: Record<Variant, string> = {
  primary: 'bg-text text-on-text hover:opacity-90 disabled:bg-border disabled:text-muted',
  secondary: 'bg-surface text-text border border-border hover:bg-canvas disabled:text-muted',
  ghost: 'bg-transparent text-text hover:bg-track disabled:text-muted',
  danger: 'bg-danger-strong text-white hover:bg-danger disabled:bg-border disabled:text-muted',
}

/** Pill button from the design system: black primary, outline secondary. */
export function PillButton({ variant = 'primary', block, className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; block?: boolean }) {
  return (
    <button
      {...rest}
      className={`${styles[variant]} ${block ? 'w-full' : ''} inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-6 text-[15px] font-semibold pk-press disabled:cursor-not-allowed ${className}`}
    />
  )
}
