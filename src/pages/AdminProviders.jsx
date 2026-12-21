import React, { useEffect, useState } from 'react'
import { ClerkProvider, SignInButton, useAuth, useUser } from '@clerk/clerk-react'

const clerkPublishableKey = String(
  import.meta.env.VITE_CLERK_PUBLISHABLE_KEY ||
  'pk_test_d2VsY29tZS1za3lsYXJrLTE0LmNsZXJrLmFjY291bnRzLmRldiQ'
).trim()

export default function AdminProviders() {
  return (
    <ClerkProvider publishableKey={clerkPublishableKey}>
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
    <div className="mx-auto max-w-6xl px-4 py-8 text-slate-900 dark:text-slate-100">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Operator Provider & Key Health</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Masked key-pool telemetry, failover circuit states, and daily/monthly API budgets. Raw secrets are never transmitted.
          </p>
        </div>
        <button
          type="button"
          onClick={loadDiagnostics}
          disabled={loading}
          className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-sky-600 dark:hover:bg-sky-500"
        >
          {loading ? 'Refreshing...' : 'Re-run Diagnostics'}
        </button>
      </div>

      {error && (
        <div
          data-testid="admin-providers-error"
          data-http-status={httpStatus || ''}
          className="mb-6 rounded-xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200 flex flex-wrap items-center justify-between gap-3"
        >
          <div>
            <strong>{httpStatus ? `HTTP ${httpStatus}` : 'Access Denied'}:</strong> {error}
            {httpStatus === 403 && (
              <p className="mt-1 text-xs text-rose-700 dark:text-rose-300">
                Requires Clerk user publicMetadata.role = &quot;admin&quot; verified server-side.
              </p>
            )}
          </div>
          {httpStatus === 401 && (
            <SignInButton mode="modal">
              <button
                type="button"
                className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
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
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="text-xs font-medium uppercase text-slate-500">Cache Backend</div>
              <div className="mt-1 text-lg font-semibold">{data.cache?.backend}</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="text-xs font-medium uppercase text-slate-500">Rail Chain</div>
              <div className="mt-1 text-lg font-semibold">{data.providers?.rail?.configured ? `Active (${data.providers.rail.flag})` : 'Unconfigured'}</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="text-xs font-medium uppercase text-slate-500">Flight Chain</div>
              <div className="mt-1 text-lg font-semibold">{data.providers?.flight?.configured ? `Active (${data.providers.flight.flag})` : 'Unconfigured'}</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="text-xs font-medium uppercase text-slate-500">Bus / GTFS-RT</div>
              <div className="mt-1 text-lg font-semibold">{data.providers?.bus?.delhiOtdConfigured ? 'OTD + GTFS-RT' : 'GTFS Backbone'}</div>
            </div>
          </div>

          {(data.configDiagnostics?.clashes?.length > 0 || data.configDiagnostics?.securityWarnings?.length > 0) && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 dark:border-amber-900 dark:bg-amber-950/40">
              <h2 className="text-sm font-semibold text-amber-900 dark:text-amber-200">Configuration Clashes & Warnings</h2>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-amber-800 dark:text-amber-300">
                {data.configDiagnostics.securityWarnings?.map((w, i) => <li key={`sw-${i}`}>{w}</li>)}
                {data.configDiagnostics.clashes?.map((c, i) => (
                  <li key={`cl-${i}`}>
                    <strong>{c.type}</strong> ({c.variable || (c.variables || []).join(', ')}): {c.detail || `${c.prevTail} -> ${c.newTail} [${c.resolution}]`}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm dark:divide-slate-800">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-800/60">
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
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(data.keys || []).map((row) => (
                  <tr key={row.keyLabel}>
                    <td className="px-4 py-2.5 font-mono text-xs">{row.keyLabel}</td>
                    <td className="px-4 py-2.5 font-mono text-xs">{row.envVar}</td>
                    <td className="px-4 py-2.5 font-mono text-xs">{row.masked}</td>
                    <td className="px-4 py-2.5">
                      <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                        row.status === 'HEALTHY' || row.status === 'READY'
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                          : 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                      }`}>
                        {row.status}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-xs">{row.quotaRemainingToday}</td>
                    <td className="px-4 py-2.5 text-xs">{row.quotaRemainingMonth}</td>
                    <td className="px-4 py-2.5 text-xs">{row.lastLatencyMs ? `${row.lastLatencyMs} ms` : '—'}</td>
                    <td className="px-4 py-2.5 text-xs text-slate-600 dark:text-slate-400">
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
