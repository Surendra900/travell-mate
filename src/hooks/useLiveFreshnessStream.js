/**
 * Live Freshness & SSE Subscription React Hook (R3c)
 * Computes human age & exact IST timestamp for "Last updated", triggers "Data may be outdated" banner
 * when age exceeds threshold or provider served stale cache, and optionally connects SSE live stream.
 */
import { useState, useEffect, useCallback } from 'react'

export function formatISTTimeLabel(isoTimestamp) {
  if (!isoTimestamp) return 'Unknown time'
  const date = new Date(isoTimestamp)
  if (Number.isNaN(date.getTime())) return 'Unknown time'
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true
  }).format(date) + ' IST'
}

export function useLiveFreshnessStream({
  lastUpdated = null,
  stale = false,
  staleThresholdMs = 5 * 60 * 1000,
  streamParams = null,
  enableSse = false
} = {}) {
  const [liveUpdatedAt, setLiveUpdatedAt] = useState(lastUpdated)
  const [isStale, setIsStale] = useState(Boolean(stale))
  const [ageSeconds, setAgeSeconds] = useState(0)
  const [sseConnected, setSseConnected] = useState(false)
  const [latestDelta, setLatestDelta] = useState(null)

  useEffect(() => {
    if (lastUpdated) setLiveUpdatedAt(lastUpdated)
    setIsStale(Boolean(stale))
  }, [lastUpdated, stale])

  useEffect(() => {
    function recompute() {
      if (!liveUpdatedAt) {
        setAgeSeconds(0)
        return
      }
      const diffMs = Math.max(0, Date.now() - new Date(liveUpdatedAt).getTime())
      setAgeSeconds(Math.round(diffMs / 1000))
      if (diffMs > staleThresholdMs) setIsStale(true)
    }
    recompute()
    const timer = setInterval(recompute, 15_000)
    return () => clearInterval(timer)
  }, [liveUpdatedAt, staleThresholdMs])

  useEffect(() => {
    if (!enableSse || typeof window === 'undefined' || typeof EventSource === 'undefined' || !streamParams) {
      return
    }
    const qs = new URLSearchParams({ action: 'stream', ...streamParams }).toString()
    const source = new EventSource(`/api/recovery?${qs}`)

    source.addEventListener('meta', () => setSseConnected(true))
    source.addEventListener('status', (e) => {
      try {
        const parsed = JSON.parse(e.data)
        setLatestDelta(parsed)
        if (parsed.lastUpdated) setLiveUpdatedAt(parsed.lastUpdated)
        setIsStale(Boolean(parsed.stale))
      } catch {}
    })
    source.addEventListener('route_update', (e) => {
      try {
        const parsed = JSON.parse(e.data)
        setLatestDelta(parsed)
        if (parsed.lastUpdated) setLiveUpdatedAt(parsed.lastUpdated)
        setIsStale(Boolean(parsed.stale))
      } catch {}
    })
    source.addEventListener('freshness', (e) => {
      try {
        const parsed = JSON.parse(e.data)
        if (parsed.stale) setIsStale(true)
      } catch {}
    })
    source.onerror = () => setSseConnected(false)

    return () => {
      source.close()
      setSseConnected(false)
    }
  }, [enableSse, streamParams?.trainNo, streamParams?.from, streamParams?.to, streamParams?.date])

  const formattedTime = useCallback(() => formatISTTimeLabel(liveUpdatedAt), [liveUpdatedAt])

  return {
    lastUpdated: liveUpdatedAt,
    formattedTime: formattedTime(),
    ageSeconds,
    isOutdated: isStale,
    sseConnected,
    latestDelta
  }
}
