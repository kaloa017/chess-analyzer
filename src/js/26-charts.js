/* Charts. Built on Chart.js 4 (MIT, bundled in the file) — the open-source library Lichess moved its rating and
   analysis charts to. One small wrapper keeps every chart in the same visual language, destroys the previous chart
   on an element before drawing a new one (no leaked canvases or listeners), and supplies calendar-aligned date ticks
   (Chart.js's own time axis would need a date adapter; ours needs no extra dependency).

   timeChart(el, o)   date-based line chart: daily series (one point per day) or per-game series (real timestamps)
   barChart(el, o)    stacked bars over categories (e.g. results per month)
   evalChart(el, o)   evaluation graph of one game (White's winning chances per ply), click to jump */

// Chart.js is kept as text in the page and run when the first chart is drawn, so the page starts without evaluating it
// (about 30 ms on a slow phone; 3.18.4)
let CHART_LOADED = false;
function chartOk() {
  if (!CHART_LOADED) {
    CHART_LOADED = true;
    const src = document.getElementById('chartjs-src');
    if (src && typeof Chart !== 'function') { const s = document.createElement('script'); s.textContent = src.textContent; document.head.appendChild(s); s.remove(); }
    if (typeof Chart === 'function') Chart.register(zoomSafeEvents);
  }
  return typeof Chart === 'function';
}
/* Chart.js maps the mouse to the chart from the event's offset, which is off by the interface zoom on big screens
   (Settings → Interface size): at zoom 1.5 the mouse at 40 % of the evaluation graph picked the move at 60 %, so the
   tooltips sat far from the cursor and a click jumped to the wrong move. The position is worked out again from the
   screen position and the canvas's box, which share one scale with or without zoom (3.18.7). */
const zoomSafeEvents = {
  id: 'zoomSafeEvents',
  beforeEvent(chart, args) {
    const e = args.event, n = e && e.native; if (!n) return;
    const pt = (n.touches && n.touches[0]) || (n.changedTouches && n.changedTouches[0]) || n;
    if (pt.clientX == null) return;
    const r = chart.canvas.getBoundingClientRect(); if (!r.width || !r.height) return;
    e.x = ((pt.clientX - r.left) / r.width) * chart.width; e.y = ((pt.clientY - r.top) / r.height) * chart.height;
    const a = chart.chartArea; if (a) args.inChartArea = e.x >= a.left && e.x <= a.right && e.y >= a.top && e.y <= a.bottom;
  },
};
const cssVar = (n, d) => (getComputedStyle(document.documentElement).getPropertyValue(n) || '').trim() || d;
function chartTheme() {
  return { text2: cssVar('--text2', '#bdbbb5'), text: cssVar('--text', '#e8e6e1'), mute: cssVar('--mute', '#8d9097'), line: cssVar('--line', '#2c2f35'), grid: cssVar('--grid', 'rgba(255,255,255,.06)'),
    panel: cssVar('--panel', '#1b1c20'), accent: cssVar('--accent', '#d9a441'), font: cssVar('--font-ui', 'system-ui'), mono: cssVar('--font-num', 'ui-monospace, monospace') };
}
function destroyChart(el) { if (el && el._chart) { el._chart.destroy(); el._chart = null; } }
function chartHost(el, h) {
  destroyChart(el);
  el.innerHTML = `<div class="chartwrap" style="height:${h}px"><canvas></canvas></div>`;
  return el.querySelector('canvas');
}
function chartEmpty(el, msg) { destroyChart(el); el.innerHTML = `<div class="empty sm">${esc(msg)}</div>`; }

/* ---------- calendar ticks ---------- */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// x values are UTC midnights of calendar days (daily) or real epoch ms (per game, shown in local time)
const fmtDay = (x, utc) => { const d = new Date(x); return utc ? `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}` : `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`; };
const fmtDayLong = (x, utc) => new Date(x).toLocaleDateString(undefined, { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric', ...(utc ? { timeZone: 'UTC' } : {}) });
const fmtStamp = x => new Date(x).toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
function calendarTicks(min, max, utc, maxTicks = 7) {
  const span = max - min, D = 864e5, steps = [[1, 'd'], [2, 'd'], [7, 'd'], [14, 'd'], [1, 'm'], [2, 'm'], [3, 'm'], [6, 'm'], [12, 'm'], [24, 'm'], [60, 'm']];
  let step = steps.find(([n, u]) => span / ((u === 'd' ? n : n * 30.44) * D) <= maxTicks) || steps[steps.length - 1];
  const get = utc ? { y: d => d.getUTCFullYear(), m: d => d.getUTCMonth(), d: d => d.getUTCDate() } : { y: d => d.getFullYear(), m: d => d.getMonth(), d: d => d.getDate() };
  const mk = (y, m, d) => (utc ? Date.UTC(y, m, d) : new Date(y, m, d).getTime());
  const out = [], s = new Date(min);
  if (step[1] === 'd') {
    let t = mk(get.y(s), get.m(s), get.d(s));
    if (step[0] === 7 || step[0] === 14) { const wd = (new Date(t)[utc ? 'getUTCDay' : 'getDay']() + 6) % 7; t -= wd * D; }   // Mondays
    for (; t <= max; t += step[0] * D) if (t >= min) out.push({ value: t, label: `${new Date(t)[utc ? 'getUTCDate' : 'getDate']()} ${MONTHS[new Date(t)[utc ? 'getUTCMonth' : 'getMonth']()]}` });
  } else {
    let y = get.y(s), m = get.m(s);
    m = Math.ceil(m / step[0]) * step[0]; if (m >= 12) { y += Math.floor(m / 12); m %= 12; }
    for (let t = mk(y, m, 1); t <= max; ) {
      if (t >= min) out.push({ value: t, label: m === 0 || step[0] >= 12 ? String(y) : `${MONTHS[m]}${step[0] >= 3 || out.length === 0 ? ' ' + String(y).slice(2) : ''}` });
      m += step[0]; y += Math.floor(m / 12); m %= 12; t = mk(y, m, 1);
    }
  }
  return out.length >= 2 ? out : [{ value: min, label: fmtDay(min, utc) }, ...(max > min ? [{ value: max, label: fmtDay(max, utc) }] : [])];
}

/* ---------- common options ---------- */
function baseOptions(t, o) {
  return {
    // no entrance animation with Reduce motion (Settings, or the device asking for it), like every other animation (3.18.6)
    responsive: true, maintainAspectRatio: false, animation: motionOK() ? { duration: 500, easing: 'easeOutQuart' } : false, normalized: true, parsing: false,
    interaction: { mode: o.interaction || 'nearest', intersect: false, axis: 'x' },
    plugins: {
      legend: { display: !!o.legend, position: 'top', align: 'end', labels: { color: t.text2 || t.mute, boxWidth: 8, boxHeight: 8, usePointStyle: true, pointStyle: 'circle', padding: 14, font: { family: t.font, size: 12 } } },
      tooltip: { backgroundColor: t.panel, borderColor: t.line, borderWidth: 1, titleColor: t.mute, bodyColor: t.text, padding: { x: 12, y: 9 }, cornerRadius: 8, displayColors: true, usePointStyle: true, boxWidth: 7, boxHeight: 7, boxPadding: 5, caretSize: 0, caretPadding: 10,
        titleFont: { family: t.font, size: 11, weight: '500' }, bodyFont: { family: t.mono, size: 13, weight: '600' }, titleMarginBottom: 5 },
    },
    scales: {
      y: { grid: { color: t.grid, drawTicks: false }, border: { display: false, dash: [3, 4] }, ticks: { color: t.mute, padding: 10, font: { family: t.mono, size: 11 }, maxTicksLimit: 5 } },
    },
  };
}

// vertical guide line at the hovered day
const crosshair = { id: 'crosshair', afterDatasetsDraw(ch) {
  const a = ch.tooltip && ch.tooltip.getActiveElements && ch.tooltip.getActiveElements();
  if (!a || !a.length) return;
  const x = a[0].element.x, { top, bottom } = ch.chartArea, ctx = ch.ctx;
  ctx.save(); ctx.strokeStyle = cssVar('--line2', '#383a41'); ctx.lineWidth = 1; ctx.setLineDash([4, 4]);
  ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, bottom); ctx.stroke(); ctx.restore();
} };
// soft vertical gradient under a line, from the series colour to transparent
const areaFill = color => c => {
  const { ctx, chartArea } = c.chart; if (!chartArea) return color + '00';
  const g = ctx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
  g.addColorStop(0, color + '40'); g.addColorStop(1, color + '00'); return g;
};

/* timeChart(el, { series: [{ name, color, points: [{ x, y, ... }], dashed?, area? }], daily: bool, h, yFmt, yMin, yMax,
     tip(point, series) -> lines[], empty, legend }) */
function timeChart(el, o) {
  const pts = o.series.flatMap(s => s.points);
  if (!pts.length) return chartEmpty(el, o.empty || 'No data for this selection.');
  if (!chartOk()) return chartEmpty(el, 'Charts are unavailable in this browser.');
  const t = chartTheme(), utc = !!o.daily, cv = chartHost(el, o.h || 240);
  let min = Math.min(...pts.map(p => p.x)), max = Math.max(...pts.map(p => p.x));
  const pad = Math.max((max - min) * 0.02, o.daily ? 864e5 * 0.6 : 3600e3 * 6);
  min -= pad; max += pad;
  const opts = baseOptions(t, { legend: o.legend ?? o.series.length > 1, interaction: 'nearest' });   // nearest on x: only series with a point that day
  // a big chart is drawn without the entrance animation: Chart.js animates every point on its own, which held a slow
  // phone for 0.3 s per chart with six years of daily points, and kept it busy for the half second after (3.18.6)
  if (pts.length > 400) opts.animation = false;
  opts.scales.x = { type: 'linear', min, max, grid: { display: false }, border: { color: t.line }, ticks: { color: t.mute, font: { family: t.font, size: 11 }, maxRotation: 0, autoSkip: false, callback: v => (el._tickLabels && el._tickLabels.get(v)) || '' },
    afterBuildTicks: ax => { const tk = calendarTicks(ax.min, ax.max, utc, Math.max(3, Math.floor(el.clientWidth / 95))); el._tickLabels = new Map(tk.map(k => [k.value, k.label])); ax.ticks = tk.map(k => ({ value: k.value })); } };
  if (o.yMin != null) opts.scales.y.suggestedMin = o.yMin;
  if (o.yMax != null) opts.scales.y.suggestedMax = o.yMax;
  if (o.yHardMax != null) opts.scales.y.max = o.yHardMax;
  if (o.yHardMin != null) opts.scales.y.min = o.yHardMin;
  opts.scales.y.ticks.callback = v => (o.yFmt ? o.yFmt(v) : v);
  opts.plugins.tooltip.callbacks = {
    title: items => { const p = items[0].raw; return o.daily ? fmtDayLong(p.x, true) : fmtStamp(p.x); },
    label: it => { const s = o.series[it.datasetIndex], lines = o.tip ? o.tip(it.raw, s) : [`${s.name}: ${o.yFmt ? o.yFmt(it.raw.y) : it.raw.y}`]; return lines; },
  };
  const fillOne = o.series.length <= 2;
  const datasets = o.series.map((s, k) => ({
    label: s.name, data: s.points, borderColor: s.color, backgroundColor: fillOne && !s.dashed ? areaFill(s.color) : s.color, fill: fillOne && !s.dashed ? 'start' : false,
    borderWidth: s.thin ? 1.5 : 2.5, borderDash: s.dashed ? [5, 4] : undefined, tension: 0.35, cubicInterpolationMode: 'monotone', spanGaps: true,
    pointRadius: s.points.length === 1 ? 4 : 0, pointHoverRadius: 5, pointHoverBorderWidth: 2, pointHoverBorderColor: t.panel, pointBackgroundColor: s.color, pointHoverBackgroundColor: s.color, order: s.order || k,
  }));
  el._chart = new Chart(cv, { type: 'line', data: { datasets }, options: opts, plugins: [crosshair] });
  return el._chart;
}

/* barChart(el, { labels: [..], stacks: [{ name, color, values: [..] }], h, tipTitle(i), yFmt, empty }) */
function barChart(el, o) {
  if (!o.labels.length) return chartEmpty(el, o.empty || 'No data for this selection.');
  if (!chartOk()) return chartEmpty(el, 'Charts are unavailable in this browser.');
  const t = chartTheme(), cv = chartHost(el, o.h || 220), opts = baseOptions(t, { legend: true, interaction: 'index' });
  opts.parsing = true;
  opts.scales.x = { stacked: true, grid: { display: false }, border: { color: t.line }, ticks: { color: t.mute, font: { family: t.font, size: 11 }, maxRotation: 0, autoSkipPadding: 10 } };
  opts.scales.y.stacked = true; opts.scales.y.beginAtZero = true;
  if (o.yFmt) opts.scales.y.ticks.callback = v => o.yFmt(v);
  opts.plugins.tooltip.callbacks = { title: items => (o.tipTitle ? o.tipTitle(items[0].dataIndex) : o.labels[items[0].dataIndex]), label: it => `${it.dataset.label}: ${o.valFmt ? o.valFmt(it.raw, it.dataIndex) : it.raw}` };
  el._chart = new Chart(cv, { type: 'bar', data: { labels: o.labels, datasets: o.stacks.map(s => ({ label: s.name, data: s.values, backgroundColor: s.color, borderWidth: 0, borderRadius: 3, borderSkipped: false, maxBarThickness: 30, categoryPercentage: 0.6, barPercentage: 0.9 })) }, options: opts });
  return el._chart;
}

/* evalChart(el, { wins: [White win% per position], marks: [{ i, color }], cur, onPick(i), label(i), h })
   Area above/below 50%: White's share in the light colour, Black's in the dark one, like an evaluation bar laid on its side. */
function evalChart(el, o) {
  if (!chartOk() || !o.wins.length) { destroyChart(el); el.innerHTML = ''; return null; }
  if (el._chart && el._chart._n === o.wins.length && el._chart._sig === o.sig) {      // same data: only move the cursor
    // a redraw without update(): no theme read and no data or scale pass for each step through the game (3.18.4)
    if (el._chart._cur !== o.cur) { el._chart._cur = o.cur; el._chart.render(); }
    return el._chart;
  }
  const t = chartTheme();
  const cv = chartHost(el, o.h || 84), n = Math.max(1, o.total || o.wins.length - 1);
  const data = o.wins.map((y, i) => ({ x: i, y }));
  const markData = (o.marks || []).filter(m => o.wins[m.i] != null).map(m => ({ x: m.i, y: o.wins[m.i], c: m.color }));
  const light = cssVar('--eval-white', '#ecebe6'), dark = cssVar('--eval-black', '#2a2b2f');
  const cursor = {
    id: 'cursor', afterDatasetsDraw(ch) {
      const c = ch._cur; if (c == null) return;
      const x = ch.scales.x.getPixelForValue(c), { top, bottom } = ch.chartArea, ctx = ch.ctx;
      ctx.save(); ctx.strokeStyle = t.accent; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, bottom); ctx.stroke(); ctx.restore();
    },
    beforeDatasetsDraw(ch) { const { left, right, top, bottom } = ch.chartArea, ctx = ch.ctx; ctx.save(); ctx.fillStyle = dark; ctx.fillRect(left, top, right - left, bottom - top); ctx.restore(); },
  };
  const opts = baseOptions(t, { interaction: 'index' });
  opts.layout = { padding: 0 };
  opts.scales = { x: { type: 'linear', min: 0, max: n, display: false }, y: { min: 0, max: 100, display: false } };
  opts.plugins.tooltip.callbacks = { title: items => (o.label ? o.label(items[0].raw.x) : ''), label: () => '' , footer: () => '' };
  opts.plugins.tooltip.filter = it => it.datasetIndex === 0;
  opts.plugins.tooltip.displayColors = false;
  opts.onClick = (e, _, ch) => { const x = ch.scales.x.getValueForPixel(e.x); if (o.onPick && x != null) o.onPick(Math.max(0, Math.min(n, Math.round(x)))); };
  opts.onHover = (e, els, ch) => { ch.canvas.style.cursor = 'pointer'; };
  const ch = new Chart(cv, {
    type: 'line',
    data: { datasets: [
      { data, borderColor: cssVar('--eval-line', '#9a9890'), borderWidth: 1, backgroundColor: light, fill: 'origin', pointRadius: 0, pointHoverRadius: 3, tension: 0 },
      { type: 'scatter', data: markData, pointRadius: 3.2, pointHoverRadius: 3.2, pointBackgroundColor: ctx => (ctx.raw ? ctx.raw.c : t.accent), pointBorderColor: dark, pointBorderWidth: 1 },
      { data: [{ x: 0, y: 50 }, { x: n, y: 50 }], borderColor: 'rgba(128,128,128,.45)', borderWidth: 1, borderDash: [3, 3], pointRadius: 0, fill: false },
    ] },
    options: opts, plugins: [cursor],
  });
  ch._cur = o.cur; ch._n = o.wins.length; ch._sig = o.sig;
  el._chart = ch;
  return ch;
}

/* ---------- GitHub-style heat maps ----------
   calendarHtml({ from, to, cell(key) -> { cls, tip }, label, legend: 'level'|'diverge', legendWords: [low, high] })
   One square per day, weeks as columns (Monday first); cls is 'l1'..'l4' (green levels), 'p1'..'p4' / 'n1'..'n4'
   (better / worse, for diverging data), 'z' (activity, neutral) or '' (nothing). The tip text is shown on hover / tap
   (bindHeatTips). The grid scrolls sideways inside its box when the screen is narrow, starting at the newest week. */
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function calendarHtml(o) {
  const { weeks, months } = calendarGrid(o.from, o.to, 1), today = localDay(Date.now()).key;
  // month labels; one that would run into the previous label is left out (the year is shown on January and the first)
  let lastEnd = -1;
  const skipFirst = months.length > 1 && months[0].partial && months[1].col < 5;   // a sliver of a month: label the next one
  const mon = months.map((m, i) => {
    if (i === 0 && skipFirst) return '';
    const year = m.month === 0 || i === (skipFirst ? 1 : 0), width = year ? 4 : 3;
    if (m.col < lastEnd) return '';
    lastEnd = m.col + width;
    return `<span style="grid-column:${m.col + 1}">${MONTHS_SHORT[m.month]}${year ? ` <small>${m.year}</small>` : ''}</span>`;
  }).join('');
  const cells = weeks.map(w => w.map(k => {
    if (!k) return '<i class="x"></i>';
    const c = o.cell(k) || {};
    return `<i class="${c.cls || ''}${k === today ? ' today' : ''}" data-k="${k}"></i>`;
  }).join('')).join('');
  const legend = o.legend === 'diverge'
    ? `<span>${esc((o.legendWords || ['Worse'])[0])}</span><i class="n4"></i><i class="n2"></i><i class="z"></i><i class="p2"></i><i class="p4"></i><span>${esc((o.legendWords || ['', 'Better'])[1])}</span>`
    : `<span>Less</span><i></i><i class="l1"></i><i class="l2"></i><i class="l3"></i><i class="l4"></i><span>More</span>`;
  // the part that scrolls sideways takes the keyboard focus (so arrow keys can scroll it) and carries the description
  return `<div class="heat">
    <div class="heatwrap" tabindex="0" role="img" aria-label="${esc(o.label || 'Calendar')}"><div class="heatdays" aria-hidden="true"><span></span><span>Mon</span><span></span><span>Wed</span><span></span><span>Fri</span><span></span><span></span></div>
    <div class="heatmain"><div class="heatmon" aria-hidden="true">${mon}</div><div class="heatcells" style="--weeks:${weeks.length}">${cells}</div></div></div>
    <div class="heatleg" aria-hidden="true">${legend}</div></div>`;
}
/* punchHtml({ rows: 7 × 24 values, cls(r, h) -> { cls, tip } }): weekday (Monday first) × hour of the day */
function punchHtml(o) {
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const head = Array.from({ length: 24 }, (_, h) => `<span>${h % 3 === 0 ? String(h).padStart(2, '0') : ''}</span>`).join('');
  const rows = days.map((d, r) => `<span class="pd">${d}</span>${Array.from({ length: 24 }, (_, h) => { const c = o.cell(r, h) || {}; return `<i class="${c.cls || ''}" data-k="${r}:${h}"></i>`; }).join('')}`).join('');
  return `<div class="heat punch"><div class="punchgrid" tabindex="0" role="img" aria-label="${esc(o.label || 'Weekday and hour')}"><span></span>${head}${rows}</div>
    <div class="heatleg" aria-hidden="true"><span>Less</span><i></i><i class="l1"></i><i class="l2"></i><i class="l3"></i><i class="l4"></i><span>More</span></div></div>`;
}
/* hover (mouse) or tap (touch, pen) a square to see its tip; tip(key) -> text */
function bindHeatTips(host, tip) {
  let tipEl = $('heatTip');
  if (!tipEl) { tipEl = document.createElement('div'); tipEl.id = 'heatTip'; tipEl.setAttribute('role', 'tooltip'); tipEl.hidden = true; document.body.appendChild(tipEl); }
  const show = cell => {
    const t = tip(cell.dataset.k); if (!t) return;
    tipEl.textContent = t; tipEl.hidden = false;
    // window pixels, divided by the interface zoom for left/top (see placeMovePreview; 3.18.7)
    const z = UI.z || 1, r = cell.getBoundingClientRect(), w = tipEl.offsetWidth * z, h = tipEl.offsetHeight * z;
    tipEl.style.left = Math.min(Math.max(6, r.left + r.width / 2 - w / 2), innerWidth - w - 6) / z + 'px';
    tipEl.style.top = (r.top - h - 8 < 4 ? r.bottom + 8 : r.top - h - 8) / z + 'px';
    host.querySelectorAll('i.on').forEach(x => x.classList.remove('on')); cell.classList.add('on');
  };
  const hide = () => { tipEl.hidden = true; host.querySelectorAll('i.on').forEach(x => x.classList.remove('on')); };
  host.onpointerover = e => { const c = e.target.closest('i[data-k]'); if (c && e.pointerType === 'mouse') show(c); };
  host.onpointerout = e => { if (e.pointerType === 'mouse' && e.target.closest('i[data-k]')) hide(); };
  host.onclick = e => { const c = e.target.closest('i[data-k]'); if (c) { if (c.classList.contains('on')) hide(); else show(c); } };
  if (!bindHeatTips.global) { bindHeatTips.global = true; addEventListener('scroll', () => { const t = $('heatTip'); if (t) t.hidden = true; }, true); document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('heatTip')) $('heatTip').hidden = true; }); }
  // the newest weeks are at the right: start there when the grid is wider than its box
  host.querySelectorAll('.heatwrap').forEach(w => { w.scrollLeft = w.scrollWidth; });
}
