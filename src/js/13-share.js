/* Shareable review links: #review=<base64url(deflate-raw(JSON))>.
   The payload carries only public game data — the moves, the standard player/event tags (no comments, clocks or
   custom tags) — plus the selected ply, an optional variation from that ply and the sender's analysis settings, so the
   recipient's copy re-analyses the same way. Nothing is uploaded: the whole review lives in the link itself. */

const SHARE_TAGS = ['Event', 'Site', 'Date', 'Round', 'White', 'Black', 'Result', 'WhiteElo', 'BlackElo', 'TimeControl', 'ECO', 'Termination', 'Link', 'FEN', 'SetUp'];
const SHARE_MAX = 60000;

const b64url = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64url = s => { const b = atob(s.replace(/-/g, '+').replace(/_/g, '/')); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
async function pipeBytes(bytes, stream) { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer()); }

// a clean PGN of the main line with whitelisted tags only
function publicPgn(game) {
  const h = game.headers || {}, tags = SHARE_TAGS.filter(k => h[k] != null && h[k] !== '').map(k => `[${k} "${String(h[k]).replace(/["\\]/g, '')}"]`);
  const toks = [];
  game.plies.forEach((p, i) => { if (p.color === 'w' || i === 0) toks.push(p.color === 'w' ? `${Math.ceil(p.ply / 2)}.` : `${Math.ceil(p.ply / 2)}...`); toks.push(p.san); });
  return tags.join('\n') + '\n\n' + toks.join(' ') + ' ' + (game.result || '*');
}
/* state = { game, ply, variation: [uci] | null, cfg: { depth, ratingAware } , note } */
async function encodeShare(state) {
  const payload = { v: 1, pgn: publicPgn(state.game), ply: state.ply | 0, var: state.variation && state.variation.length ? state.variation.slice(0, 40) : undefined,
    cfg: state.cfg ? { depth: state.cfg.depth, ratingAware: !!state.cfg.ratingAware } : undefined };
  const bytes = await pipeBytes(new TextEncoder().encode(JSON.stringify(payload)), new CompressionStream('deflate-raw'));
  return b64url(bytes);
}
// returns { game, pgn, ply, variation, cfg } or throws an Error with a user-facing message
async function decodeShare(token) {
  const bad = () => new Error('This review link is invalid or damaged.');
  if (!token || token.length > SHARE_MAX || !/^[A-Za-z0-9_-]+$/.test(token)) throw bad();
  let data;
  try {
    const raw = await pipeBytes(unb64url(token), new DecompressionStream('deflate-raw'));
    if (raw.length > SHARE_MAX * 8) throw bad();
    data = JSON.parse(new TextDecoder().decode(raw));
  } catch (e) { throw bad(); }
  if (!data || data.v !== 1 || typeof data.pgn !== 'string') throw bad();
  const game = parsePgn(data.pgn);
  if (!game.plies.length) throw new Error('The game in this link could not be read' + (game.error ? ` (${game.error}).` : '.'));
  const ply = Math.max(0, Math.min(game.plies.length, Number.isInteger(data.ply) ? data.ply : 0));
  // the variation must be legal from the shared position; illegal tails are dropped
  let variation = null;
  if (Array.isArray(data.var)) {
    const p = parseFen(ply ? game.plies[ply - 1].fenAfter : game.startFen); variation = [];
    for (const u of data.var.slice(0, 40)) { const m = typeof u === 'string' ? parseUci(p, u) : null; if (!m) break; makeMove(p, m); variation.push(u); }
    if (!variation.length) variation = null;
  }
  const cfg = data.cfg && Number.isInteger(data.cfg.depth) && data.cfg.depth >= 6 && data.cfg.depth <= 30 ? { depth: data.cfg.depth, ratingAware: !!data.cfg.ratingAware } : null;
  return { game, pgn: data.pgn, ply, variation, cfg };
}
