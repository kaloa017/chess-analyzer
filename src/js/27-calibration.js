/* Accuracy lab: measure accuracy models against Chess.com's own accuracy (CAPS2) on reference games.

   Reference games come from two places:
   - the bundled reference set: 65 real Chess.com games (ratings 100–3181) with Chess.com's published accuracies,
     analysed once with this app's engine at depth 16 (the same data the default model was calibrated on, see
     calibration/REPORT.md in the project);
   - your own: games added from the Chess.com page (Chess.com reports its accuracy for games opened in Game Review)
     or entered by hand. They are analysed here at depth 16 and stored in this browser.
   Every model is scored from the same stored engine data, so comparing models never needs the engine again.
   "Fit to my games" refits the default model's structure on your references with grouped cross-validation and only
   offers the result when it is measurably better on games it was not fitted on. */

const CAL = { set: 'all', model: 'caps2', refs: null, bundled: null, busy: null, cv: null };
const CAL_DEPTH = 16;

function calBundled() {
  if (CAL.bundled) return CAL.bundled;
  try { CAL.bundled = JSON.parse(document.getElementById('cal-ref').textContent).games.map(g => ({ ...g, bundled: true })); }
  catch (e) { CAL.bundled = []; }
  return CAL.bundled;
}
async function calLoadRefs() { CAL.refs = await Store.refs().catch(() => []); return CAL.refs; }
function calActive() {
  const mine = (CAL.refs || []).filter(r => r.features);
  return CAL.set === 'bundled' ? calBundled() : CAL.set === 'mine' ? mine : calBundled().concat(mine);
}
// register a user-fitted model saved in the settings
function registerCustomModel() {
  delete ACCURACY_MODELS.custom;
  if (!SET.customAcc) return;
  try { const p = JSON.parse(SET.customAcc); if (p && typeof p === 'object') ACCURACY_MODELS.custom = { name: 'Custom fit (your games)', params: p }; } catch (e) { /* ignore a damaged value */ }
}

async function renderCalibration() {
  const host = $('calBody');
  if (CAL.refs == null) { host.innerHTML = '<div class="empty"><span class="spin"></span> Loading reference games…</div>'; await calLoadRefs(); }
  const refs = calActive(), pending = (CAL.refs || []).filter(r => !r.features);
  const models = Object.keys(ACCURACY_MODELS);
  const rowsBy = Object.fromEntries(models.map(m => [m, predictSides(refs, m)]));
  const met = Object.fromEntries(models.map(m => [m, accuracyMetrics(rowsBy[m])]));
  const best = k => { const v = models.map(m => met[m] && met[m][k]).filter(x => x != null && isFinite(x)); return k === 'pearson' || k === 'spearman' || k === 'within5' || k === 'within10' ? Math.max(...v) : Math.min(...v.map(Math.abs)); };
  const B = Object.fromEntries(['mae', 'rmse', 'bias', 'pearson', 'spearman', 'within10'].map(k => [k, best(k)]));
  const f = (m, k, d = 2, pct = false) => { const x = met[m] && met[m][k]; if (x == null || !isFinite(x)) return '–'; const isBest = (k === 'bias' ? Math.abs(x) : x) === B[k]; return `<span class="${isBest ? 'res-w' : ''}">${pct ? Math.round(x * 100) + '%' : (k === 'bias' && x > 0 ? '+' : '') + x.toFixed(d)}</span>`; };
  const nMine = (CAL.refs || []).length;
  host.innerHTML = `<div class="stats">
      <div class="stat"><div class="k">Reference games</div><div class="v">${refs.length}</div><div class="s">${refs.length * 2} player-sides in this set</div></div>
      <div class="stat"><div class="k">Bundled set</div><div class="v">${calBundled().length}</div><div class="s">Chess.com games, depth ${CAL_DEPTH}</div></div>
      <div class="stat"><div class="k">Your references</div><div class="v">${nMine}</div><div class="s">${pending.length ? pending.length + ' waiting for analysis' : 'all analysed'}</div></div>
      <div class="stat"><div class="k">Model in use</div><div class="v" style="font-size:14px;padding-top:4px">${esc((ACCURACY_MODELS[SET.accuracyModel] || ACCURACY_MODELS.caps2).name)}</div><div class="s">Settings → Analysis</div></div>
    </div>
    <div class="ccctl"><label>Reference set <span class="seg" id="calSet" role="group" aria-label="Reference set">${[['all', 'All'], ['bundled', 'Bundled'], ['mine', 'Mine']].map(([v, l]) => `<button data-v="${v}" class="${CAL.set === v ? 'on' : ''}" aria-pressed="${CAL.set === v}">${l}</button>`).join('')}</span></label>
      ${CAL.busy ? `<span class="sm"><span class="spin"></span> <span id="calBusyMsg">${esc(CAL.busy.msg)}</span> <button class="btn ghost xs" id="calStop">Stop</button></span>` : ''}</div>
    <div class="panel flush"><div class="panelhd">Models compared with Chess.com’s accuracy<span class="sp"></span><span class="sm mute">error = model − Chess.com, in accuracy points</span></div>
      <div class="body"><table class="glist mtable"><thead><tr><th>Model</th><th class="n">Sides</th><th class="n" title="Mean absolute error">MAE</th><th class="n" title="Root mean squared error">RMSE</th><th class="n" title="Mean signed error: positive = too generous">Bias</th><th class="n" title="Pearson correlation">r</th><th class="n" title="Spearman rank correlation">ρ</th><th class="n" title="Share within 10 points">≤10 pts</th><th></th></tr></thead><tbody>
      ${models.map(m => `<tr><td>${esc(ACCURACY_MODELS[m].name)}${m === SET.accuracyModel ? ' <span class="chip">in use</span>' : ''}${CAL.set !== 'mine' && (m === 'caps2') ? ' <span class="chip" title="Its coefficients were fitted on the bundled games, so its error on them is optimistic">fitted on bundled set</span>' : ''}</td><td class="n">${met[m] ? met[m].n : 0}</td><td class="n">${f(m, 'mae')}</td><td class="n">${f(m, 'rmse')}</td><td class="n">${f(m, 'bias')}</td><td class="n">${f(m, 'pearson', 3)}</td><td class="n">${f(m, 'spearman', 3)}</td><td class="n">${f(m, 'within10', 0, true)}</td>
        <td class="nowrap"><button class="btn ghost xs" data-plot="${m}"${CAL.model === m ? ' aria-pressed="true"' : ''}>Plot</button> ${m === SET.accuracyModel ? '' : `<button class="btn ghost xs" data-use="${m}">Use</button>`}</td></tr>`).join('')}</tbody></table>
      <p class="note" style="padding:0 12px 10px;margin:0">The bundled games are the ones the default model was calibrated on, so its numbers on them are partly in-sample; its out-of-sample error is in the calibration report (cross-validation and a held-out validation set). Your own reference games are fresh tests.</p></div></div>
    <div class="grid3">
      <div class="panel"><div class="panelhd">${esc(ACCURACY_MODELS[CAL.model] ? ACCURACY_MODELS[CAL.model].name : '')} vs Chess.com</div><div class="body"><div id="calScatter" class="scatter"></div></div></div>
      <div class="panel"><div class="panelhd">Fit to my games</div><div class="body sm">
        <p style="margin-top:0">Refits the default model’s structure on your analysed reference games (or all games in the selected set) and reports its cross-validated error next to the default’s. Needs at least 10 games.</p>
        <button class="btn sm" id="calFit" ${refs.length < 10 || CAL.busy ? 'disabled' : ''}>Fit on this set</button>
        <div id="calFitOut">${calFitHtml()}</div></div></div>
    </div>
    <div class="grid2">
      <div class="panel"><div class="panelhd">Collect reference games from Chess.com</div><div class="body">
        <p class="sm" style="margin-top:0">Fetches games that have Chess.com’s own accuracy (games opened in Game Review), adds them here and analyses them. More games — especially across different ratings — make <i>Fit on this set</i> more reliable.</p>
        <label class="sm">Usernames <input type="text" id="calUsers" value="${esc(CAL.users != null ? CAL.users : [SET.ccUser, ...recentProfiles().map(r => r.u)].filter(Boolean).filter((u, i, a) => a.findIndex(x => x.toLowerCase() === u.toLowerCase()) === i).slice(0, 6).join(', '))}" placeholder="e.g. hikaru, magnuscarlsen" spellcheck="false"></label>
        <div class="row tight" style="margin-top:6px"><label class="sm">Months <select id="calMonths">${[1, 3, 6, 12].map(m => `<option${m === (CAL.months || 3) ? ' selected' : ''}>${m}</option>`).join('')}</select></label>
          <label class="sm">At most <select id="calMax">${[50, 150, 400, 1000].map(m => `<option${m === (CAL.max || 150) ? ' selected' : ''}>${m}</option>`).join('')}</select> games</label>
          <label class="chk sm"><input type="checkbox" id="calOpp" ${CAL.opp ? 'checked' : ''}> also their recent opponents (wider rating range)</label></div>
        <div class="row" style="margin-top:6px"><button class="btn sm" id="calCollect" ${CAL.busy ? 'disabled' : ''}>Collect and analyse</button></div>
        <p class="note" style="margin:4px 0 0">Analysis is at depth ${CAL_DEPTH}, about half a minute per game on a typical PC; you can stop and continue later.</p></div></div>
      <div class="panel"><div class="panelhd">Add a reference game</div><div class="body">
        <textarea id="calPgn" placeholder="PGN of a game you reviewed on Chess.com…" style="height:110px"></textarea>
        <div class="row"><label class="sm">White accuracy <input type="number" id="calW" min="0" max="100" step="0.1" style="width:90px"></label><label class="sm">Black accuracy <input type="number" id="calB" min="0" max="100" step="0.1" style="width:90px"></label><button class="btn sm" id="calAdd">Add</button></div>
        <p class="note" style="margin-top:0">Ratings and time control are read from the PGN tags. Faster: on the Chess.com page, load your games and use <i>Add reviewed games to Accuracy lab</i>.</p></div></div>
      <div class="panel"><div class="panelhd">Your references<span class="sp"></span>${pending.length ? `<button class="btn sm" id="calRun" ${CAL.busy ? 'disabled' : ''}>Analyse ${pending.length} pending</button>` : ''}</div><div class="body" id="calMine" style="max-height:260px;overflow:auto"></div></div>
    </div>
    <div class="panel flush"><div class="panelhd">Per game <span class="mute">(${esc(ACCURACY_MODELS[CAL.model] ? ACCURACY_MODELS[CAL.model].name : '')})</span></div><div class="body" id="calGames" tabindex="0" role="region" aria-label="Per-game results" style="max-height:420px;overflow:auto"></div></div>`;
  host.querySelectorAll('#calSet [data-v]').forEach(b => b.onclick = () => { CAL.set = b.dataset.v; CAL.cv = null; renderCalibration(); });
  host.querySelectorAll('[data-plot]').forEach(b => b.onclick = () => { CAL.model = b.dataset.plot; renderCalibration(); });
  host.querySelectorAll('[data-use]').forEach(b => b.onclick = () => { SET.accuracyModel = b.dataset.use; saveSettings(SET); if (S.res && S.game) S.res = rescoreAccuracy(S.game, S.res, SET.accuracyModel); C.hist = null; toast(`Accuracy model: ${ACCURACY_MODELS[SET.accuracyModel].name}.`, 'ok'); renderCalibration(); });
  if ($('calStop')) $('calStop').onclick = () => { if (CAL.busy) CAL.busy.sig.stop = true; };
  $('calFit').onclick = () => calFit(refs);
  $('calAdd').onclick = calAddManual;
  $('calCollect').onclick = () => { CAL.users = $('calUsers').value; CAL.months = +$('calMonths').value; CAL.max = +$('calMax').value; CAL.opp = $('calOpp').checked; calCollect(); };
  if ($('calRun')) $('calRun').onclick = calAnalysePending;
  if ($('calUseFit')) $('calUseFit').onclick = () => { SET.customAcc = JSON.stringify(CAL.cv.params); SET.accuracyModel = 'custom'; saveSettings(SET); registerCustomModel(); if (S.res && S.game) S.res = rescoreAccuracy(S.game, S.res, 'custom'); C.hist = null; toast('Your fitted model is now in use.', 'ok'); renderCalibration(); };
  // scatter
  const rows = rowsBy[CAL.model] || [];
  calScatter($('calScatter'), rows);
  // per-game table
  const byId = new Map(); rows.forEach(r => { if (!byId.has(r.id)) byId.set(r.id, {}); byId.get(r.id)[r.side] = r; });
  $('calGames').innerHTML = refs.length ? `<table class="glist"><thead><tr><th>Game</th><th>Time</th><th class="n">Ratings</th><th class="n">Chess.com</th><th class="n">Model</th><th class="n">Error</th></tr></thead><tbody>${refs.map(g => {
    const e = byId.get(g.id) || {}, cell = s => (e[s] ? `${e[s].ref.toFixed(1)}` : '–'), mod = s => (e[s] ? e[s].pred.toFixed(1) : '–'), err = s => (e[s] ? `<span class="${Math.abs(e[s].pred - e[s].ref) > 10 ? 'res-l' : ''}">${(e[s].pred - e[s].ref > 0 ? '+' : '') + (e[s].pred - e[s].ref).toFixed(1)}</span>` : '–');
    return `<tr><td>${esc(g.label || g.id)}${g.bundled ? '' : ' <span class="chip">yours</span>'}</td><td>${esc(g.timeClass || '')}</td><td class="n">${g.white.rating ?? '–'} / ${g.black.rating ?? '–'}</td><td class="n">${cell('w')} / ${cell('b')}</td><td class="n">${mod('w')} / ${mod('b')}</td><td class="n">${err('w')} / ${err('b')}</td></tr>`;
  }).join('')}</tbody></table>` : '<div class="empty sm">No reference games in this set.</div>';
  // own references
  $('calMine').innerHTML = (CAL.refs || []).length ? `<table class="glist"><tbody>${CAL.refs.map(r => `<tr><td>${esc(r.label)}</td><td class="n">${r.white.accuracy} / ${r.black.accuracy}</td><td>${r.features ? '<span class="chip okc">analysed</span>' : '<span class="chip">pending</span>'}</td><td><button class="x" data-del="${esc(r.id)}" title="Remove">✕</button></td></tr>`).join('')}</tbody></table>` : '<div class="empty sm">None yet.</div>';
  $('calMine').querySelectorAll('[data-del]').forEach(b => b.onclick = async () => { await Store.delRef(b.dataset.del); await calLoadRefs(); renderCalibration(); });
}
function calScatter(el, rows) {
  if (!rows.length || !chartOk()) return chartEmpty(el, 'No data.');
  const t = chartTheme(), cv = chartHost(el, 300), opts = baseOptions(t, { legend: false, interaction: 'nearest' });
  opts.parsing = false; opts.interaction = { mode: 'nearest', intersect: true };
  opts.scales.x = { type: 'linear', min: 0, max: 100, title: { display: true, text: 'Chess.com accuracy', color: t.mute, font: { family: t.font, size: 11 } }, grid: { color: t.grid }, border: { color: t.line }, ticks: { color: t.mute, font: { family: t.mono, size: 11 } } };
  opts.scales.y.min = 0; opts.scales.y.max = 100; opts.scales.y.title = { display: true, text: 'model', color: t.mute, font: { family: t.font, size: 11 } };
  opts.plugins.tooltip.callbacks = { title: () => '', label: it => (it.raw.r ? `${it.raw.r.id} ${it.raw.r.side === 'w' ? 'White' : 'Black'}${it.raw.r.rating ? ' (' + it.raw.r.rating + ')' : ''}: Chess.com ${it.raw.x.toFixed(1)}, model ${it.raw.y.toFixed(1)}` : '') };
  destroyChart(el);
  el._chart = new Chart(cv, { type: 'scatter', data: { datasets: [
    { data: rows.map(r => ({ x: r.ref, y: r.pred, r })), pointRadius: 3, pointHoverRadius: 5, pointBackgroundColor: rows.map(r => (r.set === 'checkmate' ? '#6d9fd1' : '#d4a24c')), pointBorderWidth: 0 },
    { type: 'line', data: [{ x: 0, y: 0 }, { x: 100, y: 100 }], borderColor: t.mute, borderDash: [4, 4], borderWidth: 1, pointRadius: 0 },
  ] }, options: opts });
}
// the structure of the default model, refitted on the given references (same code as tools/calibrate/evaluate.mjs)
const CAPS2_STRUCTURE = () => ({ base: { ...ACCURACY_MODELS.caps2.params }, fit: CAPS2_FIT_PARAMS.slice(), map: false });
function calFitHtml() {
  const c = CAL.cv; if (!c) return '';
  const d = c.diff, better = d && d.hi < 0;
  return `<table class="cnt" style="margin-top:8px"><tr><td>Default (CAPS2 fit), cross-validated</td><td class="n">${c.base.mae.toFixed(2)}</td></tr><tr><td>Refitted on this set, cross-validated</td><td class="n">${c.fit.mae.toFixed(2)}</td></tr>
    <tr><td>Difference (95% interval)</td><td class="n">${d ? `${d.mean > 0 ? '+' : ''}${d.mean.toFixed(2)} [${d.lo.toFixed(2)}, ${d.hi.toFixed(2)}]` : '–'}</td></tr></table>
    <p>${better ? 'The refit is measurably better on games it was not fitted on.' : 'No measurable improvement: keep the default (differences inside the interval are noise).'}</p>
    <p class="mute">Fitted values: ${esc(Object.entries(c.params).filter(([k]) => CAPS2_FIT_PARAMS.includes(k)).map(([k, v]) => `${k} ${v}`).join(', '))}</p>
    ${better ? '<button class="btn sm" id="calUseFit">Use the fitted model</button>' : ''}`;
}
async function calFit(refs) {
  if (CAL.busy) return;
  const sig = { stop: false };
  CAL.busy = { sig, msg: 'Cross-validating… (this takes a little while)' }; renderCalibration();
  await new Promise(r => setTimeout(r, 30));
  try {
    const st = CAPS2_STRUCTURE(), baseRows = [], fitRows = [];
    // grouped 5-fold CV, 2 repeats: the default model is scored as-is on each test fold, the refit is fitted on the rest
    for (let rep = 0; rep < 2 && !sig.stop; rep++) {
      const sh = seededShuffle(refs, 99 + rep);
      for (let f = 0; f < 5 && !sig.stop; f++) {
        CAL.busy.msg = `Cross-validating ${rep * 5 + f + 1}/10…`; if ($('calBusyMsg')) $('calBusyMsg').textContent = CAL.busy.msg;
        await new Promise(r => setTimeout(r, 0));
        const test = sh.filter((_, i) => i % 5 === f), train = sh.filter((_, i) => i % 5 !== f);
        const P = fitStructure(st, train);
        baseRows.push(...predictSides(test, 'caps2').map(x => ({ ...x, rep })));
        fitRows.push(...predictSides(test, { params: P }).map(x => ({ ...x, rep })));
      }
    }
    if (!sig.stop) {
      const params = fitStructure(st, refs);
      CAL.cv = { base: accuracyMetrics(baseRows), fit: accuracyMetrics(fitRows), diff: bootstrapMaeDiff(fitRows, baseRows, 1000), params };
    }
  } catch (e) { toast('Fit failed: ' + e.message, 'err'); }
  CAL.busy = null; renderCalibration();
}
function refFromPgn(pgn, wAcc, bAcc, source, extra = {}) {
  const game = parsePgn(pgn);
  if (!game.plies.length) throw new Error(game.error || 'The PGN has no moves.');
  const h = game.headers, id = 'ref:' + gameIdentity(game).id;
  return { id, pgn, source, added: Date.now(), label: `${h.White || '?'} – ${h.Black || '?'}${h.Date ? ' · ' + h.Date.replace(/\./g, '-') : ''}`,
    timeClass: extra.timeClass || timeClassOf(h.TimeControl) || null, white: { rating: parseElo(h.WhiteElo), accuracy: +wAcc }, black: { rating: parseElo(h.BlackElo), accuracy: +bAcc }, features: null };
}
async function calAddManual() {
  const pgn = $('calPgn').value, w = $('calW').value, b = $('calB').value;
  if (w === '' || b === '' || !(+w >= 0 && +w <= 100 && +b >= 0 && +b <= 100)) { toast('Enter both accuracies (0–100) as shown by Chess.com.', 'err'); return; }
  try { await Store.putRef(refFromPgn(pgn, w, b, 'manual')); toast('Reference game added. Analyse it to include it in the comparison.', 'ok'); $('calPgn').value = ''; await calLoadRefs(); renderCalibration(); }
  catch (e) { toast('Could not add: ' + e.message, 'err'); }
}
async function calAddFromChesscom(gs) {
  const list = gs.filter(g => g.pgn && g.accuracies && g.accuracies.white != null && g.accuracies.black != null && (g.rules || 'chess') === 'chess');
  if (!list.length) { toast('None of these games has Chess.com accuracies. Chess.com reports them only for games opened in Game Review.', 'err', 7000); return; }
  let n = 0;
  for (const g of list) { try { const r = refFromPgn(g.pgn, g.accuracies.white, g.accuracies.black, 'chess.com', { timeClass: g.time_class }); const old = await Store.getRef(r.id).catch(() => null); if (!old) { await Store.putRef(r); n++; } } catch (e) { /* skip unreadable games */ } }
  CAL.refs = null;
  toast(`${n} reference game${n === 1 ? '' : 's'} added to the Accuracy lab${list.length - n ? ` (${list.length - n} already there)` : ''}.`, 'ok');
}
async function calAnalysePending() {
  if (CAL.busy) return;
  const sig = { stop: false };
  CAL.busy = { sig, msg: 'Starting the engine…' }; renderCalibration();
  try {
    const eng = await getEngine(), list = (CAL.refs || []).filter(r => !r.features);
    for (let i = 0; i < list.length && !sig.stop; i++) {
      const r = list[i], game = parsePgn(r.pgn);
      CAL.busy.msg = `Analysing reference ${i + 1}/${list.length}…`; if ($('calBusyMsg')) $('calBusyMsg').textContent = CAL.busy.msg;
      const res = await analyseGame(game, eng, { depth: CAL_DEPTH, selective: true, deep: true, ratingAware: true, explain: false }, { signal: sig, store: EvalStore,
        onProgress: p => { if ($('calBusyMsg')) $('calBusyMsg').textContent = `Analysing reference ${i + 1}/${list.length}: ${p.label}`; } });
      await Store.putRef({ ...r, features: accuracyFeatures(game, res), depth: res.depth, engine: res.engine });
    }
  } catch (e) { if (e.name !== 'AbortError') toast('Analysis failed: ' + e.message, 'err'); }
  CAL.busy = null; await calLoadRefs(); renderCalibration();
}

/* Collect reference games from Chess.com for the given usernames (and optionally their recent opponents): only games
   that carry Chess.com's accuracies, newest first, up to CAL.max, then analyse them. */
async function calCollect() {
  if (CAL.busy) return;
  let users = String(CAL.users || '').split(/[,\s]+/).map(u => u.trim()).filter(u => ccUserOk(u));
  if (!users.length) { toast('Enter at least one Chess.com username.', 'err'); return; }
  const sig = { stop: false }, from = Date.now() - (CAL.months || 3) * 30.44 * 864e5, max = CAL.max || 150, found = [], seenUrl = new Set();
  CAL.busy = { sig, msg: 'Contacting Chess.com…' }; renderCalibration();
  const say = m => { CAL.busy.msg = m; if ($('calBusyMsg')) $('calBusyMsg').textContent = m; };
  const take = (gs, user) => { for (const g of gs) if (g.pgn && g.accuracies && g.accuracies.white != null && g.accuracies.black != null && (g.rules || 'chess') === 'chess' && !seenUrl.has(g.url)) { seenUrl.add(g.url); found.push(g); } };
  const fetchUser = async (u, months) => {
    const arch = await ccClient.archives(u).catch(() => []);
    for (const m of ccMonthsInRange(arch, months).slice().reverse()) { if (sig.stop || found.length >= max) break; say(`Fetching ${u} ${m.split('/').slice(-2).join('-')} · ${found.length} games with accuracies so far…`); take(await ccClient.month(m).catch(() => []), u); }
  };
  try {
    for (const u of users) { if (sig.stop || found.length >= max) break; await fetchUser(u, from); }
    if (CAL.opp && !sig.stop && found.length < max) {
      const opps = new Map();
      for (const g of found) for (const side of ['white', 'black']) { const n = g[side] && g[side].username; if (n && !users.some(u => u.toLowerCase() === n.toLowerCase())) opps.set(n.toLowerCase(), n); }
      for (const n of [...opps.values()].slice(0, 25)) { if (sig.stop || found.length >= max) break; await fetchUser(n, Date.now() - 30.44 * 864e5); }
    }
  } catch (e) { toast('Chess.com: ' + e.message, 'err'); }
  const list = found.sort((a, b) => b.end_time - a.end_time).slice(0, max);
  let n = 0;
  for (const g of list) { try { const r = refFromPgn(g.pgn, g.accuracies.white, g.accuracies.black, 'chess.com', { timeClass: g.time_class }); if (!(await Store.getRef(r.id).catch(() => null))) { await Store.putRef(r); n++; } } catch (e) { /* unreadable game */ } }
  CAL.busy = null; await calLoadRefs();
  toast(`${n} new reference game${n === 1 ? '' : 's'} with Chess.com accuracies${list.length - n ? ` (${list.length - n} were already here)` : ''}.${n ? ' Analysing them now.' : ''}`, 'ok', 7000);
  renderCalibration();
  if (n && !sig.stop) { await calAnalysePending(); toast('Reference games analysed. Press “Fit on this set” to refit the accuracy model on them.', 'ok', 9000); }
}
