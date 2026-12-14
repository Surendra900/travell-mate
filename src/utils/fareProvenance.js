/**
 * Builds an honest fare-source label strictly from the leg's recorded provider,
 * fareSource, and provenance metadata — NEVER guessing IRCTC from the mode.
 */
export function formatFareProvenanceLabel(leg = {}) {
  const fs = String(leg?.fareSource || '').trim().toUpperCase()
  const prov = String(
    typeof leg?.provenance === 'string'
      ? leg.provenance
      : (leg?.provenance?.source || leg?.scheduleSource || leg?.source || '')
  ).trim().toUpperCase()
  const mode = String(leg?.mode || leg?.type || '').trim().toLowerCase()
  const isFlight = mode === 'flight' || mode === 'air'

  const rawProvider = String(
    leg?.fareProvider ||
    leg?.provenance?.provider ||
    leg?.provider ||
    ''
  ).trim()

  const safeProvider = (isFlight && /\birctc\b/i.test(rawProvider)) ? '' : rawProvider
  const shortProvider = safeProvider
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/\bFlights\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim()

  if (fs === 'CACHED_AFFILIATE' || prov === 'CACHED_AFFILIATE') {
    if (shortProvider) return `${shortProvider} quote`
    return 'cached quote'
  }

  if (fs === 'LIVE_API' || prov === 'LIVE_PROVIDER_DATA') {
    if (shortProvider) {
      return /\blive\b/i.test(shortProvider) ? shortProvider : `${shortProvider} live`
    }
    return 'provider live'
  }

  if (
    prov === 'TIMETABLE' ||
    prov === 'GTFS_STATIC' ||
    prov === 'GTFS_STATIC+RT' ||
    fs === 'TIMETABLE' ||
    String(leg?.scheduleSource || '').toUpperCase() === 'GTFS_STATIC'
  ) {
    return 'timetable'
  }

  if (fs === 'UNAVAILABLE') return 'unavailable'
  return 'est.'
}
