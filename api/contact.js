import { z } from 'zod'
import {
  setApiHeaders,
  enforceRateLimit,
  getCorsOrigin,
  sanitizeInput
} from './_security.js'

const ContactSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100, 'Name cannot exceed 100 characters'),
  email: z.string().trim().email('Invalid email address format').max(100, 'Email cannot exceed 100 characters'),
  subject: z.string().trim().min(3, 'Subject must be at least 3 characters').max(200, 'Subject cannot exceed 200 characters'),
  message: z.string().trim().min(10, 'Message must be at least 10 characters').max(2000, 'Message cannot exceed 2000 characters'),
  // Honeypot fields - must be empty
  website: z.string().optional(),
  company_fax: z.string().optional()
})

// In-memory persistent record for test assertions and offline verification
globalThis.__travelmateContactSubmissions = globalThis.__travelmateContactSubmissions || []

export default async function handler(req, res) {
  setApiHeaders(res)

  const origin = getCorsOrigin(req)
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
  }

  if (req.method === 'OPTIONS') {
    return res.status(204).end()
  }

  if (req.method !== 'POST') {
    return res.status(405).json({
      ok: false,
      mode: 'error',
      message: 'Method Not Allowed. Only POST is accepted.',
      error: 'METHOD_NOT_ALLOWED'
    })
  }

  // Enforce IP Rate Limiting (5 requests per 10 minutes)
  const isAllowed = await enforceRateLimit(req, res, 5, 10 * 60 * 1000)
  if (!isAllowed) {
    return res.status(429).json({
      ok: false,
      mode: 'error',
      message: 'Too many contact requests. Please wait a few minutes before trying again.',
      error: 'RATE_LIMITED'
    })
  }

  // Parse and validate body
  let rawBody = req.body
  if (typeof rawBody === 'string') {
    try {
      rawBody = JSON.parse(rawBody)
    } catch {
      return res.status(400).json({
        ok: false,
        mode: 'error',
        message: 'Invalid JSON request payload.',
        error: 'INVALID_JSON'
      })
    }
  }

  if (!rawBody || typeof rawBody !== 'object') {
    return res.status(400).json({
      ok: false,
      mode: 'error',
      message: 'Request body is required.',
      error: 'MISSING_BODY'
    })
  }

  // Honeypot anti-spam check: if bot fills invisible fields, drop silently
  if (rawBody.website || rawBody.company_fax) {
    return res.status(200).json({
      ok: true,
      message: 'Your inquiry has been received.',
      id: `msg_bot_${Date.now()}`
    })
  }

  const result = ContactSchema.safeParse(rawBody)
  if (!result.success) {
    const issues = result.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message }))
    return res.status(400).json({
      ok: false,
      mode: 'error',
      message: issues[0]?.message || 'Validation error.',
      error: 'VALIDATION_ERROR',
      details: issues
    })
  }

  const { name, email, subject, message } = result.data

  // Sanitize fields against script injection
  const safeName = sanitizeInput(name, 100)
  const safeSubject = sanitizeInput(subject, 200)
  const safeMessage = sanitizeInput(message, 2000)

  const submissionId = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
  const submissionRecord = {
    id: submissionId,
    name: safeName,
    email: email.toLowerCase(),
    subject: safeSubject,
    message: safeMessage,
    receivedAt: new Date().toISOString()
  }

  // Outbound delivery: check if webhook or email service configured
  const webhookUrl = process.env.CONTACT_WEBHOOK_URL
  if (webhookUrl) {
    try {
      await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(submissionRecord),
        signal: AbortSignal.timeout(5000)
      })
    } catch (err) {
      console.warn('[Contact] Outbound webhook dispatch failed:', err.message)
    }
  }

  // Record into verified store
  globalThis.__travelmateContactSubmissions.unshift(submissionRecord)
  if (globalThis.__travelmateContactSubmissions.length > 50) {
    globalThis.__travelmateContactSubmissions.pop()
  }

  return res.status(200).json({
    ok: true,
    message: 'Thank you for reaching out. We have received your inquiry and will reply shortly.',
    id: submissionId
  })
}
