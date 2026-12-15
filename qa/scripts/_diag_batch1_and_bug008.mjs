import fs from 'node:fs'
import { openGtfsDb } from '../../server/services/gtfsService.js'
import { heuristicParseQuery, resolveCityAlias } from '../../server/adapters/aiProvider.js'

console.log('1) DEBUG BUG-004 resolveCityAlias("trains"):', resolveCityAlias('trains'))
console.log('   heuristicParseQuery("trains to Patna next Friday"):', heuristicParseQuery('trains to Patna next Friday'))
console.log('   heuristicParseQuery("ticket chahiye patna ke liye delhi se aaj"):', heuristicParseQuery('ticket chahiye patna ke liye delhi se aaj'))

// 2) DEBUG BUG-008 Impact: How many GTFS stop_times & recorded recovery combinations vanish under strict verified commercial halts?
const db = openGtfsDb()
const row = db.prepare(`
  SELECT
    COUNT(*) AS totalRailStopTimes,
    SUM(CASE WHEN COALESCE(pickup_type, 0) IN (0, 2, 3) AND COALESCE(drop_off_type, 0) IN (0, 2, 3) THEN 1 ELSE 0 END) AS zeroDefaultCount,
    SUM(CASE WHEN pickup_type IS NOT NULL OR drop_off_type IS NOT NULL THEN 1 ELSE 0 END) AS explicitlyFlaggedCount
  FROM stop_times WHERE feed_id='indian-railways'
`).get()
console.log('2) GTFS stop_times commercial flags:', JSON.stringify(row))

const fixtures = JSON.parse(fs.readFileSync('qa/scripts/recorded_api_fixtures.json', 'utf8')).endpoints || {}
let totalCombos = 0, combosWithAllVerifiedHalt = 0, combosWithAnyUndefinedHalt = 0
for (const [u, entry] of Object.entries(fixtures)) {
  if (!u.startsWith('/api/recovery')) continue
  const combos = entry.body?.data?.combinations || []
  for (const c of combos) {
    totalCombos++
    const legs = c.legs || []
    const railLegs = legs.filter(l => String(l.mode || '').toLowerCase() === 'train')
    if (!railLegs.length) {
      combosWithAllVerifiedHalt++
    } else if (railLegs.every(l => l.isCommercialHalt === true || l.commercialHaltVerified === true)) {
      combosWithAllVerifiedHalt++
    } else {
      combosWithAnyUndefinedHalt++
    }
  }
}
console.log('3) Recorded Recovery Combos impact:', JSON.stringify({ totalCombos, combosWithAllVerifiedHalt, combosWithAnyUndefinedHalt, pctDropped: totalCombos ? Number(((combosWithAnyUndefinedHalt / totalCombos) * 100).toFixed(1)) : 0 }))
