import test from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync, createSign } from 'node:crypto'
import providersDefault, { handleProvidersDiagnostics } from '../api/_providers.js'
import healthDefault from '../api/_health.js'
import { hasRole } from '../api/_security.js'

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

function b64u(obj) {
  return Buffer.from(JSON.stringify(obj)).toString('base64url')
}

function signTestJwt({ privateKey, kid, payload }) {
  const header = { alg: 'RS256', typ: 'JWT', kid }
  const signingInput = `${b64u(header)}.${b64u(payload)}`
  const signer = createSign('RSA-SHA256')
  signer.update(signingInput)
  const sig = signer.sign(privateKey).toString('base64url')
  return `${signingInput}.${sig}`
}

test('BUG-003: /api/_providers exports default handler (no Vite 500) & enforces 401/403/200', async () => {
  assert.equal(typeof providersDefault, 'function')

  // 1. Logged out -> 401 (both localhost and prod)
  {
    const { res, out } = mockRes()
    await providersDefault({ method: 'GET', url: '/api/providers', headers: { host: 'localhost:5173' } }, res)
    assert.equal(out.statusCode, 401)
    assert.equal(out.body.ok, false)
    assert.equal(out.body.error, 'AUTH_REQUIRED')
  }

  // Generate ephemeral RSA keypair & JWK for Clerk JWT verification test
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const pubJwk = { ...publicKey.export({ format: 'jwk' }), kid: 'qa_test_kid_1', use: 'sig', alg: 'RS256' }
  const origIssuer = process.env.CLERK_ISSUER_URL
  const origSecret = process.env.CLERK_SECRET_KEY
  const origFetch = globalThis.fetch

  process.env.CLERK_ISSUER_URL = 'https://qa-test-clerk.example.com'
  process.env.CLERK_SECRET_KEY = 'sk_test_dummy_key_for_mock_only'
  const now = Math.floor(Date.now() / 1000)

  try {
    let backendLookupRole = null
    globalThis.fetch = async (url) => {
      const u = String(url)
      if (u.endsWith('/.well-known/jwks.json')) {
        return new Response(JSON.stringify({ keys: [pubJwk] }), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      if (u.startsWith('https://api.clerk.com/v1/users/')) {
        return new Response(JSON.stringify({ id: 'user_qa_test', public_metadata: backendLookupRole ? { role: backendLookupRole } : {} }), {
          status: 200,
          headers: { 'content-type': 'application/json' }
        })
      }
      return new Response('{}', { status: 404 })
    }

    // 2. Signed-in non-admin (with unsafe_metadata spoof attempt!) -> 403
    const nonAdminJwt = signTestJwt({
      privateKey,
      kid: 'qa_test_kid_1',
      payload: {
        iss: 'https://qa-test-clerk.example.com',
        sub: 'user_nonadmin_1',
        exp: now + 3600,
        unsafe_metadata: { role: 'admin' }
      }
    })
    {
      const { res, out } = mockRes()
      await handleProvidersDiagnostics({
        method: 'GET',
        url: '/api/providers',
        headers: { host: 'localhost:5173', authorization: `Bearer ${nonAdminJwt}`, 'x-role': 'admin' }
      }, res)
      assert.equal(out.statusCode, 403)
      assert.equal(out.body.error, 'INSUFFICIENT_ROLE')
    }

    // 3. Admin via Clerk session token `metadata.role === 'admin'` -> 200
    const adminClaimJwt = signTestJwt({
      privateKey,
      kid: 'qa_test_kid_1',
      payload: {
        iss: 'https://qa-test-clerk.example.com',
        sub: 'user_admin_1',
        exp: now + 3600,
        metadata: { role: 'admin' }
      }
    })
    {
      const { res, out } = mockRes()
      await providersDefault({
        method: 'GET',
        url: '/api/providers',
        headers: { host: 'localhost:5173', authorization: `Bearer ${adminClaimJwt}` }
      }, res)
      assert.equal(out.statusCode, 200)
      assert.equal(out.body.ok, true)
      assert.ok(Array.isArray(out.body.keys))
    }

    // 4. Default JWT (without custom metadata claim) + Clerk Backend API public_metadata.role === 'admin' -> 200
    backendLookupRole = 'admin'
    const defaultAdminJwt = signTestJwt({
      privateKey,
      kid: 'qa_test_kid_1',
      payload: {
        iss: 'https://qa-test-clerk.example.com',
        sub: 'user_admin_backend_lookup',
        exp: now + 3600
      }
    })
    {
      const { res, out } = mockRes()
      await healthDefault({
        method: 'GET',
        url: '/api/health?action=providers',
        query: { action: 'providers' },
        headers: { host: 'localhost:5173', authorization: `Bearer ${defaultAdminJwt}` }
      }, res)
      assert.equal(out.statusCode, 200)
      assert.equal(out.body.ok, true)
    }
  } finally {
    globalThis.fetch = origFetch
    if (origIssuer === undefined) delete process.env.CLERK_ISSUER_URL
    else process.env.CLERK_ISSUER_URL = origIssuer
    if (origSecret === undefined) delete process.env.CLERK_SECRET_KEY
    else process.env.CLERK_SECRET_KEY = origSecret
  }
})

test('BUG-003: hasRole ignores unsafe_metadata spoofing', () => {
  assert.equal(hasRole({ sub: 'u1', unsafe_metadata: { role: 'admin' } }, 'admin'), false)
  assert.equal(hasRole({ sub: 'u1', unsafeMetadata: { role: 'admin' } }, 'admin'), false)
  assert.equal(hasRole({ sub: 'u1', public_metadata: { role: 'admin' } }, 'admin'), true)
})
