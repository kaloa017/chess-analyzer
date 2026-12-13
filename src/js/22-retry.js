/* "Retry mistakes": jump to each mistake/blunder/miss, hide the answer, let the player find a better move.
   A try counts as solved when it is the engine's move or the engine rates it best/excellent/great/brilliant. */
const RETRY_CLS = ['blunder', 'mistake', 'miss'];
function retryCandidates() {
  const mine = myNameSet(SET), h = S.game.headers;
  const sides = ['w', 'b'].filter(c => mine.has(String(h[c === 'w' ? 'White' : 'Black'] || '').toLowerCase()));
  const list = S.res.moves.map((r, i) => i).filter(i => RETRY_CLS.includes(S.res.moves[i].cls) && S.res.moves[i].bestUci);
  // only your own mistakes when one of the players is you (Settings → Library & accounts → My player names)
  return sides.length === 1 ? list.filter(i => S.game.plies[i].color === sides[0]) : list;
}
function startRetry(at = null) {
  if (!S.res || S.res.partial) return;
  let list = retryCandidates();
  if (at != null && !list.includes(at)) list = [...list, at].sort((a, b) => a - b);
  if (!list.length) { toast('There are no mistakes or blunders to retry in this game.'); return; }
  if (S.timer) $('bPlay').click();
  S.retry = { list, k: at != null ? list.indexOf(at) : 0, flip0: S.flip, solved: 0, results: [] };
  if (S.tab !== 'explain') { if (S.tabBack == null) S.tabBack = S.tab; S.tab = 'explain'; renderAll.howDone = false; }
  document.body.classList.add('retrying');
  retryLoad();
}
function retryLoad() {
  const R = S.retry, i = R.list[R.k];
  Object.assign(R, { i, attempts: 0, hint: null, revealed: false, locked: false, feedback: null, checking: false, usedHint: false });
  S.v = null; S.sel = null; S.idx = i;
  S.flip = S.game.plies[i].color === 'b';
  renderAll();
}
function stopRetry() {
  if (!S.retry) return;
  S.flip = S.retry.flip0; S.retry = null; S.v = null; tabBack();
  document.body.classList.remove('retrying');
  renderAll();
}
async function retryMove(uci) {
  const R = S.retry; if (!R || R.locked || R.checking) return;
  const i = R.i, rec = S.res.moves[i], fen = S.game.plies[i].fenBefore;
  R.attempts++;
  const show = (ok, evalr) => {
    const mv = sanLine(fen, [uci], 1)[0];
    if (ok) { S.v = { base: i, at: 1, moves: [Object.assign(mv, { user: true, evalr })], label: 'Your answer' }; }
    return mv;
  };
  if (uci === rec.bestUci) {
    show(true, null); R.locked = true; R.feedback = { ok: true, best: [S.v.moves[0].san], text: `Correct! ${S.v.moves[0].san} is the engine’s top move.` };
    finishItem(true); return;
  }
  R.checking = true; R.feedback = { pending: true }; renderCoach();
  let r;
  try {
    const eng = await getEngine();
    const k = S.res.ratingAware ? S.res.ratingAware[S.game.plies[i].color] || 1 : 1;
    r = await evaluateUserMove(eng, fen, uci, { hist: historyFor(S.game, i), depth: Math.min(SET.depth, 16), k, store: EvalStore, prevRec: i ? plyRec(i - 1) : null });
  } catch (e) { R.checking = false; R.feedback = { err: 'Could not check that move: ' + e.message }; R.attempts--; renderCoach(); return; }
  R.checking = false;
  if (S.retry !== R) return;
  const good = ['brilliant', 'great', 'best', 'excellent'].includes(r.rec.cls) || r.rec.loss <= 0.02;
  if (good) {
    show(true, { rec: r.rec, explain: r.explain }); R.locked = true;
    R.feedback = { ok: true, best: [r.pl.san, rec.bestSan], text: `Well found! ${r.pl.san} is ${CLS[r.rec.cls].label.toLowerCase()} — about as strong as the engine’s ${rec.bestSan}.` };
    finishItem(true); return;
  }
  playSound('bad');
  const left = SET.retryAttempts > 0 ? SET.retryAttempts - R.attempts : Infinity;
  R.feedback = { ok: false, best: [rec.bestSan], san: r.pl.san, cls: r.rec.cls, text: r.explain.paras[0] || '', left };
  if (left <= 0) { reveal(); return; }
  renderCoach();
}
function finishItem(ok) {
  const R = S.retry;
  R.results[R.k] = ok && !R.usedHint ? 'solved' : ok ? 'hinted' : 'revealed';
  if (ok) playSound('good');
  renderAll(S.v ? { from: S.v.moves[0].from, to: S.v.moves[0].to, flag: S.v.moves[0].flag, capPiece: S.v.moves[0].cap, promo: S.v.moves[0].promo || (S.v.moves[0].uci || '').slice(4) } : null);
}
function reveal() {
  const R = S.retry, rec = S.res.moves[R.i], fen = S.game.plies[R.i].fenBefore;
  const seq = sanLine(fen, [rec.bestUci], 1);
  R.revealed = true; R.locked = true;
  if (seq.length) { seq[0].lineEval = rec.evBefore; S.v = { base: R.i, at: 1, moves: seq, label: 'Solution' }; }
  finishItem(false);
}
function renderRetryCoach(c) {
  const R = S.retry, i = R.i, pl = S.game.plies[i], rec = S.res.moves[i], who = pl.color === 'w' ? 'White' : 'Black';
  const n = R.list.length, pos = `${R.k + 1}/${n}`;
  let fb = '';
  if (R.feedback) {
    const f = R.feedback;
    if (f.pending) fb = '<p class="mute"><span class="spin"></span> Checking your move…</p>';
    else if (f.err) fb = `<p class="fb bad">${esc(f.err)}</p>`;
    else if (f.ok) fb = `<p class="fb ok">✓ ${hiBest(f.text, f.best, moveCtx(i))}</p>`;
    else fb = `<p class="fb bad">✗ ${esc(f.san)} is ${/^[aeiou]/i.test(CLS[f.cls].label) ? 'an' : 'a'} ${CLS[f.cls].label.toLowerCase()}. ${hiBest(f.text, f.best, moveCtx(i))}</p>${f.left !== Infinity ? `<p class="mute sm">${f.left} attempt${f.left === 1 ? '' : 's'} left.</p>` : '<p class="mute sm">Try again.</p>'}`;
  }
  let solution = '';
  if (R.locked) {
    const ex = ensureExplanation(S.res, S.game, i);
    solution = `<p>${R.revealed ? 'Solution' : 'Engine’s move'}: ${bestMv(rec.bestSan, rec.bestUci ? { fen: pl.fenBefore, uci: rec.bestUci } : null)}. In the game ${who} played <b>${esc(pl.san)}</b> (${CLS[rec.cls].label.toLowerCase()}, −${Math.round(rec.loss * 100)}%).</p>${ex && ex.paras[0] ? `<p class="mute">${hiBest(ex.paras[0], rec.bestSan, moveCtx(i))}</p>` : ''}`;
  }
  const last = R.k === n - 1;
  const btns = R.locked
    ? `<button class="btn sm" id="rNext">${last ? 'Finish' : 'Next mistake →'}</button><button class="btn ghost sm" id="rExit">Exit</button>`
    : `${SET.retryHints ? `<button class="btn ghost sm" id="rHint" ${R.hint != null ? 'disabled' : ''} title="Highlight the piece to move">💡 Hint</button>` : ''}<button class="btn ghost sm" id="rShow">Show solution</button>${last ? '' : '<button class="btn ghost sm" id="rSkip">Skip</button>'}<button class="btn ghost sm" id="rExit">Exit</button>`;
  const summary = R.finished ? `<p><b>Session finished.</b> Solved ${R.results.filter(x => x === 'solved').length}, with a hint ${R.results.filter(x => x === 'hinted').length}, revealed ${R.results.filter(x => x === 'revealed').length} of ${n}.</p>` : '';
  c.innerHTML = `<div class="big" style="background:${CLS[rec.cls].color}">↻</div><div class="cbody"><div class="ctitle">Retry mistakes <span class="chip">${pos}</span></div>
    ${summary || `<p>${who} to move (move ${pl.full}). In the game, this went wrong. <b>Find a better move</b> by dragging or clicking a piece.</p>`}
    ${fb}${solution}<div class="row tight">${summary ? '<button class="btn sm" id="rExit">Back to review</button><button class="btn ghost sm" id="rAgain">Start over</button>' : btns}</div></div>`;
  const on = (id, f) => { const b = $(id); if (b) b.onclick = f; };
  on('rExit', stopRetry);
  on('rAgain', () => { R.k = 0; R.finished = false; R.results = []; retryLoad(); });
  on('rHint', () => { R.hint = sqFrom(rec.bestUci.slice(0, 2)); R.usedHint = true; renderBoard(); renderCoach(); });
  on('rShow', reveal);
  on('rSkip', () => { R.results[R.k] = 'skipped'; R.k++; retryLoad(); });
  on('rNext', () => { if (last) { R.finished = true; renderCoach(); } else { R.k++; retryLoad(); } });
}
