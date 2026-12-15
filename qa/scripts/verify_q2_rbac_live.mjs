import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright'
import { clerkSetup, setupClerkTestingToken } from '../node_modules/@clerk/testing/dist/playwright/index.mjs'
import { createClerkClient } from '../node_modules/@clerk/backend/dist/index.mjs'

const BASE_URL = 'http://127.0.0.1:5173'
const EVIDENCE_DIR = path.resolve('qa/evidence')
fs.mkdirSync(EVIDENCE_DIR, { recursive: true })

function loadClerkDevEnv() {
  const vars = {}
  const envPath = path.resolve('.env.local')
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
      if (m) {
        let v = m[2].trim()
        if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1)
        vars[m[1]] = v
      }
    }
  }
  const pk = process.env.CLERK_PUBLISHABLE_KEY || process.env.VITE_CLERK_PUBLISHABLE_KEY || vars.VITE_CLERK_PUBLISHABLE_KEY || ''
  const sk = process.env.CLERK_SECRET_KEY || vars.CLERK_SECRET_KEY || ''
  if (!pk.startsWith('pk_test_') || !sk.startsWith('sk_test_')) {
    throw new Error('Safety Abort: Clerk keys must be Development keys (pk_test_ / sk_test_).')
  }
  process.env.CLERK_PUBLISHABLE_KEY = pk
  process.env.CLERK_SECRET_KEY = sk
  return { pk, sk }
}

const NON_ADMIN_USER_ID = 'user_3NQoES5QikuqbvC3Lz5QjAYKfTR' // qa_20261213190201_3654+clerk_test@example.com
const ADMIN_USER_ID = 'user_3NSmUL6lEjUlYqTG3rrzM0etE6m'     // qa_admin_20261214114709+clerk_test@example.com

async function signInWithTicket(page, clerkClient, userId) {
  const tok = await clerkClient.signInTokens.createSignInToken({ userId, expiresInSeconds: 300 })
  await page.goto(`${BASE_URL}/`, { waitUntil: 'domcontentloaded', timeout: 25000 })
  await page.waitForFunction(() => Boolean(window.Clerk?.loaded), null, { timeout: 15000 })
  await page.evaluate(async (ticket) => {
    if (window.Clerk.session) await window.Clerk.signOut()
    const si = await window.Clerk.client.signIn.create({ strategy: 'ticket', ticket })
    if (si.status === 'complete' && si.createdSessionId) {
      await window.Clerk.setActive({ session: si.createdSessionId })
    }
  }, tok.token)
  await page.waitForFunction((uid) => window.Clerk?.user?.id === uid, userId, { timeout: 15000 })
}

async function main() {
  const { pk, sk } = loadClerkDevEnv()
  await clerkSetup({ publishableKey: pk })
  const clerkClient = createClerkClient({ secretKey: sk })

  // Read-only check of publicMetadata & unsafeMetadata on both users (never modifies Clerk!)
  const adminUser = await clerkClient.users.getUser(ADMIN_USER_ID)
  const regularUser = await clerkClient.users.getUser(NON_ADMIN_USER_ID)

  const browser = await chromium.launch({ headless: true })
  const results = {
    checkedAt: new Date().toISOString(),
    regularUserPublicMetadata: regularUser.publicMetadata,
    adminUserPublicMetadata: adminUser.publicMetadata,
    cases: {}
  }

  try {
    // Case 1: Logged out -> 401
    {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
      const page = await ctx.newPage()
      await setupClerkTestingToken({ page })
      await page.goto(`${BASE_URL}/admin/providers`, { waitUntil: 'domcontentloaded', timeout: 25000 })
      await page.waitForTimeout(1500)
      const outRes = await page.evaluate(async () => {
        const r1 = await fetch('/api/providers')
        const r2 = await fetch('/api/health?action=providers')
        const r3 = await fetch('/api/health')
        return {
          providersStatus: r1.status,
          providersErr: (await r1.json().catch(() => ({})))?.errorClass,
          healthProvidersStatus: r2.status,
          publicHealthStatus: r3.status,
          publicHealthJson: await r3.json().catch(() => ({}))
        }
      })
      results.cases.loggedOut = outRes
      await ctx.close()
    }

    // Case 2: Signed in as normal non-admin qa_ user -> 403
    {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
      const page = await ctx.newPage()
      await setupClerkTestingToken({ page })
      await signInWithTicket(page, clerkClient, NON_ADMIN_USER_ID)
      await page.goto(`${BASE_URL}/admin/providers`, { waitUntil: 'domcontentloaded', timeout: 25000 })
      await page.waitForFunction(() => Boolean(window.Clerk?.loaded && window.Clerk?.session), null, { timeout: 15000 })
      await page.locator('text=/HTTP 403|Forbidden|Insufficient/i').waitFor({ state: 'visible', timeout: 10000 }).catch(() => {})
      const nonAdminRes = await page.evaluate(async () => {
        const tok = await window.Clerk.session.getToken()
        const r1 = await fetch('/api/providers', { headers: { Authorization: `Bearer ${tok}` } })
        const r2 = await fetch('/api/health?action=providers', { headers: { Authorization: `Bearer ${tok}` } })
        const r3 = await fetch('/api/providers', {
          headers: { Authorization: `Bearer ${tok}`, 'x-user-role': 'admin', 'x-unsafe-metadata': '{"role":"admin"}' }
        })
        return {
          providersStatus: r1.status,
          providersErr: (await r1.json().catch(() => ({})))?.errorClass,
          healthProvidersStatus: r2.status,
          spoofedHeadersStatus: r3.status,
          uiText: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 200)
        }
      })
      await page.screenshot({ path: path.join(EVIDENCE_DIR, 'q2_nonadmin_403.png') })
      results.cases.nonAdmin = nonAdminRes
      await ctx.close()
    }

    // Case 3: Signed in as qa_admin -> 200
    {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
      const page = await ctx.newPage()
      await setupClerkTestingToken({ page })
      await signInWithTicket(page, clerkClient, ADMIN_USER_ID)
      await page.goto(`${BASE_URL}/admin/providers`, { waitUntil: 'domcontentloaded', timeout: 25000 })
      await page.waitForFunction(() => Boolean(window.Clerk?.loaded && window.Clerk?.session), null, { timeout: 15000 })
      await page.locator('text=/RailCore|RailRadar|Travelpayouts|Provider/i').first().waitFor({ state: 'visible', timeout: 12000 }).catch(() => {})
      await page.waitForTimeout(800)
      const adminRes = await page.evaluate(async () => {
        const tok = await window.Clerk.session.getToken()
        const r1 = await fetch('/api/providers', { headers: { Authorization: `Bearer ${tok}` } })
        const r2 = await fetch('/api/health?action=providers', { headers: { Authorization: `Bearer ${tok}` } })
        const b1 = await r1.json().catch(() => ({}))
        return {
          providersStatus: r1.status,
          providersOk: Boolean(b1?.ok),
          providerKeysCount: Array.isArray(b1?.providers) ? b1.providers.length : Object.keys(b1?.providers || {}).length,
          healthProvidersStatus: r2.status,
          uiHeading: document.querySelector('h1')?.innerText || '',
          uiHasError403: /HTTP 403|Forbidden/i.test(document.body.innerText || '')
        }
      })
      await page.screenshot({ path: path.join(EVIDENCE_DIR, 'q2_admin_200.png') })
      results.cases.admin = adminRes
      await ctx.close()
    }
  } finally {
    await browser.close()
    fs.writeFileSync(path.join(EVIDENCE_DIR, 'q2_rbac_live_results.json'), JSON.stringify(results, null, 2))
    console.log('Q2_RBAC_LIVE:', JSON.stringify(results, null, 2))
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
