/**
 * Streaming GTFS Structural, Sequence, Overnight-Time & Referential Validator (G2)
 * Ported from India_GTFS/tools/check.py + MobilityData core structural rules.
 * Streams large `stop_times.txt` (130+ MB) line-by-line in O(1) row memory.
 */
import fs from 'node:fs'
import readline from 'node:readline'
import path from 'node:path'

export function parseCsvLine(line = '') {
  const out = []
  let field = ''
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          field += '"'
          i += 1
        } else {
          inQuotes = false
        }
      } else {
        field += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      out.push(field.trim())
      field = ''
    } else if (ch !== '\r') {
      field += ch
    }
  }
  out.push(field.trim())
  return out
}

export async function streamCsvFile(filePath, onRow) {
  if (!fs.existsSync(filePath)) return 0
  const stream = fs.createReadStream(filePath, { encoding: 'utf8', highWaterMark: 256 * 1024 })
  const rl = readline.createInterface({ input: stream, crlfDelay: Infinity })
  let headers = null
  let count = 0
  let bufferedLine = ''

  for await (const rawLine of rl) {
    let line = bufferedLine ? `${bufferedLine}\n${rawLine}` : rawLine
    if (count === 0 && !headers && line.charCodeAt(0) === 0xFEFF) line = line.slice(1)
    if (!line.trim()) continue

    // Handle multi-line quoted CSV fields safely
    let quoteCount = 0
    for (let i = 0; i < line.length; i++) {
      if (line[i] === '"') quoteCount++
    }
    if (quoteCount % 2 === 1) {
      bufferedLine = line
      continue
    }
    bufferedLine = ''

    const cols = parseCsvLine(line)
    if (!headers) {
      headers = cols
      continue
    }
    const obj = {}
    for (let c = 0; c < headers.length; c++) {
      obj[headers[c]] = cols[c] ?? ''
    }
    count++
    await onRow(obj, count)
  }
  return count
}

export function parseCsvRecords(filePath) {
  if (!fs.existsSync(filePath)) return null
  let raw = fs.readFileSync(filePath, 'utf8')
  if (raw.charCodeAt(0) === 0xFEFF) raw = raw.slice(1)

  const records = []
  let headers = null
  let row = []
  let field = ''
  let inQuotes = false

  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i]
    if (inQuotes) {
      if (ch === '"') {
        if (raw[i + 1] === '"') {
          field += '"'
          i += 1
        } else {
          inQuotes = false
        }
      } else {
        field += ch
      }
      continue
    }
    if (ch === '"') inQuotes = true
    else if (ch === ',') { row.push(field.trim()); field = '' }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && raw[i + 1] === '\n') i += 1
      row.push(field.trim())
      field = ''
      if (row.some((c) => c !== '')) {
        if (!headers) headers = row.map((h) => h.trim())
        else {
          const obj = {}
          for (let c = 0; c < headers.length; c++) obj[headers[c]] = row[c] ?? ''
          records.push(obj)
        }
      }
      row = []
    } else {
      field += ch
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field.trim())
    if (row.some((c) => c !== '') && headers) {
      const obj = {}
      for (let c = 0; c < headers.length; c++) obj[headers[c]] = row[c] ?? ''
      records.push(obj)
    }
  }
  return records
}

export function parseGtfsTimeToSeconds(timeStr = '') {
  const s = String(timeStr || '').trim()
  if (!s) return null
  const m = s.match(/^(\d{1,3}):(\d{2})(?::(\d{2}))?$/)
  if (!m) return null
  const h = Number(m[1])
  const min = Number(m[2])
  const sec = Number(m[3] || 0)
  if (!Number.isFinite(h) || min > 59 || sec > 59 || h > 240) return null
  return h * 3600 + min * 60 + sec
}

export async function validateUnpackedFeed({ feedDir, feedMeta = null, checkStopTimes = true }) {
  const errors = []
  const warnings = []
  const requiredFiles = ['agency.txt', 'stops.txt', 'routes.txt', 'trips.txt', 'stop_times.txt']

  for (const f of requiredFiles) {
    if (!fs.existsSync(path.join(feedDir, f))) {
      errors.push(`Missing required GTFS file: ${f}`)
    }
  }

  const hasCalendar = fs.existsSync(path.join(feedDir, 'calendar.txt'))
  const hasCalendarDates = fs.existsSync(path.join(feedDir, 'calendar_dates.txt'))
  if (!hasCalendar && !hasCalendarDates) {
    errors.push('Missing both calendar.txt and calendar_dates.txt')
  }

  if (errors.length) {
    return { valid: false, errors, warnings, counts: {} }
  }

  const agency = parseCsvRecords(path.join(feedDir, 'agency.txt')) || []
  const stops = parseCsvRecords(path.join(feedDir, 'stops.txt')) || []
  const routes = parseCsvRecords(path.join(feedDir, 'routes.txt')) || []
  const trips = parseCsvRecords(path.join(feedDir, 'trips.txt')) || []
  const calendar = hasCalendar ? (parseCsvRecords(path.join(feedDir, 'calendar.txt')) || []) : []
  const calendarDates = hasCalendarDates ? (parseCsvRecords(path.join(feedDir, 'calendar_dates.txt')) || []) : []

  if (!agency.length) errors.push('agency.txt is empty')
  if (!stops.length) errors.push('stops.txt is empty')
  if (!routes.length) errors.push('routes.txt is empty')
  if (!trips.length) errors.push('trips.txt is empty')

  const stopIds = new Set()
  let outOfIndiaCoords = 0
  let badCoords = 0
  for (const s of stops) {
    if (!s.stop_id) {
      errors.push('Stop row missing stop_id')
      break
    }
    stopIds.add(s.stop_id)
    const lat = Number(s.stop_lat)
    const lon = Number(s.stop_lon)
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      badCoords += 1
    } else if (lat < 5 || lat > 39 || lon < 66 || lon > 99) {
      outOfIndiaCoords += 1
    }
  }
  if (badCoords > 0) errors.push(`${badCoords} stops have invalid lat/lon coordinates`)
  if (outOfIndiaCoords > 0) warnings.push(`${outOfIndiaCoords} stops lie outside typical India bbox [5..39N, 66..99E]`)

  const routeIds = new Set(routes.map((r) => r.route_id).filter(Boolean))
  const serviceIds = new Set([
    ...calendar.map((c) => c.service_id).filter(Boolean),
    ...calendarDates.map((cd) => cd.service_id).filter(Boolean)
  ])

  const tripIds = new Set()
  let orphanRouteTrips = 0
  let orphanServiceTrips = 0
  for (const t of trips) {
    if (!t.trip_id) continue
    tripIds.add(t.trip_id)
    if (!routeIds.has(t.route_id)) orphanRouteTrips += 1
    if (serviceIds.size > 0 && !serviceIds.has(t.service_id)) orphanServiceTrips += 1
  }
  if (orphanRouteTrips > 0) errors.push(`${orphanRouteTrips} trips reference unknown route_id`)
  if (orphanServiceTrips > 0) warnings.push(`${orphanServiceTrips} trips reference unknown service_id`)

  let stopTimesCount = 0
  let badTimes = 0
  let orphanStopTimes = 0
  let seqViolations = 0
  if (checkStopTimes) {
    const lastSeqByTrip = new Map()
    stopTimesCount = await streamCsvFile(path.join(feedDir, 'stop_times.txt'), (st) => {
      if (!tripIds.has(st.trip_id) || !stopIds.has(st.stop_id)) orphanStopTimes += 1
      const seq = Number(st.stop_sequence)
      if (!Number.isFinite(seq) || seq < 0) {
        seqViolations += 1
      } else {
        const prev = lastSeqByTrip.get(st.trip_id)
        if (prev !== undefined && seq <= prev) seqViolations += 1
        lastSeqByTrip.set(st.trip_id, seq)
      }
      const arrSec = st.arrival_time ? parseGtfsTimeToSeconds(st.arrival_time) : null
      const depSec = st.departure_time ? parseGtfsTimeToSeconds(st.departure_time) : null
      if ((st.arrival_time && arrSec === null) || (st.departure_time && depSec === null)) badTimes += 1
    })
    if (stopTimesCount === 0) errors.push('stop_times.txt is empty')
    if (orphanStopTimes > 0) errors.push(`${orphanStopTimes} stop_times rows reference unknown trip_id or stop_id`)
    if (seqViolations > 0) warnings.push(`${seqViolations} non-monotonic or unsorted stop_sequence rows detected`)
    if (badTimes > 0) errors.push(`${badTimes} stop_times rows have unparseable arrival/departure times`)
  }

  const counts = {
    agency: agency.length,
    stops: stops.length,
    routes: routes.length,
    trips: trips.length,
    stopTimes: stopTimesCount,
    calendar: calendar.length,
    calendarDates: calendarDates.length
  }

  if (feedMeta) {
    if (Number.isFinite(feedMeta.stops) && counts.stops !== feedMeta.stops) {
      warnings.push(`Stop count mismatch vs feeds.json: parsed ${counts.stops}, manifest=${feedMeta.stops}`)
    }
    if (Number.isFinite(feedMeta.routes) && counts.routes !== feedMeta.routes) {
      warnings.push(`Route count mismatch vs feeds.json: parsed ${counts.routes}, manifest=${feedMeta.routes}`)
    }
    if (Number.isFinite(feedMeta.trips) && counts.trips !== feedMeta.trips) {
      warnings.push(`Trip count mismatch vs feeds.json: parsed ${counts.trips}, manifest=${feedMeta.trips}`)
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings: warnings.slice(0, 15),
    counts,
    sets: { stopIds, tripIds },
    records: { agency, stops, routes, trips, calendar, calendarDates }
  }
}
