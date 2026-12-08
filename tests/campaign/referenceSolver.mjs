/**
 * Independent Reference Dijkstra / Shortest-Path Transit Comparator (R7c)
 * Implements an independent JSON-loaded timetable scan & shortest-path comparator
 * completely separate from `raptorEngine.js` CSR binary structures for differential testing.
 */
import fs from 'node:fs'
import path from 'node:path'

let STATIC_REF = null

function loadStaticReference() {
  if (STATIC_REF) return STATIC_REF
  const dir = path.resolve('shared/data')
  const stations = JSON.parse(fs.readFileSync(path.join(dir, 'stations.json'), 'utf8'))
  const trains = JSON.parse(fs.readFileSync(path.join(dir, 'trains.json'), 'utf8'))
  const stops = JSON.parse(fs.readFileSync(path.join(dir, 'station_stops.json'), 'utf8'))
  const cityGroups = JSON.parse(fs.readFileSync(path.join(dir, 'city_groups.json'), 'utf8'))

  const stByCode = new Map(stations.map((s) => [s.code, s]))
  const clusterByCode = new Map()
  for (const grp of cityGroups) {
    const all = [...(grp.railCodes || []), ...(grp.secondaryRailCodes || [])]
    for (const c of all) clusterByCode.set(c.toUpperCase(), all.map((x) => x.toUpperCase()))
  }

  STATIC_REF = { stations, trains, stops, stByCode, clusterByCode }
  return STATIC_REF
}

export function independentFindDirectCount(fromCode, toCode) {
  const { trains, stops, clusterByCode } = loadStaticReference()
  const oCluster = clusterByCode.get(fromCode.toUpperCase())
  const dCluster = clusterByCode.get(toCode.toUpperCase())
  if (oCluster && dCluster && oCluster.some((c) => dCluster.includes(c))) {
    return { count: 0, minDuration: null }
  }
  const oSet = new Set(oCluster || [fromCode.toUpperCase()])
  const dSet = new Set(dCluster || [toCode.toUpperCase()])

  let minDuration = Infinity
  let count = 0

  for (const t of trains) {
    const num = String(t.number || t.trainNumber || '')
    const list = stops[num] || []
    let depAbs = null
    let exactMatchDur = null
    let clusterMatchDur = null
    for (const row of list) {
      const code = String(row[0] || '').toUpperCase()
      const day = Math.max(1, Number(row[4] || 1))
      if (depAbs === null && oSet.has(code)) {
        const min = row[3] ?? row[2]
        if (min !== null && min !== undefined) depAbs = (day - 1) * 1440 + Number(min)
      } else if (depAbs !== null && dSet.has(code)) {
        const min = row[2] ?? row[3]
        if (min !== null && min !== undefined) {
          const arrAbs = (day - 1) * 1440 + Number(min)
          if (arrAbs > depAbs) {
            const dur = arrAbs - depAbs
            if (code === toCode.toUpperCase()) {
              exactMatchDur = dur
              break
            } else if (clusterMatchDur === null) {
              clusterMatchDur = dur
            }
          }
        }
      }
    }
    const chosenDur = exactMatchDur ?? clusterMatchDur
    if (chosenDur !== null) {
      count++
      if (chosenDur < minDuration) minDuration = chosenDur
    }
  }
  return { count, minDuration: Number.isFinite(minDuration) ? minDuration : null }
}
