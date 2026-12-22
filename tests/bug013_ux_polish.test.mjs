import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

test('BUG-013: Home.jsx Departure Date container reserves min-w-[155px] so YYYY is not clipped', () => {
  const src = fs.readFileSync(path.resolve('src/pages/Home.jsx'), 'utf8')
  assert.match(src, /min-w-\[155px\]/)
})

test('BUG-013: EmergencyDetail.jsx maps /safety/139-railways slug alias cleanly and uses readable dark text on fallback', () => {
  const src = fs.readFileSync(path.resolve('src/pages/EmergencyDetail.jsx'), 'utf8')
  assert.match(src, /'139-railways':\s*'theft'/)
  assert.doesNotMatch(src, /text-white">Emergency flow not found/)
})

test('CSP font loading: index.html loads Google Fonts stylesheet without inline onload handler or media=print trap', () => {
  const html = fs.readFileSync(path.resolve('index.html'), 'utf8')
  assert.match(html, /fonts\.googleapis\.com\/css2/)
  assert.doesNotMatch(html, /onload=/)
  assert.doesNotMatch(html, /media="print"/)
})
