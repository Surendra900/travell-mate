#!/usr/bin/env node
/**
 * India_GTFS Selective Downloader, SHA-256 Verifier, Expiry Quarantine & DATA_SOURCES.md Generator (G1)
 * Usage:
 *   node scripts/gtfs/fetch.mjs                 (fetches curated active feeds, quarantines expired ones)
 *   node scripts/gtfs/fetch.mjs --all           (fetches all non-expired feeds)
 *   node scripts/gtfs/fetch.mjs --feed=indian-railways
 */
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '../..')
const GTFS_DIR = path.join(ROOT, 'data/gtfs')
const RAW_DIR = path.join(GTFS_DIR, 'raw')
const UNPACKED_DIR = path.join(GTFS_DIR, 'unpacked')
const FEEDS_MANIFEST_URL = 'https://raw.githubusercontent.com/reclaimchennai/India_GTFS/main/feeds.json'

export const CURATED_FEED_IDS = [
  'indian-railways',
  'apsrtc',
  'tgsrtc',
  'delhi',
  'delhi-rrts',
  'delhi-suburban',
  'mumbai',
  'mumbai-suburban',
  'bengaluru',
  'chennai-metro',
  'chennai-suburban',
  'mtc',
  'hyderabad',
  'kolkata',
  'kolkata-metro',
  'kolkata-suburban',
  'kochi',
  'thiruvananthapuram'
]

function todayIstYmd() {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date())
  const m = Object.fromEntries(parts.map((p) => [p.type, p.value]))
  return `${m.year}${m.month}${m.day}`
}

function sha256File(filePath) {
  const hash = crypto.createHash('sha256')
  hash.update(fs.readFileSync(filePath))
  return hash.digest('hex')
}

async function fetchManifest() {
  fs.mkdirSync(GTFS_DIR, { recursive: true })
  const localManifest = path.join(GTFS_DIR, 'feeds.json')
  try {
    const res = await fetch(FEEDS_MANIFEST_URL, { cache: 'no-store' })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const text = await res.text()
    const json = JSON.parse(text)
    fs.writeFileSync(localManifest, text, 'utf8')
    return json
  } catch (err) {
    if (fs.existsSync(localManifest)) {
      console.warn(`Remote feeds.json unreachable (${err.message}); using cached data/gtfs/feeds.json`)
      return JSON.parse(fs.readFileSync(localManifest, 'utf8'))
    }
    throw err
  }
}

async function downloadFeedZip(feed, destZip) {
  const urls = [feed.download, feed.mirror].filter(Boolean)
  let lastErr = null
  for (const url of urls) {
    try {
      const res = await fetch(url, { cache: 'no-store' })
      if (!res.ok) throw new Error(`HTTP ${res.status} from ${url}`)
      const buf = Buffer.from(await res.arrayBuffer())
      const digest = crypto.createHash('sha256').update(buf).digest('hex')
      if (feed.sha256 && digest.toLowerCase() !== String(feed.sha256).toLowerCase()) {
        throw new Error(`SHA-256 mismatch for ${feed.id}: expected ${feed.sha256}, got ${digest}`)
      }
      fs.writeFileSync(destZip, buf)
      return { url, bytes: buf.length, sha256: digest }
    } catch (err) {
      lastErr = err
    }
  }
  throw lastErr || new Error(`No download URL for ${feed.id}`)
}

function unpackZip(zipPath, targetDir) {
  if (fs.existsSync(targetDir)) fs.rmSync(targetDir, { recursive: true, force: true })
  fs.mkdirSync(targetDir, { recursive: true })
  try {
    execFileSync('tar', ['-xf', zipPath, '-C', targetDir], { stdio: 'pipe' })
  } catch {
    execFileSync('python', ['-m', 'zipfile', '-e', zipPath, targetDir], { stdio: 'pipe' })
  }
  // Flatten nested single directory if zip contained a subfolder
  const entries = fs.readdirSync(targetDir, { withFileTypes: true })
  if (entries.length === 1 && entries[0].isDirectory()) {
    const nested = path.join(targetDir, entries[0].name)
    for (const f of fs.readdirSync(nested)) {
      fs.renameSync(path.join(nested, f), path.join(targetDir, f))
    }
    fs.rmdirSync(nested)
  }
}

function writeDataSourcesDoc(manifest, activeIds, quarantineRecords, todayYmd) {
  const docPath = path.join(ROOT, 'docs/DATA_SOURCES.md')
  fs.mkdirSync(path.dirname(docPath), { recursive: true })

  const lines = [
    '# TravelMate AI — Official GTFS & Open Data Attribution Registry (G1)',
    '',
    `Generated: ${new Date().toISOString()} (IST Reference Date: ${todayYmd})`,
    'Upstream Manifest: https://github.com/reclaimchennai/India_GTFS (`feeds.json`)',
    '',
    '> [!IMPORTANT]',
    '> **Commercial Licence Policy (Override Rule 4):** Feeds where `source.licence` is `null` in `India_GTFS` (`"none stated"`) MUST NOT be treated as unrestricted commercial redistribution without operator confirmation. TravelMate uses these feeds strictly for internal schedule verification/display with clear attribution and flags them in diagnostics until operator clearance is recorded.',
    '',
    '## Active Local GTFS Backbone Feeds',
    '',
    '| Feed ID | Name | Modes | Licence Status | Service Window | Stops | Routes | Trips | SHA-256 (prefix) | Status |',
    '|---|---|---|---|---|---:|---:|---:|---|---|'
  ]

  const byId = new Map((manifest.feeds || []).map((f) => [f.id, f]))
  for (const id of activeIds) {
    const f = byId.get(id)
    if (!f) continue
    const licence = f.source?.licence ? `${f.source.licence}` : '**NONE STATED (`null`) — operator confirmation needed before commercial redistribution**'
    const windowStr = `${f.service_start || '?'} - ${f.service_end || '?'}`
    const shaShort = f.sha256 ? `\`${f.sha256.slice(0, 12)}\`` : 'unverified'
    lines.push(`| \`${f.id}\` | ${f.name} | ${(f.modes || []).join(', ')} | ${licence} | ${windowStr} | ${f.stops ?? '-'} | ${f.routes ?? '-'} | ${f.trips ?? '-'} | ${shaShort} | ACTIVE |`)
  }

  lines.push('', '## Quarantined / Expired Feeds (Excluded from Active Routing)', '')
  lines.push('| Feed ID | Name | Service End | Reason | Licence Status |')
  lines.push('|---|---|---|---|---|')
  for (const q of quarantineRecords) {
    const licence = q.source?.licence || 'NONE STATED (`null`)'
    lines.push(`| \`${q.id}\` | ${q.name} | ${q.service_end || 'unknown'} | ${q.quarantineReason} | ${licence} |`)
  }

  lines.push('', '## Live GTFS-Realtime & Open Feeds', '')
  lines.push('- **reclaim.city RT Feeds:** `https://maps.reclaim.city/<network>/rt/{vehicle_positions.json,trip_updates.json,status.json}` (polled every 20-30s with frozen-feed detection against `status.json`).')
  lines.push('- **Delhi Open Transit Data (OTD):** `https://otd.delhi.gov.in/api/realtime/VehiclePositions.pb` (Government of NCT Delhi OTD licence with attributed `DELHI_OTD_API_KEY`).')
  lines.push('')

  fs.writeFileSync(docPath, lines.join('\n'), 'utf8')
}

export async function runFetch({ allNonExpired = false, singleFeedId = null } = {}) {
  fs.mkdirSync(RAW_DIR, { recursive: true })
  fs.mkdirSync(UNPACKED_DIR, { recursive: true })

  const manifest = await fetchManifest()
  const todayYmd = todayIstYmd()
  const allFeeds = Array.isArray(manifest.feeds) ? manifest.feeds : []

  const quarantineRecords = []
  for (const f of allFeeds) {
    const end = String(f.service_end || '').replace(/\D/g, '')
    if (end && end < todayYmd) {
      quarantineRecords.push({
        id: f.id,
        name: f.name,
        service_end: f.service_end,
        source: f.source,
        quarantineReason: `Expired service window (${f.service_end} < ${todayYmd})`
      })
    }
  }
  fs.writeFileSync(path.join(GTFS_DIR, '_quarantine.json'), JSON.stringify({ checkedAt: new Date().toISOString(), todayYmd, quarantined: quarantineRecords }, null, 2))

  const expiredIds = new Set(quarantineRecords.map((q) => q.id))
  const targetFeeds = allFeeds.filter((f) => {
    if (expiredIds.has(f.id)) return false
    if (singleFeedId) return f.id === singleFeedId
    if (allNonExpired) return true
    return CURATED_FEED_IDS.includes(f.id)
  })

  const fetchedSummary = []
  for (const f of targetFeeds) {
    const zipPath = path.join(RAW_DIR, `${f.id}.zip`)
    const outDir = path.join(UNPACKED_DIR, f.id)
    let action = 'cached-sha-match'
    if (!fs.existsSync(zipPath) || (f.sha256 && sha256File(zipPath).toLowerCase() !== String(f.sha256).toLowerCase())) {
      await downloadFeedZip(f, zipPath)
      action = 'downloaded'
      unpackZip(zipPath, outDir)
    } else if (!fs.existsSync(outDir)) {
      unpackZip(zipPath, outDir)
      action = 'unpacked'
    }
    fetchedSummary.push({ id: f.id, action, bytes: f.bytes, sha256: f.sha256?.slice(0, 12), serviceEnd: f.service_end })
  }

  writeDataSourcesDoc(manifest, targetFeeds.map((f) => f.id), quarantineRecords, todayYmd)
  return { todayYmd, fetched: fetchedSummary, quarantined: quarantineRecords }
}

if (import.meta.url === `file://${process.argv[1].replace(/\\/g, '/')}` || process.argv[1]?.endsWith('fetch.mjs')) {
  const allNonExpired = process.argv.includes('--all')
  const feedArg = process.argv.find((a) => a.startsWith('--feed='))?.split('=')[1] || null
  runFetch({ allNonExpired, singleFeedId: feedArg })
    .then((res) => {
      console.log(`GTFS Fetch complete (IST ${res.todayYmd}): ${res.fetched.length} active feeds ready, ${res.quarantined.length} expired feeds quarantined.`)
      console.table(res.fetched)
      if (res.quarantined.length) {
        console.log('Quarantined expired feeds:', res.quarantined.map((q) => `${q.id} (ended ${q.service_end})`).join(', '))
      }
    })
    .catch((err) => {
      console.error('gtfs:fetch failed:', err)
      process.exit(1)
    })
}
