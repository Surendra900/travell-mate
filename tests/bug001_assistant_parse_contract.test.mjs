import test from 'node:test'
import assert from 'node:assert/strict'
import assistantHandler from '../api/assistant.js'
import { interpretAssistantParseResponse } from '../src/utils/assistantParseContract.js'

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

function makeReq(body) {
  return {
    method: 'POST',
    url: '/api/assistant',
    headers: { host: '127.0.0.1:5173', origin: 'http://127.0.0.1:5173', 'content-type': 'application/json' },
    query: {},
    body
  }
}

test('BUG-001 Contract: NaturalLanguageQueryInput { action: parse_query, query } <-> /api/assistant', async () => {
  const { res, out } = mockRes()
  await assistantHandler(makeReq({ action: 'parse_query', query: 'Train from Delhi to Patna tomorrow for 2' }), res)
  assert.equal(out.statusCode, 200)
  assert.equal(out.body.ok, true)
  assert.equal(out.body.routeDetected, true)
  assert.equal(out.body.data.origin, 'Delhi')
  assert.equal(out.body.data.destination, 'Patna')
  assert.equal(out.body.data.modePreferences, 'Train')
  assert.equal(out.body.data.passengers, 2)

  const uiOut = interpretAssistantParseResponse({ ok: true, status: 200, data: out.body })
  assert.equal(uiOut.appliedPlan.from, 'Delhi')
  assert.equal(uiOut.appliedPlan.to, 'Patna')
  assert.equal(uiOut.reply, '')
})

test('BUG-001 Contract: empty parse_query returns 400 INVALID_INPUT and UI surfaces exact errorClass', async () => {
  const { res, out } = mockRes()
  await assistantHandler(makeReq({ action: 'parse_query', query: '   ' }), res)
  assert.equal(out.statusCode, 400)
  assert.equal(out.body.ok, false)
  assert.equal(out.body.errorClass, 'INVALID_INPUT')

  const uiOut = interpretAssistantParseResponse({ ok: false, status: 400, data: out.body })
  assert.equal(uiOut.parsed, null)
  assert.match(uiOut.reply, /INVALID_INPUT/)
  assert.doesNotMatch(uiOut.reply, /couldn't quite extract a complete route/i)
})

test('BUG-001 Contract: upstream 502 RATE_LIMITED error is shown transparently (never swallowed)', () => {
  const uiOut = interpretAssistantParseResponse({
    ok: false,
    status: 502,
    data: { ok: false, errorClass: 'RATE_LIMITED', message: 'Upstream AI quota exceeded.' }
  })
  assert.equal(uiOut.parsed, null)
  assert.match(uiOut.reply, /RATE_LIMITED/)
  assert.match(uiOut.reply, /Upstream AI quota exceeded/i)
})
