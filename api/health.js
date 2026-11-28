import { prepareApiRequest, setApiHeaders } from './_security.js'

export default async function handler(req, res) {
  setApiHeaders(res)
  if (!await prepareApiRequest(req, res, { methods: ['GET'], rateLimit: 60, useGlobalAuth: false })) return

  const hasRailKey = Boolean(process.env.RAPIDAPI_KEY && !process.env.RAPIDAPI_KEY.startsWith('['))
  const hasFlightKey = Boolean(process.env.RAPIDAPI_FLIGHT_KEY || process.env.RAPIDAPI_KEY)
  const hasBusKey = Boolean(process.env.BUS_API_KEY && process.env.BUS_API_URL)
  const hasRedis = Boolean(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN)

  const payload = {
    ok: true,
    status: 'healthy',
    service: 'TravelMate AI API Gateway',
    version: '2.5.1',
    timestamp: new Date().toISOString(),
    uptimeSec: Math.floor(process.uptime()),
    providers: {
      rail: hasRailKey ? 'configured' : 'offline-timetable-only',
      flights: hasFlightKey ? 'configured' : 'unconfigured',
      buses: hasBusKey ? 'configured' : 'unconfigured',
      cache: hasRedis ? 'upstash-redis' : 'in-memory-fallback'
    }
  }

  return res.status(200).json(payload)
}
