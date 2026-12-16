import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { URL_ACTIONS, URL_VIEWS } from './urlActions.js'

const pub = join(process.cwd(), 'public')
const manifest = JSON.parse(readFileSync(join(pub, 'manifest.webmanifest'), 'utf8')) as { shortcuts: { name: string; url: string; icons: { src: string }[] }[] }

describe('manifest shortcuts', () => {
  it('only use actions and views the app handles', () => {
    expect(manifest.shortcuts.length).toBeGreaterThanOrEqual(6)
    for (const s of manifest.shortcuts) {
      const p = new URL(s.url, 'https://x.test').searchParams
      if (p.get('action')) expect(URL_ACTIONS as readonly string[]).toContain(p.get('action'))
      if (p.get('view')) expect(URL_VIEWS as readonly string[]).toContain(p.get('view'))
    }
  })
  it('have icons that exist, one set each', () => {
    const seen = new Set<string>()
    for (const s of manifest.shortcuts) {
      expect(s.icons.length).toBeGreaterThan(0)
      for (const i of s.icons) { expect(existsSync(join(pub, i.src))).toBe(true) }
      seen.add(s.icons[0].src)
    }
    expect(seen.size).toBe(manifest.shortcuts.length)
  })
})
