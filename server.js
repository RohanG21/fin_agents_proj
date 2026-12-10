import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { STOCKS } from './lib/stocks.js';
import { Feed } from './lib/feed.js';
import { fetchChart, toBars, connectStream } from './lib/yahoo.js';
import { resolveRange, earliestDay, RangeError400 } from './lib/ranges.js';

const FILES = {
  '/': ['index.html', 'text/html'], '/app.js': ['app.js', 'text/javascript'],
  '/chart.js': ['chart.js', 'text/javascript'], '/style.css': ['style.css', 'text/css'],
};
const PUBLIC = new URL('./public/', import.meta.url);

export function createApp(feed) {
  const clients = new Set(), cache = new Map();
  const send = (res, event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  const broadcast = (event, data) => { for (const c of clients) send(c, event, data); };
  feed.on('quote', q => broadcast('quote', q));
  feed.on('status', () => broadcast('status', feed.status()));

  async function loadHistory(r) {
    const hit = cache.get(r.key);
    if (hit && Date.now() - hit.at < 15000) return hit.promise;
    const promise = Promise.allSettled(STOCKS.map(async s => {
      const res = await fetchChart(s.symbol, r.query);
      return { symbol: s.symbol, base: res.meta.chartPreviousClose, bars: toBars(res, r.step, r.query.period2) };
    })).then(out => {
      const series = out.filter(o => o.status === 'fulfilled').map(o => o.value);
      if (!series.length) throw out[0].reason;
      return { step: r.step, interval: r.interval, live: r.live, series,
        missing: STOCKS.filter((_, i) => out[i].status === 'rejected').map(s => s.name) };
    });
    for (const [k, v] of cache) if (Date.now() - v.at > 15000) cache.delete(k);
    cache.set(r.key, { at: Date.now(), promise });
    promise.catch(() => cache.delete(r.key));
    return promise;
  }

  const json = (res, code, body) => {
    res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(body));
  };

  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'");
    res.setHeader('X-Content-Type-Options', 'nosniff');
    try {
      if (req.method !== 'GET') return json(res, 405, { error: 'Only GET is supported.' });
      if (url.pathname === '/api/stocks') {
        return json(res, 200, { stocks: STOCKS, minDate: new Date(earliestDay(Date.now()) * 1000).toISOString().slice(0, 10) });
      }
      if (url.pathname === '/api/history') return json(res, 200, await loadHistory(resolveRange(url.searchParams)));
      if (url.pathname === '/api/stream') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
        clients.add(res);
        req.on('close', () => clients.delete(res));
        send(res, 'status', feed.status());
        for (const q of feed.snapshot()) send(res, 'quote', q);
        return;
      }
      const f = FILES[url.pathname];
      if (!f) return json(res, 404, { error: 'Not found.' });
      const body = await readFile(new URL(f[0], PUBLIC));
      res.writeHead(200, { 'Content-Type': f[1] + '; charset=utf-8', 'Cache-Control': 'no-cache' });
      res.end(body);
    } catch (err) {
      if (err instanceof RangeError400) return json(res, 400, { error: err.message });
      console.error(err.message);
      json(res, 502, { error: 'Market data is unavailable right now.' });
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const feed = new Feed();
  async function poll() {
    const out = await Promise.allSettled(STOCKS.map(async s => {
      const r = await fetchChart(s.symbol, { range: '1d', interval: '1m' });
      feed.applyMeta(s.symbol, r.meta);
    }));
    const bad = out.filter(o => o.status === 'rejected');
    bad.forEach(o => console.warn('Poll:', o.reason.message));
    if (!bad.length) feed.lastPollOk = Date.now();
    feed.emit('status');
    setTimeout(poll, feed.isOpen() ? 15000 : 60000);
  }
  poll();
  connectStream(t => feed.applyTick(t), on => { feed.streaming = on; feed.emit('status'); });
  const port = Number(process.env.PORT ?? 3000), host = process.env.HOST ?? '127.0.0.1';
  createApp(feed).listen(port, host, () => console.log(`Euro Four: http://${host}:${port}`));
}
