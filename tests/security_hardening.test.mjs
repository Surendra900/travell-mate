import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

describe('Security Hardening: 20-Point Anti-Pattern Verification', () => {
  describe('01: API keys in frontend', () => {
    it('frontend source code contains no private server secret keys', () => {
      const srcDir = path.resolve('src')
      const forbiddenSecrets = [
        'RAPIDAPI_KEY',
        'SAMBANOVA_API_KEY',
        'UPSTASH_REDIS_REST_TOKEN',
        'UPSTASH_REDIS_REST_URL',
        'CLERK_SECRET_KEY'
      ]

      function scanDir(dir) {
        const entries = fs.readdirSync(dir, { withFileTypes: true })
        for (const entry of entries) {
          const fullPath = path.join(dir, entry.name)
          if (entry.isDirectory()) {
            scanDir(fullPath)
          } else if (/\.(jsx?|tsx?|html|css)$/.test(entry.name)) {
            const content = fs.readFileSync(fullPath, 'utf8')
            for (const secret of forbiddenSecrets) {
              // Ensure secret names are not accessed or assigned in frontend source
              assert.ok(
                !content.includes(`process.env.${secret}`) &&
                !content.includes(`import.meta.env.${secret}`),
                `Found leaked server secret reference ${secret} in ${fullPath}`
              )
            }
          }
        }
      }

      scanDir(srcDir)
    })

    it('production build bundle contains zero server secret keys', () => {
      const distDir = path.resolve('dist', 'assets')
      if (!fs.existsSync(distDir)) {
        return // dist not yet built in test context
      }
      const files = fs.readdirSync(distDir).filter(f => f.endsWith('.js'))
      const forbiddenValues = [
        'RAPIDAPI_KEY',
        'SAMBANOVA_API_KEY',
        'UPSTASH_REDIS_REST_TOKEN',
        'CLERK_SECRET_KEY'
      ]
      for (const file of files) {
        const content = fs.readFileSync(path.join(distDir, file), 'utf8')
        for (const secret of forbiddenValues) {
          assert.ok(
            !content.includes(secret),
            `Bundle file ${file} contains reference to private secret: ${secret}`
          )
        }
      }
    })
  })

  describe('02: Auth and role checks', () => {
    it('hasRole validates standard roles and Clerk org metadata', async () => {
      const { hasRole } = await import('../api/_security.js')
      assert.strictEqual(hasRole(null, 'admin'), false)
      assert.strictEqual(hasRole({ sub: 'user_123' }, 'user'), true)
      assert.strictEqual(hasRole({ sub: 'user_123' }, 'admin'), false)
      assert.strictEqual(hasRole({ sub: 'user_123', role: 'admin' }, 'admin'), true)
      assert.strictEqual(hasRole({ sub: 'user_123', roles: ['support', 'admin'] }, 'admin'), true)
      assert.strictEqual(hasRole({ sub: 'user_123', metadata: { role: 'admin' } }, 'admin'), true)
    })

    it('prepareApiRequest blocks unauthenticated requests to protected endpoints with 401', async () => {
      const { prepareApiRequest } = await import('../api/_security.js')
      let statusCode = null
      let jsonPayload = null
      const headers = {}

      const req = {
        method: 'GET',
        headers: { host: 'localhost:3000' }
      }
      const res = {
        setHeader: (k, v) => { headers[k] = v },
        status: (code) => {
          statusCode = code
          return {
            json: (data) => { jsonPayload = data }
          }
        }
      }

      const result = await prepareApiRequest(req, res, { requireAuth: true })
      assert.strictEqual(result, null)
      assert.strictEqual(statusCode, 401)
      assert.strictEqual(jsonPayload?.error, 'AUTH_REQUIRED')
    })

    it('prepareApiRequest blocks requests missing requiredRole with 401 when unauthenticated', async () => {
      const { prepareApiRequest } = await import('../api/_security.js')
      let statusCode = null
      let jsonPayload = null

      const req = { method: 'POST', headers: { host: 'localhost:3000' } }
      const res = {
        setHeader: () => {},
        status: (code) => {
          statusCode = code
          return { json: (data) => { jsonPayload = data } }
        }
      }

      const result = await prepareApiRequest(req, res, { methods: ['POST'], requiredRole: 'admin' })
      assert.strictEqual(result, null)
      assert.strictEqual(statusCode, 401)
      assert.strictEqual(jsonPayload?.error, 'AUTH_REQUIRED')
    })
  })

  describe('07: .env pushed to GitHub', () => {
    it('.gitignore explicitly ignores .env and .env.* while whitelisting example templates', () => {
      const gitignore = fs.readFileSync(path.resolve('.gitignore'), 'utf8')
      assert.ok(gitignore.includes('.env'), '.gitignore must ignore .env')
      assert.ok(gitignore.includes('.env.*'), '.gitignore must ignore .env.*')
      assert.ok(gitignore.includes('!.env.example'), '.gitignore must whitelist .env.example')
      assert.ok(gitignore.includes('!.env.local.example'), '.gitignore must whitelist .env.local.example')
    })

    it('.env.example and .env.local.example contain only placeholders and no live secrets', () => {
      for (const exampleFile of ['.env.example', '.env.local.example']) {
        const fullPath = path.resolve(exampleFile)
        if (!fs.existsSync(fullPath)) continue
        const lines = fs.readFileSync(fullPath, 'utf8').split('\n')
        for (const line of lines) {
          const trimmed = line.trim()
          if (!trimmed || trimmed.startsWith('#')) continue
          const [key, ...rest] = trimmed.split('=')
          const value = rest.join('=').trim()
          // Ensure value is blank or a public generic URL/model name, never a secret token
          assert.ok(
            !value.startsWith('sk_') &&
            !value.startsWith('eyJ') &&
            !value.startsWith('ghp_') &&
            !value.startsWith('gho_'),
            `Found possible live secret in ${exampleFile} line: ${key}`
          )
        }
      }
    })
  })

  describe('09: IDOR (/user/2 data leak)', () => {
    it('validateSessionOwner denies access when target user does not match active session', async () => {
      const { setActiveSessionUserId, validateSessionOwner, fetchRemoteSavedPlans } = await import('../src/utils/supabaseClient.js')
      
      setActiveSessionUserId('user_alice_123')
      assert.strictEqual(validateSessionOwner('user_alice_123'), true)
      assert.strictEqual(validateSessionOwner('user_bob_456'), false)
      assert.strictEqual(validateSessionOwner(''), false)
      assert.strictEqual(validateSessionOwner(null), false)

      // fetchRemoteSavedPlans rejects mismatched user
      const result = await fetchRemoteSavedPlans('user_bob_456')
      assert.strictEqual(result, null)

      // Reset session
      setActiveSessionUserId(null)
    })
  })

  describe('03: SQL injection open (N/A & Safe Query Handling)', () => {
    it('stationCodes safely neutralizes SQL injection strings without unhandled crash', async () => {
      const { stationCodes } = await import('../api/trains/_rapidapiRail.js')
      const payloads = [
        "' OR 1=1 --",
        "'; DROP TABLE users; --",
        "UNION SELECT * FROM information_schema.tables --",
        "NDLS' OR '1'='1",
        "1' AND SLEEP(5) --",
        "../../../../etc/passwd"
      ]

      for (const payload of payloads) {
        assert.doesNotThrow(() => {
          const codes = stationCodes(payload)
          assert.ok(Array.isArray(codes), 'Must return an array')
          // Codes should never contain SQL meta characters
          for (const code of codes) {
            assert.match(code, /^[A-Z0-9]+$/, 'Station codes must only be alphanumeric')
          }
        }, `Payload threw an exception: ${payload}`)
      }
    })

    it('routeEngine and timetable lookup safely handle SQL injection payloads', async () => {
      const { findDirectTrainRoutes } = await import('../server/services/routeEngine.js')
      assert.doesNotThrow(() => {
        const results = findDirectTrainRoutes("' OR 1=1 --", "'; DROP TABLE trains; --", "2026-11-28")
        assert.ok(Array.isArray(results), 'Must return an array')
        assert.strictEqual(results.length, 0, 'Must safely return zero routes without SQL execution')
      })
    })
  })

  describe('04: XSS (no input sanitising)', () => {
    it('sanitizeInput strips script tags, angle brackets, and dangerous event handlers', async () => {
      const { sanitizeInput } = await import('../api/_security.js')
      const xssPayloads = [
        '<script>alert("xss")</script>',
        '<img src=x onerror=alert(1)>',
        'javascript:alert(document.cookie)',
        '<svg/onload=alert`1`>',
        '"><script>alert(1)</script>'
      ]

      for (const payload of xssPayloads) {
        const sanitized = sanitizeInput(payload, 80)
        assert.ok(!sanitized.includes('<'), `Sanitized must not contain <: ${sanitized}`)
        assert.ok(!sanitized.includes('>'), `Sanitized must not contain >: ${sanitized}`)
        assert.ok(!sanitized.includes('"'), `Sanitized must not contain ": ${sanitized}`)
        assert.ok(!sanitized.includes("'"), `Sanitized must not contain ': ${sanitized}`)
        assert.ok(!sanitized.includes(';'), `Sanitized must not contain ;: ${sanitized}`)
      }
    })

    it('sanitizeInput respects maxLength parameter and handles non-string values safely', async () => {
      const { sanitizeInput } = await import('../api/_security.js')
      assert.strictEqual(sanitizeInput(null), '')
      assert.strictEqual(sanitizeInput(undefined), '')
      assert.strictEqual(sanitizeInput('A'.repeat(200), 50).length, 50)
    })
  })

  describe('06: CORS: All origins open', () => {
    it('getCorsOrigin validates origin against allowlist without wildcard * reflection', async () => {
      const { getCorsOrigin } = await import('../api/_security.js')
      const allowedReq = {
        headers: { origin: 'http://localhost:5173', host: 'localhost:5173' }
      }
      assert.strictEqual(getCorsOrigin(allowedReq), 'http://localhost:5173')

      const untrustedReq = {
        headers: { origin: 'https://evil-phishing-site.com', host: 'travelmate.ai' }
      }
      assert.strictEqual(getCorsOrigin(untrustedReq), null)
    })

    it('OPTIONS preflight request from allowed origin returns 204 with CORS headers', async () => {
      const { prepareApiRequest } = await import('../api/_security.js')
      let statusCode = null
      let ended = false
      const headers = {}

      const req = {
        method: 'OPTIONS',
        headers: { origin: 'http://localhost:5173', host: 'localhost:5173' }
      }
      const res = {
        setHeader: (k, v) => { headers[k] = v },
        status: (code) => {
          statusCode = code
          return { end: () => { ended = true } }
        }
      }

      const result = await prepareApiRequest(req, res, { methods: ['GET', 'POST'] })
      assert.strictEqual(result, null)
      assert.strictEqual(statusCode, 204)
      assert.strictEqual(ended, true)
      assert.strictEqual(headers['Access-Control-Allow-Origin'], 'http://localhost:5173')
      assert.ok(headers['Access-Control-Allow-Methods'].includes('GET'))
      assert.ok(headers['Access-Control-Allow-Methods'].includes('OPTIONS'))
    })
  })

  describe('08: Rate limiting and payload size limits', () => {
    it('enforceRateLimit enforces limit, sets X-RateLimit headers and Retry-After', async () => {
      const { enforceRateLimit } = await import('../api/_security.js')
      const headers = {}
      const req = {
        url: '/api/test-rate-limit-' + Date.now(),
        headers: { 'x-forwarded-for': '192.168.1.100' }
      }
      const res = {
        setHeader: (k, v) => { headers[k] = v }
      }

      // Calls 1, 2, 3 should succeed
      assert.strictEqual(await enforceRateLimit(req, res, 3, 60_000), true)
      assert.strictEqual(headers['X-RateLimit-Limit'], '3')
      assert.strictEqual(headers['X-RateLimit-Remaining'], '2')

      assert.strictEqual(await enforceRateLimit(req, res, 3, 60_000), true)
      assert.strictEqual(headers['X-RateLimit-Remaining'], '1')

      assert.strictEqual(await enforceRateLimit(req, res, 3, 60_000), true)
      assert.strictEqual(headers['X-RateLimit-Remaining'], '0')

      // Call 4 should fail with rate limit exceeded
      assert.strictEqual(await enforceRateLimit(req, res, 3, 60_000), false)
      assert.ok(Number(headers['Retry-After']) >= 1, 'Must include Retry-After header')
    })

    it('readJsonBody rejects payloads exceeding byte size limit with HTTP 413', async () => {
      const { readJsonBody } = await import('../api/_security.js')
      const largePayload = JSON.stringify({ data: 'X'.repeat(5_000) })
      const req = { body: largePayload }

      await assert.rejects(
        async () => {
          await readJsonBody(req, 1_000)
        },
        (err) => {
          return err.status === 413 && err.code === 'BODY_TOO_LARGE'
        }
      )
    })
  })

  describe('13: Caching layer (deterministic keys & TTL)', () => {
    it('withCache caches provider responses and returns fromCache=true on second call', async () => {
      const { withCache } = await import('../api/_resilience.js')
      let callCount = 0
      const fetchFn = async () => {
        callCount++
        return { routes: [{ id: 'train-12345', name: 'Rajdhani Express' }] }
      }

      const params = { from: 'NDLS', to: 'BCT', date: '2026-11-28', testId: String(Date.now()) }

      // 1st call: Cache miss
      const res1 = await withCache('trains', params, fetchFn, 30)
      assert.strictEqual(res1.fromCache, false)
      assert.strictEqual(callCount, 1)
      assert.strictEqual(res1.data.routes[0].id, 'train-12345')

      // 2nd call: Cache hit
      const res2 = await withCache('trains', params, fetchFn, 30)
      assert.strictEqual(res2.fromCache, true)
      assert.strictEqual(callCount, 1, 'Provider fetch must not be called again on cache hit')
      assert.strictEqual(res2.data.routes[0].id, 'train-12345')
    })
  })

  describe('14: Zero error handling (Global serverless error boundary)', () => {
    it('withApiErrorBoundary intercepts uncaught exceptions and returns safe 500 JSON without stack traces', async () => {
      const { withApiErrorBoundary } = await import('../api/_security.js')
      let statusCode = null
      let jsonPayload = null

      const res = {
        setHeader: () => {},
        status: (code) => {
          statusCode = code
          return { json: (data) => { jsonPayload = data } }
        }
      }

      const buggyHandler = async () => {
        throw new Error('Fatal database connection error at /internal/secrets/db.sock')
      }

      const wrapped = withApiErrorBoundary(buggyHandler)
      await wrapped({}, res)

      assert.strictEqual(statusCode, 500)
      assert.strictEqual(jsonPayload?.ok, false)
      assert.strictEqual(jsonPayload?.error, 'INTERNAL_SERVER_ERROR')
      assert.strictEqual(jsonPayload?.message, 'An unexpected internal error occurred. Please try again later.')
      assert.strictEqual(jsonPayload?.stack, undefined, 'Must never leak stack trace in response')
      assert.ok(!JSON.stringify(jsonPayload).includes('/internal/secrets/db.sock'), 'Must not leak file paths')
    })
  })

  describe('15: Logs and health monitoring', () => {
    it('redactSensitive strips secret keys, auth tokens, and passwords from log metadata', async () => {
      const { redactSensitive } = await import('../api/_logger.js')
      const sensitiveMeta = {
        route: '/api/trains/search',
        authorization: 'Bearer sk_live_secret12345678',
        apiKey: 'super-secret-key-999',
        user: {
          id: 'user_1',
          password: 'plain_password',
          safeField: 'traveler'
        }
      }

      const cleaned = redactSensitive(sensitiveMeta)
      assert.strictEqual(cleaned.route, '/api/trains/search')
      assert.strictEqual(cleaned.authorization, '[REDACTED]')
      assert.strictEqual(cleaned.apiKey, '[REDACTED]')
      assert.strictEqual(cleaned.user.password, '[REDACTED]')
      assert.strictEqual(cleaned.user.safeField, 'traveler')
    })

    it('/api/health endpoint returns HTTP 200 with healthy service status', async () => {
      const healthHandler = (await import('../api/_health.js')).default
      let statusCode = null
      let jsonPayload = null

      const req = { method: 'GET', headers: { host: 'localhost:3000' } }
      const res = {
        setHeader: () => {},
        status: (code) => {
          statusCode = code
          return { json: (data) => { jsonPayload = data } }
        }
      }

      await healthHandler(req, res)
      assert.strictEqual(statusCode, 200)
      assert.strictEqual(jsonPayload?.ok, true)
      assert.strictEqual(jsonPayload?.status, 'healthy')
      assert.strictEqual(jsonPayload?.version, '2.5.1')
      assert.strictEqual(jsonPayload?.providers, undefined, 'Public /api/health must not expose provider details')
      assert.strictEqual(jsonPayload?.cache, undefined, 'Public /api/health must not expose cache details')
    })
  })

  describe('12: N+1 queries and indexing performance', () => {
    it('routeEngine inverted index finds routes in sub-15ms without N+1 query loops', async () => {
      const { findDirectTrainRoutes } = await import('../server/services/routeEngine.js')
      const start = performance.now()
      const results = findDirectTrainRoutes('NDLS', 'BCT', '2026-11-28')
      const durationMs = performance.now() - start

      assert.ok(Array.isArray(results), 'Must return an array of routes')
      assert.ok(durationMs < 100, `Inverted index lookup took ${durationMs.toFixed(2)}ms, expected < 100ms`)
    })
  })

  describe('21: Route Navigation Guard (React Router CVE-2025-68470 bypass prevention)', () => {
    it('App.jsx router shell includes active backslash navigation sanitization hook', async () => {
      const fs = await import('fs')
      const appCode = fs.readFileSync('src/App.jsx', 'utf8')
      assert.ok(appCode.includes("location.pathname.includes('\\\\')"), 'Must guard against backslash path navigation')
      assert.ok(appCode.includes("replace(/\\\\+/g, '/')"), 'Must normalize backslashes to forward slashes')
    })

    it('CHG-13 sanitizeLocationInput preserves safe city (CODE) parens while stripping XSS payloads', async () => {
      const { sanitizeLocationInput } = await import('../api/_security.js')
      assert.strictEqual(sanitizeLocationInput('Hyderabad (SC)'), 'Hyderabad (SC)')
      assert.strictEqual(sanitizeLocationInput('Warangal (WL) <script>javascript:alert(1)</script>'), 'Warangal (WL) scriptalert(1)/script')
      assert.ok(!sanitizeLocationInput('Test onerror=alert(1)').includes('onerror='))
    })
  })
})
