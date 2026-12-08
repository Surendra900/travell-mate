import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import assistantHandler from '../api/assistant.js'

describe('Wave 3: 3-State UX Honesty, Complete Train Cards & Assistant Error Truthfulness', () => {
  it('T1/T5/T6: LiveResultsPanel renders complete schema, honest missing values (no ": " placeholder), and proper WL vs AVAILABLE styling', () => {
    const src = fs.readFileSync(path.resolve('src/components/LiveResultsPanel.jsx'), 'utf8')
    assert.ok(!src.includes("fallback = ': '"), 'LiveResultsPanel must not use ": " as fallback string')
    assert.ok(!src.includes("|| ': ')"), 'LiveResultsPanel duration must not use ": " fallback')
    assert.ok(src.includes('Not available from our sources'), 'Must show "Not available from our sources" for missing fields')
    assert.ok(src.includes('stopsBetween'), 'ResultCard must support rendering intermediate stopsBetween')
    assert.ok(src.includes('trainOrigin') && src.includes('trainDestination'), 'ResultCard must display trainOrigin -> trainDestination')
    assert.ok(src.includes('liveProviderFailed'), 'LiveResultsPanel must surface degraded live provider error banner even when GTFS timetable shows')
    assert.ok(src.includes('arpNotice'), 'LiveResultsPanel must surface IRCTC 60-day ARP notice when applicable')
  })

  it('T6: CSS layers .input inside @layer components so Tailwind pl-9 icons never overlap date/passenger values', () => {
    const css = fs.readFileSync(path.resolve('src/index.css'), 'utf8')
    assert.ok(css.includes('@layer components'), 'index.css must wrap .input in @layer components')
  })

  it('T6: api/assistant reports live provider failure honestly instead of hiding behind "no direct trains"', async () => {
    const origFetch = globalThis.fetch
    globalThis.fetch = async (url) => {
      const s = String(url)
      if (s.includes('upstash')) return new Response(JSON.stringify([{ result: null }]), { status: 200 })
      return new Response(JSON.stringify({ error: 'Upstream rail API failed' }), { status: 500 })
    }

    let statusCode = 200
    let body = null
    const res = {
      status(c) { statusCode = c; return this },
      setHeader() {},
      json(b) { body = b; return this }
    }

    try {
      await assistantHandler({
        method: 'POST',
        body: { message: 'Trains from RJT to GHY tomorrow', fetchLive: true },
        headers: {}
      }, res)
      assert.equal(statusCode, 200)
      assert.ok(body, 'Assistant must respond cleanly')
      // Either reports error honestly in groundingErrors / reply, never claiming zero trains run cleanly
      const hasErrorContext = (body.upstreamErrors && body.upstreamErrors.length > 0) && /live lookup note|invalid_key|unable|error|unavailable|failed|retry/i.test(body.reply || '')
      assert.equal(hasErrorContext, true, `Expected honest error reporting in upstreamErrors & reply, got: ${JSON.stringify(body)}`)
    } finally {
      globalThis.fetch = origFetch
    }
  })
})
