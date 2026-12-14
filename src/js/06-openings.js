/* Hand-curated deeper main lines that extend book coverage beyond the named dataset endpoints. */
const EXTRA_BOOK_LINES = [
  ['King\'s Pawn Game', 'e4'], ['Queen\'s Pawn Game', 'd4'], ['English Opening', 'c4'], ['Réti Opening', 'Nf3'],
  ['King\'s Pawn Game: Open Game', 'e4 e5'],
  ['King\'s Knight Opening', 'e4 e5 Nf3'],
  ['Ruy Lopez', 'e4 e5 Nf3 Nc6 Bb5'],
  ['Ruy Lopez: Morphy Defense', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O'],
  ['Ruy Lopez: Closed', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O'],
  ['Ruy Lopez: Berlin Defense', 'e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4 d4 Nd6 Bxc6 dxc6 dxe5 Nf5'],
  ['Italian Game', 'e4 e5 Nf3 Nc6 Bc4'],
  ['Italian Game: Giuoco Piano', 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O'],
  ['Italian Game: Two Knights Defense', 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5 Bb5+ c6 dxc6 bxc6 Be2 h6'],
  ['Scotch Game', 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6 e5 Qe7 Qe2 Nd5 c4 Ba6'],
  ['Four Knights Game', 'e4 e5 Nf3 Nc6 Nc3 Nf6 Bb5 Bb4 O-O O-O d3 d6'],
  ['Petrov\'s Defense', 'e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d4 d5 Bd3 Nc6 O-O Be7'],
  ['Philidor Defense', 'e4 e5 Nf3 d6 d4 Nf6 Nc3 Nbd7 Bc4 Be7 O-O O-O'],
  ['King\'s Gambit', 'e4 e5 f4 exf4 Nf3 g5 h4 g4 Ne5 Nf6'],
  ['Vienna Game', 'e4 e5 Nc3 Nf6 f4 d5 fxe5 Nxe4 Nf3 Be7'],
  ['Bishop\'s Opening', 'e4 e5 Bc4 Nf6 d3 c6 Nf3 d5 Bb3 Bd6'],
  ['Sicilian Defense', 'e4 c5'],
  ['Sicilian Defense: Open', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3'],
  ['Sicilian Defense: Najdorf', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5 Nb3 Be6 f3 Be7 Qd2 O-O O-O-O Nbd7'],
  ['Sicilian Defense: Dragon', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be3 Bg7 f3 O-O Qd2 Nc6 Bc4 Bd7 O-O-O Rc8'],
  ['Sicilian Defense: Classical', 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 d6 Bg5 e6 Qd2 a6 O-O-O Bd7 f4 Be7'],
  ['Sicilian Defense: Sveshnikov', 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5 Ndb5 d6 Bg5 a6 Na3 b5 Nd5 Be7'],
  ['Sicilian Defense: Scheveningen', 'e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nf6 Nc3 d6 Be2 Be7 O-O O-O f4 Nc6'],
  ['Sicilian Defense: Taimanov', 'e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6 Nc3 Qc7 Be3 a6 Be2 Nf6 O-O Bb4'],
  ['Sicilian Defense: Alapin', 'e4 c5 c3 Nf6 e5 Nd5 d4 cxd4 Nf3 Nc6 cxd4 d6 Bc4 Nb6 Bb3 dxe5 Nxe5 Nxe5 dxe5 Qxd1+ Kxd1'],
  ['Sicilian Defense: Closed', 'e4 c5 Nc3 Nc6 g3 g6 Bg2 Bg7 d3 d6 Be3 e6 Qd2 Nd4'],
  ['French Defense', 'e4 e6 d4 d5'],
  ['French Defense: Advance', 'e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6 a3 Nh6 b4 cxd4 cxd4 Nf5'],
  ['French Defense: Winawer', 'e4 e6 d4 d5 Nc3 Bb4 e5 c5 a3 Bxc3+ bxc3 Ne7 Qg4 Qc7 Qxg7 Rg8 Qxh7 cxd4 Ne2 Nbc6'],
  ['French Defense: Classical', 'e4 e6 d4 d5 Nc3 Nf6 Bg5 Be7 e5 Nfd7 Bxe7 Qxe7 f4 O-O Nf3 c5'],
  ['French Defense: Tarrasch', 'e4 e6 d4 d5 Nd2 Nf6 e5 Nfd7 Bd3 c5 c3 Nc6 Ne2 cxd4 cxd4 f6'],
  ['French Defense: Exchange', 'e4 e6 d4 d5 exd5 exd5 Nf3 Nf6 Bd3 Bd6 O-O O-O Bg5 Bg4'],
  ['Caro-Kann Defense', 'e4 c6 d4 d5'],
  ['Caro-Kann Defense: Advance', 'e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2 c5 Be3 Nd7 O-O Ne7'],
  ['Caro-Kann Defense: Classical', 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7 h5 Bh7 Bd3 Bxd3 Qxd3 e6 Bf4 Qa5+'],
  ['Caro-Kann Defense: Exchange', 'e4 c6 d4 d5 exd5 cxd5 Bd3 Nc6 c3 Nf6 Bf4 Bg4 Qb3 Qd7 Nd2 e6'],
  ['Caro-Kann Defense: Panov Attack', 'e4 c6 d4 d5 exd5 cxd5 c4 Nf6 Nc3 e6 Nf3 Be7 cxd5 Nxd5 Bd3 Nc6 O-O O-O'],
  ['Scandinavian Defense', 'e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 c6 Bc4 Bf5 Bd2 e6'],
  ['Scandinavian Defense: Modern', 'e4 d5 exd5 Nf6 d4 Nxd5 Nf3 g6 Be2 Bg7 O-O O-O c4 Nb6'],
  ['Alekhine\'s Defense', 'e4 Nf6 e5 Nd5 d4 d6 Nf3 Bg4 Be2 e6 O-O Be7 c4 Nb6'],
  ['Pirc Defense', 'e4 d6 d4 Nf6 Nc3 g6 Nf3 Bg7 Be2 O-O O-O c6 a4 Nbd7'],
  ['Modern Defense', 'e4 g6 d4 Bg7 Nc3 d6 Nf3 a6 Be3 b5'],
  ['Queen\'s Gambit', 'd4 d5 c4'],
  ['Queen\'s Gambit Accepted', 'd4 d5 c4 dxc4 Nf3 Nf6 e3 e6 Bxc4 c5 O-O a6 Qe2 b5 Bb3 Nc6'],
  ['Queen\'s Gambit Declined', 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 Nbd7 Rc1 c6 Bd3 dxc4 Bxc4 Nd5'],
  ['Queen\'s Gambit Declined: Exchange', 'd4 d5 c4 e6 Nc3 Nf6 cxd5 exd5 Bg5 Be7 e3 O-O Bd3 Nbd7 Nge2 Re8'],
  ['Slav Defense', 'd4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5 e3 e6 Bxc4 Bb4 O-O Nbd7'],
  ['Semi-Slav Defense', 'd4 d5 c4 c6 Nf3 Nf6 Nc3 e6 e3 Nbd7 Bd3 dxc4 Bxc4 b5 Bd3 Bb7 O-O a6'],
  ['London System', 'd4 d5 Nf3 Nf6 Bf4 e6 e3 c5 c3 Nc6 Nbd2 Bd6 Bg3 O-O'],
  ['London System: with ...c5', 'd4 Nf6 Nf3 d5 Bf4 c5 e3 Nc6 c3 Qb6 Qb3 c4 Qc2 Bf5'],
  ['Colle System', 'd4 d5 Nf3 Nf6 e3 e6 Bd3 c5 c3 Nc6 Nbd2 Bd6 O-O O-O'],
  ['Trompowsky Attack', 'd4 Nf6 Bg5 Ne4 Bf4 c5 f3 Qa5+ c3 Nf6 d5 Qb6 Qc2 e6'],
  ['King\'s Indian Defense', 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6 d5 Ne7'],
  ['King\'s Indian: Samisch', 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 f3 O-O Be3 e5 d5 Nh5 Qd2 f5'],
  ['Grünfeld Defense', 'd4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4 Nxc3 bxc3 Bg7 Nf3 c5 Be3 Qa5 Qd2 O-O Rc1 Nc6'],
  ['Nimzo-Indian Defense', 'd4 Nf6 c4 e6 Nc3 Bb4 e3 O-O Bd3 d5 Nf3 c5 O-O Nc6 a3 Bxc3 bxc3 dxc4 Bxc4 Qc7'],
  ['Nimzo-Indian: Classical', 'd4 Nf6 c4 e6 Nc3 Bb4 Qc2 O-O a3 Bxc3+ Qxc3 b6 Bg5 Bb7 e3 d6 f3 Nbd7'],
  ['Queen\'s Indian Defense', 'd4 Nf6 c4 e6 Nf3 b6 g3 Ba6 b3 Bb4+ Bd2 Be7 Bg2 c6 Bc3 d5 Ne5 Nfd7'],
  ['Catalan Opening', 'd4 Nf6 c4 e6 g3 d5 Bg2 Be7 Nf3 O-O O-O dxc4 Qc2 a6 Qxc4 b5 Qc2 Bb7 Bd2 Be4'],
  ['Bogo-Indian Defense', 'd4 Nf6 c4 e6 Nf3 Bb4+ Bd2 Qe7 g3 Nc6 Nc3 Bxc3 Bxc3 Ne4 Rc1 O-O Bg2 d6'],
  ['Benoni Defense', 'd4 Nf6 c4 c5 d5 e6 Nc3 exd5 cxd5 d6 e4 g6 Nf3 Bg7 Be2 O-O O-O Re8'],
  ['Dutch Defense', 'd4 f5 g3 Nf6 Bg2 e6 Nf3 Be7 O-O O-O c4 d6 Nc3 Qe8'],
  ['Dutch Defense: Stonewall', 'd4 f5 c4 Nf6 g3 e6 Bg2 Be7 Nf3 O-O O-O d5 b3 c6 Ba3 Bxa3 Nxa3 Qe8'],
  ['English Opening: Symmetrical', 'c4 c5 Nc3 Nc6 g3 g6 Bg2 Bg7 Nf3 e6 O-O Nge7 d3 O-O'],
  ['English Opening: Reversed Sicilian', 'c4 e5 Nc3 Nf6 Nf3 Nc6 g3 d5 cxd5 Nxd5 Bg2 Nb6 O-O Be7'],
  ['English Opening: King\'s English', 'c4 e5 Nc3 Nf6 g3 d5 cxd5 Nxd5 Bg2 Nb6 d3 Be7 Nf3 O-O O-O Nc6'],
  ['English Opening: Anglo-Indian', 'c4 Nf6 Nc3 e6 e4 d5 e5 d4 exf6 dxc3 bxc3 Qxf6 Nf3 Nc6 d4 Bd6'],
  ['Réti Opening: Main Line', 'Nf3 d5 c4 d4 b4 c5 e3 Nc6 exd4 cxd4 Bb2 Nf6 Na3 e5'],
  ['Réti Opening: King\'s Indian Attack', 'Nf3 d5 g3 Nf6 Bg2 c6 O-O Bg4 d3 Nbd7 Nbd2 e5 e4 Bc5'],
  ['Bird\'s Opening', 'f4 d5 Nf3 Nf6 e3 g6 b3 Bg7 Bb2 O-O Be2 c5 O-O Nc6'],
  ['Polish Opening', 'b4 e5 Bb2 Bxb4 Bxe5 Nf6 Nf3 O-O e3 d6 Bb2 Nc6'],
  ['Hungarian Opening', 'g3 d5 Bg2 e5 d3 Nf6 Nf3 Nc6 O-O Be7 Nbd2 O-O'],
];

/* Opening book index, built lazily on first use from OPENINGS_DATA (Lichess dataset) + EXTRA_BOOK_LINES.
   - names: position key -> {eco, name} for exact named positions (works through transpositions)
   - inBook: every position along any book line
   - next: position key -> UCI moves that continue a book line */
let BOOK_INDEX = null;
function bookIndex() {
  if (BOOK_INDEX) return BOOK_INDEX;
  const names = new Map(), inBook = new Map(), next = new Map();
  const addNext = (k, u) => { const a = next.get(k); if (!a) next.set(k, [u]); else if (!a.includes(u)) a.push(u); };
  const walk = (ucis, eco, name, stack) => {
    // stack[i] = {pos, key} after i moves; reuse shared prefix
    for (let i = stack.length - 1; i < ucis.length; i++) {
      const prev = stack[i], p = clonePos(prev.pos);
      addNext(prev.key, ucis[i]);
      applyUciFast(p, ucis[i]);
      const key = posKey(p);
      stack.push({ pos: p, key });
      if (!inBook.has(key)) inBook.set(key, null);
    }
    if (name) { const k = stack[ucis.length].key; if (!names.has(k)) names.set(k, { eco, name }); }
  };
  const root = () => { const pos = parseFen(START_FEN); return [{ pos, key: posKey(pos) }]; };
  let stack = root(), ucis = [];
  for (const rec of OPENINGS_DATA.split('\n')) {
    const [eco, name, shared, moves] = rec.split('|');
    ucis = ucis.slice(0, +shared).concat(moves ? moves.split(' ') : []);
    stack.length = Math.min(stack.length, +shared + 1);
    walk(ucis, eco, name, stack);
  }
  for (const [, line] of EXTRA_BOOK_LINES) {
    const pos = parseFen(START_FEN), u = [];
    for (const san of line.split(' ')) { const m = parseSan(pos, san); if (!m) break; u.push(sqName(m.from) + sqName(m.to) + (m.promo || '')); makeMove(pos, m); }
    walk(u, '', null, root());
  }
  // Name every book position by its nearest named ancestor along the lines (first line that reaches it wins).
  const label = (ucis) => {
    const pos = parseFen(START_FEN); let cur = null;
    for (const u of ucis) { applyUciFast(pos, u); const k = posKey(pos); if (names.has(k)) cur = names.get(k); else if (inBook.get(k) === null && cur) inBook.set(k, cur); }
  };
  ucis = [];
  for (const rec of OPENINGS_DATA.split('\n')) { const [, , shared, moves] = rec.split('|'); ucis = ucis.slice(0, +shared).concat(moves ? moves.split(' ') : []); label(ucis); }
  for (const [, line] of EXTRA_BOOK_LINES) {
    const pos = parseFen(START_FEN), u = [];
    for (const san of line.split(' ')) { const m = parseSan(pos, san); if (!m) break; u.push(sqName(m.from) + sqName(m.to) + (m.promo || '')); makeMove(pos, m); }
    label(u);
  }
  for (const [k, v] of names) inBook.set(k, v);
  BOOK_INDEX = { names, inBook, next };
  return BOOK_INDEX;
}
const isBookPos = fen => bookIndex().inBook.has(posKey(fen));
/* Opening for a position: exact named entry, else nearest named ancestor; null when out of book. */
function bookOpening(fen) { const v = bookIndex().inBook.get(posKey(fen)); return v || null; }
const bookName = fen => { if (!isBookPos(fen)) return null; const o = bookOpening(fen); return o ? o.name : ''; };
/* SAN of book continuations from a position (computed on demand). */
function bookNextSan(fen) {
  const ucis = bookIndex().next.get(posKey(fen)) || [];
  const pos = parseFen(fen);
  return ucis.map(u => { const m = parseUci(pos, u); return m ? moveToSan(pos, m).replace(/[+#]/g, '') : null; }).filter(Boolean);
}
/* Name of the deepest named opening reached in a game (positions keep the name even after leaving book). */
function gameOpening(fens) {
  let best = null;
  for (const f of fens) { const o = bookIndex().names.get(posKey(f)); if (o) best = o; }
  return best;
}
/* ---------- the opening catalogue (Openings page) ----------
   Every named line of the dataset, grouped into families by the part of the name before ':' ("Sicilian Defense:
   Najdorf Variation" → family "Sicilian Defense", variation "Najdorf Variation"). Built once, on first use. */
let CATALOGUE = null;
const FIRST_MOVE_GROUPS = { e2e4: '1.e4', d2d4: '1.d4', c2c4: '1.c4', g1f3: '1.Nf3' };
function openingCatalogue() {
  if (CATALOGUE) return CATALOGUE;
  const lines = [], fam = new Map(); let ucis = [];
  for (const rec of OPENINGS_DATA.split('\n')) {
    const [eco, name, shared, moves] = rec.split('|');
    ucis = ucis.slice(0, +shared).concat(moves ? moves.split(' ') : []);
    if (!name) continue;
    const i = name.indexOf(':'), family = (i < 0 ? name : name.slice(0, i)).trim();
    const l = { id: lines.length, eco, name, family, variation: i < 0 ? '' : name.slice(i + 1).trim(), ucis: ucis.slice() };
    lines.push(l);
    if (!fam.has(family)) fam.set(family, { name: family, lines: [], ecos: new Set() });
    const f = fam.get(family); f.lines.push(l); f.ecos.add(eco);
  }
  const families = [...fam.values()].map(f => {
    f.lines.sort((a, b) => a.ucis.length - b.ucis.length || a.name.localeCompare(b.name));
    const root = f.lines[0];
    return { name: f.name, lines: f.lines, root, eco: [...f.ecos].sort()[0], ecos: [...f.ecos].sort(), group: FIRST_MOVE_GROUPS[root.ucis[0]] || 'other' };
  }).sort((a, b) => a.name.localeCompare(b.name));
  return (CATALOGUE = { lines, families, byName: new Map(families.map(f => [f.name, f])) });
}
// the SAN moves of a line from the start position
function lineSans(ucis) {
  const pos = parseFen(START_FEN), out = [];
  for (const u of ucis) { const m = parseUci(pos, u); if (!m) break; out.push(moveToSan(pos, m)); makeMove(pos, m); }
  return out;
}
const lineMovetext = sans => sans.map((s, i) => (i % 2 ? '' : `${i / 2 + 1}. `) + s).join(' ');
const foldText = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
/* Search the catalogue. q is an ECO code ("B90"), moves ("e4 c5 Nf3", move numbers allowed: every line that starts
   with them), or words of a name, accents ignored ("reti", "najdorf"). Returns matching lines, shortest first. */
function searchOpenings(q, cat = openingCatalogue()) {
  const t = String(q || '').trim(); if (!t) return [];
  if (/^[A-E]\d{2}$/i.test(t)) return cat.lines.filter(l => l.eco === t.toUpperCase()).sort((a, b) => a.ucis.length - b.ucis.length);
  const toks = t.replace(/\d+\.(\.\.)?/g, ' ').split(/\s+/).filter(Boolean), pos = parseFen(START_FEN), pre = [];
  for (const s of toks) { const m = parseSan(pos, s) || parseSan(pos, s.replace(/^[kqrbn](?=[a-h1-8x])/, c => c.toUpperCase())); if (!m) { pre.length = 0; break; } pre.push(uciOf(m)); makeMove(pos, m); }
  if (pre.length) return cat.lines.filter(l => pre.every((u, i) => l.ucis[i] === u)).sort((a, b) => a.ucis.length - b.ucis.length || a.name.localeCompare(b.name));
  const words = foldText(t).split(/\s+/);
  return cat.lines.filter(l => { const n = foldText(l.name); return words.every(w => n.includes(w)); }).sort((a, b) => a.ucis.length - b.ucis.length || a.name.localeCompare(b.name));
}
/* Your record with an opening, from saved games: games whose stored opening is the line itself or below it
   (`prefix` = a family or a line name). mine: Set of your names in lower case. */
function openingRecord(games, prefix, mine) {
  const r = { games: 0, win: 0, draw: 0, loss: 0, white: 0, black: 0 };
  for (const g of games) {
    const op = g.opening || ''; if (!(op === prefix || op.startsWith(prefix + ':') || op.startsWith(prefix + ','))) continue;
    const side = mine.has(String(g.white || '').toLowerCase()) ? 'w' : mine.has(String(g.black || '').toLowerCase()) ? 'b' : null;
    if (!side) continue;
    r.games++; r[side === 'w' ? 'white' : 'black']++;
    const res = g.result; if (res === '1/2-1/2') r.draw++; else if ((res === '1-0') === (side === 'w') && res !== '*') r.win++; else if (res === '1-0' || res === '0-1') r.loss++;
  }
  return r;
}
