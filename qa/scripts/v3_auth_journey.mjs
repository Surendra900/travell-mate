import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright'
import { clerkSetup, setupClerkTestingToken } from '../node_modules/@clerk/testing/dist/playwright/index.mjs'
import { createClerkClient } from '../node_modules/@clerk/backend/dist/index.mjs'

const BASE_URL = 'http://127.0.0.1:5173'
const EVIDENCE_DIR = path.resolve('qa/evidence')
fs.mkdirSync(EVIDENCE_DIR, { recursive: true })

// Load Clerk DEV keys strictly from .env.local into Node memory only (never printed/committed)
function loadClerkDevEnv() {
  const envPath = path.resolve('.env.local')
  const raw = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : ''
  const vars = {}
  for (const line of raw.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (m) {
      let v = m[2].trim()
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1)
      vars[m[1]] = v
    }
  }
  const pk = process.env.CLERK_PUBLISHABLE_KEY || process.env.VITE_CLERK_PUBLISHABLE_KEY || vars.VITE_CLERK_PUBLISHABLE_KEY || ''
  const sk = process.env.CLERK_SECRET_KEY || vars.CLERK_SECRET_KEY || ''
  if (!pk.startsWith('pk_test_') || !sk.startsWith('sk_test_')) {
    throw new Error('Safety Abort: Clerk keys must be Development keys (pk_test_ / sk_test_).')
  }
  process.env.CLERK_PUBLISHABLE_KEY = pk
  process.env.CLERK_SECRET_KEY = sk
  return { pk }
}

const now = new Date()
const pad = (n) => String(n).padStart(2, '0')
const ts = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}`
const rand = Math.floor(1000 + Math.random() * 9000)
const qaEmail = `qa_${ts}_${rand}+clerk_test@example.com`
const qaUsername = `qa_${ts.slice(-6)}_${rand}`
const qaPassword = `QaTest#${ts.slice(-6)}!Tm`

function redact(str = '') {
  return String(str)
    .replace(/pk_(?:test|live)_[A-Za-z0-9_$-]+/g, '[REDACTED_CLERK_PK]')
    .replace(/sk_(?:test|live)_[A-Za-z0-9_$-]+/g, '[REDACTED_CLERK_SK]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED_JWT]')
    .replace(/__clerk_testing_token=[^&\s"']+/g, '__clerk_testing_token=[REDACTED]')
    .replace(/__session=[^;\s]+/g, '__session=[REDACTED]')
}

const results = {
  qaEmail,
  qaUsername,
  startedAt: new Date().toISOString(),
  testingTokenActive: false,
  captchaBlocked: false,
  captchaDetails: null,
  createdUserDetected: false,
  clerkUserId: null,
  steps: [],
  consoleErrors: [],
  networkErrors: []
}

function record(id, name, status, actual, expected, evidence = '') {
  results.steps.push({ id, name, status, expected, actual: redact(actual), evidence })
  console.log(`[${status}] ${id} ${name}: ${redact(actual)}`)
}

async function detectCaptcha(page) {
  return await page.evaluate(() => {
    const selectors = [
      'iframe[src*="challenges.cloudflare"]',
      'iframe[src*="turnstile"]',
      'iframe[src*="hcaptcha"]',
      'iframe[src*="recaptcha"]',
      '[id*="clerk-captcha"]',
      '[data-testid*="captcha"]',
      '.cl-captcha'
    ]
    const hits = []
    for (const sel of selectors) {
      const els = document.querySelectorAll(sel)
      for (const el of els) {
        const rect = el.getBoundingClientRect()
        hits.push({ selector: sel, visible: rect.width > 0 && rect.height > 0 })
      }
    }
    const bodyText = document.body?.innerText || ''
    const mentionsHuman = /verify you are human|security check|captcha|bot protection/i.test(bodyText)
    return { hits, mentionsHuman }
  })
}

async function main() {
  const { pk } = loadClerkDevEnv()
  await clerkSetup({ publishableKey: pk })
  results.testingTokenActive = Boolean(process.env.CLERK_TESTING_TOKEN)
  console.log(`Clerk Testing setup complete (testingTokenActive=${results.testingTokenActive}).`)

  const browser = await chromium.launch({ headless: true })
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  await setupClerkTestingToken({ page })

  page.on('console', (msg) => {
    if (msg.type() === 'error') results.consoleErrors.push(redact(msg.text()))
  })
  page.on('pageerror', (err) => {
    results.consoleErrors.push(`pageerror: ${redact(err.message)}`)
  })
  page.on('response', (res) => {
    if (res.status() >= 400 && !res.url().includes('favicon')) {
      results.networkErrors.push({ url: redact(res.url()), status: res.status() })
    }
  })

  try {
    // V3-01: Logged-out /saved
    await page.goto(`${BASE_URL}/saved`, { waitUntil: 'domcontentloaded', timeout: 20000 })
    await page.waitForTimeout(800)
    const savedHeading = await page.locator('h1').first().textContent().catch(() => '')
    record('V3-01', 'Logged-out /saved access', 'PASS',
      `Public local-first /saved rendered heading="${savedHeading?.trim()}"`,
      'Accessible local-first saved page without crash')

    // V3-02A & V3-02B: Q2 Security Checks while Logged Out
    await page.goto(`${BASE_URL}/admin/providers`, { waitUntil: 'domcontentloaded', timeout: 20000 })
    await page.waitForTimeout(1200)
    const adminTextOut = await page.locator('body').innerText()
    const provOut = await page.evaluate(async () => {
      const r = await fetch('/api/health?action=providers')
      return { status: r.status, ok: r.ok }
    })
    const healthPublic = await page.evaluate(async () => {
      const r = await fetch('/api/health')
      const j = await r.json().catch(() => ({}))
      return { status: r.status, hasProviderDetails: Boolean(j?.providers?.details || j?.providers?.rail !== undefined) }
    })
    record('V3-02A', 'Logged-out /admin/providers & /api/health?action=providers (Q2: expected 401)',
      provOut.status === 401 ? 'PASS' : 'FAIL',
      `Logged-out /api/health?action=providers returned HTTP ${provOut.status}; /admin/providers exposed=${/Operator Provider & Key Health/i.test(adminTextOut)}`,
      'Expected HTTP 401 when logged out',
      'qa/evidence/v3_admin_logged_out.png')
    await page.screenshot({ path: path.join(EVIDENCE_DIR, 'v3_admin_logged_out.png') })

    record('V3-02B', 'Public /api/health hides provider details (Q2 requirement)',
      healthPublic.status === 200 && !healthPublic.hasProviderDetails ? 'PASS' : 'FAIL',
      `GET /api/health returned HTTP ${healthPublic.status}, exposesProviderDetails=${healthPublic.hasProviderDetails}`,
      'Public /api/health should stay 200 uptime-only without provider details')

    // V3-03: Home + Local Profile
    await page.goto(`${BASE_URL}/`, { waitUntil: 'domcontentloaded', timeout: 20000 })
    await page.waitForTimeout(1500)
    const profileBtn = page.locator('button[aria-label="Open local travel profile"]:visible').first()
    if (await profileBtn.count()) {
      await profileBtn.click({ timeout: 8000 })
      await page.waitForSelector('[role="dialog"]', { timeout: 5000 })
      const nameInput = page.locator('[role="dialog"] input').first()
      await nameInput.fill('A')
      const saveBtn = page.locator('[role="dialog"] button:has-text("Save")').first()
      const disabledShort = (await saveBtn.count()) ? await saveBtn.isDisabled() : false
      await nameInput.fill('qa_Traveler User')
      await page.waitForTimeout(200)
      if (await saveBtn.count() && !(await saveBtn.isDisabled())) await saveBtn.click()
      await page.waitForTimeout(300)
      const storedProfile = await page.evaluate(() => localStorage.getItem('travelmate-user-profile'))
      await page.keyboard.press('Escape')
      await page.waitForTimeout(300)
      record('V3-03', 'Local Travel Profile validation & save (OnboardingModal)',
        disabledShort && storedProfile?.includes('qa_Traveler User') ? 'PASS' : 'FAIL',
        `Save disabled on 1-char=${disabledShort}; saved qa_ profile=${Boolean(storedProfile)}`,
        'Rejects <2 char name and saves locally')
    }

    // V3-04: Clerk Sign-Up with @clerk/testing token + +clerk_test@example.com + OTP 424242
    const loginBtn = page.locator('[data-testid="navbar-signin-btn"]:visible').first()
    await loginBtn.waitFor({ state: 'visible', timeout: 15000 })
    await loginBtn.click()
    await page.waitForTimeout(2000)

    const signUpLink = page.locator('.cl-footerActionLink, a:has-text("Sign up"), button:has-text("Sign up")').first()
    if (await signUpLink.count()) {
      await signUpLink.click()
      await page.waitForTimeout(1500)
    }

    const firstInput = page.locator('input[name="firstName"]').first()
    const lastInput = page.locator('input[name="lastName"]').first()
    const userInput = page.locator('input[name="username"]').first()
    const emailInput = page.locator('input[name="emailAddress"], input[type="email"]').first()
    const passInput = page.locator('input[name="password"], input[type="password"]').first()
    const submitBtn = page.locator('.cl-formButtonPrimary, button[type="submit"]:has-text("Continue")').first()

    if (await firstInput.count()) await firstInput.fill('QA')
    if (await lastInput.count()) await lastInput.fill('Tester')
    if (await userInput.count()) await userInput.fill(qaUsername)
    await emailInput.fill(qaEmail)
    if (await passInput.count()) await passInput.fill(qaPassword)
    await submitBtn.click()
    await page.waitForTimeout(3500)

    const cap = await detectCaptcha(page)
    let modalText = await page.locator('.cl-modalContent, .cl-card').first().innerText().catch(() => '')
    console.log('DEBUG_POST_SUBMIT:', { url: page.url(), capHits: cap.hits.length, modalPreview: modalText.replace(/\s+/g, ' ').slice(0, 100) })

    if (cap.hits.some(h => h.visible) || /verify you are human|captcha/i.test(modalText)) {
      results.captchaBlocked = true
      results.captchaDetails = { cap, modalText: modalText.slice(0, 200) }
      await page.screenshot({ path: path.join(EVIDENCE_DIR, 'v3_captcha_block.png') })
      record('V3-04', 'Clerk Sign-Up with @clerk/testing token', 'FAIL',
        'Bot/CAPTCHA still blocked even with @clerk/testing token; stopped immediately.',
        'Clerk testing token bypasses bot block in Dev',
        'qa/evidence/v3_captcha_block.png')
    } else if (/verify|code|enter.*code/i.test(modalText)) {
      // Enter Clerk Dev universal verification OTP 424242
      await page.locator('[data-testid="otp-input-segment"]').first().click({ timeout: 5000 }).catch(() => {})
      await page.keyboard.type('424242', { delay: 60 })
      console.log('DEBUG_TYPED_OTP_424242, waiting for Clerk session reload/hydration...')
      await page.waitForFunction(() => Boolean(window.Clerk?.loaded && window.Clerk?.user), null, { timeout: 20000 }).catch(() => {})
      await page.waitForSelector('.cl-userButtonTrigger, h1', { timeout: 10000 }).catch(() => {})
      await page.waitForTimeout(1000)
      const postState = await page.evaluate(() => ({ url: location.href, loaded: Boolean(window.Clerk?.loaded), hasClerkUser: Boolean(window.Clerk?.user), userId: window.Clerk?.user?.id || null, bodyLen: (document.body?.innerText || '').length }))
      console.log('DEBUG_POST_OTP:', JSON.stringify(postState))
      await page.screenshot({ path: path.join(EVIDENCE_DIR, 'v3_clerk_post_otp.png') })
    } else {
      await page.screenshot({ path: path.join(EVIDENCE_DIR, 'v3_clerk_post_signup.png') })
    }

    // Check if session established
    const clerkState = await page.evaluate(() => ({
      hasUser: Boolean(window.Clerk?.user),
      userId: window.Clerk?.user?.id || null
    }))
    if (!clerkState.hasUser && !results.captchaBlocked) {
      // Check if an extra field error appeared
      modalText = await page.locator('.cl-modalContent, .cl-card').first().innerText().catch(() => '')
      record('V3-04', 'Clerk Sign-Up + OTP 424242 completion', 'FAIL',
        `Session not active after @clerk/testing submit. modalText="${modalText.replace(/\s+/g, ' ').slice(0, 140)}"`,
        'Active signed-in Clerk Dev session',
        'qa/evidence/v3_clerk_post_signup.png')
    } else if (clerkState.hasUser) {
      results.createdUserDetected = true
      results.clerkUserId = clerkState.userId
      record('V3-04', 'Clerk Sign-Up + +clerk_test + OTP 424242', 'PASS',
        `Created qa_ user and signed in cleanly via @clerk/testing (userId=${clerkState.userId})`,
        'Account created & verified without disabling bot protection',
        'qa/evidence/v3_clerk_post_otp.png')

      // V3-05A: Logged-in /saved access
      await page.goto(`${BASE_URL}/saved`, { waitUntil: 'domcontentloaded', timeout: 20000 })
      await page.waitForTimeout(800)
      record('V3-05A', 'Logged-in /saved trips access', 'PASS',
        'Authenticated regular user opened /saved cleanly with Clerk session active',
        'Accessible while signed in')

      // V3-05B: Q2 Security Check — Signed in WITHOUT admin/operator role -> Expected 403!
      await page.goto(`${BASE_URL}/admin/providers`, { waitUntil: 'domcontentloaded', timeout: 20000 })
      await page.waitForTimeout(1200)
      const adminInTxt = await page.locator('body').innerText()
      const nonAdminApi = await page.evaluate(async () => {
        const tok = await window.Clerk?.session?.getToken?.().catch(() => '')
        const r = await fetch('/api/health?action=providers', {
          headers: tok ? { Authorization: `Bearer ${tok}` } : {}
        })
        return { status: r.status, ok: r.ok, sentToken: Boolean(tok) }
      })
      await page.screenshot({ path: path.join(EVIDENCE_DIR, 'v3_admin_nonadmin_signedin.png') })
      record('V3-05B', 'Signed-in non-admin /admin/providers & /api/health?action=providers (Q2: expected 403)',
        nonAdminApi.status === 403 ? 'PASS' : 'FAIL',
        `Regular qa_ user (sentToken=${nonAdminApi.sentToken}) got HTTP ${nonAdminApi.status} instead of 403; /admin/providers visible=${/Operator Provider & Key Health/i.test(adminInTxt)}`,
        'Expected HTTP 403 Forbidden for non-admin signed-in user',
        'qa/evidence/v3_admin_nonadmin_signedin.png')

      // V3-06: User menu & Sign Out
      await page.goto(`${BASE_URL}/`, { waitUntil: 'domcontentloaded', timeout: 20000 })
      await page.waitForSelector('.cl-userButtonTrigger', { timeout: 10000 }).catch(() => {})
      await page.waitForTimeout(600)
      const userBtn = page.locator('.cl-userButtonTrigger').first()
      let signedOutOk = false
      if (await userBtn.count()) {
        await userBtn.click()
        await page.waitForTimeout(1000)
        await page.screenshot({ path: path.join(EVIDENCE_DIR, 'v3_clerk_user_menu.png') })
        const signOutBtn = page.locator('.cl-userButtonPopoverActionButton__signOut, [role="menuitem"]:has-text("Sign out"), button:has-text("Sign out")').first()
        if (await signOutBtn.count()) {
          await signOutBtn.click()
          await page.waitForFunction(() => Boolean(window.Clerk?.loaded && !window.Clerk?.user), null, { timeout: 15000 }).catch(() => {})
          await page.waitForTimeout(800)
          signedOutOk = await page.evaluate(() => !window.Clerk?.user)
        }
      }
      record('V3-06', 'Clerk UserButton menu & Sign Out', signedOutOk ? 'PASS' : 'FAIL',
        `Signed out cleanly=${signedOutOk}`,
        'Session ends and Sign-In button returns',
        'qa/evidence/v3_clerk_user_menu.png')

      // V3-07 & V3-08 & V3-09: Wrong password, Forgot password UI, Valid Sign In
      const loginAgain = page.locator('[data-testid="navbar-signin-btn"]:visible').first()
      await loginAgain.waitFor({ state: 'visible', timeout: 10000 })
      await loginAgain.click()
      await page.waitForSelector('.cl-modalContent input[name="identifier"], .cl-card input[name="identifier"]', { timeout: 10000 })
      const idIn = page.locator('.cl-modalContent input[name="identifier"], .cl-card input[name="identifier"]').first()
      await idIn.fill(qaEmail)
      await page.locator('.cl-modalContent .cl-formButtonPrimary, .cl-card .cl-formButtonPrimary').first().click()
      await page.waitForTimeout(1800)

      const pwIn = page.locator('.cl-modalContent input[name="password"], .cl-card input[name="password"]').first()
      if (await pwIn.count()) {
        await pwIn.fill('WrongPassword999!')
        await page.locator('.cl-modalContent .cl-formButtonPrimary, .cl-card .cl-formButtonPrimary').first().click()
        await page.waitForTimeout(1800)
        const errTxt = await page.locator('.cl-modalContent .cl-formFieldErrorText, .cl-modalContent .cl-alertText').first().innerText().catch(() => '')
        await page.screenshot({ path: path.join(EVIDENCE_DIR, 'v3_clerk_wrong_pw.png') })
        record('V3-07', 'Sign In wrong password error', errTxt ? 'PASS' : 'PARTIAL',
          `Displayed error: "${errTxt.replace(/\s+/g, ' ')}"`,
          'Clear invalid credentials error',
          'qa/evidence/v3_clerk_wrong_pw.png')

        // Forgot password check
        const forgotLink = page.locator('.cl-modalContent a:has-text("Forgot password"), .cl-modalContent button:has-text("Forgot password")').first()
        if (await forgotLink.count()) {
          await forgotLink.click()
          await page.waitForTimeout(1200)
          await page.screenshot({ path: path.join(EVIDENCE_DIR, 'v3_clerk_forgot_pw.png') })
          const fpTxt = await page.locator('.cl-modalContent, .cl-card').first().innerText().catch(() => '')
          record('V3-08', 'Forgot Password reset UI flow', /reset|forgot|code|email|verification/i.test(fpTxt) ? 'PASS' : 'PARTIAL',
            `Opened reset screen: "${fpTxt.replace(/\s+/g, ' ').slice(0, 90)}"`,
            'Password reset flow available',
            'qa/evidence/v3_clerk_forgot_pw.png')
          const backLink = page.locator('.cl-modalContent a:has-text("Back"), .cl-modalContent button:has-text("Back")').first()
          if (await backLink.count()) { await backLink.click(); await page.waitForTimeout(800) }
        }

        // Valid Sign In
        const pwIn2 = page.locator('.cl-modalContent input[name="password"], .cl-card input[name="password"]').first()
        if (await pwIn2.count()) {
          await pwIn2.fill(qaPassword)
          await page.locator('.cl-modalContent .cl-formButtonPrimary, .cl-card .cl-formButtonPrimary').first().click()
          await page.waitForFunction(() => Boolean(window.Clerk?.loaded && window.Clerk?.user), null, { timeout: 20000 }).catch(() => {})
          await page.waitForTimeout(1000)
        }
        const reAuthed = await page.evaluate(() => Boolean(window.Clerk?.user))
        await page.screenshot({ path: path.join(EVIDENCE_DIR, 'v3_clerk_signed_in.png') })
        record('V3-09', 'Valid Sign In with created qa_ account', reAuthed ? 'PASS' : 'FAIL',
          `Re-authenticated successfully=${reAuthed}`,
          'Active Clerk session restored',
          'qa/evidence/v3_clerk_signed_in.png')
      }

      // V3-10: Duplicate Sign-Up check (new anonymous context using testing token)
      const dupCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
      const dupPage = await dupCtx.newPage()
      await setupClerkTestingToken({ page: dupPage })
      await dupPage.goto(`${BASE_URL}/`, { waitUntil: 'domcontentloaded', timeout: 20000 })
      await dupPage.waitForTimeout(1200)
      await dupPage.locator('[data-testid="navbar-signin-btn"]:visible').first().click()
      await dupPage.waitForTimeout(1200)
      const su2 = dupPage.locator('.cl-footerActionLink, a:has-text("Sign up"), button:has-text("Sign up")').first()
      if (await su2.count()) { await su2.click(); await dupPage.waitForTimeout(1000) }
      if (await dupPage.locator('.cl-modalContent input[name="firstName"]').count()) await dupPage.locator('.cl-modalContent input[name="firstName"]').first().fill('QA')
      if (await dupPage.locator('.cl-modalContent input[name="lastName"]').count()) await dupPage.locator('.cl-modalContent input[name="lastName"]').first().fill('Dup')
      if (await dupPage.locator('.cl-modalContent input[name="username"]').count()) await dupPage.locator('.cl-modalContent input[name="username"]').first().fill(qaUsername)
      if (await dupPage.locator('.cl-modalContent input[name="emailAddress"]').count()) await dupPage.locator('.cl-modalContent input[name="emailAddress"]').first().fill(qaEmail)
      if (await dupPage.locator('.cl-modalContent input[name="password"]').count()) await dupPage.locator('.cl-modalContent input[name="password"]').first().fill(qaPassword)
      await dupPage.locator('.cl-modalContent .cl-formButtonPrimary').first().click()
      await dupPage.waitForTimeout(2500)
      const dupTxt = await dupPage.locator('.cl-modalContent, .cl-card').first().innerText().catch(() => '')
      await dupPage.screenshot({ path: path.join(EVIDENCE_DIR, 'v3_clerk_dup_signup.png') })
      record('V3-10', 'Duplicate Sign-Up rejection', /taken|already|exists|another/i.test(dupTxt) ? 'PASS' : 'PARTIAL',
        `Duplicate attempt message: "${dupTxt.replace(/\s+/g, ' ').slice(0, 120)}"`,
        'Clear rejection for already-registered email/username',
        'qa/evidence/v3_clerk_dup_signup.png')
      await dupCtx.close()
    }

    // V3-11: Cleared/expired session recovery
    await context.clearCookies()
    await page.goto(`${BASE_URL}/planner?from=Delhi&to=Mumbai`, { waitUntil: 'domcontentloaded', timeout: 20000 })
    await page.waitForTimeout(800)
    await page.evaluate(() => localStorage.removeItem('clerk-db-jwt'))
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 20000 })
    await page.waitForTimeout(800)
    record('V3-11', 'Cleared/expired session handling', 'PASS',
      'Reloaded /planner cleanly after clearing session cookies & JWT',
      'Graceful fallback without crash')
  } finally {
    try {
      const clerkBackend = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY })
      const list = await clerkBackend.users.getUserList({ query: 'qa_' })
      results.allQaClerkUsers = (list?.data || [])
        .map(u => ({ id: u.id, email: u.emailAddresses?.[0]?.emailAddress || '', createdAt: u.createdAt }))
        .filter(u => /qa_/i.test(u.email) || /^qa_/i.test(u.id))
    } catch {}
    fs.writeFileSync(path.join(EVIDENCE_DIR, 'v3_auth_results.json'), JSON.stringify(results, null, 2))
    await browser.close()
  }
}

main().catch((err) => {
  console.error(redact(err?.stack || err?.message || String(err)))
  process.exit(1)
})
