import fs from 'node:fs'

const fixtures = JSON.parse(fs.readFileSync('qa/scripts/recorded_api_fixtures.json', 'utf8')).endpoints || {}
const report = JSON.parse(fs.readFileSync('qa/evidence/v7_spot_check_report.json', 'utf8'))

console.log('=== RAW /api/recovery & /api/trains /flights /buses DEEP DATA AUDIT ===')
for (const [k, v] of Object.entries(fixtures)) {
  if (!k.startsWith('/api/recovery') && !k.startsWith('/api/trains/search') && !k.startsWith('/api/flights/search') && !k.startsWith('/api/buses/search')) continue
  const b = v.body || {}
  if (k.startsWith('/api/recovery') && b.data) {
    const d = b.data
    const lists = ['multimodalRoutes', 'combinations', 'itineraries', 'routes', 'tierRecommendations', 'splitRoutes'].filter(x => d[x])
    console.log(`\n[RECOVERY ${v.status}] ${k}`)
    console.log('  data keys:', Object.keys(d).join(', '))
    for (const lk of lists) {
      const val = d[lk]
      if (Array.isArray(val)) {
        console.log(`  ${lk}: count=${val.length}`)
        for (const item of val.slice(0, 5)) {
          const legs = (item.legs || []).map(l => `${l.mode}:${l.service}(fare=${l.fare},src=${l.fareSource},prov=${l.provenance},dep=${l.depart},arr=${l.arrive},dayOff=${l.dayOffset},halt=${l.isCommercialHalt})`).join(' -> ')
          console.log(`    - [${item.combinationPair || item.tier || 'combo'}] totalFare=${item.totalFare} formatted="${item.fareFormatted}" | ${legs}`)
        }
      } else if (val && typeof val === 'object') {
        console.log(`  ${lk}: keys=${Object.keys(val).join(',')}`)
      }
    }
  }
}
