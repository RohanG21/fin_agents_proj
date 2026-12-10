const DAY = 86400;
export const PRESETS = {
  '1d': { range: '1d', interval: '1m', step: 60 },
  '1w': { range: '5d', interval: '5m', step: 300 },
  '1m': { range: '1mo', interval: '30m', step: 1800 },
  '3m': { range: '3mo', interval: '1h', step: 3600 },
};
export class RangeError400 extends Error {}

const parseDate = s => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s ?? '')) throw new RangeError400('Dates must be YYYY-MM-DD.');
  const ms = Date.parse(s + 'T00:00:00Z');
  if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== s) throw new RangeError400('That date does not exist.');
  return ms / 1000;
};

/** Earliest selectable day: three calendar months back, clamped to month end. */
export function earliestDay(nowMs) {
  const n = new Date(nowMs);
  const last = new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth() - 2, 0)).getUTCDate();
  return Date.UTC(n.getUTCFullYear(), n.getUTCMonth() - 3, Math.min(n.getUTCDate(), last)) / 1000;
}

/** Turn query parameters into an upstream request. Nothing over 3 months gets through. */
export function resolveRange(params, nowMs = Date.now()) {
  const preset = params.get('range');
  if (preset !== 'custom') {
    if (!Object.hasOwn(PRESETS, preset ?? '')) throw new RangeError400('Time frame must be 1d, 1w, 1m, 3m or custom.');
    const { range, interval, step } = PRESETS[preset];
    return { key: preset, step, interval, query: { range, interval }, live: true };
  }
  const from = parseDate(params.get('from')), to = parseDate(params.get('to'));
  const today = Math.floor(nowMs / 864e5) * DAY;
  if (from > to) throw new RangeError400('The start date must be on or before the end date.');
  if (to > today) throw new RangeError400('The end date cannot be in the future.');
  if (from < earliestDay(nowMs)) throw new RangeError400('The time frame cannot reach back more than 3 months.');
  // Yahoo keeps 1m bars for a week and 5m bars for 60 days, so age matters as well as span.
  const age = (today - from) / DAY, span = (to - from) / DAY + 1;
  const [interval, step] = span <= 2 && age < 6 ? ['1m', 60]
    : span <= 7 && age < 55 ? ['5m', 300]
    : span <= 31 && age < 55 ? ['30m', 1800] : ['1h', 3600];
  return { key: `${from}-${to}`, step, interval, live: to === today,
    query: { period1: from, period2: to + DAY, interval } };
}
