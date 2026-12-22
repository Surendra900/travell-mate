import React, { useEffect, useState } from 'react'
import { ClerkProvider, SignInButton, useAuth, useUser } from '@clerk/clerk-react'
import { stitchClerkAppearance } from '../components/AccountMenu'

const clerkPublishableKey = String(
  import.meta.env.VITE_CLERK_PUBLISHABLE_KEY ||
  'pk_test_d2VsY29tZS1za3lsYXJrLTE0LmNsZXJrLmFjY291bnRzLmRldiQ'
).trim()

export default function AdminProviders() {
  return (
    <ClerkProvider publishableKey={clerkPublishableKey} appearance={stitchClerkAppearance}>
      <AdminProvidersInner />
    </ClerkProvider>
  )
}

function AdminProvidersInner() {
  const { isLoaded, isSignedIn, getToken } = useAuth()
  const { user } = useUser()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [httpStatus, setHttpStatus] = useState(null)
  const [loading, setLoading] = useState(true)

  async function loadDiagnostics() {
    setLoading(true)
    setError('')
    setHttpStatus(null)
    try {
      let token = ''
      try {
        token = (await getToken()) || ''
      } catch {
        token = ''
      }
      const res = await fetch('/api/providers', {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      })
      setHttpStatus(res.status)
      const json = await res.json().catch(() => ({}))
      if (!res.ok || !json.ok) {
        setData(null)
        throw new Error(json.message || `Diagnostics failed (HTTP ${res.status})`)
      }
      setData(json)
    } catch (err) {
      setError(err.message || 'Unable to load provider diagnostics.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (isLoaded) loadDiagnostics()
  }, [isLoaded, isSignedIn, user?.id])

  return (
    <div className="mx-auto max-w-[1200px] tv:max-w-[1600px] px-gutter-md md:px-page-margin py-gutter-lg tv:py-gutter-xl text-light-on-surface">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-headline text-headline-lg tv:text-display-lg tracking-tight text-light-on-surface">Operator Provider &amp; Key Health</h1>
          <p className="text-body-md tv:text-body-lg text-light-on-surface-variant mt-1">
            Masked key-pool telemetry, failover circuit states, and daily/monthly API budgets. Raw secrets are never transmitted.
          </p>
        </div>
        <button
          type="button"
          onClick={loadDiagnostics}
          disabled={loading}
          className="rounded-md bg-light-primary hover:bg-light-primary-container px-4 py-2.5 min-h-[44px] tv:min-h-[52px] text-label-lg font-semibold text-light-on-primary disabled:opacity-50 transition-colors cursor-pointer"
        >
          {loading ? 'Refreshing...' : 'Re-run Diagnostics'}
        </button>
      </div>

      {error && (
        <div
          data-testid="admin-providers-error"
          data-http-status={httpStatus || ''}
          className="mb-6 rounded-lg border border-light-error/30 bg-light-error-container p-4 text-body-md text-light-on-error-container flex flex-wrap items-center justify-between gap-3"
        >
          <div>
            <strong>{httpStatus ? `HTTP ${httpStatus}` : 'Access Denied'}:</strong> {error}
            {httpStatus === 403 && (
              <p className="mt-1 text-label-md text-light-on-error-container">
                Requires Clerk user publicMetadata.role = &quot;admin&quot; verified server-side.
              </p>
            )}
          </div>
          {httpStatus === 401 && (
            <SignInButton mode="modal">
              <button
                type="button"
                className="rounded-md bg-light-primary hover:bg-light-primary-container px-4 py-2.5 min-h-[44px] text-label-md font-semibold text-light-on-primary cursor-pointer transition-colors"
              >
                Sign In with Clerk
              </button>
            </SignInButton>
          )}
        </div>
      )}

      {data && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <div className="rounded-lg border border-light-outline-variant bg-light-surface-container-lowest p-4">
              <div className="text-label-sm font-semibold uppercase text-light-on-surface-variant">Cache Backend</div>
              <div className="mt-1 font-headline text-title-md text-light-on-surface">{data.cache?.backend}</div>
            </div>
            <div className="rounded-lg border border-light-outline-variant bg-light-surface-container-lowest p-4">
              <div className="text-label-sm font-semibold uppercase text-light-on-surface-variant">Rail Chain</div>
              <div className="mt-1 font-headline text-title-md text-light-on-surface">{data.providers?.rail?.configured ? `Active (${data.providers.rail.flag})` : 'Unconfigured'}</div>
            </div>
            <div className="rounded-lg border border-light-outline-variant bg-light-surface-container-lowest p-4">
              <div className="text-label-sm font-semibold uppercase text-light-on-surface-variant">Flight Chain</div>
              <div className="mt-1 font-headline text-title-md text-light-on-surface">{data.providers?.flight?.configured ? `Active (${data.providers.flight.flag})` : 'Unconfigured'}</div>
            </div>
            <div className="rounded-lg border border-light-outline-variant bg-light-surface-container-lowest p-4">
              <div className="text-label-sm font-semibold uppercase text-light-on-surface-variant">Bus / GTFS-RT</div>
              <div className="mt-1 font-headline text-title-md text-light-on-surface">{data.providers?.bus?.delhiOtdConfigured ? 'OTD + GTFS-RT' : 'GTFS Backbone'}</div>
            </div>
          </div>

          {(data.configDiagnostics?.clashes?.length > 0 || data.configDiagnostics?.securityWarnings?.length > 0) && (
            <div className="rounded-lg border border-warning/30 bg-warning-container p-4">
              <h2 className="text-label-lg font-semibold text-on-warning-container">Configuration Clashes &amp; Warnings</h2>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-label-md text-on-warning-container">
                {data.configDiagnostics.securityWarnings?.map((w, i) => <li key={`sw-${i}`}>{w}</li>)}
                {data.configDiagnostics.clashes?.map((c, i) => (
                  <li key={`cl-${i}`}>
                    <strong>{c.type}</strong> ({c.variable || (c.variables || []).join(', ')}): {c.detail || `${c.prevTail} -> ${c.newTail} [${c.resolution}]`}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="overflow-x-auto rounded-lg border border-light-outline-variant bg-light-surface-container-lowest">
            <table className="min-w-full divide-y divide-light-outline-variant text-left text-body-md">
              <thead className="bg-light-surface-container-low text-label-sm uppercase text-light-on-surface-variant">
                <tr>
                  <th className="px-4 py-3">Key Label</th>
                  <th className="px-4 py-3">Env Var</th>
                  <th className="px-4 py-3">Masked</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Today Rem.</th>
                  <th className="px-4 py-3">Month Rem.</th>
                  <th className="px-4 py-3">Latency</th>
                  <th className="px-4 py-3">Last Error / Success</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant/60">
                {(data.keys || []).map((row) => (
                  <tr key={row.keyLabel}>
                    <td className="px-4 py-2.5 tabular-nums text-label-md">{row.keyLabel}</td>
                    <td className="px-4 py-2.5 tabular-nums text-label-md">{row.envVar}</td>
                    <td className="px-4 py-2.5 tabular-nums text-label-md">{row.masked}</td>
                    <td className="px-4 py-2.5">
                      <span className={`inline-flex rounded-full px-2.5 py-0.5 text-label-sm font-semibold ${
                        row.status === 'HEALTHY' || row.status === 'READY'
                          ? 'bg-light-secondary-container text-light-on-secondary-container'
                          : 'bg-light-error-container text-light-on-error-container'
                      }`}>
                        {row.status}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 tabular-nums text-label-md">{row.quotaRemainingToday}</td>
                    <td className="px-4 py-2.5 tabular-nums text-label-md">{row.quotaRemainingMonth}</td>
                    <td className="px-4 py-2.5 tabular-nums text-label-md">{row.lastLatencyMs ? `${row.lastLatencyMs} ms` : 'N/A'}</td>
                    <td className="px-4 py-2.5 text-label-md text-light-on-surface-variant">
                      {row.lastErrorMessage || row.lastSuccessAt || 'Ready'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
