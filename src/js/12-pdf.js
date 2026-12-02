/* Minimal PDF 1.4 writer (no dependencies): A4 pages, the standard Helvetica fonts (WinAnsi encoding), filled
   rectangles, lines, polygons and JPEG images. Coordinates are in points with the origin at the TOP-left. */

const HELV_W = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
const HELVB_W = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584];
const WINANSI = { '€': 0x80, '‚': 0x82, '„': 0x84, '…': 0x85, '†': 0x86, '‡': 0x87, '‰': 0x89, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, '™': 0x99 };
const PDF_SUBST = { '−': '-', '→': '->', '←': '<-', '≥': '>=', '≤': '<=', '×': 'x', '♔': 'K', '♕': 'Q', '♖': 'R', '♗': 'B', '♘': 'N', '♙': 'P', '✓': 'v', '★': '*' };

// unicode string -> array of WinAnsi codes (unsupported characters are replaced or dropped)
function pdfCodes(s) {
  const out = [];
  for (const ch of String(s)) {
    if (PDF_SUBST[ch] && PDF_SUBST[ch] !== ch) { for (const c of PDF_SUBST[ch]) out.push(c.charCodeAt(0)); continue; }
    const c = ch.codePointAt(0);
    if (c >= 32 && c < 127) out.push(c);
    else if (WINANSI[ch]) out.push(WINANSI[ch]);
    else if (c >= 0xa0 && c <= 0xff) out.push(c);
    else if (c === 10 || c === 9) out.push(32);
  }
  return out;
}
function pdfTextWidth(s, size, bold) {
  const W = bold ? HELVB_W : HELV_W;
  return pdfCodes(s).reduce((a, c) => a + (c >= 32 && c < 127 ? W[c - 32] : 556), 0) * size / 1000;
}
function pdfWrap(s, size, bold, maxW) {
  const lines = [];
  for (const para of String(s).split('\n')) {
    let cur = '';
    for (const w of para.split(/\s+/).filter(Boolean)) {
      const t = cur ? cur + ' ' + w : w;
      if (pdfTextWidth(t, size, bold) <= maxW || !cur) cur = t; else { lines.push(cur); cur = w; }
    }
    lines.push(cur);
  }
  return lines;
}
const pdfStr = s => '(' + pdfCodes(s).map(c => (c === 40 || c === 41 || c === 92 ? '\\' + String.fromCharCode(c) : c < 127 ? String.fromCharCode(c) : '\\' + c.toString(8).padStart(3, '0'))).join('') + ')';
const pdfNum = n => (Math.round(n * 100) / 100).toString();
const pdfRgb = hex => { const h = hex.replace('#', ''); return [0, 2, 4].map(i => pdfNum(parseInt(h.slice(i, i + 2), 16) / 255)).join(' '); };

class PdfDoc {
  constructor({ title = 'Document', author = '' } = {}) {
    this.W = 595.28; this.H = 841.89; this.pages = []; this.images = []; this.title = title; this.author = author;
    this.addPage();
  }
  addPage() { this.cur = []; this.pages.push(this.cur); return this; }
  _y(y) { return this.H - y; }
  text(x, y, s, o = {}) {
    const size = o.size || 10, f = o.bold ? 'F2' : 'F1';
    let tx = x;
    if (o.align === 'right') tx = x - pdfTextWidth(s, size, o.bold);
    else if (o.align === 'center') tx = x - pdfTextWidth(s, size, o.bold) / 2;
    this.cur.push(`BT /${f} ${pdfNum(size)} Tf ${pdfRgb(o.color || '#222222')} rg ${pdfNum(tx)} ${pdfNum(this._y(y))} Td ${pdfStr(s)} Tj ET`);
    return this;
  }
  rect(x, y, w, h, o = {}) {
    const ops = [];
    if (o.fill) ops.push(`${pdfRgb(o.fill)} rg`);
    if (o.stroke) ops.push(`${pdfRgb(o.stroke)} RG ${pdfNum(o.width || 0.5)} w`);
    ops.push(`${pdfNum(x)} ${pdfNum(this._y(y + h))} ${pdfNum(w)} ${pdfNum(h)} re ${o.fill && o.stroke ? 'B' : o.fill ? 'f' : 'S'}`);
    this.cur.push(ops.join(' '));
    return this;
  }
  line(x1, y1, x2, y2, o = {}) {
    this.cur.push(`${pdfRgb(o.color || '#888888')} RG ${pdfNum(o.width || 0.5)} w ${o.dash ? `[${o.dash.join(' ')}] 0 d ` : ''}${pdfNum(x1)} ${pdfNum(this._y(y1))} m ${pdfNum(x2)} ${pdfNum(this._y(y2))} l S${o.dash ? ' [] 0 d' : ''}`);
    return this;
  }
  poly(pts, o = {}) {
    if (pts.length < 2) return this;
    const path = pts.map(([x, y], i) => `${pdfNum(x)} ${pdfNum(this._y(y))} ${i ? 'l' : 'm'}`).join(' ');
    if (o.fill) this.cur.push(`${pdfRgb(o.fill)} rg ${path} h f`);
    else this.cur.push(`${pdfRgb(o.color || '#333333')} RG ${pdfNum(o.width || 1)} w ${path} S`);
    return this;
  }
  // jpeg: Uint8Array with the JPEG file, pw/ph its pixel size
  image(jpeg, pw, ph, x, y, w, h) {
    let idx = this.images.findIndex(im => im.data === jpeg);
    if (idx < 0) { this.images.push({ data: jpeg, w: pw, h: ph }); idx = this.images.length - 1; }
    this.cur.push(`q ${pdfNum(w)} 0 0 ${pdfNum(h)} ${pdfNum(x)} ${pdfNum(this._y(y + h))} cm /Im${idx} Do Q`);
    return this;
  }
  textWidth(s, size, bold) { return pdfTextWidth(s, size, bold); }
  wrap(s, size, bold, maxW) { return pdfWrap(s, size, bold, maxW); }
  output() {
    const enc = s => { const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i) & 255; return u; };
    const chunks = [], offsets = []; let len = 0;
    const push = u => { chunks.push(u); len += u.length; };
    const objs = [];      // each: string | {head, stream: Uint8Array}
    const add = o => { objs.push(o); return objs.length; };
    const catalog = add(null), pagesId = add(null);
    const f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    const f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    const imgIds = this.images.map(im => add({ head: `<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.data.length} >>`, stream: im.data }));
    const xo = imgIds.length ? `/XObject << ${imgIds.map((id, i) => `/Im${i} ${id} 0 R`).join(' ')} >>` : '';
    const pageIds = this.pages.map(ops => {
      const content = enc(ops.join('\n'));
      const cid = add({ head: `<< /Length ${content.length} >>`, stream: content });
      return add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${pdfNum(this.W)} ${pdfNum(this.H)}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> ${xo} >> /Contents ${cid} 0 R >>`);
    });
    objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
    objs[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map(i => i + ' 0 R').join(' ')}] /Count ${pageIds.length} >>`;
    const info = add(`<< /Title ${pdfStr(this.title)} /Author ${pdfStr(this.author)} /Producer (Chess Analyzer) >>`);
    push(enc('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n'));
    objs.forEach((o, i) => {
      offsets[i] = len;
      if (typeof o === 'string') push(enc(`${i + 1} 0 obj\n${o}\nendobj\n`));
      else { push(enc(`${i + 1} 0 obj\n${o.head}\nstream\n`)); push(o.stream); push(enc('\nendstream\nendobj\n')); }
    });
    const xref = len;
    push(enc(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offsets.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')));
    push(enc(`trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`));
    const out = new Uint8Array(len); let p = 0;
    for (const c of chunks) { out.set(c, p); p += c.length; }
    return out;
  }
}

/* ---------- the game-review report ---------- */
const PDF_SYM = { brilliant: '!!', great: '!', best: '*', excellent: '+', good: 'ok', book: 'bk', forced: '>', inaccuracy: '?!', mistake: '?', miss: 'x', blunder: '??' };
/* game, res: a finished review. o.boardImage(fen, uci, cls) -> { jpeg, w, h } | null renders diagrams (browser only). */
function reviewPdf(game, res, o = {}) {
  const h = game.headers, M = 40, pdf = new PdfDoc({ title: `${h.White || 'White'} vs ${h.Black || 'Black'} - Game Review`, author: 'Chess Analyzer' });
  const W = pdf.W - 2 * M;
  let y = 0;
  const need = hgt => { if (y + hgt > pdf.H - 40) { pdf.addPage(); y = 40; } };
  const para = (t, size = 9.5, bold = false, color = '#333333', x = M, w = W, lead = 1.35) => {
    for (const ln of pdf.wrap(t, size, bold, w)) { need(size * lead); pdf.text(x, y + size, ln, { size, bold, color }); y += size * lead; }
  };
  const badge = (x, yy, cls) => { pdf.rect(x, yy, 18, 11, { fill: CLS[cls].color }); pdf.text(x + 9, yy + 8.3, PDF_SYM[cls], { size: 7, bold: true, color: '#ffffff', align: 'center' }); };
  const section = t => { need(34); y += 10; pdf.text(M, y + 12, t, { size: 13, bold: true, color: '#262421' }); y += 18; pdf.line(M, y, M + W, y, { color: '#81b64c', width: 1.2 }); y += 8; };
  const name = c => (h[c === 'w' ? 'White' : 'Black'] || (c === 'w' ? 'White' : 'Black'));
  const elo = c => { const e = parseElo(h[(c === 'w' ? 'White' : 'Black') + 'Elo']); return e ? ` (${e})` : ''; };
  const moveNo = i => `${Math.ceil(game.plies[i].ply / 2)}${game.plies[i].color === 'w' ? '.' : '...'}`;

  // header band
  pdf.rect(0, 0, pdf.W, 92, { fill: '#262421' });
  pdf.text(M, 34, 'Game Review', { size: 22, bold: true, color: '#ffffff' });
  pdf.text(M, 56, `${name('w')}${elo('w')}  vs  ${name('b')}${elo('b')}`, { size: 13, bold: true, color: '#e8e6e3' });
  pdf.text(M, 76, [h.Event, h.Site && !/^https?:/.test(h.Site) ? h.Site : '', h.Date, h.TimeControl ? 'TC ' + h.TimeControl : ''].filter(x => x && x !== '?' && !/\?\?\?\?/.test(x)).join('  ·  '), { size: 9, color: '#bdbab6' });
  pdf.text(pdf.W - M, 40, game.result || '*', { size: 22, bold: true, color: '#81b64c', align: 'right' });
  y = 108;

  // summary
  const rows = [
    ['Opening', res.opening ? `${res.opening.eco} ${res.opening.name}` : 'Unknown'],
    ['Result', `${game.result || '*'}${res.endText ? ' - ' + res.endText : ''}`],
    ['Analysis', `${res.engine}, depth ${res.depth}${res.deepDepth ? `, ${res.verified} critical positions re-checked at depth ${res.deepDepth}` : ''}${res.ratingAware ? ', rating-aware classification' : ''}`],
  ];
  for (const [k, v] of rows) { const top = y; pdf.text(M, y + 10, k, { size: 9.5, bold: true, color: '#666666' }); para(v, 9.5, false, '#222222', M + 70, W - 70); y = Math.max(y, top + 14); }
  y += 6;
  // accuracy boxes
  const bw = (W - 12) / 2;
  for (const [k, c] of [[0, 'w'], [1, 'b']]) {
    const x = M + k * (bw + 12), e = res.reliable ? res.elo[c] : null, a = res.accuracy[c];
    pdf.rect(x, y, bw, 58, { fill: c === 'w' ? '#f3f2f0' : '#3a3835' });
    const fg = c === 'w' ? '#222222' : '#f0f0f0';
    pdf.text(x + 12, y + 18, name(c) + elo(c), { size: 10.5, bold: true, color: fg });
    pdf.text(x + 12, y + 46, a == null ? '-' : a.toFixed(1) + '%', { size: 22, bold: true, color: fg });
    pdf.text(x + bw - 12, y + 32, 'Accuracy', { size: 8.5, color: '#888888', align: 'right' });
    if (e) pdf.text(x + bw - 12, y + 46, `Est. performance ${e.elo} (+/-${e.margin})`, { size: 8.5, color: fg, align: 'right' });
  }
  y += 70;

  // evaluation graph
  section('Evaluation');
  const gx = M, gw = W, gh = 90, n = Math.max(1, res.winsWhite.length - 1), gy = y;
  pdf.rect(gx, gy, gw, gh, { fill: '#403d39' });
  pdf.poly([[gx, gy + gh], ...res.winsWhite.map((v, i) => [gx + (i / n) * gw, gy + gh - (v / 100) * gh]), [gx + gw, gy + gh]], { fill: '#f0f0f0' });
  pdf.line(gx, gy + gh / 2, gx + gw, gy + gh / 2, { color: '#8a8a8a', width: 0.5, dash: [3, 3] });
  for (const k of res.keyMoments || []) {
    const r = res.moves[k - 1], v = res.winsWhite[k];
    pdf.rect(gx + (k / n) * gw - 2.5, gy + gh - (v / 100) * gh - 2.5, 5, 5, { fill: CLS[r.cls].color });
  }
  y += gh + 12;

  // classification counts
  section('Move quality');
  const order = ['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'forced', 'inaccuracy', 'mistake', 'miss', 'blunder'];
  const colW = W / 2;
  pdf.text(M + 150, y + 9, name('w'), { size: 8.5, bold: true, color: '#666666', align: 'right' });
  pdf.text(M + 200, y + 9, name('b'), { size: 8.5, bold: true, color: '#666666', align: 'left' });
  y += 14;
  const startY = y;
  order.forEach(k => {
    badge(M, y, k); pdf.text(M + 24, y + 9, CLS[k].label, { size: 9.5, color: '#222222' });
    pdf.text(M + 150, y + 9, String(res.counts.w[k] || 0), { size: 9.5, bold: true, align: 'right' });
    pdf.text(M + 200, y + 9, String(res.counts.b[k] || 0), { size: 9.5, bold: true });
    y += 15;
  });
  // accuracy by phase beside the counts
  let py = startY;
  pdf.text(M + colW, py + 9, 'Accuracy by phase', { size: 9.5, bold: true, color: '#666666' }); py += 16;
  for (const ph of ['opening', 'middlegame', 'endgame']) {
    const f = c => (res.phaseAcc[c][ph] == null ? '-' : res.phaseAcc[c][ph].toFixed(0) + '%');
    pdf.text(M + colW, py + 9, ph[0].toUpperCase() + ph.slice(1), { size: 9.5 });
    pdf.text(M + colW + 150, py + 9, f('w'), { size: 9.5, bold: true, align: 'right' });
    pdf.text(M + colW + 200, py + 9, f('b'), { size: 9.5, bold: true, align: 'right' });
    py += 15;
  }
  y = Math.max(y, py) + 4;

  // key moments with diagrams
  const km = (res.keyMoments || []).map(k => k - 1);
  if (km.length) {
    section('Key moments');
    for (const i of km) {
      const r = res.moves[i], pl = game.plies[i], img = o.boardImage ? o.boardImage(pl.fenBefore, pl.uci, r.cls) : null;
      const ex = (r.explain && r.explain.paras) || [];
      const textX = img ? M + 150 : M, textW = W - (textX - M);
      const est = 34 + ex.slice(0, 3).reduce((a, t) => a + pdf.wrap(t, 9, false, textW).length * 12.2, 0);
      need(Math.max(img ? 140 : 0, est));
      const top = y;
      if (img) pdf.image(img.jpeg, img.w, img.h, M, y, 136, 136);
      badge(textX, y + 2, r.cls);
      pdf.text(textX + 24, y + 11, `${moveNo(i)} ${pl.san}  -  ${CLS[r.cls].label}${BAD.includes(r.cls) ? ` (-${Math.round(r.loss * 100)}% winning chances)` : ''}`, { size: 11, bold: true, color: '#222222' });
      y += 18;
      para(`${name(pl.color)} · evaluation ${fmtEval(r.evBefore)} -> ${fmtEval(r.evAfter)}${r.bestSan && r.bestSan !== pl.san ? ` · engine preferred ${r.bestSan}` : ''}`, 8.5, false, '#777777', textX, textW);
      y += 2;
      for (const t of ex.slice(0, 3)) { para(t, 9, false, '#333333', textX, textW, 1.35); y += 3; }
      y = Math.max(y, img ? top + 142 : y) + 8;
    }
  }

  // complete move list with classifications, evaluations and explanations
  section('All moves');
  for (let i = 0; i < res.moves.length; i++) {
    const r = res.moves[i], pl = game.plies[i];
    const ex = r.cls === 'book' ? (r.opening ? `Book move (${r.opening}).` : 'Book move.') : ((r.explain && r.explain.paras) || []).join(' ');
    const lines = pdf.wrap(ex, 8, false, W - 150);
    need(Math.max(14, lines.length * 10.5 + 4));
    badge(M, y, r.cls);
    pdf.text(M + 24, y + 9, `${moveNo(i)} ${pl.san}`, { size: 9.5, bold: true, color: '#222222' });
    pdf.text(M + 128, y + 9, fmtEval(r.evAfter), { size: 8, color: '#777777', align: 'right' });
    let ly = y;
    for (const ln of lines) { pdf.text(M + 150, ly + 8.5, ln, { size: 8, color: '#444444' }); ly += 10.5; }
    y = Math.max(y + 14, ly + 4);
  }
  // footer on every page
  pdf.pages.forEach((pg, k) => { pdf.cur = pg; pdf.text(pdf.W / 2, pdf.H - 20, `Chess Analyzer · ${res.engine} · page ${k + 1} of ${pdf.pages.length}`, { size: 7.5, color: '#999999', align: 'center' }); });
  return pdf.output();
}