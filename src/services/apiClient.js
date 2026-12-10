/**
 * Browser API Client with Mode-Aware Timeouts & Typed Provenance/Error Propagation (U2, U3)
 * Raises timeouts to 32s for cold Skyscanner flight & Gemini/SambaNova AI requests.
 */

function resolveDefaultTimeout(url = '') {
  const s = String(url || '')
  if (s.includes('/api/recovery')) return 60_000
  if (s.includes('/api/trains') || s.includes('/api/flights') || s.includes('/api/assistant')) return 35_000
  if (s.includes('/api/buses')) return 25_000
  return 20_000
}

export async function requestApiJson(url, options = {}) {
  const { timeoutMs = resolveDefaultTimeout(url), signal, headers = {}, ...fetchOptions } = options
  const controller = new AbortController()
  let timedOut = false
  const timeout = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutMs)

  const onAbort = () => controller.abort()
  if (signal) {
    if (signal.aborted) controller.abort()
    else signal.addEventListener('abort', onAbort, { once: true })
  }

  try {
    const response = await fetch(url, {
      ...fetchOptions,
      signal: controller.signal,
      headers: { Accept: 'application/json', ...headers }
    })
    const text = await response.text()
    let data = null
    try {
      data = text ? JSON.parse(text) : {}
    } catch {
      const parseErr = new Error(
        response.ok
          ? 'The server returned an invalid JSON response.'
          : `Provider gateway error (HTTP ${response.status}).`
      )
      parseErr.status = response.status
      parseErr.errorClass = 'MALFORMED_RESPONSE'
      throw parseErr
    }

    if (!response.ok || data?.ok === false) {
      const err = new Error(data?.message || data?.error || `Request failed (HTTP ${response.status}).`)
      err.status = response.status
      err.errorClass = data?.errorClass || (response.status === 429 ? 'RATE_LIMITED' : (response.status >= 500 ? 'UPSTREAM_5XX' : 'API_ERROR'))
      err.data = data
      throw err
    }

    return data
  } catch (error) {
    if (timedOut) {
      const tErr = new Error(`Upstream provider did not respond within ${Math.round(timeoutMs / 1000)}s. Please try again.`)
      tErr.status = 504
      tErr.errorClass = 'TIMEOUT'
      throw tErr
    }
    throw error
  } finally {
    clearTimeout(timeout)
    if (signal) signal.removeEventListener('abort', onAbort)
  }
}
