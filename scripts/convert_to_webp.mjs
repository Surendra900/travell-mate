import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'

async function convertImages() {
  const browser = await chromium.launch({ headless: true })
  const page = await browser.newPage()

  const files = [
    { src: 'public/icons/icon-192.png', dest: 'public/icons/icon-192.webp' },
    { src: 'public/icons/icon-512.png', dest: 'public/icons/icon-512.webp' },
    { src: 'public/travelmate-qr.png', dest: 'public/travelmate-qr.webp' }
  ]

  for (const f of files) {
    const absSrc = path.resolve(f.src)
    if (!fs.existsSync(absSrc)) continue

    const base64Src = fs.readFileSync(absSrc).toString('base64')
    const webpBase64 = await page.evaluate(async (b64) => {
      return new Promise((resolve) => {
        const img = new Image()
        img.onload = () => {
          const canvas = document.createElement('canvas')
          canvas.width = img.width
          canvas.height = img.height
          const ctx = canvas.getContext('2d')
          ctx.drawImage(img, 0, 0)
          resolve(canvas.toDataURL('image/webp', 0.85))
        }
        img.src = `data:image/png;base64,${b64}`
      })
    }, base64Src)

    const buffer = Buffer.from(webpBase64.split(',')[1], 'base64')
    fs.writeFileSync(path.resolve(f.dest), buffer)
    const srcSize = fs.statSync(absSrc).size
    const destSize = buffer.length
    console.log(`${f.src} (${srcSize} B) -> ${f.dest} (${destSize} B) [saved ${Math.round((1 - destSize / srcSize) * 100)}%]`)
  }

  await browser.close()
}

convertImages().catch(console.error)
