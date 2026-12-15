import fs from 'node:fs'
const d = JSON.parse(fs.readFileSync('qa/evidence/v2_v4_results.json', 'utf8'))
console.log('SUMMARY:', JSON.stringify(d.summary))
for (const r of d.rows.filter(x => x.result !== 'PASS')) {
  console.log(`[${r.result}] ${r.id} | ${r.area} | ${r.actual}`)
}
