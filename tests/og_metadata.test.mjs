import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

describe('12: WhatsApp Link Preview & Open Graph Metadata Suite', () => {
  it('1. index.html contains complete OpenGraph and Twitter card metadata', () => {
    const html = fs.readFileSync(path.resolve('index.html'), 'utf8')

    assert.ok(html.includes('property="og:title"'), 'Must contain og:title')
    assert.ok(html.includes('property="og:description"'), 'Must contain og:description')
    assert.ok(html.includes('property="og:image"'), 'Must contain og:image')
    assert.ok(html.includes('property="og:url"'), 'Must contain og:url')
    assert.ok(html.includes('property="og:image:width" content="1200"'), 'Must specify og:image:width 1200')
    assert.ok(html.includes('property="og:image:height" content="630"'), 'Must specify og:image:height 630')
    assert.ok(html.includes('name="twitter:card" content="summary_large_image"'), 'Must specify summary_large_image')
    assert.ok(html.includes('name="twitter:image"'), 'Must contain twitter:image')
  })

  it('2. OpenGraph preview image exists on disk and is under 300 KB', () => {
    const jpgPath = path.resolve('public/og-image.jpg')
    assert.ok(fs.existsSync(jpgPath), 'public/og-image.jpg must exist')

    const stats = fs.statSync(jpgPath)
    assert.ok(stats.size > 10000, 'Image must not be empty')
    assert.ok(stats.size < 300 * 1024, `Image must be under 300 KB for WhatsApp preview (actual: ${(stats.size / 1024).toFixed(1)} KB)`)
  })

  it('3. og:image is an absolute HTTPS URL', () => {
    const html = fs.readFileSync(path.resolve('index.html'), 'utf8')
    const match = html.match(/<meta\s+property="og:image"\s+content="([^"]+)"/)
    assert.ok(match, 'Must match og:image meta tag')
    assert.ok(match[1].startsWith('https://'), `og:image must be an absolute HTTPS URL (got: ${match[1]})`)
    assert.ok(match[1].endsWith('/og-image.jpg') || match[1].endsWith('/og-image.png'), 'Must reference og-image file')
  })
})
