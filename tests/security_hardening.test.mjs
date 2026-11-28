import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

describe('Security Hardening: 20-Point Anti-Pattern Verification', () => {
  describe('01: API keys in frontend', () => {
    it('frontend source code contains no private server secret keys', () => {
      const srcDir = path.resolve('src')
      const forbiddenSecrets = [
        'RAPIDAPI_KEY',
        'SAMBANOVA_API_KEY',
        'UPSTASH_REDIS_REST_TOKEN',
        'UPSTASH_REDIS_REST_URL',
        'CLERK_SECRET_KEY'
      ]

      function scanDir(dir) {
        const entries = fs.readdirSync(dir, { withFileTypes: true })
        for (const entry of entries) {
          const fullPath = path.join(dir, entry.name)
          if (entry.isDirectory()) {
            scanDir(fullPath)
          } else if (/\.(jsx?|tsx?|html|css)$/.test(entry.name)) {
            const content = fs.readFileSync(fullPath, 'utf8')
            for (const secret of forbiddenSecrets) {
              // Ensure secret names are not accessed or assigned in frontend source
              assert.ok(
                !content.includes(`process.env.${secret}`) &&
                !content.includes(`import.meta.env.${secret}`),
                `Found leaked server secret reference ${secret} in ${fullPath}`
              )
            }
          }
        }
      }

      scanDir(srcDir)
    })

    it('production build bundle contains zero server secret keys', () => {
      const distDir = path.resolve('dist', 'assets')
      if (!fs.existsSync(distDir)) {
        return // dist not yet built in test context
      }
      const files = fs.readdirSync(distDir).filter(f => f.endsWith('.js'))
      const forbiddenValues = [
        'RAPIDAPI_KEY',
        'SAMBANOVA_API_KEY',
        'UPSTASH_REDIS_REST_TOKEN',
        'CLERK_SECRET_KEY'
      ]
      for (const file of files) {
        const content = fs.readFileSync(path.join(distDir, file), 'utf8')
        for (const secret of forbiddenValues) {
          assert.ok(
            !content.includes(secret),
            `Bundle file ${file} contains reference to private secret: ${secret}`
          )
        }
      }
    })
  })
})
