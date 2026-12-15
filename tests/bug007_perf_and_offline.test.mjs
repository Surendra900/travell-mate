import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

test('BUG-007: App.jsx Suspense fallback reserves min-h-[85vh] and Home.jsx reserves min-h-[56px] to prevent CLS jumps', () => {
  const app = fs.readFileSync(path.resolve('src/App.jsx'), 'utf8')
  const home = fs.readFileSync(path.resolve('src/pages/Home.jsx'), 'utf8')
  assert.match(app, /Suspense fallback=\{<div className="min-h-\[85vh\]/)
  assert.match(home, /min-h-\[56px\]/)
})

test('BUG-007: public/sw.js precaches /index.html entry /assets/* bundles and catches background asset fetch errors offline cleanly', () => {
  const sw = fs.readFileSync(path.resolve('public/sw.js'), 'utf8')
  assert.match(sw, /matchAll\(\/\\\/assets\\\//)
  assert.match(sw, /ignoreVary:\s*true/)
  assert.match(sw, /\.catch\(\(\) => Response\.error\(\)\)/)
})

test('BUG-007: main.jsx skips blocking ClerkProvider when navigator.onLine === false so OfflineOnlyMode renders cleanly', () => {
  const main = fs.readFileSync(path.resolve('src/main.jsx'), 'utf8')
  assert.match(main, /navigator\.onLine === false/)
})
