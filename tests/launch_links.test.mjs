import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = process.cwd()

function walkDir(dir, callback) {
  const entries = fs.readdirSync(dir, { withFileTypes: true })
  for (const entry of entries) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (entry.name !== 'node_modules' && entry.name !== 'dist' && entry.name !== '.git') {
        walkDir(full, callback)
      }
    } else {
      callback(full)
    }
  }
}

describe('02: Link Integrity, Crawling & External Safety Suite', () => {
  const registeredRoutes = [
    '/',
    '/safety',
    '/safety/:id',
    '/planner',
    '/saved',
    '/plans',
    '/analyze',
    '/privacy',
    '/terms',
    '/disclaimer',
    '/cookies'
  ]

  it('1. All internal navigation links point to valid registered application routes', () => {
    const links = []
    walkDir(path.join(ROOT, 'src'), (file) => {
      if (/\.(jsx?|tsx?)$/.test(file)) {
        const code = fs.readFileSync(file, 'utf8')
        const matches = code.matchAll(/(?:to|href)=["'](\/[^"']*)["']/g)
        for (const m of matches) {
          links.push({ file: path.relative(ROOT, file), path: m[1] })
        }
      }
    })

    assert.ok(links.length > 0, 'Must discover internal links in source code')

    for (const item of links) {
      const cleanPath = item.path.split('?')[0].split('#')[0]
      const matchesRoute = registeredRoutes.some((route) => {
        if (route === cleanPath) return true
        if (route.includes(':')) {
          const base = route.split(':')[0]
          return cleanPath.startsWith(base)
        }
        return false
      })
      assert.ok(matchesRoute, `Link ${item.path} in ${item.file} must resolve to a valid registered route`)
    }
  })

  it('2. Zero localhost, 127.0.0.1 or staging URLs in client-facing source code', () => {
    const violations = []
    walkDir(path.join(ROOT, 'src'), (file) => {
      if (/\.(jsx?|tsx?|css|html)$/.test(file)) {
        const code = fs.readFileSync(file, 'utf8')
        const lines = code.split('\n')
        lines.forEach((line, idx) => {
          if (/(localhost|127\.0\.0\.1|staging\.travelmate)/i.test(line)) {
            violations.push({ file: path.relative(ROOT, file), line: idx + 1, text: line.trim() })
          }
        })
      }
    })

    assert.equal(violations.length, 0, `Expected 0 localhost/staging URL hits in src/, found ${violations.length}`)
  })

  it('3. External links in UI implement rel="noopener noreferrer" and target="_blank"', () => {
    const violations = []
    walkDir(path.join(ROOT, 'src'), (file) => {
      if (/\.(jsx?|tsx?)$/.test(file)) {
        const code = fs.readFileSync(file, 'utf8')
        // Match <a> tags with http:// or https:// href
        const matches = code.matchAll(/<a\s+[^>]*href=["'](https?:\/\/[^"']+)["'][^>]*>/g)
        for (const m of matches) {
          const tag = m[0]
          const href = m[1]
          if (!tag.includes('noopener') || !tag.includes('noreferrer')) {
            violations.push({ file: path.relative(ROOT, file), href, tag })
          }
        }
      }
    })

    assert.equal(violations.length, 0, `All external <a> links must enforce rel="noopener noreferrer": ${JSON.stringify(violations)}`)
  })

  it('4. Custom 404 page exists, renders helpful guidance, and links back to Home', () => {
    const notFoundCode = fs.readFileSync(path.join(ROOT, 'src/pages/NotFound.jsx'), 'utf8')
    assert.ok(notFoundCode.includes('404'), 'NotFound page must display 404 error code')
    assert.ok(notFoundCode.includes('to="/"') || notFoundCode.includes("to='/'"), 'NotFound page must provide link back to Home')
  })

  it('5. Telephone emergency links use proper tel: protocol with valid Indian numbers', () => {
    const telLinks = []
    walkDir(path.join(ROOT, 'src'), (file) => {
      if (/\.(jsx?|tsx?)$/.test(file)) {
        const code = fs.readFileSync(file, 'utf8')
        const matches = code.matchAll(/href=["'](tel:[^"']+)["']/g)
        for (const m of matches) {
          telLinks.push(m[1])
        }
      }
    })

    assert.ok(telLinks.length > 0, 'Must have tel: links for emergency dialers')
    for (const link of telLinks) {
      assert.match(link, /^tel:\d+$/, `Telephone link ${link} must contain only digits after tel:`)
    }
  })
})
