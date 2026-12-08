/**
 * TravelMate Delay Provider Adapter
 * Standing Decision S2: Live delay time-to-live is strictly 15 minutes.
 * If delay snapshot is older than 15 minutes or missing, reports 'Live delay unavailable'.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '../..');

const DELAY_TTL_MS = 15 * 60 * 1000; // 15 minutes

export class DelayProvider {
  constructor({ snapshotPath = null } = {}) {
    this.snapshotPath = snapshotPath || path.resolve(ROOT, 'shared/data/delay_snapshot.json');
  }

  getDelaySnapshot() {
    if (!fs.existsSync(this.snapshotPath)) {
      return null;
    }
    try {
      const content = fs.readFileSync(this.snapshotPath, 'utf8');
      return JSON.parse(content);
    } catch (_) {
      return null;
    }
  }

  getTrainDelay(trainNumber) {
    if (!trainNumber) {
      return {
        available: false,
        delayMinutes: null,
        isCancelled: false,
        status: 'Live delay unavailable',
        notice: 'Live delay data unavailable or unobserved.'
      };
    }

    const snapshot = this.getDelaySnapshot();
    if (!snapshot || !snapshot.observedAt) {
      return {
        available: false,
        delayMinutes: null,
        isCancelled: false,
        status: 'Live delay unavailable',
        notice: 'Live delay snapshot not found.'
      };
    }

    const observedTime = new Date(snapshot.observedAt).getTime();
    const now = Date.now();
    const ageMs = now - observedTime;

    // Strict 15-minute expiration per Standing Decision S2
    if (ageMs > DELAY_TTL_MS || isNaN(observedTime)) {
      const ageMinutes = Math.round(ageMs / 60000);
      return {
        available: false,
        delayMinutes: null,
        isCancelled: false,
        status: 'Live delay unavailable',
        notice: `Delay snapshot is stale (${ageMinutes} minutes old, exceeds 15-minute threshold).`
      };
    }

    const delaysMap = snapshot.delays || {};
    const trainInfo = delaysMap[String(trainNumber).trim()];

    if (!trainInfo) {
      return {
        available: false,
        delayMinutes: null,
        isCancelled: false,
        status: 'Live delay unavailable',
        notice: `No delay observation recorded for train ${trainNumber} in latest snapshot.`
      };
    }

    const delayMinutes = typeof trainInfo.d === 'number' ? trainInfo.d : 0;
    const isCancelled = Boolean(trainInfo.c);

    return {
      available: true,
      delayMinutes,
      isCancelled,
      observedAt: snapshot.observedAt,
      ageMinutes: Math.round(ageMs / 60000),
      status: isCancelled ? 'Cancelled' : (delayMinutes > 0 ? `Late by ${delayMinutes}m` : 'On time'),
      notice: `Observed ${Math.round(ageMs / 60000)}m ago via NTES poller.`
    };
  }

  calculateSafeDelayAbsorption(slackMinutes, delayMinutes) {
    if (delayMinutes === null || delayMinutes === undefined) {
      return {
        display: 'Safe up to slack window',
        remainingSlackMinutes: slackMinutes,
        status: 'Live delay unavailable'
      };
    }
    const remaining = Math.max(0, slackMinutes - delayMinutes);
    return {
      display: `Safe up to +${remaining}m additional delay`,
      remainingSlackMinutes: remaining,
      status: remaining >= 30 ? 'Adequate buffer' : 'Tight buffer'
    };
  }
}

export const delayProvider = new DelayProvider();
