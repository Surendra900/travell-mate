/**
 * Multimodal Split-Route Recovery & Live SSE Stream API Handler (U2, G4)
 * Delegates `?action=stream` to `api/_stream.js`, `?action=providers` to `api/_providers.js`,
 * and normal GET requests to CSR RAPTOR + Multi-Modal Combination Engine (Train/Flight/Bus) + India_GTFS SQLite.
 */
import { prepareApiRequest, sanitizeInput, sanitizeLocationInput } from './_security.js'
import { withCache, CACHE_TTL } from './_cache.js'
import { handleLiveStream } from './_stream.js'
import { handleProvidersDiagnostics } from './_providers.js'
import { searchRecoveryRoutes, getBookingDeepLink } from '../server/services/routeEngine.js'
import { findDirectGtfsTrips, findSameTrainQuotaExtensions, findSameTrainIntermediateSplits } from '../server/services/gtfsService.js'
import { discoverMultimodalJourneys, classifyItineraryConfirmation, rankCascadeItineraries, matchesRequestedMode, isHubTrainStation } from '../server/services/multimodalEngine.js'
import { getFeatureFlags } from '../server/config/featureFlags.js'
import { searchTrainsViaAdapter } from '../server/adapters/railAdapter.js'
import { getAvailableTrainClasses, inferTrainOperator } from '../server/services/trainClassCatalog.js'
import { getMinimumConnectionTime } from '../server/config/connectionTimes.js'
import { calculateTransferMissRisk, haversineKm } from '../server/services/corridorGeometry.js'
import { getServerConfig } from '../server/config/envConfig.js'
import { runFinalErrorFirewall } from '../server/services/errorFirewall.js'
import { normalizeRecoveryItinerary, sortItineraries } from '../src/utils/itineraryNormalizer.js'

function parseHmMin(t) {
  const m = String(t || '').match(/(\d{1,2}):(\d{2})/)
  return m ? Number(m[1]) * 60 + Number(m[2]) : null
}

function addDaysYmd(ymd, delta = 0) {
  const m = String(ymd || '').match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return String(ymd || '')
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + Number(delta || 0)))
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`
}

function diffDaysYmd(a, b) {
  const mA = String(a || '').match(/^(\d{4})-(\d{2})-(\d{2})$/)
  const mB = String(b || '').match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!mA || !mB) return 0
  return Math.round((Date.UTC(Number(mA[1]), Number(mA[2]) - 1, Number(mA[3])) - Date.UTC(Number(mB[1]), Number(mB[2]) - 1, Number(mB[3]))) / 86400000)
}

function withTimeout(promise, ms = 5500) {
  return Promise.race([
    promise,
    new Promise((resolve) => setTimeout(() => resolve(null), ms))
  ]).catch(() => null)
}

async function hydrateMultimodalWithLiveRail({
  originCode,
  destCode,
  travelDate,
  classCode,
  passengers,
  mmResult,
  recoveryBase
}) {
  if (!originCode || !destCode || !travelDate) {
    return { hydratedCombos: [], directLive: [], liveUsed: false }
  }

  const corridorSplits = [
    ...(recoveryBase?.allSplitRoutes || []),
    ...(mmResult?.combinations || []).filter((c) => c.combinationPair === 'train+train' && !c.feederDistanceKm)
  ]
  const feederSplits = (mmResult?.combinations || []).filter((c) => c.combinationPair === 'train+train' && c.feederDistanceKm)

  // Pick up to 4 quota-distinct hubs: top 2 corridor junctions + top 2 destination feeders (<=150km)
  const corridorHubs = []
  const feederHubs = []
  const seenHubs = new Set()
  const addHubCandidate = (s, targetList, cap) => {
    if (targetList.length >= cap) return
    const h = String(s.hubCode || '').toUpperCase().trim()
    if (!h || seenHubs.has(h) || h === originCode || h === destCode) return
    seenHubs.add(h)
    const leg1Arr = s.leg1?.arrivalDate || s.transfer?.arrivalDate || travelDate
    const leg2Dep = s.leg2?.departureDate || leg1Arr
    targetList.push({
      hubCode: h,
      hubName: s.hubName || s.hubCity || h,
      hubCity: s.hubCity || s.hubName || h,
      feederDistanceKm: s.feederDistanceKm || null,
      leg2Dates: [...new Set([leg2Dep, leg1Arr])].slice(0, 2)
    })
  }
  for (const s of corridorSplits) {
    addHubCandidate(s, corridorHubs, 2)
    if (corridorHubs.length >= 2) break
  }
  for (const s of feederSplits) {
    addHubCandidate(s, feederHubs, 2)
    if (feederHubs.length >= 2) break
  }
  const hubPlan = [...corridorHubs, ...feederHubs]
  if (hubPlan.length < 4) {
    for (const s of [...corridorSplits, ...feederSplits]) {
      addHubCandidate(s, hubPlan, 4)
      if (hubPlan.length >= 4) break
    }
  }

  const directTask = withTimeout(searchTrainsViaAdapter({ from: originCode, to: destCode, date: travelDate, fetchFares: false }))
  const hubResults = await Promise.all(hubPlan.map(async (hp) => {
    const leg1Res = await withTimeout(searchTrainsViaAdapter({ from: originCode, to: hp.hubCode, date: travelDate, fetchFares: false }))
    const leg1Trains = leg1Res?.ok && Array.isArray(leg1Res.routes) ? leg1Res.routes : []
    const datesToQuery = new Set(hp.leg2Dates)
    for (const r of leg1Trains.slice(0, 5)) {
      const aDate = r.arrDate || addDaysYmd(travelDate, r.arrRelativeDayOffset || 0)
      if (aDate) datesToQuery.add(aDate)
    }
    const orderedDates = [...datesToQuery].sort().slice(0, 2)
    const leg2ByDate = new Map()
    await Promise.all(orderedDates.map(async (d) => {
      const res2 = await withTimeout(searchTrainsViaAdapter({ from: hp.hubCode, to: destCode, date: d, fetchFares: false }))
      if (res2?.ok && Array.isArray(res2.routes)) {
        leg2ByDate.set(d, res2.routes)
      }
    }))
    return { hp, leg1Trains, leg2ByDate }
  }))

  const directLiveRes = await directTask
  const directLive = directLiveRes?.ok && Array.isArray(directLiveRes.routes) ? directLiveRes.routes : []
  const hydratedHubCodes = new Set()
  const hydratedSplits = []
  const mct = getMinimumConnectionTime('train', 'train', true)

  for (const { hp, leg1Trains, leg2ByDate } of hubResults) {
    if (!leg1Trains.length || !leg2ByDate.size) continue
    hydratedHubCodes.add(hp.hubCode)
    const allLeg2 = []
    for (const [d, list] of leg2ByDate.entries()) {
      for (const t of list.slice(0, 12)) {
        allLeg2.push({ ...t, queryDate: d })
      }
    }

    const seenPair = new Set()
    for (const l1 of leg1Trains.slice(0, 10)) {
      const l1DepDate = l1.depDate || travelDate
      const l1ArrDate = l1.arrDate || addDaysYmd(l1DepDate, l1.arrRelativeDayOffset || 0)
      const arrMin = parseHmMin(l1.arrivalTime)
      if (arrMin === null) continue

      for (const l2 of allLeg2) {
        if (String(l1.trainNumber) === String(l2.trainNumber)) continue
        const l1ToCode = String(l1.toStationCode || hp.hubCode).toUpperCase().trim()
        const l2FromCode = String(l2.fromStationCode || hp.hubCode).toUpperCase().trim()
        const st1 = isHubTrainStation(l1ToCode)
        const st2 = isHubTrainStation(l2FromCode)
        const sameCode = l1ToCode === l2FromCode
        const interStnKm = (!sameCode && st1?.coords && st2?.coords)
          ? Math.round((haversineKm(st1.coords, st2.coords) || 0) * 10) / 10
          : (sameCode ? 0 : 4.5)
        const sameTerminal = sameCode && interStnKm < 1.5
        const pairMct = getMinimumConnectionTime('train', 'train', sameTerminal)

        const l2DepDate = l2.depDate || l2.queryDate || travelDate
        const depMin = parseHmMin(l2.departureTime)
        if (depMin === null) continue
        const dayGap = diffDaysYmd(l2DepDate, l1ArrDate)
        const waitMin = dayGap * 1440 + (depMin - arrMin)
        if (waitMin < pairMct || waitMin > 720) continue

        const pk = `${l1.trainNumber}:${l1ToCode}->${l2FromCode}:${l2.trainNumber}:${l2DepDate}`
        if (seenPair.has(pk)) continue
        seenPair.add(pk)

        const risk = calculateTransferMissRisk({
          slackMinutes: waitMin,
          mctMinutes: pairMct,
          leg1DistanceKm: Number(l1.distanceKm) || 600,
          trainType: l1.trainType || 'SF'
        })
        const l1Dur = Number(l1.durationMinutes) || 0
        const l2Dur = Number(l2.durationMinutes) || 0
        const l2ArrDate = l2.arrDate || addDaysYmd(l2DepDate, l2.arrRelativeDayOffset || 0)
        const totalDurationMin = l1Dur + waitMin + l2Dur
        const groundTransferMin = sameTerminal ? 15 : Math.round(18 + interStnKm * 2.2)
        const cleanHubName = (() => {
          const base = st1?.name || (!/airport/i.test(String(hp.hubName || '')) ? hp.hubName : '') || hp.hubCity || hp.hubCode
          return sameTerminal ? base : `${st1?.name || l1ToCode} (${l1ToCode}) → ${st2?.name || l2FromCode} (${l2FromCode})`
        })()

        const norm = normalizeRecoveryItinerary({
          id: `live_split_${l1.trainNumber}_${l1ToCode}_${l2FromCode}_${l2.trainNumber}_${l2DepDate}`,
          type: hp.feederDistanceKm ? 'feeder-split' : 'split',
          cascadeTier: hp.feederDistanceKm ? 'split-rail-feeder' : 'split-rail-corridor',
          feederDistanceKm: hp.feederDistanceKm || null,
          combinationPair: 'train+train',
          hubCode: hp.hubCode,
          hubName: cleanHubName,
          hubCity: hp.hubCity,
          originCode,
          destCode,
          slackMinutes: waitMin,
          totalDurationMin,
          riskScore: risk.missProbability,
          riskLevel: risk.riskLevel,
          transfer: {
            hubCode: hp.hubCode,
            hubName: cleanHubName,
            location: cleanHubName,
            arrivalTime: l1.arrivalTime,
            arrivalDate: l1ArrDate,
            departureTime: l2.departureTime,
            departureDate: l2DepDate,
            mctMinutes: pairMct,
            waitingMinutes: waitMin,
            slackMinutes: waitMin,
            bufferMinutes: risk.bufferMinutes,
            missProbability: risk.missProbability,
            confidencePercent: risk.confidencePercent,
            riskLevel: risk.riskLevel,
            feasible: true,
            sameTerminal,
            groundTransferKm: interStnKm,
            groundTransferMin,
            explanation: sameTerminal
              ? risk.explanation
              : `${interStnKm} km inter-station transfer (${l1ToCode} → ${l2FromCode}, ~${groundTransferMin}m road + ${waitMin}m total wait vs ${pairMct}m MCT)`
          },
          leg1: {
            ...l1,
            mode: 'Train',
            from: `${l1.fromName || hp.hubName} (${l1.fromStationCode || originCode})`,
            to: `${l1.toName || hp.hubName} (${hp.hubCode})`,
            fromCode: l1.fromStationCode || originCode,
            toCode: hp.hubCode,
            depart: l1.departureTime,
            arrive: l1.arrivalTime,
            departureDate: l1DepDate,
            arrivalDate: l1ArrDate,
            dayOffset: l1.arrRelativeDayOffset || 0,
            durationMin: l1Dur,
            source: 'API',
            provenance: 'LIVE_PROVIDER_DATA',
            bookingUrl: getBookingDeepLink('train', { fromCode: l1.fromStationCode || originCode, toCode: hp.hubCode, date: l1DepDate })
          },
          leg2: {
            ...l2,
            mode: 'Train',
            from: `${l2.fromName || hp.hubName} (${hp.hubCode})`,
            to: `${l2.toName || destCode} (${l2.toStationCode || destCode})`,
            fromCode: hp.hubCode,
            toCode: l2.toStationCode || destCode,
            depart: l2.departureTime,
            arrive: l2.arrivalTime,
            departureDate: l2DepDate,
            arrivalDate: l2ArrDate,
            dayOffset: l2.arrRelativeDayOffset || 0,
            durationMin: l2Dur,
            source: 'API',
            provenance: 'LIVE_PROVIDER_DATA',
            bookingUrl: getBookingDeepLink('train', { fromCode: hp.hubCode, toCode: l2.toStationCode || destCode, date: l2DepDate })
          },
          worstProvenance: 'LIVE_PROVIDER_DATA',
          provenance: 'LIVE_PROVIDER_DATA',
          whyPicked: `Live verified via ${hp.hubCity} (${hp.hubCode}) · ${risk.explanation}`,
          legalNotice: 'Split tickets are separate independent bookings with distinct PNRs; missed transfers due to Leg 1 delay are not auto-protected by Indian Railways.'
        }, { passengers, preferredTrainClass: classCode, travelDate, includeEstimatedFares: false })

        if (norm) {
          if (hp.feederDistanceKm) {
            norm.feederDistanceKm = hp.feederDistanceKm
            norm.cascadeTier = 'split-rail-feeder'
          }
          hydratedSplits.push(norm)
        }
      }
    }
  }

  return {
    hydratedSplits,
    hydratedHubCodes,
    directLive,
    liveUsed: hydratedSplits.length > 0 || directLive.length > 0
  }
}

export default async function handler(req, res) {
  if (req.query?.action === 'stream') {
    return handleLiveStream(req, res)
  }
  if (req.query?.action === 'providers') {
    return handleProvidersDiagnostics(req, res)
  }

  if (!await prepareApiRequest(req, res, { rateLimit: 30, useGlobalAuth: false })) return

  const from = sanitizeLocationInput(req.query.from || req.query.origin || '', 80)
  const to = sanitizeLocationInput(req.query.to || req.query.destination || '', 80)
  const date = sanitizeInput(req.query.date || '', 20)
  const classCode = sanitizeInput(req.query.classType || req.query.class || '3A', 8).toUpperCase()
  const flightCabin = sanitizeInput(req.query.flightCabin || 'Economy', 30)
  const preferredMode = sanitizeInput(req.query.preferredMode || 'All', 24)
  const passengers = Math.min(9, Math.max(1, Number(req.query.passengers || 1) || 1))
  const maxTransferCount = Math.min(2, Math.max(1, Number(req.query.maxTransfers || 1) || 1))
  const sortBy = sanitizeInput(req.query.sortBy || 'best', 24)
  const quota = sanitizeInput(req.query.quota || 'GN', 8).toUpperCase() || 'GN'
  const urgency = sanitizeInput(req.query.urgency || 'Normal', 24)
  const maxBudget = req.query.maxBudget ? Math.max(0, Number(req.query.maxBudget) || 0) : null

  if (!from || !to) {
    return res.status(400).json({
      ok: false,
      mode: 'invalid',
      errorClass: 'INVALID_INPUT',
      message: 'Both origin and destination parameters are required.',
      data: null
    })
  }

  try {
    const cached = await withCache('recovery_v14', {
      from: from.toLowerCase(),
      to: to.toLowerCase(),
      date,
      classCode,
      quota,
      flightCabin,
      preferredMode,
      passengers,
      maxTransferCount,
      sortBy,
      urgency,
      maxBudget: maxBudget || ''
    }, CACHE_TTL.STATIC, async () => {
      const [mmResult, recoveryBase] = await Promise.all([
        discoverMultimodalJourneys({
          from,
          to,
          date,
          passengers,
          classCode,
          flightCabin,
          preferredMode,
          sortBy,
          urgency,
          maxBudget,
          maxTransfers: maxTransferCount,
          includeEstimatedFares: false
        }),
        Promise.resolve(searchRecoveryRoutes({
          from,
          to,
          date,
          maxTransferCount,
          classCode,
          sortBy,
          includeEstimatedFares: false
        }))
      ])

      const originCode = mmResult?.originCode || recoveryBase?.originCode
      const destCode = mmResult?.destCode || recoveryBase?.destCode
      const effectiveDate = mmResult?.travelDate || recoveryBase?.travelDate || date

      const reqModeNorm = String(preferredMode || 'All').toLowerCase()
      const wantsRail = ['all', 'multimodal', 'train'].includes(reqModeNorm)

      const liveHydration = wantsRail
        ? await hydrateMultimodalWithLiveRail({
            originCode,
            destCode,
            travelDate: effectiveDate,
            classCode,
            passengers,
            mmResult,
            recoveryBase
          })
        : { hydratedSplits: [], hydratedHubCodes: new Set(), directLive: [], liveUsed: false, skippedNonRail: true }

      const gtfsSupplement = wantsRail
        ? findDirectGtfsTrips({ from, to, date, mode: 'rail', limit: 150 })
        : { ok: false, results: [] }
      const baseDirect = mmResult?.directRoutes?.length ? mmResult.directRoutes : (recoveryBase.directRoutes || [])
      const liveDirectMap = new Map(liveHydration.directLive.map((t) => [String(t.trainNumber), t]))
      const hydratedBaseDirect = baseDirect.map((d) => {
        const lt = liveDirectMap.get(String(d.trainNumber))
        return lt ? { ...d, ...lt, source: 'API', provenance: 'LIVE_PROVIDER_DATA' } : d
      })
      const existingTrainNums = new Set(hydratedBaseDirect.map((r) => String(r.trainNumber || '')).filter(Boolean))
      for (const lt of liveHydration.directLive) {
        const tn = String(lt.trainNumber || '')
        if (!tn || existingTrainNums.has(tn)) continue
        existingTrainNums.add(tn)
        hydratedBaseDirect.push({ ...lt, mode: 'train', type: 'direct', source: 'API', provenance: 'LIVE_PROVIDER_DATA' })
      }
      const gtfsAdded = (gtfsSupplement.ok ? gtfsSupplement.results : [])
        .filter((g) => g.trainNumber && !existingTrainNums.has(String(g.trainNumber)))
        .map((g) => {
          const classes = getAvailableTrainClasses({
            trainNumber: g.trainNumber,
            trainName: g.trainName,
            includeEstimatedFares: false
          })
          return {
            id: `gtfs_direct_${g.trainNumber}_${g.fromStationCode}_${g.toStationCode}`,
            type: 'direct',
            mode: 'train',
            trainNumber: g.trainNumber,
            vehicleNumber: g.trainNumber,
            trainName: g.trainName,
            vehicleName: g.trainName,
            operator: inferTrainOperator({ trainNumber: g.trainNumber, trainName: g.trainName }),
            originCode: g.fromStationCode,
            destCode: g.toStationCode,
            departTime: g.departureTime,
            arriveTime: g.arrivalTime,
            departureDate: g.depDate,
            arrivalDate: g.arrDate,
            dayOffset: g.arrRelativeDayOffset || 0,
            durationMin: g.durationMinutes,
            durationMinutes: g.durationMinutes,
            durationFormatted: g.duration,
            availableClasses: classes,
            selectedClass: classes[0]?.code || '3A',
            estimatedFare: null,
            fare: null,
            fareSource: 'UNAVAILABLE',
            provenance: 'GTFS_STATIC',
            provenanceNote: 'Official India_GTFS SQLite schedule. Confirm live fares & availability on IRCTC.'
          }
        })

      const directRoutes = wantsRail ? [...hydratedBaseDirect, ...gtfsAdded] : []
      const nowIso = new Date().toISOString()

      // Discover 0-transfer 1-PNR Same-Train Quota Hopper extensions + Same-Train 2-PNR Alternate Cuts on top direct trains
      const quotaExtensions = []
      const sameTrainSplitsRaw = []
      const seenQuotaIds = new Set()
      const seenCutIds = new Set()
      for (const dt of (wantsRail ? directRoutes.slice(0, 2) : [])) {
        if (!dt?.trainNumber) continue
        const exts = findSameTrainQuotaExtensions({
          trainNumber: dt.trainNumber,
          fromCode: dt.originCode || dt.fromStationCode || originCode,
          toCode: dt.destCode || dt.toStationCode || destCode,
          date: effectiveDate
        })
        for (const ext of exts.slice(0, 2)) {
          const qId = `quota_ext_${ext.trainNumber}_${ext.extensionFromCode}_${ext.extensionToCode}_${ext.departureDate}`
          if (seenQuotaIds.has(qId)) continue
          seenQuotaIds.add(qId)
          quotaExtensions.push(ext)
        }

        const cuts = findSameTrainIntermediateSplits({
          trainNumber: dt.trainNumber,
          fromCode: dt.originCode || dt.fromStationCode || originCode,
          toCode: dt.destCode || dt.toStationCode || destCode,
          date: effectiveDate,
          limit: 2
        })
        for (const cut of cuts) {
          if (seenCutIds.has(cut.id)) continue
          seenCutIds.add(cut.id)
          sameTrainSplitsRaw.push(cut)
        }
      }

      const sameTrainSplitItineraries = sameTrainSplitsRaw.slice(0, 3).map((cut) => normalizeRecoveryItinerary({
        ...cut,
        transfer: {
          hubCode: cut.hubCode,
          hubName: cut.hubName,
          location: cut.hubCity,
          arrivalTime: cut.leg1.arrive,
          arrivalDate: cut.leg1.arrivalDate,
          departureTime: cut.leg2.depart,
          departureDate: cut.leg2.departureDate,
          mctMinutes: 2,
          waitingMinutes: cut.slackMinutes,
          slackMinutes: cut.slackMinutes,
          bufferMinutes: cut.slackMinutes,
          feasible: true,
          sameTerminal: true,
          riskLevel: 'LOW',
          explanation: `Same-Train 2-PNR Alternate at ${cut.hubName} (${cut.hubCode}) — 0 train change; remain onboard train ${cut.trainNumber} (check berth continuity at junction).`
        },
        leg1: {
          ...cut.leg1,
          bookingUrl: getBookingDeepLink('train', { fromCode: cut.leg1.fromCode, toCode: cut.leg1.toCode, date: cut.leg1.departureDate })
        },
        leg2: {
          ...cut.leg2,
          bookingUrl: getBookingDeepLink('train', { fromCode: cut.leg2.fromCode, toCode: cut.leg2.toCode, date: cut.leg2.departureDate })
        },
        whyPicked: cut.note,
        legalNotice: '2 separate PNRs on the exact same train: confirm whether seat/berth numbers match across legs or move seats at the intermediate station.'
      }, { passengers, preferredTrainClass: classCode, travelDate: effectiveDate, includeEstimatedFares: false })).filter(Boolean)

      const quotaHopperItineraries = quotaExtensions.slice(0, 4).map((ext) => normalizeRecoveryItinerary({
        id: `quota_ext_${ext.trainNumber}_${ext.extensionFromCode}_${ext.extensionToCode}_${ext.departureDate}`,
        type: 'quota-extension',
        cascadeTier: '2-quota-hopper',
        combinationPair: 'train+only',
        transferCount: 0,
        originCode,
        destCode,
        legs: [{
          mode: 'Train',
          trainNumber: ext.trainNumber,
          vehicleNumber: ext.trainNumber,
          trainName: ext.trainName,
          vehicleName: ext.trainName,
          from: `${ext.extensionFromName || ext.extensionFromCode} (${ext.extensionFromCode})`,
          to: `${ext.extensionToName || ext.extensionToCode} (${ext.extensionToCode})`,
          fromCode: ext.extensionFromCode,
          toCode: ext.extensionToCode,
          depart: ext.depart,
          arrive: ext.arrive,
          departureDate: ext.departureDate,
          arrivalDate: ext.arrivalDate,
          dayOffset: ext.dayOffset,
          durationMin: ext.durationMinutes,
          patternOnly: Boolean(ext.patternOnly),
          calendarExpired: Boolean(ext.calendarExpired),
          source: 'GTFS_STATIC',
          provenance: 'GTFS_STATIC',
          bookingUrl: getBookingDeepLink('train', { fromCode: ext.extensionFromCode, toCode: ext.extensionToCode, date: ext.departureDate })
        }],
        totalDurationMin: ext.durationMinutes,
        worstProvenance: 'GTFS_STATIC',
        provenance: 'GTFS_STATIC',
        whyPicked: `0-Transfer 1-PNR Quota Extension (${ext.strategy === 'UPSTREAM_BOARDING_SHIFT' ? `book from earlier stop ${ext.extensionFromCode}, board at ${originCode}` : `book up to next stop ${ext.extensionToCode}, alight at ${destCode}`}) — stay on ${ext.trainName} (${ext.trainNumber}) without changing trains.`,
        legalNotice: 'If booking from an earlier station than your physical boarding stop, update Boarding Point on IRCTC >=24h prior to departure.'
      }, { passengers, preferredTrainClass: classCode, travelDate: effectiveDate, includeEstimatedFares: false })).filter(Boolean)

      // Drop static Train+Train combinations at hubs that were live-verified, AND upgrade direct train combos with live RailCore data
      const staticCombos = (mmResult?.combinations || [])
        .filter((c) => !(c.combinationPair === 'train+train' && liveHydration.hydratedHubCodes.has(String(c.hubCode || '').toUpperCase())))
        .map((c) => {
          if (c.combinationPair !== 'train+only') return c
          const tn = String(c.leg1?.trainNumber || c.leg1?.vehicleNumber || '').trim()
          const lt = liveDirectMap.get(tn)
          if (!lt) return c
          return normalizeRecoveryItinerary({
            ...c,
            type: 'direct',
            combinationPair: 'train+only',
            legs: [{
              ...lt,
              mode: 'Train',
              from: `${lt.fromName || lt.fromStationCode} (${lt.fromStationCode})`,
              to: `${lt.toName || lt.toStationCode} (${lt.toStationCode})`,
              fromCode: lt.fromStationCode,
              toCode: lt.toStationCode,
              depart: lt.departureTime,
              arrive: lt.arrivalTime,
              departureDate: lt.depDate || effectiveDate,
              arrivalDate: lt.arrDate || addDaysYmd(lt.depDate || effectiveDate, lt.arrRelativeDayOffset ?? Math.floor(((parseHmMin(lt.departureTime) ?? 0) + (lt.durationMinutes || 0)) / 1440)),
              dayOffset: lt.arrRelativeDayOffset ?? Math.floor(((parseHmMin(lt.departureTime) ?? 0) + (lt.durationMinutes || 0)) / 1440),
              durationMin: lt.durationMinutes,
              source: 'API',
              provenance: 'LIVE_PROVIDER_DATA',
              bookingUrl: getBookingDeepLink('train', { fromCode: lt.fromStationCode, toCode: lt.toStationCode, date: lt.depDate || effectiveDate })
            }],
            totalDurationMin: lt.durationMinutes,
            worstProvenance: 'LIVE_PROVIDER_DATA',
            provenance: 'LIVE_PROVIDER_DATA',
            whyPicked: `Live verified direct train ${lt.trainName} (${tn}) from ${lt.fromStationCode} to ${lt.toStationCode} (0 transfers)`
          }, { passengers, preferredTrainClass: classCode, travelDate: effectiveDate, includeEstimatedFares: false }) || c
        })
      const strictMode = getFeatureFlags().strictModeFilter
      const rawStampedCombos = [
        ...quotaHopperItineraries,
        ...sameTrainSplitItineraries,
        ...liveHydration.hydratedSplits,
        ...staticCombos
      ]
      const stampedCombos = (strictMode
        ? rawStampedCombos.filter((c) => matchesRequestedMode(c, preferredMode))
        : rawStampedCombos
      ).map((c) => ({ ...c, ...classifyItineraryConfirmation(c) }))

      const rankedCombos = (sortBy === 'fastest' || sortBy === 'cheapest') && String(urgency || 'Normal').toLowerCase() === 'normal'
        ? sortItineraries(stampedCombos, sortBy, { preferredMode })
        : rankCascadeItineraries(stampedCombos, { urgency, maxBudget })

      // Stage 7 Barrier: Production Error Firewall (DROP any HARD D1 failure, LABEL unconfirmed items)
      const cfg = getServerConfig()
      const fwCombos = runFinalErrorFirewall(rankedCombos, {
        requestedOrigin: originCode,
        requestedDest: destCode,
        requestedMode: preferredMode,
        passengers,
        isProd: cfg.isVercelProd,
        includeEstimatedFares: false
      })
      const mergedCombos = fwCombos.passed
      const droppedIds = new Set(fwCombos.dropped.map((d) => d.id).filter(Boolean))

      const fwNearestAir = runFinalErrorFirewall(mmResult?.nearestAirportOptions || [], {
        requestedOrigin: originCode,
        requestedDest: destCode,
        requestedMode: preferredMode,
        passengers,
        isProd: cfg.isVercelProd,
        includeEstimatedFares: false,
        allowNearestAirportFallback: true
      }).passed

      const baseSplitFallback = (wantsRail && !strictMode)
        ? (mmResult?.rankedTiers?.length ? mmResult.rankedTiers : (recoveryBase.rankedTiers || []))
        : (strictMode ? [] : (mmResult?.rankedTiers?.length ? mmResult.rankedTiers : (recoveryBase.rankedTiers || [])))
      const safeFallbackTiers = runFinalErrorFirewall(baseSplitFallback, {
        requestedOrigin: originCode,
        requestedDest: destCode,
        requestedMode: preferredMode,
        passengers,
        isProd: cfg.isVercelProd,
        includeEstimatedFares: false
      }).passed

      const verifiedLiveSplits = (liveHydration.hydratedSplits || []).filter((s) => !droppedIds.has(s.id))
      const verifiedCombos = mergedCombos.filter((c) => !c.hasUnverifiedHalt)
      const rankedTiers = verifiedCombos.length > 0
        ? [
            ...(verifiedLiveSplits.length ? [{ ...verifiedLiveSplits[0], ...classifyItineraryConfirmation(verifiedLiveSplits[0]), tier: 'smart-balanced', tierLabel: 'Smart Balanced (Live Verified)' }] : []),
            ...verifiedCombos.filter((c) => c.id !== verifiedLiveSplits[0]?.id).slice(0, 5)
          ].slice(0, 6)
        : safeFallbackTiers.filter((c) => !c.hasUnverifiedHalt)

      const allSplitRoutes = wantsRail
        ? [
            ...verifiedLiveSplits,
            ...(mmResult?.allSplitRoutes || recoveryBase.allSplitRoutes || [])
              .filter((s) => !liveHydration.hydratedHubCodes.has(String(s.hubCode || '').toUpperCase()) && !droppedIds.has(s.id))
          ]
        : []

      return {
        ...recoveryBase,
        ...mmResult,
        urgency,
        quota,
        preferredMode,
        availableCombinationPairs: [...new Set(mergedCombos.map((c) => c.combinationPair).filter(Boolean))],
        directRoutes,
        directCount: directRoutes.length,
        quotaExtensions,
        quotaExtensionsCount: quotaExtensions.length,
        sameTrainSplitsCount: sameTrainSplitItineraries.length,
        allSplitRoutes,
        splitRoutesCount: allSplitRoutes.length,
        rankedTiers,
        combinations: mergedCombos,
        nearestAirportOptions: fwNearestAir,
        tieredRoutes: rankedTiers,
        firewallReport: fwCombos.stats,
        firewallMode: fwCombos.mode,
        haltVerificationSummary: mmResult?.haltVerificationSummary || null,
        fetched_at: nowIso,
        gtfsUsed: gtfsAdded.length > 0,
        liveRailUsed: liveHydration.liveUsed
      }
    })

    const data = cached.data
    const fetchedAt = data.fetched_at || cached.cachedAt || new Date().toISOString()
    const source = data.liveRailUsed ? 'API' : (data.gtfsUsed ? 'GTFS_STATIC' : 'TIMETABLE')
    const provenance = {
      source,
      provider: data.liveRailUsed ? 'RailCore Live + TravelMate RAPTOR + India_GTFS' : 'TravelMate RAPTOR + India_GTFS',
      providerId: data.liveRailUsed ? 'railcore+raptor-gtfs' : 'local-raptor-gtfs',
      keyLabel: data.liveRailUsed ? 'railcore_live+gtfs' : 'local_raptor_csr+gtfs',
      fetched_at: fetchedAt,
      dataAgeMs: Math.max(0, Date.now() - Date.parse(fetchedAt)),
      confidence: data.liveRailUsed ? 0.96 : 0.85
    }

    return res.status(200).json({
      ok: true,
      mode: 'success',
      source,
      provider: provenance.provider,
      keyLabel: provenance.keyLabel,
      fetched_at: fetchedAt,
      dataAgeMs: provenance.dataAgeMs,
      confidence: provenance.confidence,
      provenance,
      fromCache: Boolean(cached.fromCache),
      data
    })
  } catch (err) {
    return res.status(502).json({
      ok: false,
      mode: 'engine-error',
      errorClass: 'UPSTREAM_5XX',
      message: err.message || 'Multimodal recovery engine failed.',
      data: null
    })
  }
}
