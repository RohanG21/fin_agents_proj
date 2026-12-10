import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeTick, toBars } from '../lib/yahoo.js';
import { Feed } from '../lib/feed.js';
import { resolveRange } from '../lib/ranges.js';

const NOW = Date.parse('2026-12-01T12:00:00Z');
const go = s => resolveRange(new URLSearchParams(s), NOW);

test('decodes a tick captured from Yahoo', () => {
  const t = decodeTick('CgdCVEMtVVNEFaRubEcY8PfatMZoIgNVU0QqA0NDQzApOAFFjwl9QEiAoNeg8QFVDOZvR11tXGdHZYDgD0V9ApZoR7ABgKDXoPEB2AEE4AGAoNeg8QHoAYCg16DxAfIBA0JUQ4ECAAAAABUwc0GJAgAAoz/LuHFC9QKA4A9F/QKPCX1A'.slice(0, 64));
  assert.equal(t.symbol, 'BTC-USD');
  assert.ok(t.price > 60000 && t.price < 61000, String(t.price));
  assert.equal(new Date(t.time).getUTCFullYear(), 2026);
});
test('rejects truncated ticks', () => assert.throws(() => decodeTick('gICA')));
test('three months is the maximum', () => {
  assert.equal(go('range=3m').query.range, '3mo');
  for (const s of ['range=6m', 'range=1y', 'range=toString', '', 'range=custom&from=2026-08-31&to=2026-12-01']) assert.throws(() => go(s), undefined, s);
  assert.ok(go('range=custom&from=2026-09-01&to=2026-12-01'));
});
test('rejects bad custom dates', () => {
  for (const s of ['from=2026-11-31&to=2026-12-01', 'from=2026-11-20&to=2026-11-10', 'from=2026-11-20&to=2026-12-02', 'from=x&to=y']) assert.throws(() => go('range=custom&' + s));
});
test('three months back from a long month end is clamped', () =>
  assert.ok(resolveRange(new URLSearchParams('range=custom&from=2026-02-28&to=2026-05-31'), Date.parse('2026-05-31T12:00Z'))));
test('feed never steps backwards and ignores unknown stocks', () => {
  const f = new Feed(); let n = 0; f.on('quote', () => n++);
  const meta = { currency: 'EUR', regularMarketPrice: 100, regularMarketTime: 1000, previousClose: 99 };
  f.applyMeta('ASML.AS', meta); f.applyMeta('ASML.AS', meta);
  assert.equal(n, 1);
  assert.equal(f.applyTick({ symbol: 'ASML.AS', price: 101, time: 1001000 }), true);
  assert.equal(f.applyTick({ symbol: 'ASML.AS', price: 90, time: 999000 }), false);
  assert.equal(f.applyTick({ symbol: 'NOPE', price: 1, time: 2e6 }), false);
  f.applyMeta('ASML.AS', meta);
  assert.equal(f.quotes.get('ASML.AS').price, 101);
});
test('bars drop gaps and merge duplicates', () =>
  assert.deepEqual(toBars({ timestamp: [60, 120, 130], indicators: { quote: [{ close: [1, null, 3], high: [1, null, 4], low: [1, null, 2] }] } }, 60),
    [{ t: 60, c: 1, h: 1, l: 1 }, { t: 120, c: 3, h: 4, l: 2 }]));
test('a past window excludes the current quote Yahoo appends', () =>
  assert.equal(toBars({ timestamp: [60, 999], indicators: { quote: [{ close: [1, 9] }] } }, 60, 120).length, 1));
