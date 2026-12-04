// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest'
import { applyIndexInjections } from '../src/apply-injections.ts'

afterEach(() => {
  for (const script of document.querySelectorAll('script')) script.remove()
})

it('assigns the page nonce to both head and body boot scripts', async () => {
  await applyIndexInjections([
    { kind: 'script', placement: 'head', text: '/* head boot */' },
    { kind: 'script', placement: 'body', text: '/* body boot */' },
  ], () => Promise.resolve(), 'boot-page-nonce')
  expect(document.head.querySelector('script')?.nonce).toBe('boot-page-nonce')
  expect(document.body.querySelector('script')?.nonce).toBe('boot-page-nonce')
})
