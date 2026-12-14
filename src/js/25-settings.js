/* Settings page. Every control writes straight to SET, is saved to localStorage and applied immediately. */
const SETTINGS_SCHEMA = [
  { id: 'analysis', title: 'Analysis', desc: 'Engine, depth and how reviews are produced.', kw: 'engine stockfish depth accuracy speed time limit', preset: true, items: [
    { k: 'engine', type: 'engine', label: 'Engine' },
    { k: 'depth', type: 'range', min: 8, max: 24, step: 1, label: 'Analysis depth', hint: v => `Depth ${v}. Higher is more accurate but slower (16 is a good balance; 20+ for careful reviews).` },
    { k: 'accuracyModel', type: 'select', label: 'Accuracy model', opts: () => Object.entries(ACCURACY_MODELS).map(([k, m]) => [k, m.name]), hint: () => 'How accuracy percentages are computed. “CAPS2 fit” is calibrated against Chess.com’s accuracy (see the Accuracy lab). Changing it re-scores reviews instantly; no re-analysis is needed.' },
    { k: 'budgetSec', type: 'select', label: 'Time limit per game', opts: [[0, 'No limit'], [30, '30 seconds'], [60, '1 minute'], [120, '2 minutes'], [300, '5 minutes']], hint: () => 'When the limit is reached, remaining positions are searched less deeply instead of being skipped.' },
    { k: 'ratingAware', type: 'bool', label: 'Rating-aware move labels', hint: () => 'Judge moves relative to the players’ ratings (from the PGN Elo tags), like Chess.com does.' },
    { k: 'deep', type: 'bool', label: 'Verify critical moves with a deeper search', hint: () => 'Re-checks blunders, brilliant candidates and key moments at extra depth. Slower but fewer false labels.' },
    { k: 'selective', type: 'bool', label: 'Fast first pass', hint: () => 'Shows a quick review first and refines it in the background.' },
    { k: 'autoAnalyse', type: 'bool', label: 'Analyse games automatically after importing' },
    { k: 'reuseReviews', type: 'bool', label: 'Reuse saved reviews', hint: () => 'Opening a game you already analysed with the same settings loads the saved review instantly.' },
  ] },
  { id: 'appearance', title: 'Appearance', desc: 'Colours and what is drawn on the board.', kw: 'theme dark light colour board arrows coordinates', items: [
    { k: 'theme', type: 'select', label: 'Theme', opts: [['dark', 'Dark'], ['light', 'Light'], ['system', 'Match my system']] },
    { k: 'accent', type: 'select', label: 'Accent colour', opts: [['brass', 'Brass'], ['green', 'Green'], ['blue', 'Blue'], ['violet', 'Violet'], ['red', 'Red']] },
    { k: 'board', type: 'board', label: 'Board colours' },
    { k: 'highlights', type: 'bool', label: 'Highlight the last move' },
    { k: 'hlIntensity', type: 'range', min: 20, max: 100, step: 5, label: 'Highlight strength', hint: v => v + '%', dep: 'highlights' },
    { k: 'badges', type: 'bool', label: 'Show move-quality badges on the board' },
    { k: 'arrowBest', type: 'bool', label: 'Arrow for the best move' },
    { k: 'arrowReply', type: 'bool', label: 'Arrow for the opponent’s best reply' },
    { k: 'arrowAlt', type: 'bool', label: 'Arrows for alternative engine lines (on hover)' },
    { k: 'arrowThreat', type: 'bool', label: 'Arrows for threats' },
    { k: 'moveTimes', type: 'bool', label: 'Show time spent per move in the move list', hint: () => 'Read from the clock tags in the PGN (Chess.com and Lichess games have them).' },
    { k: 'evalBar', type: 'bool', label: 'Show the evaluation bar' },
    { k: 'evalBarNumbers', type: 'bool', label: 'Show numbers on the evaluation bar', dep: 'evalBar' },
  ] },
  { id: 'display', title: 'Display & layout', desc: 'Everything is sized from the window; these let you tune it.', kw: 'size scale zoom text font density compact board start page motion', items: [
    { k: 'uiScale', type: 'select', label: 'Interface size', opts: [['auto', 'Auto (fit to this window)'], ['80', '80%'], ['90', '90%'], ['100', '100%'], ['110', '110%'], ['125', '125%'], ['150', '150%']], hint: () => 'Auto enlarges the interface on big or high-resolution screens. Your window size always decides the layout.' },
    { k: 'boardMax', type: 'select', label: 'Largest board', opts: [[0, 'As large as fits'], [480, '480 px'], [560, '560 px'], [640, '640 px'], [720, '720 px'], [800, '800 px'], [960, '960 px']], hint: () => 'Caps the board size; the side panel and graphs use the freed space.' },
    { k: 'textSize', type: 'select', label: 'Text size', opts: [['small', 'Small'], ['normal', 'Normal'], ['large', 'Large']] },
    { k: 'density', type: 'select', label: 'Density', opts: [['comfortable', 'Comfortable'], ['compact', 'Compact']], hint: () => 'Compact tightens rows and padding to show more at once.' },
    { k: 'reduceMotion', type: 'bool', label: 'Reduce motion', hint: () => 'Turns off all transitions and animations (also followed automatically if your system asks for it).' },
    { k: 'motionOverride', type: 'bool', label: 'Animate even if the device asks for less motion', hint: () => (systemReducedMotion() ? 'Your device asks for reduced motion (on iPhone: Settings → Accessibility → Motion → Reduce Motion), so pieces and menus do not move. Turn this on to have animations in this app anyway.' : 'Only matters when your device’s Reduce Motion setting is on; it is off now.') },
    { k: 'startView', type: 'select', label: 'Open on', opts: [['review', 'Review'], ['collection', 'Library'], ['chesscom', 'Chess.com'], ['puzzles', 'Puzzles'], ['play', 'Play']], hint: () => 'The page shown when the app starts. “Review” opens the import window when no game is loaded.' },
  ] },
  { id: 'movelist', title: 'Move list & review panel', desc: 'What each move line says and where explanations appear.', kw: 'moves list compact expand collapse explanation details panel focus coach visible', items: [
    { k: 'movesStyle', type: 'select', label: 'Move list style', opts: [['list', 'Compact list: one move per line (Nf5 · Blunder · −0.52)'], ['grid', 'Classic: two moves per line']] },
    { k: 'inlineDetails', type: 'bool', label: 'Also unfold the explanation under a move when I click it', hint: () => 'Off: explanations are in the Explanation tab (E switches, double-click a move to open it). On: clicking a move also unfolds it in the list; click again or Esc to fold it.' },
    { k: 'listValue', type: 'select', label: 'Number next to each move', opts: [['change', 'Evaluation change for the mover (−0.52)'], ['eval', 'Evaluation after the move (+1.30)'], ['loss', 'Winning chances lost (−12%)'], ['none', 'Nothing']] },
    { k: 'listLabels', type: 'bool', label: 'Show the classification word (Best, Blunder…)' },
    { k: 'insights', type: 'bool', label: 'Show insights', hint: () => 'Time use, conversion of winning positions, phases and more: under the move list and in the Report.' },
  ] },
  { id: 'sound', title: 'Sound & animation', desc: 'Move sounds and board animation.', kw: 'volume sound animation speed', items: [
    { k: 'sound', type: 'bool', label: 'Sound effects' },
    { k: 'soundTheme', type: 'select', label: 'Sound set', dep: 'sound', opts: [['wood', 'Wood (built in)'], ['chesscom', 'Chess.com']],
      hint: () => (SET.soundTheme === 'chesscom' ? (sndEmbedded()['move-self'] ? 'Chess.com’s default sounds, built in on this computer.' : 'Chess.com’s default sounds, loaded from chess.com (needs internet).') : 'Wooden pieces on a wooden board, made for this app. Works offline.') },
    { k: 'soundMove', type: 'bool', label: 'Move sound', dep: 'sound' },
    { k: 'soundCapture', type: 'bool', label: 'Capture sound', dep: 'sound' },
    { k: 'soundCheck', type: 'bool', label: 'Check sound', dep: 'sound' },
    { k: 'volume', type: 'range', min: 0, max: 100, step: 5, label: 'Volume', hint: v => v + '%', dep: 'sound', test: true },
    { k: 'animate', type: 'bool', label: 'Animate moves' },
    { k: 'animMs', type: 'range', min: 60, max: 500, step: 20, label: 'Animation speed', hint: v => v + ' ms', dep: 'animate' },
    { k: 'animCapture', type: 'bool', label: 'Animate captured pieces', dep: 'animate' },
  ] },
  { id: 'training', title: 'Training & puzzles', desc: 'Retry mistakes and the Puzzles page.', kw: 'retry hints puzzles reply next', items: [
    { k: 'retryHints', type: 'bool', label: 'Allow hints in “Retry mistakes”' },
    { k: 'retryAttempts', type: 'select', label: 'Attempts before the answer is shown', opts: [[1, '1'], [2, '2'], [3, '3'], [5, '5'], [0, 'Unlimited']] },
    { k: 'pzHints', type: 'bool', label: 'Allow hints in puzzles', hint: () => 'Shows the Hint button (and the H key). Using a hint halves the rating you gain.' },
    { k: 'pzAutoNext', type: 'bool', label: 'Next puzzle automatically after a clean solve', hint: () => 'Moves on about a second and a half after you solve one without mistakes or hints.' },
    { k: 'pzReplyMs', type: 'range', min: 100, max: 1500, step: 50, label: 'Opponent reply delay in puzzles', hint: v => v + ' ms' },
    { k: 'pzPrefetch', type: 'bool', label: 'Prepare puzzles in the background', hint: () => 'Keeps a few puzzles ready while you solve one. Turn off to save CPU and battery.' },
  ] },
  { id: 'general', title: 'Library & accounts', desc: 'Who you are, for filtering and for the Chess.com page.', kw: 'name username chess.com collection mine', items: [
    { k: 'myNames', type: 'text', label: 'My player names', ph: 'e.g. kasper, kasper_l', hint: () => 'Comma separated. Used to show your side first, to retry only your own mistakes, and to filter your collection.' },
    { k: 'ccUser', type: 'text', label: 'My Chess.com username', ph: 'username' },
    { k: 'collectOnlyMine', type: 'bool', label: 'Collection: show only my own moves by default' },
  ] },
];


/* ---------- the page ---------- */
const SET_PRESETS = {
  fast: ['Fast', { depth: 12, deep: false, selective: true, budgetSec: 30 }, 'Quick look: depth 12, 30 s per game'],
  balanced: ['Balanced', { depth: 16, deep: true, selective: true, budgetSec: 0 }, 'Depth 16 with deeper checks on key moves'],
  thorough: ['Thorough', { depth: 22, deep: true, selective: false, budgetSec: 0 }, 'Depth 22, no shortcuts: slow but careful'],
};
const SET_SHORTCUTS = [['← →', 'Previous / next move'], ['Home / End', 'First / last move'], ['Space', 'Play or pause'], ['F', 'Flip the board'], ['T', 'Show threats'], ['A', 'Engine arrows on/off'], ['D', 'Read the position aloud (screen readers)'], ['E', 'Moves / Explanation tab'], ['Esc', 'Back to the game (leave a variation or Retry)'], ['Alt + ←', 'Go back to the previous page'], ['H / S / N', 'Puzzles: hint / show solution / next puzzle'], ['← / H / F / N', 'Play: undo / hint / flip / new game']];
const SET_EXTRA = [   // sections that are not plain settings; they are listed in the sidebar after the schema groups
  { id: 'keys', title: 'Keyboard shortcuts', desc: 'Everything can be done from the keyboard.', kw: 'keys keyboard hotkeys shortcut' },
  { id: 'data', title: 'Data & storage', desc: 'What is stored on this computer.', kw: 'storage delete clear export games collection reviews' },
  { id: 'backup', title: 'Back up settings', desc: 'Move your settings to another computer or browser.', kw: 'backup export import restore reset settings file' },
  { id: 'install', title: 'Install as an app', desc: 'Android, iPhone, Windows: get Chess Analyzer as an app.', kw: 'install app android iphone ios home screen pwa apk phone windows exe download' },
  { id: 'about', title: 'About & updates', desc: 'Version and updating.', kw: 'version update about' },
];
const SETQ = { q: '', sec: '' };   // sec: the section shown on phones (one at a time)
// open Settings at one section: scrolled to it on wider screens, the one section shown on phones
function openSettingsAt(id) {
  SETQ.q = ''; SETQ.sec = id;
  showView('settings');
  const el = $('sg_' + id);
  if (el && document.documentElement.dataset.w !== 'phone') el.scrollIntoView({ block: 'start' });
}
// a link to a settings section, for hints elsewhere in the app ("set your names in Settings → Library & accounts")
const setLink = (id = 'general', text = 'Settings → Library & accounts') => `<button type="button" class="link" data-setgo="${id}">${esc(text)}</button>`;
document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-setgo]'); if (b) { e.preventDefault(); openSettingsAt(b.dataset.setgo); } });
// file pickers: a real button opens its hidden <input type=file> (a <label> around a hidden input cannot be reached with
// the keyboard, WCAG 2.1.1; 3.18.1)
document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('button[data-file]'), input = b && $(b.dataset.file); if (input) input.click(); });
const setItems = () => SETTINGS_SCHEMA.flatMap(g => g.items);

function setControl(it) {
  const v = SET[it.k], dis = it.dep && !SET[it.dep] ? ' disabled' : '', id = 'set_' + it.k;
  const hint = it.hint ? `<div class="sm mute" data-hint="${it.k}">${esc(it.hint(v))}</div>` : '';
  if (it.type === 'bool') return `<label class="srow tog${dis ? ' dis' : ''}"><span>${esc(it.label)}${hint}</span><input type="checkbox" id="${id}" data-k="${it.k}" ${v ? 'checked' : ''}${dis}><i class="sw"></i></label>`;
  if (it.type === 'range') return `<div class="srow${dis ? ' dis' : ''}"><label for="${id}">${esc(it.label)}${hint}</label><span class="row tight"><input type="range" id="${id}" data-k="${it.k}" min="${it.min}" max="${it.max}" step="${it.step}" value="${v}"${dis}>${it.test ? `<button class="btn ghost xs" id="sndTest"${dis}>Test</button>` : ''}</span></div>`;
  if (it.type === 'select') return `<div class="srow"><label for="${id}">${esc(it.label)}${hint}</label><select id="${id}" data-k="${it.k}" data-num="${typeof DEFAULT_SETTINGS[it.k] === 'number' ? 1 : ''}">${(typeof it.opts === 'function' ? it.opts() : it.opts).map(([o, l]) => `<option value="${o}"${String(o) === String(v) ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></div>`;
  if (it.type === 'text') return `<div class="srow"><label for="${id}">${esc(it.label)}${hint}</label><input type="text" id="${id}" data-k="${it.k}" value="${esc(v)}" placeholder="${esc(it.ph || '')}" spellcheck="false"></div>`;
  if (it.type === 'board') return `<div class="srow"><span>${esc(it.label)}</span><span class="row tight">${Object.entries(BOARD_THEMES).map(([k, [light, dark, name]]) => `<button class="bsw${k === v ? ' on' : ''}" aria-pressed="${k === v}" data-board="${k}" title="${esc(name)}" aria-label="${esc(name)} board"><i style="background:${light}"></i><i style="background:${dark}"></i></button>`).join('')}</span></div>`;
  if (it.type === 'engine') { const eff = ENGINE ? ENGINE.id : (v === 'stockfish' && !SET.engineChosen && engineAvailable('native') ? 'native' : v); return `<div class="srow col"><span>${esc(it.label)}</span>${Object.values(ENGINES).filter(e => e.id !== 'native' || hasNativeBridge()).map(e => {
    const ok = engineAvailable(e.id), st = e.id === 'stockfish' ? ENGINE_STATUS.stockfish : e.id === 'native' ? ENGINE_STATUS.native : true;
    const missing = e.id === 'native' && NATIVE_INFO && !NATIVE_INFO.available;
    const state = missing ? '<span class="chip">not downloaded</span>' : !ok ? `<span class="chip bad" style="color:${chipInk('--bad')}">${e.id === 'native' && !NATIVE_INFO ? 'checking…' : 'unavailable' + (typeof st === 'string' ? ': ' + esc(st) : '')}</span>` : ENGINE && ENGINE.id === e.id ? '<span class="chip okc">running</span>' : '';
    const extra = e.id !== 'native' ? '' : missing ? (NATIVE_INFO.installable ? `<span class="engdl"><button type="button" class="btn sm" data-eng="install"${NATIVE_DL && NATIVE_DL.busy ? ' disabled' : ''}>Download (about 80 MB)</button><button type="button" class="btn ghost sm" data-eng="file" title="Use a Stockfish for Windows you downloaded yourself (the .zip from stockfishchess.org, or the .exe)"${NATIVE_DL && NATIVE_DL.busy ? ' disabled' : ''}>Choose a file…</button> <span class="sm" id="engDl">${esc(nativeDlText(NATIVE_DL))}</span></span>` : '')
      : NATIVE_INFO && NATIVE_INFO.available ? `<br><span class="sm mute">${esc(NATIVE_INFO.about || '')}</span>${NATIVE_INFO.removable ? ` <button type="button" class="link sm" data-eng="remove">Remove (frees about 100 MB)</button>` : ''}` : '';
    return `<label class="eng${ok || missing ? '' : ' dis'}"><input type="radio" name="engine" value="${e.id}" ${eff === e.id ? 'checked' : ''}${ok ? '' : ' disabled'}><span><b>${esc(e.name)}</b> ${state}<br><span class="sm mute">${esc(e.version)}</span><br><span class="sm">${esc(e.notes)}</span>${extra}</span></label>`;
  }).join('')}${ENGINE && ENGINE.id === 'native' ? `<span class="sm mute">Running on ${ENGINE.threads} CPU threads. Reviews search ${NATIVE_EXTRA_DEPTH} plies deeper than the depth below.</span>` : ''}</div>`; }
  return '';
}
const setMatches = (text, q) => q.split(/\s+/).filter(Boolean).every(w => text.includes(w));
const setText = (it, g) => [it.label, it.k, it.hint ? it.hint(SET[it.k]) : '', g.title, g.kw || ''].join(' ').toLowerCase();

function renderSettings() {
  const host = $('setBody');
  host.innerHTML = `<div class="setlay">
    <aside class="setnav" aria-label="Settings sections">
      <input type="search" id="setSearch" placeholder="Search settings…" value="${esc(SETQ.q)}" aria-label="Search settings" autocomplete="off" spellcheck="false">
      <nav id="setNavList"></nav>
      <label class="setjump">Jump to section <select id="setJump" aria-label="Jump to section"></select></label>
    </aside>
    <div class="setmain"><div id="setMsg" class="sm mute" hidden></div><div class="setcols" id="setSections"></div></div></div>`;
  $('setSearch').oninput = e => { SETQ.q = e.target.value.toLowerCase().trim(); renderSetSections(); };
  $('setSearch').onkeydown = e => { if (e.key === 'Escape' && SETQ.q) { e.stopPropagation(); e.target.value = ''; SETQ.q = ''; renderSetSections(); } };
  renderSetSections();
}

function renderSetSections() {
  const host = $('setSections'), q = SETQ.q, out = [], nav = [];
  for (const g of SETTINGS_SCHEMA) {
    const items = g.items.filter(it => !q || setMatches(setText(it, g), q));
    if (!items.length) continue;
    const resettable = g.items.some(it => SET[it.k] !== DEFAULT_SETTINGS[it.k]);
    const presets = g.preset && !q ? `<div class="srow col"><span>Quick setup</span><span class="row tight">${Object.entries(SET_PRESETS).map(([k, [n, , tip]]) => `<button class="btn ghost sm preset${Object.entries(SET_PRESETS[k][1]).every(([a, b]) => SET[a] === b) ? ' on' : ''}" data-preset="${k}" title="${esc(tip)}">${n}</button>`).join('')}</span></div>` : '';
    out.push(`<section class="card pad sgroup" id="sg_${g.id}"><h3><span>${esc(g.title)}</span><button class="btn ghost xs" data-greset="${g.id}" ${resettable ? '' : 'disabled'} title="Put this section back to its defaults">Reset</button></h3>${g.desc && !q ? `<p class="sm mute sdesc">${esc(g.desc)}</p>` : ''}${presets}${items.map(setControl).join('')}</section>`);
    nav.push([g.id, g.title]);
  }
  for (const g of SET_EXTRA) {
    if (q && !setMatches((g.title + ' ' + g.kw + ' ' + g.desc).toLowerCase(), q)) continue;
    out.push(`<section class="card pad sgroup" id="sg_${g.id}"><h3><span>${esc(g.title)}</span></h3>${g.desc && !q ? `<p class="sm mute sdesc">${esc(g.desc)}</p>` : ''}<div class="sbody" id="sb_${g.id}"></div></section>`);
    nav.push([g.id, g.title]);
  }
  host.innerHTML = out.join('');
  $('setNavList').innerHTML = nav.map(([id, t]) => `<button data-go="${id}">${esc(t)}</button>`).join('');
  const msg = $('setMsg'); msg.hidden = !q; msg.textContent = q ? (nav.length ? `Showing settings that match “${SETQ.q}”.` : `Nothing matches “${SETQ.q}”.`) : '';
  $('setNavList').querySelectorAll('[data-go]').forEach(b => b.onclick = () => { const el = $('sg_' + b.dataset.go); if (el) el.scrollIntoView({ behavior: SET.reduceMotion ? 'auto' : 'smooth', block: 'start' }); });
  // phones: the same sections as a dropdown, showing one section at a time (all matches while searching)
  if (!nav.some(([id]) => id === SETQ.sec)) SETQ.sec = nav.length ? nav[0][0] : '';
  const jump = $('setJump');
  jump.innerHTML = nav.map(([id, t]) => `<option value="${id}"${id === SETQ.sec ? ' selected' : ''}>${esc(t)}</option>`).join('');
  jump.disabled = !!q || !nav.length;
  const showSec = () => {
    host.classList.toggle('one', !q);
    host.querySelectorAll('.sgroup').forEach(sec => sec.classList.toggle('cur', sec.id === 'sg_' + SETQ.sec));
    const main = host.closest('.setmain'); if (main) main.scrollTop = 0;
  };
  jump.onchange = () => { SETQ.sec = jump.value; showSec(); };
  showSec();
  fillSetExtras(); bindSetControls();
}

function fillSetExtras() {
  const put = (id, html) => { const el = $('sb_' + id); if (el) el.innerHTML = html; };
  put('keys', `<table class="keys">${SET_SHORTCUTS.map(([k, d]) => `<tr><td>${k.split(' / ').map(x => `<kbd>${esc(x)}</kbd>`).join(' ')}</td><td>${esc(d)}</td></tr>`).join('')}</table>`);
  if ($('sb_data')) { $('sb_data').innerHTML = '<div id="setData" class="sm"><span class="spin"></span> Reading storage…</div>'; renderDataSettings(); }
  put('backup', `<p class="sm mute" style="margin-top:0">Settings only: your games, reviews and puzzles are not included (use <b>Data &amp; storage → Export</b> for those).</p>
    <div class="row"><button class="btn ghost sm" id="setBackup">Download settings</button><button type="button" class="btn ghost sm" data-file="setRestore">Restore from file…</button><input type="file" id="setRestore" accept=".json,application/json" hidden><button class="btn ghost sm danger" id="setReset">Reset everything to defaults</button><span id="setBackMsg" class="sm"></span></div>`);
  put('install', installHtml());
  put('about', `<div class="srow col" style="border:0"><span><b>Version <span id="appVer">${esc(APP_VERSION)}</span></b> <span class="sm mute">${window.desktop ? '(desktop app)' : '(browser)'}</span></span>
    <span class="sm mute">Chess Analyzer runs completely on this device. Games, reviews and your collection are stored locally (IndexedDB); nothing is uploaded. Chess.com data is fetched from its public API only when you use the Chess.com page. Updating never touches your data: it lives in this app's local storage, not in the program file.</span>
    <label class="srow tog" style="padding:0;border:0"><span class="sm">Check for updates when the app starts<div class="sm mute">When a newer version exists you are asked first; nothing is downloaded without your OK.${SET.skipVersion ? ` Skipped version: ${esc(SET.skipVersion)} <button class="link" id="updUnskip">offer it again</button>` : ''}</div></span><input type="checkbox" id="set_autoUpdate" data-k="autoUpdate" ${SET.autoUpdate ? 'checked' : ''}><i class="sw"></i></label>
    <div class="srow" style="padding:0;border:0"><label class="sm" for="set_whatsNew">Show what's new at start-up</label><select id="set_whatsNew" data-k="whatsNew">${[['update', 'After an update'], ['always', 'Every time'], ['never', 'Never']].map(([v, l]) => `<option value="${v}"${SET.whatsNew === v ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
    <label class="srow" style="padding:0;border:0"><span class="sm">Update source (GitHub repo or address)</span><input type="text" id="set_updateUrl" value="${esc(SET.updateUrl || '')}" placeholder="${DEFAULT_UPDATE_REPO} (default)" spellcheck="false"></label>
    <div class="row"><button class="btn sm" id="updCheck">Check for updates</button>${window.desktop ? '<button class="btn ghost sm" id="updFile">Update from file…</button>' : ''}<button class="btn ghost sm" id="updLog">Changelog</button><span id="updMsg" class="sm"></span></div></div>`);
}

/* ---------- install as an app ----------
   The web version is a Progressive Web App (manifest + service worker, see setupWebApp): Chrome on Android installs it
   as a real app (icon in the app list, own window, works offline); Safari adds it to the home screen. Chrome and Edge
   fire `beforeinstallprompt` when it can be installed: kept in INSTALL.evt so a button can show the browser's dialog. */
const INSTALL = { evt: null, done: false };
const WEB_URL = 'https://kaloa017.github.io/chess-analyzer/';
function installPlatform() {
  const ua = navigator.userAgent || '';
  if (/Android/i.test(ua)) return 'android';
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
  return 'desktop';
}
const isInstalledApp = () => !!((window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true);
function installHtml() {
  const pf = installPlatform(), web = location.protocol === 'https:' || location.hostname === 'localhost';
  const steps = {
    android: '<ol class="sm insteps"><li>Open <b>' + WEB_URL + '</b> in <b>Chrome</b>.</li><li>Tap the <b>⋮</b> menu (top right) → <b>Install app</b> (on some phones: <b>Add to Home screen</b> → <b>Install</b>).</li><li>Open <b>Chess Analyzer</b> from your app list or home screen.</li></ol><p class="sm mute">Samsung Internet: menu → <b>Add page to</b> → <b>Home screen</b>. Firefox: ⋮ → <b>Install</b>.</p>',
    ios: '<ol class="sm insteps"><li>Open <b>' + WEB_URL + '</b> in <b>Safari</b>.</li><li>Tap <b>Share</b> (the square with an arrow; on iOS 26 it can be under <b>⋯</b>) → <b>Add to Home Screen</b> → <b>Add</b>.</li><li>Open <b>Analyzer</b> from your home screen.</li></ol>',
    desktop: '<p class="sm">Windows: download the desktop app (<b>ChessAnalyzer.exe</b>) from the <a href="https://github.com/kaloa017/chess-analyzer/releases/latest" target="_blank" rel="noopener">latest release</a>. In Chrome or Edge you can also install this page: the install icon at the right of the address bar.</p>',
  };
  let top;
  if (window.desktop) top = '<p class="sm">This is the Windows desktop app. On a phone, open <b>' + WEB_URL + '</b> and install it from there (steps below).</p>';
  else if (isInstalledApp() || INSTALL.done) top = '<p class="sm"><b>Installed.</b> You are using Chess Analyzer as an app. It works offline, and new versions arrive by themselves when you have a connection.</p>';
  else if (!web) top = '<p class="sm">This copy was opened as a file, so it can’t be installed. Open <a href="' + WEB_URL + '" target="_blank" rel="noopener">' + WEB_URL + '</a> instead.</p>';
  else if (INSTALL.evt) top = '<div class="row"><button class="btn" id="instBtn">Install app</button></div><p class="sm mute">Adds Chess Analyzer to your ' + (pf === 'desktop' ? 'computer' : 'home screen and app list') + '. It opens in its own window, works offline, and your games stay on this device.</p>';
  else top = '';
  const order = pf === 'android' ? ['android', 'ios', 'desktop'] : pf === 'ios' ? ['ios', 'android', 'desktop'] : ['desktop', 'android', 'ios'], name = { android: 'Android', ios: 'iPhone and iPad', desktop: 'Computer' };
  return `<div class="srow col" style="border:0">${top}
    ${order.map((k, i) => `<details class="instd"${i === 0 && !isInstalledApp() && !INSTALL.evt ? ' open' : ''}><summary>${name[k]}</summary>${steps[k]}</details>`).join('')}
    <p class="sm mute">On Android the installed app uses the same saved games as Chrome. On iPhone the home-screen app keeps its own, separate from Safari: move them with <b>Data &amp; storage → Export</b> and Import.</p></div>`;
}
function refreshInstallUi() { const el = $('sb_install'); if (el) { el.innerHTML = installHtml(); bindInstall(); } }
function bindInstall() {
  const b = $('instBtn'); if (!b) return;
  b.onclick = async () => {
    const e = INSTALL.evt; if (!e) return;
    INSTALL.evt = null;
    try { e.prompt(); const r = await e.userChoice; if (r && r.outcome === 'accepted') INSTALL.done = true; } catch (err) { /* the browser declined */ }
    refreshInstallUi();
  };
}

function bindSetControls() {
  const host = $('setSections');
  bindInstall();
  const commit = (k, v) => {
    SET[k] = v; saveSettings(SET);
    if (k === 'accuracyModel' && S.res && S.game) { S.res = rescoreAccuracy(S.game, S.res, v); C.hist = null; }
    applySettings();
    const it = setItems().find(x => x.k === k);
    const h = host.querySelector(`[data-hint="${k}"]`); if (h && it && it.hint) h.textContent = it.hint(v);
    host.querySelectorAll('[data-greset]').forEach(b => { const g = SETTINGS_SCHEMA.find(x => x.id === b.dataset.greset); b.disabled = !g.items.some(x => SET[x.k] !== DEFAULT_SETTINGS[x.k]); });
    host.querySelectorAll('.preset').forEach(b => { const on = Object.entries(SET_PRESETS[b.dataset.preset][1]).every(([a, c]) => SET[a] === c); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    if (setItems().some(x => x.dep === k)) { const y = window.scrollY; renderSetSections(); window.scrollTo(0, y); }
    if (S.game) renderAll(false);
  };
  host.querySelectorAll('input[type=checkbox][data-k]').forEach(el => el.onchange = () => commit(el.dataset.k, el.checked));
  host.querySelectorAll('input[type=range][data-k]').forEach(el => { el.oninput = () => commit(el.dataset.k, +el.value); });
  host.querySelectorAll('select[data-k]').forEach(el => el.onchange = () => commit(el.dataset.k, el.dataset.num ? +el.value : el.value));
  host.querySelectorAll('input[type=text][data-k]').forEach(el => el.onchange = () => commit(el.dataset.k, el.value.trim()));
  host.querySelectorAll('[data-board]').forEach(b => b.onclick = () => { commit('board', b.dataset.board); host.querySelectorAll('[data-board]').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); }); });
  const reSec = () => { if (S.view !== 'settings') return; const y = window.scrollY; renderSetSections(); window.scrollTo(0, y); };
  if (hasNativeBridge() && !NATIVE_INFO) nativeInfo().then(reSec);
  host.querySelectorAll('[data-eng]').forEach(b => b.onclick = async e => {
    e.preventDefault(); e.stopPropagation();
    if (b.dataset.eng === 'install' || b.dataset.eng === 'file') {
      const r = await installNativeEngine(() => { const t = $('engDl'); if (t) t.textContent = nativeDlText(NATIVE_DL); else reSec(); }, b.dataset.eng === 'file' ? 'file' : undefined);
      if (r && r.cancelled) { reSec(); return; }
      if (r && r.ok) { if (!SET.engineChosen || SET.engine === 'native') resetEngine(); toast(`${r.name} is installed. New analyses will use it.`, 'ok', 6000); }
      else if (r) toast('The engine could not be downloaded: ' + r.message, 'err', 8000);
      reSec();
    } else if (b.dataset.eng === 'remove') {
      if (!confirm('Remove the desktop engine? You can download it again later.')) return;
      if (ENGINE && ENGINE.id === 'native') resetEngine();
      const r = await uninstallNativeEngine();
      toast(r && r.ok ? 'The desktop engine was removed.' : 'Could not remove it: ' + (r && r.message), r && r.ok ? 'ok' : 'err');
      reSec();
    }
  });
  host.querySelectorAll('input[name=engine]').forEach(el => el.onchange = () => {
    SET.engine = el.value; SET.engineChosen = true; saveSettings(SET);
    if (ENGINE && ENGINE.id !== el.value) resetEngine();
    toast(`Engine set to ${ENGINES[el.value].name}. New analyses will use it.`, 'ok');
    const y = window.scrollY; renderSetSections(); window.scrollTo(0, y);
  });
  host.querySelectorAll('[data-preset]').forEach(b => b.onclick = () => { Object.assign(SET, SET_PRESETS[b.dataset.preset][1]); saveSettings(SET); applySettings(); const y = window.scrollY; renderSetSections(); window.scrollTo(0, y); toast(`${SET_PRESETS[b.dataset.preset][0]} analysis settings applied.`, 'ok'); });
  host.querySelectorAll('[data-greset]').forEach(b => b.onclick = () => {
    const g = SETTINGS_SCHEMA.find(x => x.id === b.dataset.greset);
    for (const it of g.items) SET[it.k] = DEFAULT_SETTINGS[it.k];
    saveSettings(SET); applySettings(); const y = window.scrollY; renderSetSections(); window.scrollTo(0, y); toast(`${g.title} reset to defaults.`, 'ok');
  });
  const snd = $('sndTest'); if (snd) snd.onclick = () => { const was = SET.sound; SET.sound = true; preloadSounds(); playSound('move'); setTimeout(() => playSound('capture'), 260); setTimeout(() => playSound('check'), 520); SET.sound = was; };
  if ($('set_updateUrl')) $('set_updateUrl').onchange = e => { SET.updateUrl = e.target.value.trim(); saveSettings(SET); };
  if ($('updCheck')) $('updCheck').onclick = checkForUpdates;
  if ($('updLog')) $('updLog').onclick = () => showNews('Changelog', changelogSections(embeddedChangelog()));
  if ($('updUnskip')) $('updUnskip').onclick = e => { e.preventDefault(); SET.skipVersion = ''; saveSettings(SET); renderSettings(); };
  if ($('updFile')) $('updFile').onclick = async () => { const r = await window.desktop.updateFromFile(); $('updMsg').textContent = r && r.message || ''; };
  if ($('setReset')) $('setReset').onclick = () => { if (!confirm('Reset all settings to their defaults? Your games and collection are kept.')) return; Object.assign(SET, DEFAULT_SETTINGS); saveSettings(SET); applySettings(); renderSettings(); if (S.game) renderAll(false); toast('Settings reset.', 'ok'); };
  if ($('setBackup')) $('setBackup').onclick = () => {
    const a = document.createElement('a'); a.download = 'chess-analyzer-settings.json';
    a.href = URL.createObjectURL(new Blob([JSON.stringify({ app: 'chess-analyzer', kind: 'settings', version: APP_VERSION, settings: SET }, null, 2)], { type: 'application/json' }));
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  if ($('setRestore')) $('setRestore').onchange = async e => {
    const f = e.target.files[0]; if (!f) return; const m = $('setBackMsg');
    try {
      const j = JSON.parse(await f.text()); if (!j || j.kind !== 'settings' || typeof j.settings !== 'object') throw new Error('not a settings file');
      const clean = cleanSettings(j.settings), n = Object.keys(clean).filter(k => clean[k] !== SET[k]).length;
      Object.assign(SET, clean); saveSettings(SET); applySettings(); if (S.game) renderAll(false); renderSettings(); toast(`Restored settings (${n} changed).`, 'ok');
    } catch (err) { m.textContent = 'Could not restore: ' + err.message; }
  };
}

async function renderDataSettings() {
  const host = $('setData'); if (!host) return;
  const ok = await Store.available();
  if (!host.isConnected) return;           // the page was re-rendered while we waited: that render starts its own
  if (!ok) { host.innerHTML = '<div class="warnbox">Local storage (IndexedDB) is not available in this browser, so reviews and the collection cannot be saved. Private windows often disable it.</div>'; return; }
  const u = await Store.usage().catch(() => null), kept = await Store.persisted();
  if (!host.isConnected) return;
  if (!u) { host.textContent = 'Could not read storage usage.'; return; }
  const mb = b => (b == null ? '–' : (b / 1048576).toFixed(b > 1048576 * 10 ? 0 : 1) + ' MB'), c = u.counts;
  host.innerHTML = `<table class="cnt"><tr><td>Saved games</td><td class="n">${c.games ?? '–'}</td><td><button class="btn ghost xs" data-go="collection">Manage</button></td></tr>
    <tr><td>Saved reviews</td><td class="n">${c.reviews ?? '–'}</td><td><button class="btn ghost xs danger" data-clr="reviews">Clear</button></td></tr>
    <tr><td>Moves in collection</td><td class="n">${c.moves ?? '–'}</td><td><button class="btn ghost xs danger" data-clr="collection">Delete collection</button></td></tr>
    <tr><td>Cached engine evaluations</td><td class="n">${c.evals ?? '–'}</td><td><button class="btn ghost xs danger" data-clr="evals">Clear</button></td></tr>
    <tr><td>Cached Chess.com responses</td><td class="n">${c.http ?? '–'}</td><td><button class="btn ghost xs danger" data-clr="http">Clear</button></td></tr></table>
    <p>${kept === true ? '<b>Protected:</b> the browser keeps this data even when space runs low.' : kept === false ? `<b>Not protected:</b> the browser may delete this data when space runs low${/iPhone|iPad|Macintosh/.test(navigator.userAgent) && !window.desktop ? ' (Safari also does after 7 days without a visit, unless the app was added to the home screen)' : ''}. <button class="link" id="setPersist">Ask to keep it</button> · export a copy now and then.` : ''}</p>
    <p>Storage used: <b>${mb(u.usage)}</b>${u.quota ? ` of ${mb(u.quota)} available` : ''}. Since 3.2 the app keeps up to ${LIMITS.reviews.toLocaleString()} saved reviews and ${LIMITS.evals.toLocaleString()} cached engine evaluations (was 400 and 40,000), so storage grows further with big batches; the oldest entries are removed beyond that. Your games and move collection are never trimmed.</p>
    <div class="row"><button class="btn ghost sm" id="setExport">Export games &amp; collection</button><button type="button" class="btn ghost sm" data-file="setImport">Import…</button><input type="file" id="setImport" accept=".json,application/json" hidden></div>
    <h3 class="sect" id="privacyH">Privacy</h3>
    <div class="privacy" aria-labelledby="privacyH">
      <p><b>No account, no analytics, no tracking, no ads.</b> Everything you do here stays on this ${window.desktop ? 'computer' : 'device, in this browser'}: settings, games, reviews, puzzles, statistics and caches. The developer never receives any of it, and there is no server.</p>
      <p>The app only goes online for things you use:</p>
      <ul>
        <li><b>Chess.com page:</b> asks Chess.com's public API for the profile and games you open (Chess.com sees your IP address, as with any website).</li>
        ${location.protocol === 'https:' && !window.desktop ? '<li><b>Updates:</b> this web version is always the newest; it does not check anywhere for updates.</li>' : `<li><b>Update check</b>${SET.autoUpdate ? ' (on)' : ' (off)'}: asks GitHub for the newest version number when the app starts, and downloads an update only after you say yes. You can switch it off under About &amp; updates.</li>`}
        <li><b>Lichess game links:</b> when you paste one, the game is downloaded from Lichess.</li>
        <li><b>Chess.com sound set</b> (only if you choose it): loads the sound files from Chess.com.</li>
        ${window.desktop ? '<li><b>Desktop engine:</b> downloads Stockfish from its official GitHub release only when you click Download.</li>' : ''}
      </ul>
      <p class="sm mute">Saving your own reviews and settings on your own device is part of what you ask the app to do, so it needs no cookie banner. Nothing is stored for any other purpose.</p>
      <div class="row"><button class="btn ghost sm danger" id="setEraseAll">Delete all data on this ${window.desktop ? 'computer' : 'device'}…</button></div>
    </div>`;
  const what = { reviews: 'all saved reviews (games will be re-analysed when opened)', collection: 'all saved games, reviews and your whole move collection', evals: 'the engine evaluation cache', http: 'cached Chess.com data' };
  host.querySelectorAll('[data-clr]').forEach(b => b.onclick = async () => {
    const k = b.dataset.clr;
    if (!confirm(`Delete ${what[k]}? This cannot be undone.`)) return;
    try {
      if (k === 'collection') { for (const n of ['games', 'reviews', 'moves']) await Store.clear(n); }
      else await Store.clear(k);
      if (k === 'evals') EVAL_CACHE.clear();
      toast('Deleted.', 'ok');
    } catch (e) { toast('Could not delete: ' + e.message, 'err'); }
    if (host.isConnected) renderDataSettings();
  });
  host.querySelector('[data-go]').onclick = () => { showView('collection'); C.tab = 'games'; renderCollection(); };
  host.querySelector('#setExport').onclick = exportData;
  if (host.querySelector('#setPersist')) host.querySelector('#setPersist').onclick = async () => { const ok = await Store.persist(); toast(ok ? 'The browser will keep your data.' : 'The browser did not agree. Exporting a copy now and then is the safe option.', ok ? 'ok' : 'err', 5000); renderDataSettings(); };
  host.querySelector('#setEraseAll').onclick = async () => {
    if (!confirm('Delete ALL data of this app on this device?\n\nSettings, saved games and reviews, your collection, puzzles and their statistics, Play statistics and all caches will be removed. This cannot be undone. (Export first if you want a copy.)')) return;
    try { cancelAnalysis(); puzzlePause(); await Store.eraseEverything(); toast('All data deleted. Restarting…', 'ok'); setTimeout(() => location.reload(), 700); }
    catch (e) { toast('Could not delete everything: ' + e.message, 'err'); }
  };
  host.querySelector('#setImport').onchange = async e => { if (e.target.files[0]) { await importData(e.target.files[0]); renderDataSettings(); } };
}


// ---- updates -------------------------------------------------------------------------------------------------------
const APP_VERSION = (() => { try { return JSON.parse(document.getElementById('app-version').textContent); } catch { return '?'; } })();
const cmpVersion = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d; } return 0; };
// The update address can be: a GitHub repository ("owner/repo" or its URL: the newest *release* is used, its chess-analyzer.html
// asset is installed), or a version.json: { "version": "3.2.0", "url": "https://…/chess-analyzer.html", "notes": "…" }
const githubRepo = u => { const m = /^(?:https?:\/\/github\.com\/)?([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?(?:releases.*)?$/i.exec(String(u).trim()); return m && !/\.json$/i.test(u) ? m[1] + '/' + m[2] : null; };
async function fetchUpdateInfo(addr) {
  const repo = githubRepo(addr);
  if (!repo) { const r = await fetch(addr, { cache: 'no-store' }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }
  const r = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' });
  if (r.status === 404) throw new Error('no release published yet in ' + repo);
  if (!r.ok) throw new Error('GitHub answered HTTP ' + r.status);
  const j = await r.json(), asset = (j.assets || []).find(a => /chess-analyzer.*\.html?$/i.test(a.name));
  return { version: String(j.tag_name || '').replace(/^v/i, ''), url: asset ? asset.browser_download_url : j.html_url, notes: String(j.body || '').replace(/\r/g, '').split(/(?:^|\n)\*\*Full Changelog\*\*/)[0].trim(), title: (j.name || '').slice(0, 120), page: j.html_url };
}
async function checkForUpdates() {
  const msg = $('updMsg'), url = (SET.updateUrl || '').trim() || DEFAULT_UPDATE_REPO;
  msg.innerHTML = '<span class="spin"></span> Checking…';
  const tok = checkForUpdates.tok = (checkForUpdates.tok || 0) + 1;     // only the newest check may write its answer
  try {
    const j = await fetchUpdateInfo(url);
    if (tok !== checkForUpdates.tok) return;
    if (!j.version || cmpVersion(j.version, APP_VERSION) <= 0) { msg.textContent = `You are up to date (${APP_VERSION}).`; return; }
    msg.innerHTML = `Version <b>${esc(j.version)}</b> is available${j.title || j.notes ? ': ' + esc(j.title || j.notes.split('\n')[0].slice(0, 120)) : ''}. `;
    const b = document.createElement('button'); b.className = 'btn sm'; b.id = 'updNews';
    b.textContent = window.desktop && j.url && /\.html?(\?|$)/i.test(j.url) ? 'What\'s new & install' : 'What\'s new';
    b.onclick = () => offerUpdate(j, url); msg.appendChild(b);
    if (!window.desktop && (j.url || j.page)) { const a = document.createElement('a'); a.href = j.url || j.page; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'Download'; msg.append(' ', a); }
  } catch (e) { if (tok === checkForUpdates.tok) msg.textContent = 'Could not check: ' + e.message; }
}

/* ---------- changelog ---------- */
// sections of CHANGELOG.md: [{ v: '3.2.1', md: '...' }], newest first
function changelogSections(text) {
  const out = []; let cur = null;
  for (const line of String(text || '').split('\n')) {
    const m = /^##\s+v?(\d+\.\d+(?:\.\d+)?)/.exec(line);
    if (m) { cur = { v: m[1], md: '' }; out.push(cur); } else if (cur) cur.md += line + '\n';
  }
  return out;
}
const embeddedChangelog = () => { try { return JSON.parse(document.getElementById('changelog-data').textContent); } catch (e) { return ''; } };
// tiny Markdown for the changelog: **bold** lines as headings, "- " bullets, `code`, **bold**, *italics*
function mdLite(md) {
  const inline = t => esc(t).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/\*([^*]+)\*/g, '<i>$1</i>');
  let html = '', inList = false;
  for (const raw of md.split('\n')) {
    const line = raw.trimEnd();
    if (/^\s*-\s+/.test(line)) { if (!inList) { html += '<ul>'; inList = true; } html += `<li>${inline(line.replace(/^\s*-\s+/, ''))}</li>`; continue; }
    if (inList) { html += '</ul>'; inList = false; }
    if (!line.trim()) continue;
    html += /^\*\*[^*]+\*\*$/.test(line.trim()) ? `<div class="sect">${inline(line.trim().slice(2, -2))}</div>` : `<p>${inline(line)}</p>`;
  }
  return html + (inList ? '</ul>' : '');
}
// changelog sections newer than `from` (exclusive) up to `to` (inclusive)
const changesBetween = (text, from, to) => changelogSections(text).filter(x => (!from || cmpVersion(x.v, from) > 0) && (!to || cmpVersion(x.v, to) <= 0));
function showNews(title, sections, actions = []) {
  const d = $('newsDlg'); if (!d) return;
  $('newsTitle').textContent = title;
  $('newsBody').innerHTML = sections.length ? sections.map(x => `<h3>Version ${esc(x.v)}</h3>${mdLite(x.md)}`).join('') : '<p class="mute">No notes for this version.</p>';
  const acts = $('newsActs'); acts.innerHTML = '';
  for (const a of actions) { const b = document.createElement('button'); b.className = 'btn sm' + (a.ghost ? ' ghost' : ''); b.textContent = a.label; b.onclick = () => { d.close(); a.run(); }; acts.appendChild(b); }
  acts.hidden = !actions.length;
  $('newsClose').onclick = () => d.close();
  if (!d.open) d.showModal();
}
// after an update (or always / never, Settings → About): what changed since the version seen last time
function whatsNewOnStart() {
  let seen = null; try { seen = localStorage.getItem('ca.seenVersion'); } catch (e) { /* ignore */ }
  try { localStorage.setItem('ca.seenVersion', APP_VERSION); } catch (e) { /* ignore */ }
  if (navigator.webdriver && !window.__testWhatsNew) return false;
  const mode = SET.whatsNew;
  if (mode === 'never' || (mode === 'update' && seen === APP_VERSION)) return false;
  const secs = mode === 'always' || !seen || cmpVersion(seen, APP_VERSION) >= 0 ? changesBetween(embeddedChangelog(), null, APP_VERSION).slice(0, 1) : changesBetween(embeddedChangelog(), seen, APP_VERSION);
  if (!secs.length) return false;
  showNews(`What's new in Chess Analyzer ${APP_VERSION}`, secs);
  return true;
}

/* Start-up check (SET.autoUpdate). A newer release is never installed without asking: a dialog shows what changed
   (from the repository's CHANGELOG.md) with Download & install / Not now / Skip this version / Stop checking.
   Silent when offline or up to date. */
async function autoUpdate() {
  if (!SET.autoUpdate) return null;
  if (navigator.webdriver && !window.__testAutoUpdate) return null;      // automated test runs never reach out to GitHub on their own
  if (location.protocol === 'https:' && !window.desktop) return null;      // the web version (GitHub Pages) updates itself through its service worker
  const src = (SET.updateUrl || '').trim() || DEFAULT_UPDATE_REPO;
  let j; try { j = await fetchUpdateInfo(src); } catch (e) { return null; }
  if (!j || !j.version || cmpVersion(j.version, APP_VERSION) <= 0 || SET.skipVersion === j.version) return null;
  await offerUpdate(j, src, true);
  return j;
}
/* What changed between this version and j.version. The changelog is read at the release's own tag first: that address
   is new for every release, so a CDN copy of main/CHANGELOG.md that is still a few minutes old cannot hide the notes. */
async function updateNotes(j, src) {
  const repo = githubRepo(src);
  if (repo) {
    for (const ref of ['v' + j.version, 'main']) {
      try {
        const r = await fetch(`https://raw.githubusercontent.com/${repo}/${ref}/CHANGELOG.md`, { cache: 'no-store' });
        if (!r.ok) continue;
        const secs = changesBetween(await r.text(), APP_VERSION, j.version);
        if (secs.length) return secs;
      } catch (e) { /* try the next source */ }
    }
  }
  return j.notes ? [{ v: j.version, md: j.notes }] : [];
}
// the changelog of a newer version, shown before anything is downloaded
async function offerUpdate(j, src, startup = false) {
  const notes = await updateNotes(j, src);
  const desktop = !!(window.desktop && j.url && /\.html?(\?|$)/i.test(j.url));
  showNews(`Update available: ${j.version} (you have ${APP_VERSION})`, notes, [
    { label: desktop ? 'Download and install' : 'Download', run: () => installUpdateNow(j, desktop) },
    { label: 'Not now', ghost: true, run: () => {} },
    ...(startup ? [
      { label: 'Skip this version', ghost: true, run: () => { SET.skipVersion = j.version; saveSettings(SET); toast(`Version ${j.version} will not be offered again.`); } },
      { label: 'Stop checking for updates', ghost: true, run: () => { SET.autoUpdate = false; saveSettings(SET); toast('Update checks at start-up are off. Turn them on again in Settings → About & updates.'); } },
    ] : []),
  ]);
}
async function installUpdateNow(j, desktop) {
  if (!desktop) { window.open(j.url || j.page, '_blank', 'noopener'); return; }
  const busy = !!(S.running || CCV.batch);
  toast(`Downloading Chess Analyzer ${j.version}…`, 'ok', 4000);
  const r = await window.desktop.installUpdate(j.url, j.version, { reload: !busy }).catch(e => ({ ok: false, message: e.message }));
  if (!r || !r.ok) { toast('Update failed: ' + (r && r.message || 'unknown error'), 'err', 8000); return; }
  if (busy) updateBanner(`Chess Analyzer ${j.version} is installed.`, 'Restart now', () => window.desktop.reload());
}
function updateBanner(text, action, run) {
  let b = $('updBanner');
  if (!b) { b = document.createElement('div'); b.id = 'updBanner'; b.className = 'updbanner'; b.setAttribute('role', 'status'); document.body.appendChild(b); }
  b.innerHTML = `<span>${esc(text)}</span><button class="btn xs">${esc(action)}</button><button class="x" title="Later" aria-label="Dismiss">✕</button>`;
  b.querySelector('.btn').onclick = run; b.querySelector('.x').onclick = () => b.remove();
}
