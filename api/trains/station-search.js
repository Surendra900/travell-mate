/**
 * Unified Station & Stop Autocomplete API Handler (G3, K4, U2)
 * Queries local canonical `stations.json` + local `India_GTFS` SQLite `stops`,
 * failing over to RailRadar -> irctc-pnr-status only if local results need augmentation.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { prepareApiRequest, sanitizeInput } from '../_security.js'
import { withCache, CACHE_TTL } from '../_cache.js'
import { fetchStationAutocompleteViaAdapter } from '../../server/adapters/railAdapter.js'
import { openGtfsDb } from '../../server/services/gtfsService.js'
import { searchStations } from '../../src/data/stationsData.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const SHARED_DATA = path.resolve(__dirname, '../../shared/data')

let MASTER_STATIONS = null
function getMasterStations() {
  if (!MASTER_STATIONS) {
    MASTER_STATIONS = JSON.parse(fs.readFileSync(path.join(SHARED_DATA, 'stations.json'), 'utf8'))
  }
  return MASTER_STATIONS
}

export default async function handler(req, res) {
  if (!await prepareApiRequest(req, res, { rateLimit: 40 })) return

  const q = sanitizeInput(req.query.query || req.query.q || '', 50)
  const limit = Math.min(25, Math.max(1, Number(req.query.limit || 12) || 12))

  if (!q || q.length < 2) {
    return res.status(200).json({ ok: true, query: q, count: 0, results: [], source: 'LOCAL' })
  }

  const cached = await withCache('station_search_v2', { q: q.toLowerCase(), limit }, CACHE_TTL.STATIC, async () => {
    const localMatches = searchStations(q, limit).map((s) => ({
      code: s.code,
      name: s.name,
      city: s.city || '',
      state: s.state || '',
      lat: s.lat,
      lon: s.lon,
      mode: 'rail',
      source: 'STATION_MASTER'
    }))

    // Augment with India_GTFS stops (metro, suburban, bus hubs) when available locally
    const seen = new Set(localMatches.map((m) => m.code))
    const gtfsResults = []
    const db = openGtfsDb()
    if (db) {
      const norm = q.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
      const rows = db.prepare(`
        SELECT DISTINCT feed_id, stop_id, stop_name, master_code, stop_lat, stop_lon
        FROM stops
        WHERE stop_name_norm LIKE ? OR master_code LIKE ?
        LIMIT ?
      `).all(`%${norm}%`, `${q.toUpperCase()}%`, limit)

      const masterByCode = new Map(getMasterStations().map((m) => [String(m.code || '').toUpperCase(), m]))
      for (const r of rows) {
        if (seen.has(r.master_code)) continue
        seen.add(r.master_code)
        const master = masterByCode.get(String(r.master_code || '').toUpperCase())
        const safeCity = master?.city && !/^india$/i.test(String(master.city).trim()) ? master.city : ''
        gtfsResults.push({
          code: r.master_code,
          name: r.stop_name,
          city: safeCity,
          state: master?.state && !/^india$/i.test(String(master.state).trim()) ? master.state : '',
          feedId: r.feed_id,
          lat: r.stop_lat,
          lon: r.stop_lon,
          mode: r.feed_id.includes('metro') ? 'metro' : (r.feed_id.includes('rail') || r.feed_id.includes('suburban') ? 'rail' : 'bus'),
          source: 'GTFS_STATIC'
        })
      }
    }

    let combined = [...localMatches, ...gtfsResults].slice(0, limit)
    let provenance = { source: 'LOCAL', provider: 'Station Master + GTFS', fetched_at: new Date().toISOString() }

    if (combined.length < 3) {
      const remote = await fetchStationAutocompleteViaAdapter({ query: q, limit })
      if (remote?.ok && Array.isArray(remote.data)) {
        for (const r of remote.data) {
          const code = String(r.code || r.stationCode || r.station_code || '').toUpperCase()
          if (!code || seen.has(code)) continue
          seen.add(code)
          combined.push({
            code,
            name: r.name || r.stationName || r.station_name || code,
            state: r.state || '',
            mode: 'rail',
            source: 'API'
          })
        }
        if (remote.provenance) provenance = remote.provenance
      }
    }

    return { combined: combined.slice(0, limit), provenance }
  })

  return res.status(200).json({
    ok: true,
    query: q,
    count: cached.data.combined.length,
    source: cached.data.provenance?.source || 'LOCAL',
    provider: cached.data.provenance?.provider || 'Station Master',
    fetched_at: cached.data.provenance?.fetched_at || cached.cachedAt,
    provenance: cached.data.provenance,
    results: cached.data.combined
  })
}
