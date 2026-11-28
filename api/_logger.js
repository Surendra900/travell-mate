/**
 * TravelMate AI — Structured Secure Logger
 * Formats log events as single-line JSON and redacts sensitive credentials.
 */

const REDACTED_KEYS = new Set([
  'authorization',
  'token',
  'authtoken',
  'accesstoken',
  'apikey',
  'key',
  'secret',
  'password',
  'cookie',
  'set-cookie',
  'rapidapi_key',
  'sambanova_api_key',
  'upstash_redis_rest_token'
])

export function redactSensitive(data, depth = 0) {
  if (depth > 5) return '[MAX_DEPTH]'
  if (data === null || data === undefined) return data
  if (typeof data === 'string' || typeof data === 'number' || typeof data === 'boolean') return data

  if (Array.isArray(data)) {
    return data.map((item) => redactSensitive(item, depth + 1))
  }

  if (typeof data === 'object') {
    const sanitized = {}
    for (const [key, value] of Object.entries(data)) {
      const lowerKey = key.toLowerCase().replace(/[-_]/g, '')
      if (REDACTED_KEYS.has(lowerKey) || Array.from(REDACTED_KEYS).some((k) => lowerKey.includes(k))) {
        sanitized[key] = '[REDACTED]'
      } else {
        sanitized[key] = redactSensitive(value, depth + 1)
      }
    }
    return sanitized
  }

  return String(data)
}

export function createLogger(context = 'app') {
  function formatLog(level, message, meta = {}) {
    const entry = {
      level,
      timestamp: new Date().toISOString(),
      context,
      message,
      ...(Object.keys(meta).length ? { meta: redactSensitive(meta) } : {})
    }
    return JSON.stringify(entry)
  }

  return {
    info(message, meta = {}) {
      console.log(formatLog('INFO', message, meta))
    },
    warn(message, meta = {}) {
      console.warn(formatLog('WARN', message, meta))
    },
    error(message, meta = {}) {
      console.error(formatLog('ERROR', message, meta))
    }
  }
}

export const logger = createLogger('travelmate')
