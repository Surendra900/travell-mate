import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

test('BUG-010: Page components do not nest duplicate <main> landmarks inside App.jsx', () => {
  const pages = [
    'src/pages/AnalyzeJourney.jsx',
    'src/pages/EmergencyDetail.jsx',
    'src/pages/Home.jsx',
    'src/pages/Planner.jsx',
    'src/pages/SafetyMode.jsx',
    'src/pages/SavedPlans.jsx'
  ]
  for (const p of pages) {
    const src = fs.readFileSync(path.resolve(p), 'utf8')
    assert.doesNotMatch(src, /<main[\s>]/, `${p} must not contain nested <main>`)
  }
  const app = fs.readFileSync(path.resolve('src/App.jsx'), 'utf8')
  assert.match(app, /<main id="main-content"/)
})

test('BUG-010: GlossaryTooltip uses phrasing <span> tags cleanly and AnalyzeJourney uses accessible contrast', () => {
  const g = fs.readFileSync(path.resolve('src/components/GlossaryTooltip.jsx'), 'utf8')
  assert.doesNotMatch(g, /<(div|p|h4)[\s>]/)
  const a = fs.readFileSync(path.resolve('src/pages/AnalyzeJourney.jsx'), 'utf8')
  assert.match(a, /text-\[10px\] text-gray-700/)
  const s = fs.readFileSync(path.resolve('src/pages/SafetyMode.jsx'), 'utf8')
  assert.match(s, /<h2[^>]*>Local-First PWA Offline Trip Pack<\/h2>/)
})
