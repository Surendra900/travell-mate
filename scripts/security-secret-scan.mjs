#!/usr/bin/env node
/**
 * Zero-Secret Build, Source, Docs & Diagnostics Leak Scanner (Rule 1, V3)
 * Verifies in-memory that zero secret values (>= 12 chars) from `.env.local` appear
 * in `dist/`, `src/`, `api/`, `server/`, `docs/`, `tests/`, `.env.example`, or redacted diagnostics.
 * NEVER prints any secret value.
 */
import fs from 'node:fs'
import path from 'node:path'
import { getServerConfig, getRedactedConfigSummary } from '../server/config/envConfig.js'
import { getFailoverDiagnosticsSnapshot } from '../server/adapters/failoverManager.js'

const ROOT = process.cwd()

function collectFiles(dir, exts) {
  const out = []
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'data') continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...collectFiles(full, exts))
    else if (!exts || exts.some((e) => entry.name.endsWith(e))) out.push(full)
  }
  return out
}

function main() {
  const cfg = getServerConfig({ forceDiskScan: true, reload: true })
  const secretEntries = []
  for (const list of Object.values(cfg.pools)) {
    for (const item of list) {
      if (item.value && item.value.length >= 12) {
        secretEntries.push({ keyLabel: item.keyLabel, value: item.value })
      }
    }
  }
  if (cfg.endpoints.upstashToken && cfg.endpoints.upstashToken.length >= 12) {
    secretEntries.push({ keyLabel: 'cache_upstash/token', value: cfg.endpoints.upstashToken })
  }
  if (cfg.security.clerkSecretKey && cfg.security.clerkSecretKey.length >= 12) {
    secretEntries.push({ keyLabel: 'auth_clerk/secret', value: cfg.security.clerkSecretKey })
  }

  const scanTargets = [
    ...collectFiles(path.join(ROOT, 'dist')),
    ...collectFiles(path.join(ROOT, 'src')),
    ...collectFiles(path.join(ROOT, 'api')),
    ...collectFiles(path.join(ROOT, 'server')),
    ...collectFiles(path.join(ROOT, 'docs')),
    ...collectFiles(path.join(ROOT, 'tests')),
    ...collectFiles(path.join(ROOT, 'scripts')),
    path.join(ROOT, '.env.example'),
    path.join(ROOT, '.env.local.example')
  ].filter((f) => fs.existsSync(f))

  const findings = []
  for (const file of scanTargets) {
    const content = fs.readFileSync(file, 'utf8')
    for (const s of secretEntries) {
      if (content.includes(s.value)) {
        findings.push({ file: path.relative(ROOT, file), leakedKeyLabel: s.keyLabel })
      }
    }
  }

  const diagPayload = JSON.stringify({
    redacted: getRedactedConfigSummary({ forceDiskScan: true }),
    snapshot: getFailoverDiagnosticsSnapshot()
  })
  for (const s of secretEntries) {
    if (diagPayload.includes(s.value)) {
      findings.push({ file: 'diagnostics_json_payload', leakedKeyLabel: s.keyLabel })
    }
  }

  console.log(`Zero-Secret Scan checked ${scanTargets.length} files + diagnostics against ${secretEntries.length} configured secrets.`)
  if (findings.length > 0) {
    console.error('SECURITY VIOLATION — Secret leaked in:', findings)
    process.exit(1)
  }
  console.log('ZERO SECRETS LEAKED: PASS')
}

main()
