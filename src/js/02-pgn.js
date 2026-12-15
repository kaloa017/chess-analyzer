/* SAN generation/parsing and PGN reading (needs chess.js) */
// a move's SAN without its check or mate mark; legal = the position's legal moves, if known already
function sanBody(p, m, legal) {
  const t = m.piece.toUpperCase();
  let s;
  if (m.flag === 'k') s = 'O-O';
  else if (m.flag === 'q') s = 'O-O-O';
  else {
    s = '';
    if (t !== 'P') {
      s += t;
      // other pieces of the same kind that can go to the same square (only those are checked for legality; 3.18.6)
      const others = legal ? legal.filter(o => o.from !== m.from && o.piece === m.piece && o.to === m.to)
        : pseudoMoves(p).filter(o => o.from !== m.from && o.piece === m.piece && o.to === m.to && isLegal(p, o));
      if (others.length) {
        const sameFile = others.some(o => (o.from & 7) === (m.from & 7));
        const sameRank = others.some(o => (o.from >> 3) === (m.from >> 3));
        if (!sameFile) s += FILES[m.from & 7];
        else if (!sameRank) s += (m.from >> 3) + 1;
        else s += sqName(m.from);
      }
    } else if (m.cap) s += FILES[m.from & 7];
    if (m.cap) s += 'x';
    s += sqName(m.to);
    if (m.promo) s += '=' + m.promo.toUpperCase();
  }
  return s;
}
function moveToSan(p, m, legal) {
  let s = sanBody(p, m, legal);
  const u = makeMove(p, m);
  if (inCheck(p)) s += hasLegalMove(p) ? '+' : '#';
  undoMove(p, m, u);
  return s;
}
const uciOf = m => sqName(m.from) + sqName(m.to) + m.promo;
function parseSan(p, san, legal = legalMoves(p)) {
  // also tolerate promotions written without "=" or in lower case (a8Q, a8=q), as some older tools export them
  const clean = x => x.replace(/[+#!?]/g, '').replace(/0/g, 'O').replace('e.p.', '').replace(/=/g, '').replace(/([18])([qrbn])$/, (_, r, q) => r + q.toUpperCase());
  const want = clean(san);
  // clean() drops the check / mate mark, so it is not worked out for every legal move (3.18.6)
  for (const m of legal) if (clean(sanBody(p, m, legal)) === want) return m;
  // tolerate missing disambiguation / capture marks
  const loose = x => x.replace(/x/g, '');
  const cands = legal.filter(m => loose(clean(sanBody(p, m, legal))) === loose(want));
  if (cands.length === 1) return cands[0];
  // over-specified or long algebraic moves from other programs: Nge2 where Ne2 is enough, Ng1e2, Ng1-f3, e2e4, e7e8Q
  const x = /^([KQRBN])?([a-h])?([1-8])?[-x]?([a-h][1-8])([QRBN])?$/.exec(want);
  if (!x || cands.length > 1) return null;
  const hits = legal.filter(m => sqName(m.to) === x[4] && p.b[m.from].toUpperCase() === (x[1] || 'P') && (!x[2] || sqName(m.from)[0] === x[2]) && (!x[3] || sqName(m.from)[1] === x[3]) && (m.promo || '').toUpperCase() === (x[5] || ''));
  return hits.length === 1 ? hits[0] : null;
}
function parseUci(p, u) {
  // only the piece on the from-square is looked at, and at most one of its moves matches (a pawn reaching the last rank
  // always promotes), so only that one is checked for legality (3.18.6)
  const from = sqFrom(u.slice(0, 2));
  if (!(from >= 0 && from < 64) || !p.b[from] || colorOf(p.b[from]) !== p.turn) return null;
  const m = genFrom(p, from, []).find(x => uciOf(x) === u || (u.length === 4 && uciOf(x).slice(0, 4) === u && x.promo === 'q'));
  return m && isLegal(p, m) ? m : null;
}

/* Split a multi-game PGN. A new game starts at a tag section that follows movetext (not only at [Event], which
   many exporters omit); a tag section separated from its own movetext by a blank line stays with it. */
function splitPgn(text) {
  const t = String(text || '').replace(/\r/g, '').trim();
  if (!t) return [];
  const games = []; let cur = null;
  const isTags = ch => /^\s*\[\w+\s+"/.test(ch);
  // a tag line straight after movetext starts a new game even without a blank line between them
  const lines = [], tagLine = l => /^\s*\[\w+\s+"/.test(l);
  let afterMoves = false;
  for (const l of t.split('\n')) { if (tagLine(l) && afterMoves) lines.push(''); if (l.trim()) afterMoves = !tagLine(l); lines.push(l); }
  for (const ch of lines.join('\n').split(/\n\s*\n/)) {
    if (!ch.trim()) continue;
    if (!cur || (isTags(ch) && cur.moves)) { cur = { text: ch, moves: false }; games.push(cur); }
    else cur.text += '\n\n' + ch;
    // a chunk counts as movetext when it has non-tag lines
    if (ch.split('\n').some(l => l.trim() && !/^\s*(\[\w+\s+"(?:[^"\\]|\\.)*"\]\s*)+$/.test(l))) cur.moves = true;
  }
  return games.map(g => g.text.trim()).filter(Boolean);
}
/* Structural FEN check (piece placement, side to move, one king per side, no pawns on the back ranks). */
function fenError(fen) {
  const f = String(fen || '').trim().split(/\s+/);
  if (f.length < 2) return 'needs at least piece placement and side to move';
  const rows = f[0].split('/');
  if (rows.length !== 8) return 'needs 8 ranks';
  for (const r of rows) { let n = 0; for (const c of r) { if (/[1-8]/.test(c)) n += +c; else if (/[pnbrqkPNBRQK]/.test(c)) n++; else return `unknown piece "${c}"`; } if (n !== 8) return 'a rank does not have 8 squares'; }
  if (!/^[wb]$/.test(f[1])) return 'side to move must be w or b';
  if ((f[0].match(/K/g) || []).length !== 1 || (f[0].match(/k/g) || []).length !== 1) return 'each side needs exactly one king';
  if (/[pP]/.test(rows[0] + rows[7])) return 'pawns on the first or last rank';
  if (f[2] && !/^(-|[KQkq]{1,4})$/.test(f[2])) return 'bad castling field';
  return null;
}
// en and em dashes, minus signs and ½ (from word processors and web pages) as plain PGN results / castling
const normDashes = s => String(s).replace(/[\u2010-\u2015\u2212]/g, '-').replace(/½-½/g, '1/2-1/2');
const FIGURINE = { '♔': 'K', '♕': 'Q', '♖': 'R', '♗': 'B', '♘': 'N', '♙': '', '♚': 'K', '♛': 'Q', '♜': 'R', '♝': 'B', '♞': 'N', '♟': '' };
function stripMovetext(s) {
  let out = '', depth = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '{') { out += ' '; const e = s.indexOf('}', i); i = e < 0 ? s.length : e; continue; }
    if (ch === ';') { out += ' '; const e = s.indexOf('\n', i); i = e < 0 ? s.length : e; continue; }
    if (ch === '(') { out += ' '; depth++; continue; }
    if (ch === ')') { depth = Math.max(0, depth - 1); continue; }
    if (!depth) out += ch;
  }
  return out;
}
function parsePgn(text) {
  const headers = {};
  const lines = text.replace(/\r/g, '').split('\n');
  const body = [];
  for (const ln of lines) {
    // one or more tag pairs; several tags on one line happen when PGNs are pasted from chat or web pages
    if (/^\s*(\[\w+\s+"(?:[^"\\]|\\.)*"\]\s*)+$/.test(ln)) {
      for (const m of ln.matchAll(/\[(\w+)\s+"((?:[^"\\]|\\.)*)"\]/g)) headers[m[1]] = m[2].replace(/\\"/g, '"');
    } else body.push(ln);
  }
  if (headers.Result) headers.Result = normDashes(headers.Result);
  const tokens = normDashes(stripMovetext(body.join('\n')))
    .replace(/[♔♕♖♗♘♙♚♛♜♝♞♟]/g, c => FIGURINE[c])       // figurine notation (♘f3) as letters
    .replace(/\$\d+/g, ' ').replace(/\d+(\.\.\.|…|\.)/g, ' ').replace(/(^|\s)e\.p\.(?=\s|$)/g, ' ')
    .split(/\s+/).filter(Boolean);
  if (/960|fischer/i.test(headers.Variant || '') || (headers.FEN && /^[A-Ha-h]+$/.test((headers.FEN.trim().split(/\s+/)[2]) || '')))
    return { headers, plies: [], startFen: START_FEN, result: headers.Result || '*', error: 'Chess960 (Fischer random) games are not supported yet' };
  const startFen = headers.FEN ? headers.FEN.trim() : START_FEN;
  const bad = headers.FEN ? fenError(startFen) : null;
  if (bad) return { headers, plies: [], startFen: START_FEN, result: headers.Result || '*', error: `Invalid FEN tag (${bad}).` };
  const pos = parseFen(startFen);
  if (inCheck(pos, pos.turn === 'w' ? 'b' : 'w')) return { headers, plies: [], startFen: START_FEN, result: headers.Result || '*', error: 'Invalid FEN tag (the side not to move is in check).' };
  const plies = [];
  let result = headers.Result || '*', error = null;
  for (const tok of tokens) {
    if (/^(1-0|0-1|1\/2-1\/2|\*)$/.test(tok)) { result = tok; break; }
    const legal = legalMoves(pos);
    if (/^(--|Z0|null)$/i.test(tok)) { error = `A null move ("${tok}", a pass used in analysis) cannot be reviewed; the game stops at ply ${plies.length + 1}`; break; }
    const m = parseSan(pos, tok, legal);
    if (!m) { error = `Could not read move "${tok}" at ply ${plies.length + 1}`; break; }
    const fenBefore = toFen(pos);
    const san = moveToSan(pos, m, legal);
    const color = pos.turn, full = pos.full;
    makeMove(pos, m);
    plies.push({ san, uci: uciOf(m), from: m.from, to: m.to, piece: m.piece, cap: m.cap, promo: m.promo,
      flag: m.flag, color, full, fenBefore, fenAfter: toFen(pos), legalCount: legal.length, ply: plies.length + 1 });
  }
  const cl = pgnClocks(text, plies.length, headers);
  plies.forEach((p, i) => { if (cl[i]) { p.clk = cl[i].clk; if (cl[i].t != null) p.t = cl[i].t; } });
  return { headers, plies, startFen, result, error };
}

/* Clock times from "{[%clk 0:09:58.3]}" comments (Chess.com, Lichess). Returns, per ply, { clk: seconds left after the move,
   t: seconds spent on it (previous own clock − this clock + increment) } or undefined. */
function pgnClocks(text, n, headers) {
  const body = String(text).split('\n').filter(l => !/^\s*\[\w+\s+"/.test(l)).join('\n');
  const re = /\{([^}]*)\}|;[^\n]*|(\()|(\))|([^\s{}();]+)/g, clk = [];
  let depth = 0, ply = -1, m;
  while ((m = re.exec(body))) {
    if (m[2]) depth++;
    else if (m[3]) depth = Math.max(0, depth - 1);
    else if (depth) continue;
    else if (m[1] !== undefined) { const c = /\[%clk\s+(\d+):(\d{1,2}):(\d{1,2}(?:\.\d+)?)\]/.exec(m[1]); if (c && ply >= 0 && ply < n) clk[ply] = +c[1] * 3600 + +c[2] * 60 + +c[3]; }
    else if (m[4]) { const tok = m[4].replace(/^\d+\.+/, ''); if (!tok || /^\$\d+$/.test(tok) || /^(1-0|0-1|1\/2-1\/2|\*)$/.test(tok)) continue; ply++; }
  }
  const tc = /^(\d+)(?:\+(\d+))?$/.exec((headers && headers.TimeControl) || ''), base = tc ? +tc[1] : null, inc = tc && tc[2] ? +tc[2] : 0;
  const out = [];
  for (let i = 0; i < n; i++) {
    if (clk[i] == null) continue;
    const prev = i >= 2 && clk[i - 2] != null ? clk[i - 2] : i < 2 ? base : null;
    let t = prev == null ? null : prev - clk[i] + inc;
    if (t != null) t = t < -1 ? null : Math.max(0, Math.round(t * 10) / 10);
    out[i] = { clk: clk[i], t };
  }
  return out;
}
const fmtMoveTime = t => {
  if (t == null) return '';
  if (t < 10) return t.toFixed(1) + 's';
  const s = Math.round(t);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`;
};
const fmtClock = c => { c = Math.max(0, Math.round(c)); return c >= 3600 ? `${Math.floor(c / 3600)}:${String(Math.floor(c % 3600 / 60)).padStart(2, '0')}:${String(c % 60).padStart(2, '0')}` : `${Math.floor(c / 60)}:${String(c % 60).padStart(2, '0')}`; };


/* Annotated PGN of a reviewed game: the original tags (plus annotator and accuracy), every move with a NAG for its
   classification (!! ! ?! ? ??), and a comment with the engine evaluation ([%eval]), the label, the better move for
   errors and the clock ([%clk]) when the game had one. Readable by Chess.com, Lichess, ChessBase and others. */
const PGN_NAG = { brilliant: '$3', great: '$1', inaccuracy: '$6', mistake: '$2', miss: '$2', blunder: '$4' };
function annotatedPgn(game, res, o = {}) {
  const h = { ...game.headers };
  for (const k of Object.keys(h)) if (h[k] == null || h[k] === '') delete h[k];
  h.Annotator = h.Annotator || 'Chess Analyzer (Stockfish 19 Lite)';
  if (res && res.accuracy) {
    if (res.accuracy.w != null) h.WhiteAccuracy = res.accuracy.w.toFixed(1);
    if (res.accuracy.b != null) h.BlackAccuracy = res.accuracy.b.toFixed(1);
  }
  const seven = ['Event', 'Site', 'Date', 'Round', 'White', 'Black', 'Result'];
  for (const k of seven) if (!(k in h)) h[k] = k === 'Result' ? game.result || '*' : k === 'Date' ? '????.??.??' : '?';
  const tagLine = k => `[${k} "${String(h[k]).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"]`;
  const tags = [...seven, ...Object.keys(h).filter(k => !seven.includes(k))].map(tagLine).join('\n');
  const ev = sc => (!sc ? null : sc.mate != null ? '#' + sc.mate : (sc.cp / 100).toFixed(2));
  const clk = c => { if (c == null) return null; const t = Math.max(0, c), hh = Math.floor(t / 3600), mm = Math.floor(t % 3600 / 60), ss = t % 60; return `${hh}:${String(mm).padStart(2, '0')}:${(ss < 10 ? '0' : '') + ss.toFixed(ss % 1 ? 1 : 0)}`; };
  const parts = [];
  game.plies.forEach((pl, i) => {
    const m = res && res.moves[i];
    if (pl.color === 'w') parts.push(`${pl.full}.`); else if (i === 0 || /}$/.test(parts[parts.length - 1] || '')) parts.push(`${pl.full}...`);
    parts.push(pl.san + (m && PGN_NAG[m.cls] ? ' ' + PGN_NAG[m.cls] : ''));
    const bits = [];
    if (m && res.evals && res.evals[i + 1]) bits.push(`[%eval ${ev(res.evals[i + 1])}]`);
    if (pl.clk != null) bits.push(`[%clk ${clk(pl.clk)}]`);
    if (m && o.labels !== false) {
      let t = (CLS[m.cls] ? CLS[m.cls].label : m.cls) + '.';
      if (BAD.includes(m.cls) && m.bestSan) t += ` ${m.bestSan} was better.`;
      bits.push(t);
    }
    if (bits.length) parts.push(`{ ${bits.join(' ').replace(/[{}]/g, '')} }`);
  });
  parts.push(game.result || h.Result || '*');
  // wrap at 80 characters like most PGN writers
  const lines = []; let cur = '';
  for (const w of parts.join(' ').split(' ')) { if ((cur + ' ' + w).trim().length > 80) { lines.push(cur.trim()); cur = w; } else cur += ' ' + w; }
  if (cur.trim()) lines.push(cur.trim());
  return tags + '\n\n' + lines.join('\n') + '\n';
}
