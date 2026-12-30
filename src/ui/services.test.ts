import { expect, it } from 'vitest'
import { serviceIcon, serviceOf, suggestServices } from './services'

const first = (t: string) => suggestServices(t)[0]?.name
it('finds the service a name means', () => {
  expect(first('Netflix')).toBe('Netflix')
  expect(first('netf')).toBe('Netflix')
  expect(first('YouTube Music')).toBe('YouTube Music')
  expect(first('youtube premium')).toBe('YouTube Premium')
  expect(first('Apple Music family')).toBe('Apple Music')
  expect(first('Google One')).toBe('Google One')
  expect(first('Listrik')).toBeUndefined()
  expect(first('Internet zoom')).toBeUndefined()
})
it('stores a key', () => {
  expect(serviceOf(serviceIcon(suggestServices('spotify')[0]))?.name).toBe('Spotify')
  expect(serviceOf('🎬')).toBeUndefined()
})
