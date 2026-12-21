import { existsSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

function applyServerEnv(env) {
  Object.entries(env).forEach(([key, value]) => {
    if (process.env[key] === undefined) process.env[key] = value
  })
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    req.on('data', (chunk) => chunks.push(chunk))
    req.on('end', () => {
      if (!chunks.length) return resolve(undefined)
      const text = Buffer.concat(chunks).toString('utf8')
      try { resolve(JSON.parse(text)) } catch { resolve(text) }
    })
    req.on('error', reject)
  })
}

function createLocalApiResponse(res) {
  let statusCode = 200
  return {
    status(code) { statusCode = code; return this },
    setHeader(name, value) { res.setHeader(name, value); return this },
    json(payload) {
      if (res.writableEnded) return
      res.statusCode = statusCode
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.end(JSON.stringify(payload))
    },
    send(payload) {
      if (res.writableEnded) return
      res.statusCode = statusCode
      if (typeof payload === 'object') {
        res.setHeader('Content-Type', 'application/json; charset=utf-8')
        res.end(JSON.stringify(payload))
      } else {
        res.end(String(payload ?? ''))
      }
    }
  }
}

function localServerlessApiPlugin() {
  return {
    name: 'travelmate-local-serverless-api',
    configureServer(server) {
      const apiRoot = path.resolve(server.config.root, 'api')
      server.middlewares.use('/api', async (req, res, next) => {
        try {
          const requestUrl = new URL(req.url || '/', 'http://travelmate.local')
          const apiPath = requestUrl.pathname.startsWith('/api/')
            ? requestUrl.pathname.slice('/api'.length)
            : requestUrl.pathname
          const cleanPath = apiPath.replace(/^\/+/, '')
          if (!cleanPath) return next()

          let apiFile = path.resolve(apiRoot, `${cleanPath}.js`)
          if (!existsSync(apiFile)) {
            const altFile = path.resolve(apiRoot, `_${cleanPath}.js`)
            if (existsSync(altFile)) apiFile = altFile
          }
          if (!apiFile.startsWith(`${apiRoot}${path.sep}`) || !existsSync(apiFile)) return next()

          const query = Object.fromEntries(requestUrl.searchParams.entries())
          const body = ['POST', 'PUT', 'PATCH'].includes(String(req.method || '').toUpperCase())
            ? await readRequestBody(req)
            : undefined
          const moduleUrl = `${pathToFileURL(apiFile).href}?dev=${Date.now()}`
          const mod = await import(moduleUrl)
          if (typeof mod.default !== 'function') throw new Error(`API file ${cleanPath}.js does not export a default handler.`)

          await mod.default({
            method: req.method,
            url: `/api/${cleanPath}${requestUrl.search}`,
            headers: req.headers,
            query,
            body,
            socket: req.socket
          }, createLocalApiResponse(res))
        } catch (error) {
          if (!res.writableEnded) {
            res.statusCode = 500
            res.setHeader('Content-Type', 'application/json; charset=utf-8')
            res.end(JSON.stringify({ ok: false, mode: 'error', message: error.message || 'Local API handler failed.' }))
          }
        }
      })
    }
  }
}

function splitVendorChunk(id) {
  const norm = id.replace(/\\/g, '/')
  if (!norm.includes('/node_modules/')) return undefined
  if (norm.includes('/node_modules/leaflet/')) return 'vendor-maps'
  if (norm.includes('/node_modules/lucide-react/')) return 'vendor-icons'
  if (norm.includes('/node_modules/@clerk/')) return 'vendor-clerk'
  if (norm.includes('/node_modules/@supabase/')) return 'vendor-supabase'
  if (norm.includes('/node_modules/react-router')) return 'vendor-router'
  if (norm.includes('/node_modules/react/') || norm.includes('/node_modules/react-dom/') || norm.includes('/node_modules/scheduler/')) return 'vendor-react'
  return 'vendor'
}

export default defineConfig(({ mode }) => {
  applyServerEnv(loadEnv(mode, process.cwd(), ''))
  return {
    envPrefix: ['VITE_', 'VITESUPABASE_'],
    plugins: [react(), localServerlessApiPlugin()],
    server: { host: '0.0.0.0' },
    preview: { host: '0.0.0.0' },
    build: {
      sourcemap: false,
      chunkSizeWarningLimit: 650,
      modulePreload: {
        resolveDependencies: (_filename, deps) => deps.filter((d) => !d.includes('vendor-clerk') && !d.includes('vendor-supabase') && !d.includes('stationsData'))
      },
      rollupOptions: { output: { manualChunks: splitVendorChunk } }
    }
  }
})
