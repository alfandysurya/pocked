import { Field, TextInput, Toggle } from '../../ui/forms'
import { SubIconButton } from './SubIcon'

/** What a repeating expense has on top of a normal one: a name with an icon, and a price that may vary. */
export function SubFields({ name, onName, icon, onIcon, varies, onVaries }: { name: string; onName: (v: string) => void; icon: string | null; onIcon: (v: string | null) => void; varies: boolean; onVaries: (v: boolean) => void }) {
  return (
    <>
      <Field label="Name">
        {(id) => (
          <div className="flex items-center gap-3">
            <SubIconButton icon={icon} name={name} onChange={onIcon} />
            <TextInput id={id} maxLength={60} value={name} onChange={(e) => onName(e.target.value)} placeholder="Netflix" className="min-w-0 flex-1" />
          </div>
        )}
      </Field>
      <Toggle checked={varies} onChange={onVaries} label="Price varies" hint="Asks you for the amount on the day" />
    </>
  )
}
