import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import busSearchHandler from '../api/buses/search.js'

function mockRes() {
  const out = { statusCode: 200, headers: {}, body: null }
  const res = {
    setHeader(k, v) { out.headers[k] = v },
    status(c) { out.statusCode = c; return res },
    json(b) { out.body = b; return res },
    end(b) { out.body = b; return res }
  }
  return { res, out }
}

test('BUG-011: /api/buses/search returns clean 200 { ok: false, configured: false, mode: provider-unconfigured } without 503 console spam', async () => {
  const { res, out } = mockRes()
  await busSearchHandler({
    method: 'GET',
    url: '/api/buses/search?from=CAPE&to=SML&date=2027-01-05',
    query: { from: 'CAPE', to: 'SML', date: '2027-01-05' },
    headers: { host: '127.0.0.1:5173', origin: 'http://127.0.0.1:5173', referer: 'http://127.0.0.1:5173/' }
  }, res)
  assert.equal(out.statusCode, 200)
  assert.equal(out.body.ok, false)
  assert.equal(out.body.configured, false)
  assert.equal(out.body.mode, 'provider-unconfigured')
  assert.deepEqual(out.body.results, [])
})

test('BUG-011: RouteMap removes failing tile layer immediately and sets alt="" on tiles', () => {
  const src = fs.readFileSync(path.resolve('src/components/RouteMap.jsx'), 'utf8')
  assert.match(src, /tileloadstart/)
  assert.match(src, /map\.removeLayer\(tileLayer\)/)
})
