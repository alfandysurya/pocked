/** Pockéd mark: a lime pocket with a black stitch. */
export function Logo({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden>
      <rect width="64" height="64" rx="16" fill="var(--text)" />
      <path d="M16 18h32v16c0 8.8-7.2 16-16 16s-16-7.2-16-16z" fill="#A3D14A" />
      <path d="M22 26h20" stroke="#161616" strokeWidth="3.5" strokeLinecap="round" />
    </svg>
  )
}
