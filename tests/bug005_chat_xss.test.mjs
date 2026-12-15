import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { tokenizeFormattedLines } from '../src/utils/chatFormatter.js'

test('BUG-005: TravelMateAiChat no longer uses dangerouslySetInnerHTML', () => {
  const src = fs.readFileSync(path.resolve('src/components/TravelMateAiChat.jsx'), 'utf8')
  assert.equal(/dangerouslySetInnerHTML/.test(src), false, 'TravelMateAiChat must never use dangerouslySetInnerHTML')
  assert.match(src, /tokenizeFormattedLines/, 'Must use safe JSX tokenizer')
})

test('BUG-005: tokenizeFormattedLines keeps HTML/XSS payloads as inert plain text while formatting bold & inline code', () => {
  const payload = 'Hello **IndiGo `6E-123`** <img src=x onerror="window.__xss=1"> <script>alert(1)</script>\n- Check `IRCTC`'
  const lines = tokenizeFormattedLines(payload)
  assert.equal(lines.length, 2)
  assert.equal(lines[1].isBullet, true)

  const flatText = lines.flatMap((l) => l.segments.map((s) => s.text)).join('')
  assert.ok(flatText.includes('<img src=x onerror="window.__xss=1">'))
  assert.ok(lines[0].segments.some((s) => s.kind === 'bold'))
  assert.ok(lines[1].segments.some((s) => s.kind === 'code' && s.text === 'IRCTC'))
})
