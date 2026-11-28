import fs from 'node:fs'
import path from 'node:path'

const ROOT = process.cwd()

function walkDir(dir, callback) {
  const files = fs.readdirSync(dir, { withFileTypes: true })
  for (const f of files) {
    const fullPath = path.join(dir, f.name)
    if (f.isDirectory()) {
      if (!['node_modules', '.git', 'dist', '.vercel'].includes(f.name)) {
        walkDir(fullPath, callback)
      }
    } else {
      callback(fullPath)
    }
  }
}

console.log('=== PRE-LAUNCH SCANNER ===\n')

// 1. Search for localhost / 127.0.0.1 in src/
const localhostHits = []
walkDir(path.join(ROOT, 'src'), (file) => {
  if (/\.(jsx?|tsx?|css|html)$/.test(file)) {
    const content = fs.readFileSync(file, 'utf8')
    const lines = content.split('\n')
    lines.forEach((line, idx) => {
      if (/(localhost|127\.0\.0\.1)/i.test(line) && !line.includes('travelmate.local')) {
        localhostHits.push({ file: path.relative(ROOT, file), line: idx + 1, text: line.trim() })
      }
    })
  }
})
console.log(`1. Localhost in src/ (target: 0 in production UI): ${localhostHits.length} hits`)
localhostHits.forEach(h => console.log(`   ${h.file}:${h.line} -> ${h.text}`))

// 2. Search for http:// (mixed content) in src/ and public/
const httpHits = []
const scanDirs = [path.join(ROOT, 'src'), path.join(ROOT, 'public'), path.join(ROOT, 'index.html')]
scanDirs.forEach(target => {
  if (fs.existsSync(target)) {
    if (fs.statSync(target).isDirectory()) {
      walkDir(target, (file) => {
        if (/\.(jsx?|tsx?|html|json|webmanifest)$/.test(file)) {
          const content = fs.readFileSync(file, 'utf8')
          const lines = content.split('\n')
          lines.forEach((line, idx) => {
            // exclude xml namespaces (http://www.w3.org) and schemas
            if (/http:\/\//i.test(line) && !/http:\/\/(www\.w3\.org|schemas\.sitemap\.org|127\.0\.0\.1|localhost)/.test(line)) {
              httpHits.push({ file: path.relative(ROOT, file), line: idx + 1, text: line.trim() })
            }
          })
        }
      })
    } else {
      const content = fs.readFileSync(target, 'utf8')
      content.split('\n').forEach((line, idx) => {
        if (/http:\/\//i.test(line) && !/http:\/\/(www\.w3\.org|schemas\.sitemap\.org|127\.0\.0\.1|localhost)/.test(line)) {
          httpHits.push({ file: path.relative(ROOT, target), line: idx + 1, text: line.trim() })
        }
      })
    }
  }
})
console.log(`\n2. Mixed Content (http://) hits: ${httpHits.length}`)
httpHits.forEach(h => console.log(`   ${h.file}:${h.line} -> ${h.text}`))

// 3. Extract all links (href, NavLink, Link, window.open)
const links = []
walkDir(path.join(ROOT, 'src'), (file) => {
  if (/\.(jsx?|tsx?)$/.test(file)) {
    const content = fs.readFileSync(file, 'utf8')
    const regex = /(href=["']([^"']+)["']|to=["']([^"']+)["']|window\.open\((['"])([^'"]+)\4)/g
    let match
    while ((match = regex.exec(content)) !== null) {
      const target = match[2] || match[3] || match[5]
      links.push({ file: path.relative(ROOT, file), link: target })
    }
  }
})
console.log(`\n3. Total Links found across src/: ${links.length}`)
const internalRoutes = new Set()
const externalUrls = new Set()
const specialLinks = new Set()
links.forEach(l => {
  if (l.link.startsWith('/') || l.link.startsWith('#')) internalRoutes.add(l.link)
  else if (l.link.startsWith('http://') || l.link.startsWith('https://')) externalUrls.add(l.link)
  else specialLinks.add(l.link)
})
console.log(`   Internal routes (${internalRoutes.size}):`, Array.from(internalRoutes))
console.log(`   External URLs (${externalUrls.size}):`, Array.from(externalUrls))
console.log(`   Special links (tel/sms/wa) (${specialLinks.size}):`, Array.from(specialLinks))

// 4. Check 100vh occurrences in src/
const vhHits = []
walkDir(path.join(ROOT, 'src'), (file) => {
  if (/\.(jsx?|tsx?|css)$/.test(file)) {
    const content = fs.readFileSync(file, 'utf8')
    content.split('\n').forEach((line, idx) => {
      if (/100vh/i.test(line) && !/100dvh/i.test(line)) {
        vhHits.push({ file: path.relative(ROOT, file), line: idx + 1, text: line.trim() })
      }
    })
  }
})
console.log(`\n4. 100vh vs 100dvh occurrences (iOS Safari address bar quirk): ${vhHits.length}`)
vhHits.forEach(h => console.log(`   ${h.file}:${h.line} -> ${h.text}`))
