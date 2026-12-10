const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs, parent) => {
  const n = document.createElementNS(NS, tag);
  for (const k in attrs) n.setAttribute(k, attrs[k]);
  parent.append(n);
  return n;
};
function ticks(lo, hi, n) {
  const raw = (hi - lo) / n, mag = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= raw);
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-6; v += step) out.push(Math.abs(v) < step * 1e-6 ? 0 : v);
  return out;
}

/** Line chart on a trading-time axis: closed hours take no space. */
export class LineChart {
  hover = null; // timestamp, so a live redraw keeps the reader's place
  constructor(root) {
    this.root = root;
    this.svg = el('svg', { 'aria-hidden': 'true' }, root);
    this.tip = Object.assign(document.createElement('div'), { className: 'tip', hidden: true });
    this.tip.setAttribute('aria-live', 'polite');
    root.append(this.tip);
    root.addEventListener('pointermove', e => {
      if (!this.m) return;
      const x = e.clientX - root.getBoundingClientRect().left;
      this.show((x - this.m.L) / this.m.w * Math.max(1, this.d.times.length - 1));
    });
    root.addEventListener('pointerleave', () => this.clear());
    root.addEventListener('blur', () => this.clear());
    root.addEventListener('keydown', e => {
      if (!this.m) return;
      if (e.key === 'Escape') return this.clear();
      const at = this.hover == null ? this.m.end : this.d.times.indexOf(this.hover);
      const to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: this.m.end }[e.key];
      if (to != null) { e.preventDefault(); this.show(to); }
    });
    new ResizeObserver(() => this.draw(this.d)).observe(root);
  }
  clear() { this.hover = null; this.tip.hidden = true; this.cross?.replaceChildren(); }

  draw(d) {
    this.d = d;
    this.svg.replaceChildren();
    this.m = null;
    const W = this.root.clientWidth, H = this.root.clientHeight;
    const vals = d?.series.flatMap(s => s.values.filter(v => v != null)) ?? [];
    if (!W || !vals.length) {
      this.clear();
      if (d) el('text', { x: W / 2, y: H / 2, 'text-anchor': 'middle' }, this.svg).textContent = 'No trading in this time frame.';
      return;
    }
    if (d.baseline != null) vals.push(d.baseline);
    let lo = Math.min(...vals), hi = Math.max(...vals);
    const pad = (hi - lo || Math.abs(hi) * .01 || 1) * .07; lo -= pad; hi += pad;
    const L = 58, R = d.series.length > 1 ? 62 : 16, T = 10, B = 28, w = W - L - R, h = H - T - B;
    const X = i => L + i / Math.max(1, d.times.length - 1) * w, Y = v => T + (hi - v) / (hi - lo) * h;
    const end = Math.max(...d.series.map(s => s.values.findLastIndex(v => v != null)));
    this.m = { L, w, X, Y, T, h, end };

    for (const v of ticks(lo, hi, 5)) {
      el('line', { x1: L, x2: L + w, y1: Y(v), y2: Y(v), stroke: 'var(--grid)' }, this.svg);
      el('text', { x: L - 8, y: Y(v) + 4, 'text-anchor': 'end' }, this.svg).textContent = d.axisFormat(v);
    }
    if (d.baseline != null) el('line', { x1: L, x2: L + w, y1: Y(d.baseline), y2: Y(d.baseline), stroke: 'var(--axis)' }, this.svg);
    // One candidate per change of label (hour or day), thinned to fit.
    let prev, lastX = -1e9;
    d.times.forEach((t, i) => {
      const s = d.tick(t);
      if (s === prev) return;
      prev = s;
      if (X(i) - lastX < 72 || X(i) > L + w - 20) return;
      lastX = X(i);
      el('text', { x: X(i), y: H - 8, 'text-anchor': i ? 'middle' : 'start' }, this.svg).textContent = s;
    });

    const labels = [];
    for (const s of d.series) {
      let path = '';
      s.values.forEach((v, i) => { if (v != null) path += (path ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(v).toFixed(1); });
      el('path', { d: path, fill: 'none', stroke: s.color, 'stroke-width': 2, 'stroke-linejoin': 'round' }, this.svg);
      const i = s.values.findLastIndex(v => v != null);
      if (i < 0) continue;
      el('circle', { cx: X(i), cy: Y(s.values[i]), r: 4, fill: s.color, stroke: 'var(--surface)', 'stroke-width': 2 }, this.svg);
      labels.push({ y: Y(s.values[i]), ax: X(i), ay: Y(s.values[i]), s });
    }
    if (d.series.length > 1) {
      labels.sort((a, b) => a.y - b.y);
      labels.forEach((l, i) => { if (i) l.y = Math.max(l.y, labels[i - 1].y + 16); });
      for (let i = labels.length - 1, max = T + h; i >= 0; i--, max = labels[i + 1].y - 16) labels[i].y = Math.min(labels[i].y, max);
      for (const l of labels) {
        if (Math.abs(l.y - l.ay) > 4) el('line', { x1: l.ax + 5, y1: l.ay, x2: l.ax + 13, y2: l.y, stroke: l.s.color }, this.svg);
        el('text', { x: l.ax + 15, y: l.y + 4, class: 'lab' }, this.svg).textContent = l.s.name;
      }
    }
    this.cross = el('g', {}, this.svg);
    if (this.hover != null) { const i = d.times.indexOf(this.hover); i < 0 ? this.clear() : this.show(i); }
  }

  show(i) {
    const { d, m } = this;
    i = Math.max(0, Math.min(m.end, Math.round(i)));
    this.hover = d.times[i];
    this.cross.replaceChildren();
    el('line', { x1: m.X(i), x2: m.X(i), y1: m.T, y2: m.T + m.h, stroke: 'var(--ink2)' }, this.cross);
    const head = document.createElement('p');
    head.textContent = d.full(d.times[i]);
    this.tip.replaceChildren(head);
    for (const s of d.series) {
      // A stock with no trade in this slot reads its latest earlier value.
      const j = s.values.findLastIndex((v, k) => k <= i && v != null);
      if (j < 0) continue;
      el('circle', { cx: m.X(i), cy: m.Y(s.values[j]), r: 4, fill: s.color, stroke: 'var(--surface)', 'stroke-width': 2 }, this.cross);
      const row = document.createElement('div'), key = document.createElement('span'), val = document.createElement('strong'), nm = document.createElement('span');
      key.className = 'key'; key.style.background = s.color;
      val.textContent = d.format(s.values[j]); nm.textContent = s.name;
      row.append(key, val, nm); this.tip.append(row);
    }
    this.tip.hidden = false;
    const tw = this.tip.offsetWidth, x = m.X(i);
    this.tip.style.left = Math.max(0, x + 14 + tw > this.root.clientWidth ? x - tw - 14 : x + 14) + 'px';
  }
}
