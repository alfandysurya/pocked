import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { App } from './App'
import { LoginScreen } from './features/auth/AuthGate'

it('opens the shell on Home when Supabase is not configured', async () => {
  render(<App />)
  expect(await screen.findByRole('heading', { name: 'Home' })).toBeTruthy()
  expect(screen.getAllByRole('link', { name: /Dashboard/ }).length).toBeGreaterThan(0)
  expect(screen.getByRole('link', { name: 'Add expense' })).toBeTruthy()
})

it('login asks for an email code', () => {
  render(<LoginScreen />)
  expect(screen.getByLabelText('Email')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Email me a sign-in code' })).toBeTruthy()
})

it('moves the wide-screen menu between side and top', async () => {
  localStorage.removeItem('pocked-nav')
  render(<App />)
  const toTop = await screen.findByRole('button', { name: 'Move the menu to the top' })
  toTop.click()
  expect(await screen.findByRole('button', { name: 'Move the menu to the side' })).toBeTruthy()
  expect(localStorage.getItem('pocked-nav')).toBe('top')
})
