/** SVG filter shared by chart bars (CSS `filter: url(#pk-glow)`): a soft Gaussian-blurred copy
 *  of each bar, in its own colour, under the bar. Rendered once. */
export function GlowDefs() {
  return (
    <svg width="0" height="0" aria-hidden focusable="false" style={{ position: 'absolute' }}>
      <defs>
        <filter id="pk-glow" x="-30%" y="-60%" width="160%" height="220%" colorInterpolationFilters="sRGB">
          <feGaussianBlur in="SourceGraphic" stdDeviation="3.5" result="blur" />
          <feOffset in="blur" dy="2.5" result="drop" />
          <feComponentTransfer in="drop" result="soft"><feFuncA type="linear" slope="0.5" /></feComponentTransfer>
          <feMerge><feMergeNode in="soft" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
      </defs>
    </svg>
  )
}
