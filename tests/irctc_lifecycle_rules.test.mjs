import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = process.cwd()

test('IRCTC Lifecycle Rules: charting schedule handles <2PM previous-night 9PM & >=2PM T-8h rules', async () => {
  const mod = await import('../src/utils/irctcLifecycleRules.js')
  assert.equal(typeof mod.calculateChartingSchedule, 'function')

  const morningTrain = mod.calculateChartingSchedule({ travelDate: '2027-01-10', departTime: '06:30' })
  assert.equal(morningTrain.firstChartDate, '2027-01-09')
  assert.equal(morningTrain.firstChartTime, '21:00')
  assert.equal(morningTrain.finalChartDate, '2027-01-10')
  assert.equal(morningTrain.finalChartTime, '06:00')
  assert.ok(morningTrain.onlineChartsUrl.includes('irctc.co.in/online-charts'))

  const eveningTrain = mod.calculateChartingSchedule({ travelDate: '2027-01-10', departTime: '18:45' })
  assert.equal(eveningTrain.firstChartDate, '2027-01-10')
  assert.equal(eveningTrain.firstChartTime, '10:45')
  assert.equal(eveningTrain.finalChartTime, '18:15')
})

test('IRCTC Lifecycle Rules: cancellation slabs & WL/RAC/Tatkal rules match official tariffs', async () => {
  const mod = await import('../src/utils/irctcLifecycleRules.js')
  const cnfEarly = mod.calculateCancellationEstimate({ classType: '3A', ticketStatus: 'CNF', farePaid: 1800, hoursBeforeDeparture: 72 })
  assert.equal(cnfEarly.deduction, 180)
  assert.equal(cnfEarly.refundAmount, 1620)

  const cnf12to48 = mod.calculateCancellationEstimate({ classType: '3A', ticketStatus: 'CNF', farePaid: 2000, hoursBeforeDeparture: 24 })
  assert.equal(cnf12to48.deduction, 500)
  assert.equal(cnf12to48.refundAmount, 1500)

  const cnfLate = mod.calculateCancellationEstimate({ classType: 'SL', ticketStatus: 'CNF', farePaid: 600, hoursBeforeDeparture: 2 })
  assert.equal(cnfLate.refundAmount, 0)

  const tatkalCnf = mod.calculateCancellationEstimate({ classType: '3A', ticketStatus: 'CNF', quota: 'TQ', farePaid: 2100, hoursBeforeDeparture: 20 })
  assert.equal(tatkalCnf.refundAmount, 0)

  const wlAutoCancel = mod.calculateCancellationEstimate({ classType: '3A', ticketStatus: 'WL', farePaid: 1500, chartPrepared: true })
  assert.equal(wlAutoCancel.deduction, 0)
  assert.equal(wlAutoCancel.refundAmount, 1500)
})

test('IRCTC Lifecycle Rules: 24h boarding cutoff, Vikalp conflict & SS <=2 pax guard', async () => {
  const mod = await import('../src/utils/irctcLifecycleRules.js')
  const nowMs = Date.parse('2027-01-08T10:00:00+05:30')

  const tooLate = mod.isBoardingPointChangeEligible({ travelDate: '2027-01-09', departTime: '06:00', nowMs })
  assert.equal(tooLate.eligible, false)

  const valid = mod.isBoardingPointChangeEligible({ travelDate: '2027-01-10', departTime: '18:00', nowMs })
  assert.equal(valid.eligible, true)

  const adv = mod.getPreCheckoutPreferencesAdvice({
    urgency: 'Emergency',
    travelDate: '2027-01-10',
    departTime: '18:00',
    quota: 'SS',
    passengers: 3,
    bookingStrategy: 'UPSTREAM_BOARDING_SHIFT',
    nowMs
  })
  assert.equal(adv.considerAutoUpgradation.recommended, true)
  assert.equal(adv.bookOnlyIfConfirmed.recommended, true)
  assert.equal(adv.avoidVikalp.warn, true)
  assert.ok(adv.quotaWarnings.some((w) => w.includes('2') && w.toLowerCase().includes('lower berth')))
})

test('GTFS Same-Train Intermediate Cut (2-PNR Same Train Alternate) + 24h Boarding Guard', async () => {
  const gtfs = await import('../server/services/gtfsService.js')
  assert.equal(typeof gtfs.findSameTrainIntermediateSplits, 'function')

  const cuts = gtfs.findSameTrainIntermediateSplits({
    trainNumber: '16316',
    fromCode: 'QLN',
    toCode: 'ERS',
    date: '2027-01-08'
  })
  assert.ok(Array.isArray(cuts) && cuts.length >= 1, 'Expected intermediate cut junctions on 16316 QLN -> ERS (e.g. KYJ/CNGR/ALLP)')
  for (const c of cuts) {
    assert.equal(c.transferCount, 0)
    assert.equal(c.type, 'same-train-split')
    assert.ok(c.hubCode && c.leg1 && c.leg2)
    assert.equal(c.leg1.trainNumber, '16316')
    assert.equal(c.leg2.trainNumber, '16316')
  }

  // Verify 24h guard suppresses UPSTREAM_BOARDING_SHIFT when departure is <24h away
  const tooCloseExts = gtfs.findSameTrainQuotaExtensions({
    trainNumber: '16316',
    fromCode: 'KYJ',
    toCode: 'ERS',
    date: '2027-01-08',
    nowMs: Date.parse('2027-01-08T10:00:00+05:30')
  })
  assert.equal(
    tooCloseExts.some((e) => e.strategy === 'UPSTREAM_BOARDING_SHIFT'),
    false,
    'UPSTREAM_BOARDING_SHIFT must be excluded when departure is <24h away (IRCTC locks boarding change)'
  )
})

test('UI & Assistant integrate IRCTC Quota picker, Charting/TDR guide & updated 2025-2026 rules', () => {
  const plannerSrc = fs.readFileSync(path.join(ROOT, 'src/planner/NormalPlanner.jsx'), 'utf8')
  const resultsSrc = fs.readFileSync(path.join(ROOT, 'src/components/LiveResultsPanel.jsx'), 'utf8')
  const pnrSrc = fs.readFileSync(path.join(ROOT, 'src/components/PnrPredictorModal.jsx'), 'utf8')
  assert.ok(plannerSrc.includes('planner-quota-select'))
  assert.ok(resultsSrc.includes('irctc-preference-advisor'))
  assert.ok(pnrSrc.includes('irctc-charting-tdr-guide'))
})
