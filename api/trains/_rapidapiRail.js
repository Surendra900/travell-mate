/**
 * Shared RapidAPI Rail Configuration & Canonical Station Resolution Helpers
 * Harmonized with `shared/data/city_groups.json`, `station_aliases.json`, and `shared/utils/stationResolver.js`.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createTransitResolver, extractParenCode } from '../../shared/utils/stationResolver.js'
import { readSecretEnv } from '../../server/adapters/types.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DATA_DIR = path.resolve(__dirname, '../../shared/data')

let cachedMaster = null
function loadMaster() {
  if (cachedMaster) return cachedMaster
  const stations = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'stations.json'), 'utf8'))
  const cityGroups = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'city_groups.json'), 'utf8'))
  const aliases = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'station_aliases.json'), 'utf8'))
  const airports = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'airports.json'), 'utf8'))

  const resolver = createTransitResolver({ stations, cityGroups, aliases, airports })
  const codeToGroup = new Map()
  const keyToCodes = new Map()
  const oldToCanonical = new Map()
  const aliasGroup = new Map()

  for (const grp of cityGroups) {
    const codes = Array.isArray(grp.railCodes) ? grp.railCodes : []
    const canonical = [grp.city, ...(grp.aliases || [])]
    for (const alias of canonical) {
      keyToCodes.set(alias.toLowerCase(), codes)
    }
    for (const c of codes) {
      codeToGroup.set(c.toUpperCase(), codes)
    }
  }
  for (const al of aliases) {
    const cur = String(al.currentCode || '').toUpperCase()
    const old = String(al.oldCode || '').toUpperCase()
    if (cur && old && cur !== old) {
      oldToCanonical.set(old, cur)
      if (!aliasGroup.has(cur)) aliasGroup.set(cur, [cur, old])
      if (!aliasGroup.has(old)) aliasGroup.set(old, [cur, old])
    }
  }

  cachedMaster = { resolver, codeToGroup, keyToCodes, oldToCanonical, aliasGroup }
  return cachedMaster
}

export function extractStationCode(label = '') {
  const paren = extractParenCode(label)
  if (paren) return paren
  const raw = String(label || '').trim()
  if (!raw) return ''
  const upper = raw.toUpperCase()
  const { keyToCodes, oldToCanonical } = loadMaster()
  // Never treat 2-6 letter city names ("Delhi", "Mumbai", "Pune", "Agra", "Kota") as station codes
  if (keyToCodes.has(raw.toLowerCase())) return ''
  if (oldToCanonical.has(upper)) return oldToCanonical.get(upper)
  if (/^[A-Z0-9]{1,6}$/.test(upper)) return upper
  return ''
}

export function stationCodes(value = '') {
  const raw = String(value || '').trim()
  if (!raw) return []
  const { resolver, codeToGroup, keyToCodes, oldToCanonical, aliasGroup } = loadMaster()

  const paren = extractParenCode(raw)
  if (paren) {
    const canonical = oldToCanonical.get(paren) || paren
    const grp = codeToGroup.get(canonical) || aliasGroup.get(canonical) || aliasGroup.get(paren)
    return grp ? [...new Set([canonical, ...grp])] : [canonical]
  }

  const lower = raw.toLowerCase()
  if (keyToCodes.has(lower)) {
    return [...keyToCodes.get(lower)]
  }

  const upper = raw.toUpperCase()
  if (oldToCanonical.has(upper)) {
    const canonical = oldToCanonical.get(upper)
    const grp = codeToGroup.get(canonical) || aliasGroup.get(upper)
    return grp ? [...new Set([canonical, ...grp])] : [canonical, upper]
  }

  if (/^[A-Z0-9]{1,6}$/.test(upper)) {
    const grp = codeToGroup.get(upper) || aliasGroup.get(upper)
    return grp ? [...new Set([upper, ...grp])] : [upper]
  }

  const resolved = resolver.resolveStation(raw)
  if (resolved?.code) {
    const canonical = oldToCanonical.get(resolved.code) || resolved.code
    const grp = codeToGroup.get(canonical) || aliasGroup.get(canonical)
    return grp ? [...new Set([canonical, ...grp])] : [canonical]
  }

  return []
}

export function stationCode(value = '') {
  return stationCodes(value)[0] || ''
}

export function getRapidConfig() {
  const pnrHost = readSecretEnv('RAPIDAPI_PNR_HOST', 'irctc-indian-railway-pnr-status.p.rapidapi.com')
  const pnrKey = readSecretEnv('RAPIDAPI_PNR_KEY') || readSecretEnv('RAPIDAPI_KEY')
  const flag = readSecretEnv('RAIL_PROVIDER', 'auto').toLowerCase()

  if ((flag === 'auto' || flag === 'irctc-pnr-status') && pnrKey && pnrHost) {
    return { host: pnrHost, key: pnrKey, base: `https://${pnrHost}`, providerId: 'irctc-pnr-status' }
  }

  const legacyHost = readSecretEnv('RAPIDAPI_TRAIN_HOST') || readSecretEnv('IRCTC_API_HOST') || 'irctc-train-api.p.rapidapi.com'
  const key = readSecretEnv('RAPIDAPI_KEY') || readSecretEnv('TRAIN_RAPIDAPI_KEY') || readSecretEnv('IRCTC_RAPIDAPI_KEY') || pnrKey
  // Ensure base URL always matches active host instead of hardcoded mismatch irctc1.p.rapidapi.com
  return { host: legacyHost, key, base: `https://${legacyHost}`, providerId: legacyHost }
}

export function hasRapidRailConfig() {
  const { host, key, base } = getRapidConfig()
  return Boolean(host && key && base)
}

export async function callRapidRail(pathStr, params = {}, timeoutMs = 20_000) {
  const { host, key, base } = getRapidConfig()
  if (!host || !key) {
    return { ok: false, status: 503, data: null, error: 'RapidAPI rail key not configured' }
  }

  const query = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') query.set(k, String(v))
  }
  const qs = query.toString()
  const url = `${base}${pathStr.startsWith('/') ? pathStr : `/${pathStr}`}${qs ? `?${qs}` : ''}`

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(url, {
      headers: {
        'x-rapidapi-key': key,
        'x-rapidapi-host': host,
        Accept: 'application/json'
      },
      signal: controller.signal,
      cache: 'no-store'
    })
    clearTimeout(timer)
    const text = await res.text()
    let data = null
    try { data = JSON.parse(text) } catch {}
    return {
      ok: res.ok,
      status: res.status,
      data,
      rateLimitRemaining: res.headers.get('x-ratelimit-requests-remaining')
    }
  } catch (err) {
    clearTimeout(timer)
    return { ok: false, status: 504, data: null, error: err.message }
  }
}

function firstArray(node, depth = 0) {
  if (depth > 5 || !node) return null
  if (Array.isArray(node)) return node
  if (typeof node === 'object') {
    for (const val of Object.values(node)) {
      const found = firstArray(val, depth + 1)
      if (found) return found
    }
  }
  return null
}

export function dataRows(payload) {
  if (Array.isArray(payload)) return payload
  const found = firstArray(payload)
  if (found) return found
  if (payload?.data && typeof payload.data === 'object') return [payload.data]
  return []
}
