import type { Profile } from '../data/types'

/** Initials for a profile: "Dewi Lestari" -> "DL", "budi@…" -> "BU". */
export function initialsOf(p: Pick<Profile, 'display_name' | 'email'> | undefined): string {
  const base = (p?.display_name || p?.email?.split('@')[0] || '?').trim()
  const words = base.split(/[\s._-]+/).filter(Boolean)
  return ((words.length > 1 ? words[0][0] + words[1][0] : base.slice(0, 2)) || '?').toUpperCase()
}

const TINTS = ['bg-yellow', 'bg-orange', 'bg-lime']

/** Round profile picture, or initials on a tint when there is none. */
export function Avatar({ profile, size = 32, tint = 0, className = '' }: { profile: Profile | undefined; size?: number; tint?: number; className?: string }) {
  const url = profile?.avatar_url
  const style = { width: size, height: size, fontSize: Math.max(10, size * 0.36) }
  return url
    ? <img src={url} alt="" aria-hidden width={size} height={size} style={style} referrerPolicy="no-referrer" className={`shrink-0 rounded-full object-cover ${className}`} />
    : <span aria-hidden style={style} className={`grid shrink-0 place-items-center rounded-full font-semibold text-ink ${TINTS[tint % TINTS.length]} ${className}`}>{initialsOf(profile)}</span>
}

/** Reads an image file, crops the centre square and scales it to `size` px as a small WebP (JPEG where WebP can't
 *  be encoded) data URL, so the picture syncs with the profile row without separate file storage. */
export async function pictureFromFile(file: File, size = 192): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Choose an image file.')
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error('That image could not be read. Try a JPEG or PNG.') })
  const side = Math.min(bitmap.width, bitmap.height)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('That image could not be read.')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size)
  bitmap.close()
  const webp = canvas.toDataURL('image/webp', 0.82)
  return webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', 0.85)
}
