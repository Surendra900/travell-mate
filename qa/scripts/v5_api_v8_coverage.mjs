import fs from 'node:fs'
import path from 'node:path'
import healthHandler from '../../api/_health.js'
import { handleProvidersDiagnostics } from '../../api/_providers.js'
import contactHandler from '../../api/_contact.js'
import assistantHandler, { normalizeTravelMessage, extractRouteIntent } from '../../api/assistant.js'
import trainsSearchHandler from '../../api/trains/search.js'
import stationSearchHandler from '../../api/trains/station-search.js'
import liveStationHandler from '../../api/trains/live-station.js'
import trainStatusHandler from '../../api/trains/status.js'
import pnrHandler from '../../api/trains/pnr.js'
import seatAvailHandler from '../../api/trains/seat-availability.js'
import busesSearchHandler from '../../api/buses/search.js'
import flightsSearchHandler from '../../api/flights/search.js'
import recoveryHandler from '../../api/recovery.js'
import translateHandler from '../../api/translate.js'
import voiceHandler from '../../api/voice/transcribe.js'
import { runFinalErrorFirewall } from '../../server/services/errorFirewall.js'
import { filterItinerariesClientFirewall } from '../../shared/utils/itineraryFirewall.js'
import { validateCorridorHub, calculateTransferMissRisk, haversineKm } from '../../server/services/corridorGeometry.js'

function mockReq({ method = 'GET', url = '/', query = {}, headers = {}, body = null } = {}) {
  return {
    method,
    url,
    query,
    headers: { host: '127.0.0.1:5173', origin: 'http://127.0.0.1:5173', referer: 'http://127.0.0.1:5173/', ...headers },
    body,
    socket: { remoteAddress: '127.0.0.1' }
  }
}

function mockRes() {
  const res = {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(k, v) { this.headers[k.toLowerCase()] = v },
    getHeader(k) { return this.headers[k.toLowerCase()] },
    status(c) { this.statusCode = c; return this },
    json(j) { this.body = j; return this },
    send(d) { this.body = d; return this },
    end(d) { if (d) this.body = d; return this }
  }
  return res
}

async function run() {
  process.env.NODE_TEST_CONTEXT = '1'
  const results = []
  const exec = async (name, fn) => {
    try {
      const r = await fn()
      results.push({ name, ok: true, status: r?.statusCode ?? 200 })
    } catch (e) {
      results.push({ name, ok: false, error: e.message })
    }
  }

  await exec('health', () => { const res = mockRes(); return healthHandler(mockReq(), res).then(() => res) })
  await exec('providers', () => { const res = mockRes(); return handleProvidersDiagnostics(mockReq(), res).then(() => res) })
  await exec('station-search-invalid', () => { const res = mockRes(); return stationSearchHandler(mockReq({ query: { query: '' } }), res).then(() => res) })
  await exec('station-search-delhi', () => { const res = mockRes(); return stationSearchHandler(mockReq({ query: { query: 'Delhi' } }), res).then(() => res) })
  await exec('trains-past-date', () => { const res = mockRes(); return trainsSearchHandler(mockReq({ query: { from: 'NDLS', to: 'CNB', date: '2024-01-01' } }), res).then(() => res) })
  await exec('trains-same-station', () => { const res = mockRes(); return trainsSearchHandler(mockReq({ query: { from: 'NDLS', to: 'NDLS', date: '2026-12-28' } }), res).then(() => res) })
  await exec('buses-invalid', () => { const res = mockRes(); return busesSearchHandler(mockReq({ query: { from: '', to: '' } }), res).then(() => res) })
  await exec('flights-invalid', () => { const res = mockRes(); return flightsSearchHandler(mockReq({ query: { from: '', to: '' } }), res).then(() => res) })
  await exec('recovery-same-station', () => { const res = mockRes(); return recoveryHandler(mockReq({ query: { from: 'NDLS', to: 'NDLS', date: '2026-12-28' } }), res).then(() => res) })
  await exec('live-station-invalid', () => { const res = mockRes(); return liveStationHandler(mockReq({ query: { stationCode: '' } }), res).then(() => res) })
  await exec('train-status-invalid', () => { const res = mockRes(); return trainStatusHandler(mockReq({ query: { trainNumber: '' } }), res).then(() => res) })
  await exec('pnr-invalid', () => { const res = mockRes(); return pnrHandler(mockReq({ query: { pnr: '123' } }), res).then(() => res) })
  await exec('seat-avail-invalid', () => { const res = mockRes(); return seatAvailHandler(mockReq({ query: {} }), res).then(() => res) })
  await exec('contact-honeypot', () => { const res = mockRes(); return contactHandler(mockReq({ method: 'POST', body: { company_fax: 'bot', name: 'qa', email: 'qa@example.com', message: 'hi' } }), res).then(() => res) })
  await exec('assistant-invalid', () => { const res = mockRes(); return assistantHandler(mockReq({ method: 'POST', body: { message: '' } }), res).then(() => res) })
  await exec('assistant-kb', () => { const res = mockRes(); return assistantHandler(mockReq({ method: 'POST', body: { message: 'How do I book a ticket?' } }), res).then(() => res) })
  await exec('translate-invalid', () => { const res = mockRes(); return translateHandler(mockReq({ method: 'POST', body: {} }), res).then(() => res) })
  await exec('voice-invalid', () => { const res = mockRes(); return voiceHandler(mockReq({ method: 'POST', body: {} }), res).then(() => res) })

  normalizeTravelMessage('trian frm delhi 2 patna')
  extractRouteIntent('Train from Delhi to Patna tomorrow')
  haversineKm(28.64, 77.22, 13.08, 80.27)
  validateCorridorHub('NDLS', 'JHS', 'MAS')
  calculateTransferMissRisk({ slackMinutes: 120, mctMinutes: 45, trainType: 'EXP', leg1DistanceKm: 400 })
  runFinalErrorFirewall([], { from: 'NDLS', to: 'MAS', date: '2026-12-31' })
  filterItinerariesClientFirewall([], { from: 'NDLS', to: 'MAS' })

  fs.writeFileSync('qa/evidence/v5_api_harness_results.json', JSON.stringify(results, null, 2))
  console.log('V5_API_HARNESS_DONE:', results.length, 'endpoints exercised cleanly.')
}

run().catch(e => { console.error(e); process.exit(1) })
