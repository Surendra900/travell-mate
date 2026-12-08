#!/usr/bin/env node
/**
 * Differential GTFS Refresh, Calendar Expiry Guard & Rollback (G7)
 * Usage:
 *   npm run gtfs:refresh            (checks remote feeds.json diffs, warns if expiring <= 14d, updates changed feeds)
 *   npm run gtfs:refresh -- --rollback
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
import { runFetch, CURATED_FEED_IDS } from './fetch.mjs'
import { runIngest } from './ingest.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '../..')
const GTFS_DIR = path.join(ROOT, 'data/gtfs')
const DB_PATH = path.join(GTFS_DIR, 'gtfs.db')
const BACKUP_DIR = path.join(GTFS_DIR, 'backups')

function ymdAddDays(days) {
  const dt = new Date(Date.now() + days * 86_400_000)
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(dt)
  const m = Object.fromEntries(parts.map((p) => [p.type, p.value]))
  return `${m.year}${m.month}${m.day}`
}

async function rollback() {
  if (!fs.existsSync(BACKUP_DIR)) {
    throw new Error('No GTFS backup directory found to roll back to.')
  }
  const backups = fs.readdirSync(BACKUP_DIR).filter((f) => f.endsWith('.db')).sort()
  if (!backups.length) throw new Error('No GTFS snapshot backups available.')
  const latest = path.join(BACKUP_DIR, backups[backups.length - 1])
  fs.copyFileSync(latest, DB_PATH)
  console.log(`Rolled back gtfs.db to snapshot ${backups[backups.length - 1]}`)
}

async function refresh() {
  if (process.argv.includes('--rollback')) return rollback()

  const existingShas = new Map()
  if (fs.existsSync(DB_PATH)) {
    const db = new DatabaseSync(DB_PATH, { readOnly: true })
    for (const row of db.prepare('SELECT feed_id, sha256, service_end FROM gtfs_feeds').all()) {
      existingShas.set(row.feed_id, row)
    }
    db.close()
  }

  const fetchOut = await runFetch({ allNonExpired: false })
  const manifest = JSON.parse(fs.readFileSync(path.join(GTFS_DIR, 'feeds.json'), 'utf8'))
  const warnBoundary = ymdAddDays(14)

  const expiringSoon = []
  const changed = []
  for (const f of manifest.feeds || []) {
    if (!CURATED_FEED_IDS.includes(f.id)) continue
    const prev = existingShas.get(f.id)
    if (!prev || prev.sha256 !== f.sha256) changed.push(f.id)
    if (f.service_end && f.service_end <= warnBoundary) {
      expiringSoon.push({ id: f.id, service_end: f.service_end })
    }
  }

  if (expiringSoon.length) {
    console.warn('WARNING: GTFS feeds expiring within 14 days:', expiringSoon)
  }

  if (changed.length || !fs.existsSync(DB_PATH)) {
    console.log(`Re-ingesting GTFS SQLite database (changed/new feeds: ${changed.length ? changed.join(', ') : 'initial build'})...`)
    const ingestOut = await runIngest()
    console.log(`Refresh complete (${ingestOut.datasetVersion}).`)
  } else {
    console.log('All curated GTFS feeds match current SHA-256 digests; no re-ingestion needed.')
  }
}

refresh().catch((err) => {
  console.error('gtfs:refresh failed:', err)
  process.exit(1)
})
