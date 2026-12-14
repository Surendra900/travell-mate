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

  const kalSubah = extractRouteIntent('kal subah delhi se patna jane ki train 2 tickets')
  assert.equal(kalSubah.routeDetected, true)
  assert.equal(kalSubah.patch.from, 'Delhi')
  assert.equal(kalSubah.patch.to, 'Patna')

  const parso = extractRouteIntent('parso hyderabad se vijayawada bus chahiye')
  assert.equal(parso.routeDetected, true)
  assert.equal(parso.patch.from, 'Hyderabad')
  assert.equal(parso.patch.to, 'Vijayawada')

  const nalai = extractRouteIntent('nalai chennai to madurai train 1 passenger')
  assert.equal(nalai.routeDetected, true)
  assert.equal(nalai.patch.from, 'Chennai')
  assert.equal(nalai.patch.to, 'Madurai')

  const urgentFlight = extractRouteIntent('tonight urgent flight delhi to mumbai')
  assert.equal(urgentFlight.routeDetected, true)
  assert.equal(urgentFlight.patch.from, 'Delhi')
  assert.equal(urgentFlight.patch.to, 'Mumbai')
  assert.equal(urgentFlight.patch.transportMode, 'Flight')
})

test('BUG-004: Unverified non-station text never sets routeDetected = true', () => {
  const bogus = extractRouteIntent('foobarbaz to xyzquux')
  assert.equal(bogus.routeDetected, false)
  assert.equal(resolveCityAliasWithVerification('s').verified, false)
})

test('BUG-004: /api/assistant handler strips <script> XSS blocks cleanly before NLU extraction', async () => {
  const { res, out } = mockRes()
  await assistantHandler({
    method: 'POST',
    url: '/api/assistant',
    headers: { host: '127.0.0.1:5173', origin: 'http://127.0.0.1:5173', 'content-type': 'application/json' },
    body: { action: 'parse_query', query: '<script>alert(1)</script> delhi to agra' }
  }, res)
  assert.equal(out.statusCode, 200)
  assert.equal(out.body.routeDetected, true)
  assert.equal(out.body.data.origin, 'Delhi')
  assert.equal(out.body.data.destination, 'Agra')
})

test('BUG-004: Missing-dest query "train from Delhi tomorrow 2 passengers" preserves 2 passengers and asks destination', async () => {
  const intent = extractRouteIntent('train from Delhi tomorrow 2 passengers')
  assert.equal(intent.routeDetected, false)
  assert.equal(intent.patch.from, 'Delhi')
  assert.equal(intent.patch.to, null)
})
