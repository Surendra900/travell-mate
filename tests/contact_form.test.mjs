import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import contactHandler from '../api/_contact.js'

function mockRes() {
  let statusCode = 200
  const headers = {}
  let payload = null

  return {
    status(code) {
      statusCode = code
      return this
    },
    setHeader(name, value) {
      headers[name.toLowerCase()] = value
      return this
    },
    json(data) {
      payload = data
      return this
    },
    end() {
      return this
    },
    get statusCode() {
      return statusCode
    },
    get headers() {
      return headers
    },
    get payload() {
      return payload
    }
  }
}

describe('03: Contact Form & Serverless Ingestion Suite', () => {
  it('1. Valid submission returns 200 and records message into verified store', async () => {
    const req = {
      method: 'POST',
      headers: {
        'x-forwarded-for': '198.51.100.1',
        'content-type': 'application/json'
      },
      body: {
        name: 'Arjun Verma',
        email: 'arjun.verma@example.com',
        subject: 'Inquiry regarding Vijayawada transfer buffer',
        message: 'Hello, the transfer buffer at Vijayawada junction was 35 minutes on my booking. Is this sufficient for platform change?'
      }
    }
    const res = mockRes()
    await contactHandler(req, res)

    assert.equal(res.statusCode, 200)
    assert.equal(res.payload?.ok, true)
    assert.ok(res.payload?.id?.startsWith('msg_'), 'Must return valid message ID')

    const last = globalThis.__travelmateContactSubmissions?.[0]
    assert.equal(last?.name, 'Arjun Verma')
    assert.equal(last?.email, 'arjun.verma@example.com')
    assert.equal(last?.subject, 'Inquiry regarding Vijayawada transfer buffer')
  })

  it('2. Empty or missing fields return 400 VALIDATION_ERROR', async () => {
    const req = {
      method: 'POST',
      headers: { 'x-forwarded-for': '198.51.100.2' },
      body: { name: '', email: '', subject: '', message: '' }
    }
    const res = mockRes()
    await contactHandler(req, res)

    assert.equal(res.statusCode, 400)
    assert.equal(res.payload?.ok, false)
    assert.equal(res.payload?.error, 'VALIDATION_ERROR')
  })

  it('3. Invalid email format returns 400', async () => {
    const req = {
      method: 'POST',
      headers: { 'x-forwarded-for': '198.51.100.3' },
      body: {
        name: 'Meera Patel',
        email: 'not-an-email-address',
        subject: 'General inquiry',
        message: 'Can I use TravelMate passes offline without mobile network?'
      }
    }
    const res = mockRes()
    await contactHandler(req, res)

    assert.equal(res.statusCode, 400)
    assert.equal(res.payload?.ok, false)
    assert.match(res.payload?.message, /invalid email/i)
  })

  it('4. Script tags and XSS payloads are sanitized against execution', async () => {
    const req = {
      method: 'POST',
      headers: { 'x-forwarded-for': '198.51.100.4' },
      body: {
        name: '<script>alert("xss")</script>Suresh',
        email: 'suresh@example.com',
        subject: '<b>Test Urgent</b>',
        message: '<img src=x onerror=alert(1)>Need assistance with my offline pass generation.'
      }
    }
    const res = mockRes()
    await contactHandler(req, res)

    assert.equal(res.statusCode, 200)
    const recorded = globalThis.__travelmateContactSubmissions?.[0]
    assert.ok(!recorded?.name.includes('<script>'), 'Script tags must be stripped from name')
    assert.ok(!recorded?.message.includes('<img'), 'HTML injection must be stripped from message')
  })

  it('5. Very long message exceeding 2000 characters is rejected with 400', async () => {
    const req = {
      method: 'POST',
      headers: { 'x-forwarded-for': '198.51.100.5' },
      body: {
        name: 'Deepak',
        email: 'deepak@example.com',
        subject: 'Very long inquiry',
        message: 'A'.repeat(2500)
      }
    }
    const res = mockRes()
    await contactHandler(req, res)

    assert.equal(res.statusCode, 400)
    assert.equal(res.payload?.error, 'VALIDATION_ERROR')
  })

  it('6. Honeypot bot trap (company_fax) triggers silent drop without error leak', async () => {
    const beforeCount = globalThis.__travelmateContactSubmissions?.length || 0
    const req = {
      method: 'POST',
      headers: { 'x-forwarded-for': '198.51.100.6' },
      body: {
        name: 'Spam Bot',
        email: 'spammer@automated-bot.ru',
        subject: 'Cheap SEO deals',
        message: 'Buy automated SEO services now',
        company_fax: 'http://spam-link.ru' // Honeypot filled by bot
      }
    }
    const res = mockRes()
    await contactHandler(req, res)

    assert.equal(res.statusCode, 200)
    assert.ok(res.payload?.id?.startsWith('msg_bot_'))
    // Verify bot payload was dropped and not appended to human submissions
    assert.equal(globalThis.__travelmateContactSubmissions?.length, beforeCount)
  })

  it('7. Rejection of non-POST methods with 405 Method Not Allowed', async () => {
    const req = { method: 'GET', headers: {} }
    const res = mockRes()
    await contactHandler(req, res)

    assert.equal(res.statusCode, 405)
    assert.equal(res.payload?.error, 'METHOD_NOT_ALLOWED')
  })

  it('8. UI ContactModal and Footer components conform to accessibility and test contracts', () => {
    const modalCode = fs.readFileSync('src/components/ContactModal.jsx', 'utf8')
    assert.ok(modalCode.includes('useDialogFocus'), 'Must use useDialogFocus hook')
    assert.ok(modalCode.includes('data-testid="contact-modal"'), 'Must have contact-modal testid')
    assert.ok(modalCode.includes('data-testid="submit-contact-btn"'), 'Must have submit-contact-btn testid')
    assert.ok(modalCode.includes('name="company_fax"'), 'Must include invisible honeypot field')

    const footerCode = fs.readFileSync('src/components/Footer.jsx', 'utf8')
    assert.ok(footerCode.includes('data-testid="footer-contact-btn"'), 'Footer must contain contact button')
  })
})
