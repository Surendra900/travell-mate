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
})
