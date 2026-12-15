import { useSyncExternalStore } from 'react'
import { localPref } from './localPref'

export type ThemeChoice = 'system' | 'light' | 'dark'
export type Theme = 'light' | 'dark'

/** Per device: follow the phone's setting, or always light, or always dark. */
export const themePref = localPref<ThemeChoice>('pocked-theme', 'system', (r) => (r === 'light' || r === 'dark' ? r : 'system'), (v) => v)

const DARK_QUERY = '(prefers-color-scheme: dark)'
const systemDark = () => typeof window.matchMedia === 'function' && window.matchMedia(DARK_QUERY).matches
export const resolveTheme = (choice: ThemeChoice = themePref.get()): Theme => (choice === 'system' ? (systemDark() ? 'dark' : 'light') : choice)

const listeners = new Set<() => void>()
let current: Theme = 'light'

/** Puts the theme on <html data-theme> (index.html does this before first paint too) and the status bar colour. */
export function applyTheme(): void {
  current = resolveTheme()
  const root = document.documentElement
  root.dataset.theme = current
  root.style.colorScheme = current
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', current === 'dark' ? '#0E0E0D' : '#F2F2EF')
  listeners.forEach((l) => l())
}

/** Call once at start: follows the saved choice and, for 'system', the phone's setting as it changes. */
export function initTheme(): void {
  applyTheme()

  if (typeof window.matchMedia === 'function') window.matchMedia(DARK_QUERY).addEventListener('change', applyTheme)
}

export function setThemeChoice(choice: ThemeChoice): void {
  themePref.set(choice)
  applyTheme()
}

/** The theme on screen now ('light' or 'dark'); re-renders when it changes. */
export function useTheme(): Theme {
  return useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb) }, () => current, () => 'light')
}
