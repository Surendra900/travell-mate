/**
 * Honest ML Model Calibration & Promotion Gate (R5a, R5b, R5c)
 * Enforces strict statistical validation (ROC AUC, Log-Loss, Brier Score, ECE) on
 * non-synthetic consented outcome data before any ML model can replace deterministic rule heuristics.
 */

export const ML_PROMOTION_THRESHOLDS = Object.freeze({
  MIN_CONSENTED_SAMPLES: 500,
  MIN_AUC: 0.72,
  MAX_LOG_LOSS: 0.58,
  MAX_BRIER_SCORE: 0.19,
  MAX_ECE: 0.08
})

/**
 * Computes ROC AUC via exact Wilcoxon-Mann-Whitney rank statistic.
 */
export function computeRocAuc(records = []) {
  const pos = records.filter((r) => r.actualOutcome === 1).map((r) => r.predictedProb)
  const neg = records.filter((r) => r.actualOutcome === 0).map((r) => r.predictedProb)
  if (!pos.length || !neg.length) return null

  let concordant = 0
  for (const p of pos) {
    for (const n of neg) {
      if (p > n) concordant += 1
      else if (p === n) concordant += 0.5
    }
  }
  return Number((concordant / (pos.length * neg.length)).toFixed(4))
}

export function computeLogLoss(records = []) {
  if (!records.length) return null
  const eps = 1e-6
  let sum = 0
  for (const r of records) {
    const p = Math.min(1 - eps, Math.max(eps, Number(r.predictedProb)))
    const y = r.actualOutcome === 1 ? 1 : 0
    sum += -(y * Math.log(p) + (1 - y) * Math.log(1 - p))
  }
  return Number((sum / records.length).toFixed(4))
}

export function computeBrierScore(records = []) {
  if (!records.length) return null
  let sum = 0
  for (const r of records) {
    const p = Math.min(1, Math.max(0, Number(r.predictedProb)))
    const y = r.actualOutcome === 1 ? 1 : 0
    sum += (p - y) ** 2
  }
  return Number((sum / records.length).toFixed(4))
}

/**
 * Expected Calibration Error (ECE) over 10 uniform probability bins [0..1].
 */
export function computeECE(records = [], numBins = 10) {
  if (!records.length) return null
  const bins = Array.from({ length: numBins }, () => [])
  for (const r of records) {
    const p = Math.min(1, Math.max(0, Number(r.predictedProb)))
    const idx = Math.min(numBins - 1, Math.floor(p * numBins))
    bins[idx].push({ p, y: r.actualOutcome === 1 ? 1 : 0 })
  }

  let ece = 0
  for (const b of bins) {
    if (!b.length) continue
    const avgP = b.reduce((s, x) => s + x.p, 0) / b.length
    const avgY = b.reduce((s, x) => s + x.y, 0) / b.length
    ece += (b.length / records.length) * Math.abs(avgY - avgP)
  }
  return Number(ece.toFixed(4))
}

/**
 * Evaluates a candidate ML predictor against held-out real consented outcomes.
 * Returns `{ approved, metrics, fallbackEngine, reason }`.
 */
export function evaluateMlCalibrationGate(holdoutRecords = []) {
  // Reject ANY synthetic or unconsented training/eval rows (R5b, DPDP 2023)
  const validRows = (Array.isArray(holdoutRecords) ? holdoutRecords : []).filter((r) =>
    r &&
    r.consented === true &&
    r.synthetic !== true &&
    Number.isFinite(Number(r.predictedProb)) &&
    (r.actualOutcome === 0 || r.actualOutcome === 1)
  )

  if (validRows.length < ML_PROMOTION_THRESHOLDS.MIN_CONSENTED_SAMPLES) {
    return {
      approved: false,
      mlActive: false,
      inferenceEngine: 'deterministic-rule-heuristic',
      sampleCount: validRows.length,
      metrics: null,
      reason: `Insufficient consented non-synthetic outcome pairs (${validRows.length}/${ML_PROMOTION_THRESHOLDS.MIN_CONSENTED_SAMPLES}). Automatically falling back to audited rule model.`
    }
  }

  const auc = computeRocAuc(validRows)
  const logLoss = computeLogLoss(validRows)
  const brierScore = computeBrierScore(validRows)
  const ece = computeECE(validRows)

  const passes =
    auc !== null && auc >= ML_PROMOTION_THRESHOLDS.MIN_AUC &&
    logLoss !== null && logLoss <= ML_PROMOTION_THRESHOLDS.MAX_LOG_LOSS &&
    brierScore !== null && brierScore <= ML_PROMOTION_THRESHOLDS.MAX_BRIER_SCORE &&
    ece !== null && ece <= ML_PROMOTION_THRESHOLDS.MAX_ECE

  return {
    approved: passes,
    mlActive: passes,
    inferenceEngine: passes ? 'calibrated-ml-v1' : 'deterministic-rule-fallback',
    sampleCount: validRows.length,
    metrics: { auc, logLoss, brierScore, ece },
    reason: passes
      ? 'Passed all holdout discrimination and calibration thresholds.'
      : 'Holdout calibration/AUC gate failed; automatically fell back to audited rule model.'
  }
}
