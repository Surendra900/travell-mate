import { execSync } from 'node:child_process'

const STEPS = [
  { name: 'V1 Coverage Map', cmd: 'node qa/scripts/v1_build_coverage_map.mjs' },
  { name: 'V3 Clerk Auth Journey', cmd: 'node qa/scripts/v3_auth_journey.mjs' },
  { name: 'V7 Data Spot-Checks (Live Capture)', cmd: 'node qa/scripts/v7_data_spot_checks.mjs' },
  { name: 'V7 Deep Payload Audit', cmd: 'node qa/scripts/v7_deep_audit.mjs' },
  { name: 'V2 & V4 Personas & Feature Matrix', cmd: 'node qa/scripts/v2_v4_feature_matrix.mjs' },
  { name: 'V5 Seeded Exploratory Explorer (0 Upstream Calls)', cmd: 'node qa/scripts/v5_seeded_explorer.mjs' },
  { name: 'V6 Non-Functional Audit (axe, Lighthouse, Security, SEO, UX)', cmd: 'node qa/scripts/v6_nonfunctional_audit.mjs' }
]

console.log('Ensure local dev server is running on http://127.0.0.1:5173 before running this suite.\n')

for (const step of STEPS) {
  console.log(`\n=== Running: ${step.name} ===`)
  try {
    execSync(step.cmd, { stdio: 'inherit' })
  } catch (err) {
    console.error(`[WARN] Step "${step.name}" exited non-zero: ${err.message}`)
  }
}
console.log('\nQA Suite complete. Inspect /qa/BUG_REPORT.md, /qa/READINESS_REPORT.md, and /qa/report/index.html.')
