import test from 'node:test'
import assert from 'node:assert/strict'
import { heuristicParseQuery, resolveCityAliasWithVerification } from '../server/adapters/aiProvider.js'
import assistantHandler, { extractRouteIntent } from '../api/assistant.js'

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

test('BUG-004: Originless query does NOT invent Hyderabad and triggers clarifying question', async () => {
  const parsed = heuristicParseQuery('trains to Patna next Friday')
  assert.equal(parsed.origin, '')
  assert.equal(parsed.destination, 'Patna')
  assert.equal(parsed.modePreferences, 'Train')

  const intent = extractRouteIntent('trains to Patna next Friday')
  assert.equal(intent.routeDetected, false)
  assert.equal(intent.patch.from, null)
  assert.equal(intent.patch.to, 'Patna')

  const { res, out } = mockRes()
  await assistantHandler({
    method: 'POST',
    url: '/api/assistant',
    headers: { host: '127.0.0.1:5173', origin: 'http://127.0.0.1:5173', 'content-type': 'application/json' },
    body: { action: 'parse_query', query: 'trains to Patna next Friday' }
  }, res)
  assert.equal(out.statusCode, 200)
  assert.equal(out.body.routeDetected, false)
  assert.match(out.body.reply, /where are you travelling from.*Patna/i)
})

test('BUG-004: Reverse Hindi, Telugu nundi, CST, and XSS script stripping', () => {
  const hindi = extractRouteIntent('ticket chahiye patna ke liye delhi se aaj')
  assert.equal(hindi.routeDetected, true)
  assert.equal(hindi.patch.from, 'Delhi')
  assert.equal(hindi.patch.to, 'Patna')

  const telugu = extractRouteIntent('repu vijayawada nundi tirupati train tickets')
  assert.equal(telugu.routeDetected, true)
  assert.equal(telugu.patch.from, 'Vijayawada')
  assert.equal(telugu.patch.to, 'Tirupati')

  const cst = extractRouteIntent('Chhatrapati Shivaji Terminus to Howrah')
  assert.equal(cst.routeDetected, true)
  assert.equal(cst.patch.from, 'Mumbai')
  assert.equal(cst.patch.to, 'Kolkata')

  const xss = extractRouteIntent('<script>alert(1)</script> delhi to agra')
  assert.equal(xss.routeDetected, true)
  assert.equal(xss.patch.from, 'Delhi')
  assert.equal(xss.patch.to, 'Agra')
})

test('BUG-004: Unverified non-station text never sets routeDetected = true', () => {
  const bogus = extractRouteIntent('foobarbaz to xyzquux')
  assert.equal(bogus.routeDetected, false)
  assert.equal(resolveCityAliasWithVerification('s').verified, false)
})
