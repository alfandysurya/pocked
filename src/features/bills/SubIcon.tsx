import { useCallback, useState } from 'react'
import { Sheet } from '../../ui/Sheet'
import { Card } from '../../ui/Card'
import { IconPicker } from '../../ui/palette'
import { suggestIcons } from '../../ui/iconCatalog'
import { SERVICES, serviceIcon, serviceOf, suggestServices } from '../../ui/services'

/** The icon that fits a name on its own: a service logo, else an emoji. */
export const autoIcon = (name: string): string | null => {
  const s = suggestServices(name, 1)[0]
  return s ? serviceIcon(s) : suggestIcons(name, 1)[0]?.icon ?? null
}

/** Rounded square: a service logo on its colour, an emoji, or the first letter. */
export function SubIcon({ icon, name, size = 44 }: { icon: string | null; name: string; size?: number }) {
  const s = serviceOf(icon)
  const radius = Math.round(size * 0.28)
  if (s) {
    return (
      <span aria-hidden className="grid shrink-0 place-items-center text-white ring-1 ring-white/10" style={{ width: size, height: size, borderRadius: radius, background: s.color }}>
        <svg viewBox="0 0 24 24" width={size * 0.54} height={size * 0.54} fill="currentColor"><path d={s.path} /></svg>
      </span>
    )
  }
  return (
    <span aria-hidden className="grid shrink-0 place-items-center bg-track font-semibold" style={{ width: size, height: size, borderRadius: radius, fontSize: size * 0.48 }}>
      {icon && !icon.startsWith('svc:') ? icon : name.trim().slice(0, 1).toUpperCase() || '·'}
    </span>
  )
}

/** The icon as a button; it opens the logos and the emoji picker. */
export function SubIconButton({ icon, name, onChange }: { icon: string | null; name: string; onChange: (icon: string | null) => void }) {
  const [open, setOpen] = useState(false)
  const close = useCallback(() => setOpen(false), [])
  const pick = (i: string | null) => { onChange(i); close() }
  return (
    <>
      <button type="button" aria-haspopup="dialog" aria-label="Change icon" onClick={() => setOpen(true)} className="pk-press shrink-0 rounded-[14px]">
        <span key={icon ?? ''} className="pk-icon-swap block"><SubIcon icon={icon} name={name} size={48} /></span>
      </button>
      {open ? (
        <Sheet title="Icon" onClose={close}>
          <Card>
            <div role="radiogroup" aria-label="Service logos" className="grid grid-cols-6 justify-items-center gap-3">
              {SERVICES.map((s) => (
                <button key={s.key} type="button" role="radio" aria-checked={icon === serviceIcon(s)} aria-label={s.name} title={s.name} onClick={() => pick(serviceIcon(s))}
                  className={`rounded-[14px] p-0.5 ${icon === serviceIcon(s) ? 'ring-2 ring-text' : ''}`}><SubIcon icon={serviceIcon(s)} name={s.name} size={42} /></button>
              ))}
            </div>
          </Card>
          <Card><IconPicker label="Emoji" value={serviceOf(icon) ? null : icon} onChange={pick} name={name} none={false} /></Card>
        </Sheet>
      ) : null}
    </>
  )
}
