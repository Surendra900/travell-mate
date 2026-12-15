import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

test('Perf: StationAutocomplete loads stationsData and airportsData strictly on demand via dynamic import()', () => {
  const src = fs.readFileSync(path.resolve('src/components/StationAutocomplete.jsx'), 'utf8')
  assert.doesNotMatch(src, /from ['"]\.\.\/data\/stationsData['"]/)
  assert.doesNotMatch(src, /from ['"]\.\.\/data\/airportsData['"]/)
  assert.match(src, /import\(['"]\.\.\/data\/stationsData['"]\)/)
  assert.match(src, /import\(['"]\.\.\/data\/airportsData['"]\)/)
})

test('Accuracy: On-demand stationsData search preserves exact station data, spelling correction, and ranking', async () => {
  const { searchStations } = await import('../src/data/stationsData.js')
  const { searchAirports } = await import('../src/data/airportsData.js')

  const cases = [
    ['NDLS', 'NDLS'],
    ['banglore', 'SBC'],
    ['cochin', 'ERS'],
    ['vijaywada', 'BZA'],
    ['kyj', 'KYJ']
  ]
  for (const [q, expectedCode] of cases) {
    const res = searchStations(q, 8)
    assert.ok(res.length > 0, `Expected station matches for ${q}`)
    assert.ok(res.some((s) => s.code === expectedCode), `Expected ${expectedCode} for "${q}", got ${res.map((s) => s.code).join(',')}`)
  }

  const ap = searchAirports('bengaluru', 5)
  assert.ok(ap.some((a) => a.iataCode === 'BLR' || a.code === 'BLR'))
})
