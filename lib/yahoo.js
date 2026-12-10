import { STOCKS } from './stocks.js';
const HOST = 'https://query1.finance.yahoo.com/v8/finance/chart/';

// Yahoo streams base64 protobuf. Only the fields used here are decoded.
export function decodeTick(b64) {
  const b = Buffer.from(b64, 'base64');
  let i = 0;
  const varint = () => {
    let v = 0n, s = 0n, x;
    do {
      if (i >= b.length || s > 63n) throw new Error('bad varint');
      x = b[i++]; v |= BigInt(x & 127) << s; s += 7n;
    } while (x & 128);
    return v;
  };
  const zigzag = v => Number((v >> 1n) ^ -(v & 1n));
  const out = {};
  while (i < b.length) {
    const tag = Number(varint()), field = tag >> 3;
    switch (tag & 7) {
      case 0: { const v = varint(); if (field === 3) out.time = zigzag(v); break; }
      case 1: i += 8; break;
      case 2: { const n = Number(varint()); if (field === 1) out.symbol = b.toString('utf8', i, i + n); i += n; break; }
      case 5: { if (field === 2) out.price = Number(b.readFloatLE(i).toPrecision(7)); i += 4; break; }
      default: throw new Error('bad wire type');
    }
  }
  return out;
}

export async function fetchChart(symbol, query) {
  const res = await fetch(HOST + encodeURIComponent(symbol) + '?' + new URLSearchParams(query), {
    headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) throw new Error(`Yahoo returned ${res.status} for ${symbol}`);
  const r = (await res.json()).chart?.result?.[0];
  if (!r) throw new Error(`Yahoo returned no data for ${symbol}`);
  return r;
}

// `until` (exclusive, seconds) drops the current quote Yahoo appends to past windows.
export function toBars(result, step, until = Infinity) {
  const q = result.indicators?.quote?.[0] ?? {}, seen = new Map();
  (result.timestamp ?? []).forEach((ts, i) => {
    const close = q.close?.[i];
    if (close == null || ts >= until) return;
    const t = Math.floor(ts / step) * step, high = q.high?.[i] ?? close, low = q.low?.[i] ?? close, p = seen.get(t);
    seen.set(t, p ? { t, c: close, h: Math.max(p.h, high), l: Math.min(p.l, low) } : { t, c: close, h: high, l: low });
  });
  return [...seen.values()].sort((a, b) => a.t - b.t);
}

/** Streams from Yahoo's socket, reconnecting with backoff. */
export function connectStream(onTick, onState) {
  let ws, timer, wait = 1000, stopped = false;
  const open = () => {
    ws = new WebSocket('wss://streamer.finance.yahoo.com/?version=2');
    ws.onopen = () => { wait = 1000; onState(true); ws.send(JSON.stringify({ subscribe: STOCKS.map(s => s.symbol) })); };
    ws.onmessage = e => {
      try { const m = JSON.parse(e.data); if (m.type === 'pricing') onTick(decodeTick(m.message)); }
      catch (err) { console.warn('Skipped a malformed tick:', err.message); }
    };
    ws.onerror = () => {};
    ws.onclose = () => {
      onState(false);
      if (!stopped) { timer = setTimeout(open, wait); wait = Math.min(wait * 2, 60000); }
    };
  };
  open();
  return () => { stopped = true; clearTimeout(timer); ws.close(); };
}
