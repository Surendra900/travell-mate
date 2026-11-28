/**
 * Consent-Gated Google Analytics (GA4) Module
 * Compliant with India's DPDP Act 2023 - Zero tracking execution without explicit consent.
 */

const GA_ID = (typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env.VITE_GA_MEASUREMENT_ID : (typeof process !== 'undefined' ? process.env?.VITE_GA_MEASUREMENT_ID : '')) || ''

export function hasAnalyticsConsent() {
  try {
    const consent = localStorage.getItem('travelmate_cookie_consent')
    return consent === 'granted' || consent === 'accepted'
  } catch {
    return false
  }
}

export function initAnalytics() {
  if (typeof window === 'undefined') return false
  if (!GA_ID || !hasAnalyticsConsent()) return false

  if (window.__travelmateGaLoaded) return true
  window.__travelmateGaLoaded = true

  const script = document.createElement('script')
  script.async = true
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA_ID)}`
  document.head.appendChild(script)

  window.dataLayer = window.dataLayer || []
  function gtag() {
    window.dataLayer.push(arguments)
  }
  window.gtag = gtag

  gtag('js', new Date())
  gtag('config', GA_ID, {
    anonymize_ip: true,
    restricted_data_processing: true
  })

  return true
}

export function trackEvent(eventName, params = {}) {
  if (typeof window !== 'undefined' && typeof window.gtag === 'function' && hasAnalyticsConsent()) {
    window.gtag('event', eventName, params)
    return true
  }
  return false
}

export function revokeAnalytics() {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem('travelmate_cookie_consent', 'denied')
  } catch {}
  window.__travelmateGaLoaded = false
  delete window.gtag
}
