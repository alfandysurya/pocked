/** Service worker registration, kept so Settings can check for a new version on demand. */
let registration: ServiceWorkerRegistration | undefined

export function setRegistration(reg: ServiceWorkerRegistration): void { registration = reg }

/** Asks the server for a newer build. With autoUpdate the page reloads by itself once the new version takes
 *  over, so 'updating' means "wait a moment". 'latest' means this is already the newest build. */
export async function checkForUpdate(): Promise<'updating' | 'latest' | 'offline' | 'unavailable'> {
  if (!navigator.onLine) return 'offline'
  const reg = registration ?? (await navigator.serviceWorker?.getRegistration())
  if (!reg) return 'unavailable'
  await reg.update()
  const pending = reg.installing ?? reg.waiting
  if (!pending) return 'latest'
  // Load the new version as soon as it takes over; nudge a waiting worker to take over now.
  navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true })
  const activate = (w: ServiceWorker) => w.postMessage({ type: 'SKIP_WAITING' })
  if (pending.state === 'installed') activate(pending)
  else pending.addEventListener('statechange', () => { if (pending.state === 'installed') activate(pending) })
  setTimeout(() => location.reload(), 8000)
  return 'updating'
}
