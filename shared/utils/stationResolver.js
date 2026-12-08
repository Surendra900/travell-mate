/**
 * Canonical Fuzzy + Phonetic Indian Transit Resolver (R2f)
 * Works across both Node.js backend and browser bundles with zero external dependencies.
 * Ranking tiers:
 *   1. Exact code or explicit `(CODE)` parenthetical extraction
 *   2. Exact canonical city / terminal group or historical alias
 *   3. Prefix / multi-token word match
 *   4. Damerau-Levenshtein + Jaro-Winkler + Indian Phonetics + Popularity & optional Geo bias
 */

export function indianPhoneticKey(raw = '') {
  let s = String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!s) return ''

  // Standardize common Indian transliteration variants
  s = s
    .replace(/zh/g, 'j')
    .replace(/ph/g, 'f')
    .replace(/sh/g, 's')
    .replace(/bh/g, 'b')
    .replace(/gh/g, 'g')
    .replace(/dh/g, 'd')
    .replace(/th/g, 't')
    .replace(/kh/g, 'k')
    .replace(/chh?/g, 'c')
    .replace(/ksh|x/g, 'ks')
    .replace(/v/g, 'w')
    .replace(/ee|ea|ie/g, 'i')
    .replace(/oo|ou/g, 'u')
    .replace(/aa/g, 'a')
    .replace(/(.)\1+/g, '$1') // collapse repeated consonants/vowels
    .replace(/poor\b/g, 'pur')
    .replace(/ore\b/g, 'ur')
    .replace(/oor\b/g, 'ur')
    .replace(/bad\b/g, 'bd')
    .replace(/gar\b/g, 'gr')
    .replace(/\s+/g, '')
  return s
}

/**
 * Optimal String Alignment / Restricted Damerau-Levenshtein distance (length-bounded fast path)
 */
export function damerauLevenshtein(a = '', b = '') {
  const s1 = String(a)
  const s2 = String(b)
  const len1 = s1.length
  const len2 = s2.length
  if (!len1) return len2
  if (!len2) return len1

  const dp = new Int32Array((len1 + 1) * (len2 + 1))
  const w = len2 + 1
  for (let i = 0; i <= len1; i++) dp[i * w] = i
  for (let j = 0; j <= len2; j++) dp[j] = j

  for (let i = 1; i <= len1; i++) {
    const c1 = s1.charCodeAt(i - 1)
    for (let j = 1; j <= len2; j++) {
      const c2 = s2.charCodeAt(j - 1)
      const cost = c1 === c2 ? 0 : 1
      let v = Math.min(
        dp[(i - 1) * w + j] + 1,
        dp[i * w + (j - 1)] + 1,
        dp[(i - 1) * w + (j - 1)] + cost
      )
      if (i > 1 && j > 1 && c1 === s2.charCodeAt(j - 2) && s1.charCodeAt(i - 2) === c2) {
        const trans = dp[(i - 2) * w + (j - 2)] + 1
        if (trans < v) v = trans
      }
      dp[i * w + j] = v
    }
  }
  return dp[len1 * w + len2]
}

export function jaroWinkler(a = '', b = '') {
  const s1 = String(a)
  const s2 = String(b)
  if (!s1 || !s2) return 0
  if (s1 === s2) return 1

  const maxDist = Math.max(0, Math.floor(Math.max(s1.length, s2.length) / 2) - 1)
  const m1 = new Array(s1.length).fill(false)
  const m2 = new Array(s2.length).fill(false)
  let matches = 0

  for (let i = 0; i < s1.length; i++) {
    const start = Math.max(0, i - maxDist)
    const end = Math.min(i + maxDist + 1, s2.length)
    for (let j = start; j < end; j++) {
      if (m2[j] || s1[i] !== s2[j]) continue
      m1[i] = true
      m2[j] = true
      matches++
      break
    }
  }
  if (!matches) return 0

  let k = 0
  let transpositions = 0
  for (let i = 0; i < s1.length; i++) {
    if (!m1[i]) continue
    while (!m2[k]) k++
    if (s1[i] !== s2[k]) transpositions++
    k++
  }

  const jaro = ((matches / s1.length) + (matches / s2.length) + ((matches - transpositions / 2) / matches)) / 3
  let prefix = 0
  for (let i = 0; i < Math.min(4, s1.length, s2.length); i++) {
    if (s1[i] === s2[i]) prefix++
    else break
  }
  return jaro + prefix * 0.1 * (1 - jaro)
}

function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371
  const dLat = (lat2 - lat1) * Math.PI / 180
  const dLng = (lng2 - lng1) * Math.PI / 180
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLng / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

export function extractParenCode(input = '') {
  const str = String(input || '').trim()
  const match = str.match(/\(([A-Za-z0-9]{1,6})\)\s*$/)
  if (match) return match[1].toUpperCase()
  // Also recover stripped uppercase trailing code from HTML-sanitized labels like "Visakhapatnam VSKP" or "India KYJ"
  const stripped = str.match(/^.+\s+([A-Z0-9]{1,6})\s*$/)
  return stripped ? stripped[1] : null
}

function normalizeQueryText(input = '') {
  return String(input || '')
    .trim()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[.,/\\-]+/g, ' ')
    .replace(/\b(junction|jn|terminus|trm|central|station|airport|intl|international)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

/**
 * Builds a reusable high-speed Transit Search Index over stations, cityGroups & aliases.
 */
export function createTransitResolver({
  stations = [],
  cityGroups = [],
  aliases = [],
  airports = []
} = {}) {
  const byCode = new Map()
  const activeRecords = []
  const cityToPrimaryRail = new Map()
  const aliasToCode = new Map()

  for (const grp of cityGroups) {
    const primary = String(grp.primaryRail || '').toUpperCase()
    if (!primary) continue
    const cityKey = normalizeQueryText(grp.city)
    if (cityKey) cityToPrimaryRail.set(cityKey, primary)
    for (const al of grp.aliases || []) {
      const k = normalizeQueryText(al)
      if (k) cityToPrimaryRail.set(k, primary)
    }
  }

  for (const al of aliases) {
    const current = String(al.currentCode || '').toUpperCase()
    const oldCode = String(al.oldCode || '').toUpperCase()
    const oldName = normalizeQueryText(al.oldName || '')
    const curName = normalizeQueryText(al.currentName || '')
    if (oldCode && current && !aliasToCode.has(oldCode)) aliasToCode.set(oldCode, current)
    if (oldName && current) {
      aliasToCode.set(oldName, current)
      aliasToCode.set(oldName.replace(/\s+/g, ''), current)
    }
    if (curName && current) {
      aliasToCode.set(curName, current)
      aliasToCode.set(curName.replace(/\s+/g, ''), current)
    }
  }

  for (const s of stations) {
    const code = String(s.code || '').trim().toUpperCase()
    if (!code) continue
    byCode.set(code, s)
    if (s.passengerStation === false || s.active === false) continue

    const cleanName = normalizeQueryText(s.name || '')
    const cleanCity = normalizeQueryText(s.city || '')
    const phoneticName = indianPhoneticKey(cleanName)
    const phoneticCity = indianPhoneticKey(cleanCity)
    const cityPrimaryCode = cityToPrimaryRail.get(cleanCity)
    const isCityPrimary = cityPrimaryCode === code
    const isSupersededAlias = aliasToCode.has(code) && aliasToCode.get(code) !== code
    const popBoost = isSupersededAlias
      ? -0.08
      : (isCityPrimary ? 0.14 : (s.isJunction ? 0.08 : (s.cityCluster ? 0.03 : 0)))

    activeRecords.push({
      item: s,
      code,
      lowerCode: code.toLowerCase(),
      cleanName,
      cleanCity,
      tokens: cleanName.split(' ').filter(Boolean),
      phoneticName,
      phoneticCity,
      popBoost
    })
  }

  const airportByIata = new Map()
  for (const a of airports) {
    const iata = String(a.iataCode || '').toUpperCase()
    if (iata) airportByIata.set(iata, a)
  }

  function scoreCandidate(qNorm, qUpper, qPhonetic, rec, userGeo) {
    // 1. Exact code match (prefer active canonical over superseded legacy alias if different)
    if (qUpper === rec.code) return 1.0 + (rec.popBoost < 0 ? -0.05 : 0.05)
    // 2. Exact station name or exact city cluster
    if (qNorm && (qNorm === rec.cleanName || qNorm === rec.cleanCity)) return 0.94 + rec.popBoost
    // 3. Prefix on code or name
    let score = 0
    if (qUpper.length >= 2 && rec.code.startsWith(qUpper)) {
      score = Math.max(score, 0.86 - (rec.code.length - qUpper.length) * 0.02)
    }
    if (qNorm.length >= 3 && rec.cleanName.startsWith(qNorm)) {
      score = Math.max(score, 0.86)
    }
    if (qNorm.length >= 3 && rec.cleanCity.startsWith(qNorm)) {
      score = Math.max(score, 0.82)
    }
    // 4. Token word boundary prefix
    if (qNorm.length >= 3 && rec.tokens.some((t) => t.startsWith(qNorm))) {
      score = Math.max(score, 0.78)
    }
    // 5. Phonetic exact / prefix
    if (qPhonetic.length >= 4 && (rec.phoneticName === qPhonetic || rec.phoneticCity === qPhonetic)) {
      score = Math.max(score, 0.89)
    } else if (qPhonetic.length >= 4 && (rec.phoneticName.startsWith(qPhonetic) || rec.phoneticCity.startsWith(qPhonetic))) {
      score = Math.max(score, 0.76)
    }
    // 6. Damerau-Levenshtein & Jaro-Winkler ONLY when string lengths are reasonably close (eliminates O(N*M) waste)
    if (qNorm.length >= 4 && Math.abs(qNorm.length - rec.cleanName.length) <= 8) {
      const targetStr = rec.cleanName.split(' ')[0] || rec.cleanName
      let dlSim = 0
      if (Math.abs(qNorm.length - targetStr.length) <= 3) {
        const dlDist = damerauLevenshtein(qNorm, targetStr)
        dlSim = 1 - dlDist / Math.max(qNorm.length, targetStr.length)
      }
      const jw = qNorm[0] === rec.cleanName[0] || qNorm[0] === rec.cleanCity[0] ? jaroWinkler(qNorm, rec.cleanName) : 0
      const jwCity = rec.cleanCity && Math.abs(qNorm.length - rec.cleanCity.length) <= 4 ? jaroWinkler(qNorm, rec.cleanCity) : 0
      const phonSim = qPhonetic && rec.phoneticName && Math.abs(qPhonetic.length - rec.phoneticName.length) <= 4 ? jaroWinkler(qPhonetic, rec.phoneticName) : 0
      const blended = Math.max(dlSim * 0.86, jw * 0.88, jwCity * 0.88, phonSim * 0.87)
      if (blended >= 0.68) score = Math.max(score, blended)
    }

    if (score <= 0) return 0
    let finalScore = score + rec.popBoost
    if (userGeo && Number.isFinite(userGeo.lat) && Number.isFinite(userGeo.lng) && rec.item.latitude && rec.item.longitude) {
      const distKm = haversineKm(userGeo.lat, userGeo.lng, rec.item.latitude, rec.item.longitude)
      if (distKm <= 100) finalScore += 0.04 * (1 - distKm / 100)
    }
    return Math.min(1.09, finalScore)
  }

  function search(query = '', { limit = 10, userGeo = null, minScore = 0.66 } = {}) {
    const raw = String(query || '').trim()
    if (!raw) return []

    const parenCode = extractParenCode(raw)
    if (parenCode && byCode.has(parenCode)) {
      return [{ station: byCode.get(parenCode), score: 1.0, matchType: 'paren-code' }]
    }

    const qUpper = raw.toUpperCase()
    const qNorm = normalizeQueryText(raw)
    const qPhonetic = indianPhoneticKey(qNorm)

    const hits = []
    // Direct canonical code
    if (/^[A-Z0-9]{2,6}$/.test(qUpper) && byCode.has(qUpper)) {
      const st = byCode.get(qUpper)
      if (st.passengerStation !== false) hits.push({ station: st, score: 1.04, matchType: 'exact-code' })
    }
    // Historical code / alias or city group
    const mappedFromCity = cityToPrimaryRail.get(qNorm)
    if (mappedFromCity && byCode.has(mappedFromCity)) {
      hits.push({ station: byCode.get(mappedFromCity), score: 1.02, matchType: 'city-cluster' })
    }
    const mappedFromAlias = aliasToCode.get(qUpper) || aliasToCode.get(qNorm)
    if (mappedFromAlias && byCode.has(mappedFromAlias)) {
      hits.push({ station: byCode.get(mappedFromAlias), score: 1.01, matchType: 'historical-alias' })
    }

    for (const rec of activeRecords) {
      const s = scoreCandidate(qNorm, qUpper, qPhonetic, rec, userGeo)
      if (s >= minScore) {
        hits.push({ station: rec.item, score: s, matchType: s >= 0.95 ? 'exact' : 'fuzzy-phonetic' })
      }
    }

    // Deduplicate keeping highest score per station code
    const bestByCode = new Map()
    for (const h of hits) {
      const c = h.station.code
      if (!bestByCode.has(c) || h.score > bestByCode.get(c).score) {
        bestByCode.set(c, h)
      }
    }

    return [...bestByCode.values()]
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
  }

  function resolveStation(input = '', opts = {}) {
    const raw = String(input || '').trim()
    if (!raw) return { resolved: null, code: null, score: 0, matchType: 'empty', ambiguous: false, candidates: [] }

    // 1. Explicit `(CODE)` extraction
    const paren = extractParenCode(raw)
    if (paren) {
      const mapped = aliasToCode.get(paren) || paren
      if (byCode.has(mapped)) {
        const st = byCode.get(mapped)
        return { resolved: st, code: st.code, score: 1.0, matchType: 'paren-code', ambiguous: false, candidates: [st] }
      }
      // If airport IATA passed in parens (e.g. PNQ -> PUNE, AMD -> ADI), resolve via airport -> cityGroup
      if (airportByIata.has(paren)) {
        const ap = airportByIata.get(paren)
        const cityRail = cityToPrimaryRail.get(normalizeQueryText(ap.cityCluster || ap.city || ''))
        if (cityRail && byCode.has(cityRail)) {
          const st = byCode.get(cityRail)
          return { resolved: st, code: st.code, score: 0.97, matchType: 'airport-to-city-rail', ambiguous: false, candidates: [st] }
        }
      }
    }

    const upper = raw.toUpperCase()
    if (/^[A-Z0-9]{2,6}$/.test(upper)) {
      const aliased = aliasToCode.get(upper)
      const target = aliased || upper
      if (byCode.has(target)) {
        const st = byCode.get(target)
        return { resolved: st, code: st.code, score: 1.0, matchType: aliased ? 'legacy-code-alias' : 'exact-code', ambiguous: false, candidates: [st] }
      }
      if (airportByIata.has(upper)) {
        const ap = airportByIata.get(upper)
        const cityRail = cityToPrimaryRail.get(normalizeQueryText(ap.cityCluster || ap.city || ''))
        if (cityRail && byCode.has(cityRail)) {
          const st = byCode.get(cityRail)
          return { resolved: st, code: st.code, score: 0.96, matchType: 'iata-to-city-rail', ambiguous: false, candidates: [st] }
        }
      }
    }

    const qNorm = normalizeQueryText(raw)
    // Historical specific station aliases take precedence over city fallback (e.g. Habibganj -> RKMP, Mughalsarai -> DDU)
    const aliasCode = aliasToCode.get(qNorm) || aliasToCode.get(qNorm.replace(/\s+/g, ''))
    if (aliasCode && byCode.has(aliasCode)) {
      const st = byCode.get(aliasCode)
      return { resolved: st, code: st.code, score: 0.99, matchType: 'historical-alias', ambiguous: false, candidates: [st] }
    }

    const cityPrimary = cityToPrimaryRail.get(qNorm)
    if (cityPrimary && byCode.has(cityPrimary)) {
      const st = byCode.get(cityPrimary)
      return { resolved: st, code: st.code, score: 0.99, matchType: 'city-cluster', ambiguous: false, candidates: [st] }
    }

    const results = search(raw, { ...opts, limit: 5, minScore: 0.72 })
    if (!results.length) {
      return { resolved: null, code: null, score: 0, matchType: 'unresolved', ambiguous: false, candidates: [] }
    }

    const top = results[0]
    const second = results[1]
    const closeTie = Boolean(second && (top.score - second.score) < 0.015 && top.station.city !== second.station.city && top.score < 0.94)
    return {
      resolved: top.station,
      code: top.station.code,
      score: top.score,
      matchType: top.matchType,
      ambiguous: closeTie,
      candidates: results.map((r) => r.station)
    }
  }

  return { search, resolveStation, indianPhoneticKey, damerauLevenshtein, jaroWinkler }
}
