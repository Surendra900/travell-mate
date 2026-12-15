import fs from 'node:fs'
const f = JSON.parse(fs.readFileSync('qa/scripts/recorded_api_fixtures.json', 'utf8')).endpoints
const fk = Object.keys(f).find(k => k.startsWith('/api/flights/search') && f[k].body?.results?.length)
console.log('=== SAMPLE FLIGHT ===', fk)
console.log(JSON.stringify(f[fk].body.results[0], null, 2))
const fk2 = '/api/flights/search?from=KYJ&to=VSKP&date=2027-01-08&adults=1&passengers=1&airline=All'
if (f[fk2]?.body?.results?.[0]) {
  console.log('=== SAMPLE KYJ->VSKP FLIGHT ===')
  console.log(JSON.stringify(f[fk2].body.results[0], null, 2))
}
