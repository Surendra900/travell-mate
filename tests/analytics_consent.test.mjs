import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { hasAnalyticsConsent, trackEvent, revokeAnalytics } from '../src/utils/analytics.js'

describe('11: Google Analytics Consent Gate & Legal Content Suite', () => {
  it('1. index.html contains Search Console verification meta tag', () => {
    const html = fs.readFileSync(path.resolve('index.html'), 'utf8')
    assert.ok(html.includes('name="google-site-verification"'), 'index.html must contain google-site-verification meta tag')
  })

  it('2. hasAnalyticsConsent strictly requires explicit user consent', () => {
    // Without localStorage consent
    assert.equal(hasAnalyticsConsent(), false)
  })

  it('3. trackEvent returns false when consent is not granted (DPDP compliance)', () => {
    revokeAnalytics()
    const tracked = trackEvent('route_search', { from: 'NDLS', to: 'PNBE' })
    assert.equal(tracked, false, 'Event must not be tracked without consent')
  })

  it('4. Zero draft review banners or unresolved [PLACEHOLDER] tokens in legal pages', () => {
    const legalFiles = [
      'src/pages/PrivacyPolicy.jsx',
      'src/pages/TermsOfService.jsx',
      'src/pages/LegalDisclaimer.jsx',
      'src/pages/CookiePolicy.jsx'
    ]

    for (const f of legalFiles) {
      const content = fs.readFileSync(path.resolve(f), 'utf8')
      assert.ok(!content.includes('PLACEHOLDER'), `${f} must not contain unresolved [PLACEHOLDER] tokens`)
      assert.ok(!content.includes('PRE-LAUNCH REVIEW'), `${f} must not contain draft review banner`)
      assert.ok(!content.includes('DRAFT POLICY'), `${f} must not contain draft notice`)
      assert.ok(!content.includes('DRAFT TERMS'), `${f} must not contain draft notice`)
    }
  })
})
