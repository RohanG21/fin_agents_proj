import { LineChart } from './chart.js';

const $ = id => document.getElementById(id);
const TZ = 'Europe/Amsterdam';
const dt = o => { const f = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, ...o }); return t => f.format(t * 1000); };
const hour = dt({ hour: '2-digit', minute: '2-digit' }), day = dt({ day: 'numeric', month: 'short' });
const clock = dt({ hour: '2-digit', minute: '2-digit', second: '2-digit' });
const full = dt({ weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const nf = new Intl.NumberFormat('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const UNIT = { GBp: 'pence' };
const pct = v => Number.isFinite(v) ? (v > 0 ? '+' : v < 0 ? '−' : '') + nf.format(Math.abs(v)) + '%' : '–';
const dirText = v => !Number.isFinite(v) ? '–' : (v > 0 ? '▲ ' : v < 0 ? '▼ ' : '') + pct(v);
const dirClass = v => v > 0 ? 'up' : v < 0 ? 'down' : '';
const num = v => Number.isFinite(v) ? nf.format(v) : '–';
const make = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

let stocks = [], view = 'all', sel = { range: '1d' }, history = null, reqId = 0, aborter, status = null, linked = false;
const quotes = new Map(), tiles = new Map();
const chart = new LineChart($('chart'));

/** Server bars plus the newest streamed price. */
function seriesFor(sym) {
  const h = history?.series.find(s => s.symbol === sym);
  if (!h) return null;
  const q = quotes.get(sym);
  if (!history.live || !q) return h;
  const bars = h.bars.slice(), last = bars.at(-1);
  // Closing prints land after the bell; keep them in the final slot.
  const sec = Math.floor(Math.min(q.time / 1000, q.close || Infinity)), t = Math.floor(sec / history.step) * history.step;
  if (last && t <= last.t) bars[bars.length - 1] = { ...last, c: q.price, h: Math.max(last.h, q.price), l: Math.min(last.l, q.price) };
  else bars.push({ t, c: q.price, h: q.price, l: q.price });
  return { ...h, bars };
}
function stats(sym) {
  const s = seriesFor(sym), q = quotes.get(sym), end = s?.bars.at(-1)?.c;
  return {
    s, q, end,
    change: s && end != null ? (end / s.base - 1) * 100 : NaN,
    today: q ? (q.price / q.prevClose - 1) * 100 : NaN,
    high: s?.bars.length ? Math.max(...s.bars.map(b => b.h)) : NaN,
    low: s?.bars.length ? Math.min(...s.bars.map(b => b.l)) : NaN,
  };
}

const periodName = () => ({ '1d': 'latest session', '1w': 'five trading days', '1m': 'past month', '3m': 'past three months' })[sel.range]
  ?? `${day(Date.parse(sel.from) / 1000)} to ${day(Date.parse(sel.to) / 1000)}`;

function render() {
  const all = stocks.map((st, i) => ({ st, color: `var(--s${i})`, ...stats(st.symbol) }));
  for (const a of all) {
    const t = tiles.get(a.st.symbol);
    t.root.setAttribute('aria-pressed', view === a.st.symbol);
    t.px.replaceChildren(num(a.q?.price) + ' ', make('small', '', a.q ? UNIT[a.q.currency] ?? a.q.currency : ''));
    t.ch.className = 'ch ' + dirClass(a.change);
    t.ch.textContent = dirText(a.change);
    t.when.textContent = a.q ? `Last trade ${day(a.q.time / 1000)}, ${clock(a.q.time / 1000)}` : 'Waiting for a price';
  }
  for (const b of $('views').children) b.setAttribute('aria-pressed', b.dataset.view === view);
  if (!history) return;

  const shown = all.filter(a => a.s && (view === 'all' || a.st.symbol === view));
  const times = new Set(shown.flatMap(a => a.s.bars.map(b => b.t)));
  // On one day, reserve the whole session so the line grows into it.
  const firstQ = shown.map(a => a.q).find(Boolean);
  if (sel.range === '1d' && firstQ && Math.max(...times) >= firstQ.open) for (let t = firstQ.open; t <= firstQ.close; t += 60) times.add(t);
  const axis = [...times].sort((a, b) => a - b), compare = view === 'all';
  const cur = shown[0]?.q ? UNIT[shown[0].q.currency] ?? shown[0].q.currency : '';
  const series = shown.map(a => {
    const m = new Map(a.s.bars.map(b => [b.t, b.c]));
    return { name: a.st.name, color: a.color, values: axis.map(t => { const c = m.get(t); return c == null ? null : compare ? (c / a.s.base - 1) * 100 : c; }) };
  });
  const oneDay = day(axis[0] ?? 0) === day(axis.at(-1) ?? 0);
  const onHour = t => hour(Math.floor(t / 3600) * 3600);
  $('title').textContent = compare ? 'Relative performance' : `${shown[0]?.st.name ?? 'This stock'} price`;
  $('subtitle').textContent = compare ? `Percent change from the close before the period, ${periodName()}` : `${cur}, ${periodName()}. The line marks the close before the period.`;
  const compact = (v, d) => v.toLocaleString('en-GB', { maximumFractionDigits: d });
  chart.draw({ series, times: axis, baseline: compare ? 0 : shown[0]?.s.base,
    axisFormat: compare ? v => (v > 0 ? '+' : v < 0 ? '−' : '') + compact(Math.abs(v), 2) + '%' : v => compact(v, 2),
    format: compare ? pct : v => `${num(v)} ${cur}`, tick: oneDay ? onHour : day, full });
  $('legend').replaceChildren(...(compare ? series.map(s => { const n = make('span'); const k = make('span', 'key'); k.style.background = s.color; n.append(k, s.name); return n; }) : []));

  const head = (...c) => { const h = make('thead'), r = make('tr'); r.append(...c.map(x => { const th = make('th', '', x); th.scope = 'col'; return th; })); h.append(r); return h; };
  const body = make('tbody');
  for (const a of all) {
    const r = make('tr'), th = make('th', '', a.st.name); th.scope = 'row';
    r.append(th, make('td', '', a.q ? UNIT[a.q.currency] ?? a.q.currency : '–'), make('td', '', num(a.s?.base)), make('td', '', num(a.end)), make('td', dirClass(a.change), dirText(a.change)),
      make('td', dirClass(a.today), dirText(a.today)), make('td', '', num(a.high)), make('td', '', num(a.low)));
    body.append(r);
  }
  $('summary').replaceChildren(head('Stock', 'Currency', 'Close before period', 'Period end', 'Period change', 'Latest session', 'Period high', 'Period low'), body);

  if (!document.querySelector('details').open) return;
  const rows = make('tbody');
  for (let i = axis.length - 1; i >= 0; i--) {
    if (series.every(s => s.values[i] == null)) continue;
    const r = make('tr'), th = make('th', '', full(axis[i])); th.scope = 'row';
    r.append(th, ...series.map(s => make('td', '', s.values[i] == null ? '–' : compare ? pct(s.values[i]) : num(s.values[i]))));
    rows.append(r);
  }
  $('data').replaceChildren(head('Time', ...series.map(s => compare ? s.name : `${s.name} (${cur})`)), rows);
}
let queued = false;
const schedule = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; render(); }); } };

function renderStatus() {
  const s = $('status');
  let state = 'off', text;
  if (!linked) { state = 'bad'; text = 'Connection lost. Reconnecting…'; }
  else if (!status) text = 'Connecting…';
  else if (Date.now() - status.lastPollOk > 150000) {
    state = 'bad'; text = 'Price updates are failing. Showing the last known prices.';
  } else if (!status.open) text = 'Markets closed. Showing the last trades.';
  else { state = 'on'; text = status.streaming ? `Streaming, ${status.delayMin} min exchange delay` : `Updating every 15 s, ${status.delayMin} min exchange delay`; }
  if (s.textContent !== text) s.textContent = text;
  s.dataset.s = state;
}

async function load(quiet = false) {
  const id = ++reqId;
  aborter?.abort(); aborter = new AbortController();
  for (const b of $('presets').children) b.setAttribute('aria-pressed', b.dataset.range === sel.range);
  $('apply').classList.toggle('on', sel.range === 'custom');
  const busy = on => ['chart', 'tiles', 'summary'].forEach(k => $(k).classList.toggle('busy', on));
  if (!quiet) { busy(true); chart.clear(); }
  try {
    const res = await fetch('/api/history?' + new URLSearchParams(sel), { signal: aborter.signal });
    const body = await res.json();
    if (id !== reqId) return;
    if (!res.ok) throw Object.assign(new Error(body.error), { final: res.status === 400 });
    history = body;
    $('error').hidden = !body.missing.length;
    $('error').textContent = body.missing.length ? `No data right now for ${body.missing.join(', ')}.` : '';
    render();
  } catch (e) {
    if (id !== reqId) return;
    // Never leave the previous period's numbers under the new period's name.
    if (!quiet) { history = null; chart.draw(null); $('summary').replaceChildren(); $('data').replaceChildren(); $('legend').replaceChildren(); $('title').textContent = 'Chart unavailable'; $('subtitle').textContent = ''; render(); }
    $('error').hidden = false;
    $('error').textContent = e.final ? e.message : `${e.message || 'Could not load prices.'} Retrying within a minute.`;
  } finally { if (id === reqId) busy(false); }
}

function pick(next) { view = next; chart.clear(); render(); }

async function start() {
  const meta = await (await fetch('/api/stocks')).json();
  stocks = meta.stocks;
  const addView = (v, label) => { const b = make('button', '', label); b.type = 'button'; b.dataset.view = v; b.onclick = () => pick(v); $('views').append(b); };
  addView('all', 'Compare');
  stocks.forEach((s, i) => {
    addView(s.symbol, s.name);
    const root = make('button', 'tile'); root.type = 'button';
    const nm = make('span', 'nm'), key = make('span', 'key'); key.style.background = `var(--s${i})`; nm.append(key, s.name);
    const t = { root, px: make('span', 'px'), ch: make('span', 'ch'), when: make('span', 'when') };
    root.append(nm, make('span', 'sub', `${s.sector}, ${s.venue}`), t.px, t.ch, t.when);
    root.onclick = () => pick(view === s.symbol ? 'all' : s.symbol);
    tiles.set(s.symbol, t); $('tiles').append(root);
  });
  const today = new Date().toISOString().slice(0, 10);
  for (const k of ['from', 'to']) { $(k).min = meta.minDate; $(k).max = today; }
  $('from').value = meta.minDate; $('to').value = today;
  $('presets').onclick = e => { const r = e.target.dataset.range; if (r) { sel = { range: r }; load(); } };
  $('filters').onsubmit = e => { e.preventDefault(); sel = { range: 'custom', from: $('from').value, to: $('to').value }; load(); };
  document.querySelector('details').ontoggle = render;
  $('theme').onclick = () => {
    const root = document.documentElement, dark = root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
    root.dataset.theme = dark ? 'light' : 'dark';
    try { localStorage.setItem('theme', root.dataset.theme); } catch { /* storage blocked */ }
  };
  const es = new EventSource('/api/stream');
  es.onopen = () => { linked = true; renderStatus(); };
  es.onerror = () => { linked = false; renderStatus(); };
  es.addEventListener('status', e => { status = JSON.parse(e.data); renderStatus(); });
  es.addEventListener('quote', e => {
    const q = JSON.parse(e.data), old = quotes.get(q.symbol);
    quotes.set(q.symbol, q);
    if (old && old.price !== q.price) { const n = tiles.get(q.symbol).root; n.classList.remove('flash'); void n.offsetWidth; n.classList.add('flash'); }
    schedule();
  });
  render(); load();
  setInterval(() => { load(true); renderStatus(); }, 60000);
}
try { const t = localStorage.getItem('theme'); if (t) document.documentElement.dataset.theme = t; } catch { /* storage blocked */ }
start().catch(() => { $('error').hidden = false; $('error').textContent = 'Could not start the dashboard. Reload to try again.'; });
