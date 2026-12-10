import { EventEmitter } from 'node:events';
import { STOCKS, DELAY_MIN } from './stocks.js';

/** Holds the newest quote per stock and emits 'quote' when one changes. */
export class Feed extends EventEmitter {
  quotes = new Map();
  streaming = false;
  lastPollOk = 0;

  applyMeta(symbol, m) {
    const time = m.regularMarketTime * 1000, old = this.quotes.get(symbol), reg = m.currentTradingPeriod?.regular;
    const next = {
      symbol, currency: m.currency,
      prevClose: m.previousClose ?? m.chartPreviousClose,
      open: reg?.start ?? 0, close: reg?.end ?? 0, tz: m.exchangeTimezoneName,
      // A streamed tick can be newer than the poll: never step backwards.
      ...(old && old.time > time ? { price: old.price, time: old.time } : { price: m.regularMarketPrice, time }),
    };
    if (old && ['price', 'time', 'prevClose', 'open', 'close'].every(k => old[k] === next[k])) return;
    this.quotes.set(symbol, next);
    this.emit('quote', next);
  }

  applyTick({ symbol, price, time }) {
    const old = this.quotes.get(symbol);
    if (!old || !(price > 0) || !(time > 0) || time < old.time) return false;
    if (time === old.time && price === old.price) return false;
    const next = { ...old, price, time };
    this.quotes.set(symbol, next);
    this.emit('quote', next);
    return true;
  }

  isOpen(now = Date.now()) {
    const s = now / 1000;
    return [...this.quotes.values()].some(q => s >= q.open && s < q.close + DELAY_MIN * 60);
  }

  status(now = Date.now()) {
    return { streaming: this.streaming, lastPollOk: this.lastPollOk, open: this.isOpen(now), delayMin: DELAY_MIN, now };
  }
  snapshot() { return STOCKS.map(s => this.quotes.get(s.symbol)).filter(Boolean); }
}
