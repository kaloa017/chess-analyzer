# Handoff: Chess Analyzer (for an AI assistant taking over)

Owner: **Kasper** (GitHub `kaloa017`). He writes short messages, often in Norwegian, and expects you to decide and execute rather than ask many questions.

## 1. Where the code is

- **On Kasper's PC:** `C:\Users\Kasper L\chess-analyzer` (a git clone of the repo below; Windows 11, PowerShell, Brave).
  - On 13 Dec 2026 the folder was missing; Claude Code cloned it fresh at 3.17.0 and released 3.18.0 from it. Node 26 (winget `OpenJS.NodeJS.LTS`) is installed there; lint, unit and browser tests pass on it. Before anything else, run:
    ```
    cd "C:\Users\Kasper L\chess-analyzer"
    git status        # if anything is modified, ask Kasper before touching it
    git pull          # bring it up to the latest main
    npm ci            # dependencies changed since 3.7.4
    ```
  - `build-exe.bat` in that folder builds `dist\ChessAnalyzer.exe` locally (npm install + npm run exe).
- GitHub: https://github.com/kaloa017/chess-analyzer (public, GPL-3.0, branch `main`)
- Clone elsewhere: `git clone https://github.com/kaloa017/chess-analyzer.git`
- Web app (GitHub Pages): https://kaloa017.github.io/chess-analyzer/
- Releases (exe + single HTML): https://github.com/kaloa017/chess-analyzer/releases
- Data the desktop app keeps: `%APPDATA%\chess-analyzer\` (Electron's userData; the same folder for the exe and `npm run desktop`, checked on Kasper's PC 11 Dec 2026): the updated page (`chess-analyzer.html`) and the downloaded engine (`engine\stockfish.exe`). Reviews, puzzles and settings live in the app's IndexedDB/localStorage, per device (the phone and the PC do not share them).

## 2. Git rules: no other contributors (important)

Kasper must be the **only** contributor on the repo. GitHub adds a contributor for every commit author email and every `Co-authored-by:` trailer. Earlier, a stray author got listed and the whole repo had to be recreated.

Before your first commit, set the identity in the clone:

```
git config user.name  "Kasper"
git config user.email "247448798+kaloa017@users.noreply.github.com"
```

- **Never** add `Co-Authored-By:`, `Signed-off-by:` or "Generated with …" lines to commit messages, even if your tool adds them by default. Turn that off.
- Never commit as yourself or a bot. Don't open PRs from bot accounts. Don't let tools make commits under their own identity (Dependabot, the GitHub web editor with another account, and so on).
- Check before every push:
  ```
  git log origin/main..HEAD --format='%an <%ae> | %cn <%ce>%n%(trailers)'
  ```
  Every line must be `Kasper <247448798+kaloa017@users.noreply.github.com>`, and no trailers may appear.
- If a wrong author slips in **before** pushing, fix it with `git commit --amend --reset-author --no-edit` or a rebase. If it was already pushed, tell Kasper rather than force-pushing on your own.
- Commit straight to `main` (that is how this repo works), with short messages like `3.7.1: <what changed>`.
- Pushing tags from some sandboxes is blocked. You don't need to: CI creates the release and tag itself (see below).

## 3. Stack and layout

A dependency-free browser app (vanilla JS, no framework) built into **one self-contained HTML file** (~4 MB; includes the Stockfish 19 Lite WASM engine, opening book, puzzles, flags). It is also wrapped in Electron for a Windows exe, and served as an installable phone web app.

```
build.mjs              concatenates src/js/NN-*.js + src/styles.css + src/index.html -> chess-analyzer.html
                       (also embeds version, changelog, flags, assets)
src/js/0*-1*.js        pure logic, no DOM (unit-tested in Node via test/helpers/load.mjs)
  01-chess  02-pgn  03-scoring  04-draws/positional  05-explain (classifyMove, brilliant rules)
  06-openings  07-engine (UciEngine)  08-analysis (classifyPly, evaluateUserMove, ANALYSIS_VERSION)
  09-accuracy (CAPS2 fit)  10-store (IndexedDB)  11-chesscom (API client)  12-pdf  13-share
  14-history  15-puzzles (generator, SRS)  16-funstats  17-batch  18-insights
src/js/19-motion.js    motion (piece/check/canvas animation), inkFor()/curInk() text contrast, attachMoveInput() keyboard moves, announce()
src/js/2*-3*.js        UI: 20-ui-core (boards, makeMarks right-click arrows, sounds, move previews .mvref)  21-review  22-retry  23-collection (Library)
                       24-chesscom (profiles, tabs)  25-settings  26-charts  27-calibration  28-puzzles  29-play (bot)
                       30-app (startup, updater)  31-quickstart (empty Review page: your games, recent reviews, paste PGN)
                       32-openings (Openings page: catalogue, search, board, practise)
src/assets/            stockfish, flags.json, openings, puzzles, icons, sounds/wood (the built-in sound set)
desktop/               Electron main.cjs / preload.cjs (IPC: updates, native dialogs, fetch-json, cc-puzzle-stats, engine-*)
                       native-engine.cjs: spawns native Stockfish, downloads/installs it (installEngine), testable without Electron
web/                   manifest, service worker sw.js, icons (copied into the Pages site)
test/unit/*.test.mjs   node:test, logic only
test/e2e/*.test.mjs    Playwright (playwright-core) against the built HTML with a local Chromium-type browser
tools/                 openings compiler, puzzle factory, sound fetcher, sounds/synth.py (makes the Wood sounds), lint.mjs, accuracy calibration
calibration/           Chess.com reference data + REPORT.md for the accuracy model
docs/                  ACCESSIBILITY.md (WCAG 2.2 AA status), EU-COMPLIANCE.md (EAA / Norwegian ICT rules / GDPR / ePrivacy review)
CHANGELOG.md  version.json  package.json
```

Ignored and never committed: `node_modules/`, `dist/`, `backup/`, `chess-analyzer.html` (build output), downloaded sounds.

## 4. Build, test, run

Node 22 is recommended (CI uses it; older Node on Windows doesn't expand the test globs).

```
npm ci
npm run build        # -> chess-analyzer.html (open it directly in a browser)
npm run serve        # http://localhost:4173/ like GitHub Pages: the build as index.html + web/ (PWA); does not build
node tools/shots.mjs shots phone,small dark   # screenshots of every page per size/theme into shots/ (a visual check)
node tools/readme-shots.mjs                   # the README screenshots into docs/screenshots/ (dark theme, desktop 1600×900 and phone)
npm run lint         # lints the combined script (also runs in CI)
npm test             # unit tests (fast)
npm run test:e2e     # browser tests; needs Brave/Chrome/Chromium/Edge, or set BROWSER_PATH
npm run desktop      # run in Electron
npm run exe          # Windows portable exe -> dist/ChessAnalyzer.exe
```

All unit and e2e tests must pass before pushing (currently 85 unit, 89 e2e, including `test/e2e/a11y.test.mjs`: axe-core WCAG 2.2 AA on every page, both themes, desktop and phone, plus the Library statistics and openings tree and an opened opening line). The full e2e run takes about 5 minutes on Kasper's PC; run the files one at a time if your tool has a time limit.

While the e2e tests run, don't rebuild **and don't edit `src/`, `CHANGELOG.md` or `package.json`**: most tests read `chess-analyzer.html`, but v317's Android test builds its own copy from the sources in the middle of the run (`serveSite()`), so a half-finished edit there makes the page fail to start (a 30 s timeout in `openApp`).

## 5. Releasing (automatic)

1. Bump the version in **package.json**, **package-lock.json** (the two top-level `"version"` fields only) and **version.json**.
2. Add a section at the top of **CHANGELOG.md**. It is embedded in the app and shown as "What's new", so write it for users: plain language, bold headings.
3. If classification or explanation rules changed, bump `ANALYSIS_VERSION` in `src/js/08-analysis.js`. Saved reviews are then re-labelled automatically from their stored evaluations.
4. Commit as Kasper and push to `main`. Then:
   - `release.yml` sees a new version, builds and tests on Windows, and publishes GitHub release `vX.Y.Z` with `chess-analyzer.html` and `ChessAnalyzer.exe`.
   - `pages.yml` deploys the web app.
   - `ci.yml` runs the tests.
5. Check the runs: `gh run list -R kaloa017/chess-analyzer -L 3`.

The in-app updater reads the latest release (old builds read `version.json`), asks the user, then installs it.

## 6. Things to know before changing code

- **Accuracy must stay matched to Chess.com.** The CAPS2-fit model hit an exact match on Kasper's games. Don't change `03-scoring.js` / `09-accuracy.js` without re-running the calibration (`npm run calibrate:*`) and comparing. `matedCap: 50` looks harsh (a side that defends perfectly while being mated gets ~50) but it is what Chess.com does: on the 19 reference sides facing mate, MAE is 3.98 with it and 7.00 without (13 Dec 2026). `test/unit/accuracy-controlled.test.mjs` checks the ordering perfect > inaccuracies > mistakes > random.
- Win-% is capped at ±10 pawns (`MATE_CP = 1000`). Classification in decisive positions uses the raw centipawn loss (`rawCpLoss` / `decisiveScores`, added in 3.7.1).
- "Best" is only the engine's move or an equally scored one.
- Brilliant rules are in `brilliantKind` (05-explain.js). They are never brilliant when escaping check, with ≤3 legal moves, or for material that is lost anyway.
- `pvSacrifice` (05-explain.js) reads sacrifices from the engine line (first 10 plies). Since 3.18.0 two kinds of opponent captures no longer count: (1) taking back on the square where the mover had just captured something of about the same value (an even trade), even when an earlier sacrifice still leaves the mover behind; (2) capturing a piece the mover put there with a *later* move that was not a recapture: that later move is the sacrifice, not the move being judged. Before, the Opera game's 12. O-O-O (line … Bxf6 gxf6) and 10. Nxb5 (line Nxb5 Na6 O-O-O Rb8 Nd6+ Qxd6 …) were sometimes "brilliant". Which line Stockfish returns varies from run to run in the browser (search order and timing), so v312's report test failed about 1 run in 4 before this; 12 of 12 runs passed after. Unit test: `logic.test.mjs` "sacrifices in an engine line". A change here changes labels: bump `ANALYSIS_VERSION`. It does not change the accuracy calibration data (`calibration/cache` holds features; its `cls` fields are this app's old labels, not Chess.com's).
- **Trades are not sacrifices (3.18.3):** two more opponent captures in `pvSacrifice` no longer count. (3) One answered at once by our capture of about the same value (within 1 point) on another square, as in Nxe5 Nxe5 Bxb7. (4) One taken back on the same square after one in-between move, as in d4+ Kb4 Re3 Rxe5 a3+ Ka5 dxe5. A broader rule ("worth at least value − 1") lost Kasparov's 37. Rd7, so it was rejected. Side effect: Byrne–Fischer 17…Be6 went from Brilliant to Great. It was Brilliant only because of a Qxc3 Qxc5 knight-for-bishop trade. The real queen offer is invisible because `sacrificeValue` subtracts threats that already existed (`nullGain`, 03-scoring.js). Dropping `nullGain` keeps Be6 Brilliant but adds a dubious Brilliant elsewhere.
- **Mate distances count from the position before the move (3.18.3):** in `moveScores`, the reply search's "mate −N" (the opponent to move is mated) is a mate in N+1 for the mover, because the played move counts too, the same way as in the root lines. Before, a slower mate looked as fast as the engine's and was labelled Best (6 times at d16 in the audit games). `altMate` also compares with the engine's own move when the played move is not it, so a slower mating "sacrifice" is not Brilliant either.
- Phone layout is selected by `html[data-w=phone]`, styled like the Chess.com app. **Kasper's rule: no page scrolling on phones.** Every view is locked to the screen (`body:has(#view-…)` + a fixed view height); Review, Puzzles and Play fit one screen with their extra panels in slide-up sheets (`phoneSheet`, `setupViewSheet`); list pages scroll inside their own area. Board sizes on phones come from `fitLayout()` (it measures the rows around the board). Check new phone UI at 390×844, 375×667 and 320×568 with `test/e2e/v311.test.mjs`. Use the safe-area variables `--sat/--sar/--sab/--sal`. Don't use `scrollIntoView` (it jumps the page); use `scrollWithin()`.
- Canvas rings use `TAU` + `fill('evenodd')`. Earlier attempts drew broken rings.
- Desktop engine: not bundled (it doubled the exe). `installEngine()` in `desktop/native-engine.cjs` downloads the official Stockfish Windows build (universal, then older per-CPU names) from the GitHub release into `<userData>/engine` when the user clicks Download (Settings → Engine, or the offer on the empty Review page). `createHost` spawns it; the page reaches it through `window.desktop.engine` (IPC). `createEngine` prefers it unless the user picked an engine (`SET.engineChosen`) and falls back to Lite. Reviews on it use `SET.depth + NATIVE_EXTRA_DEPTH` (4). Test without Electron via `CA_ENGINE`/`CA_ENGINE_ARGS` (see test/e2e/v38.test.mjs). The exe keeps only the en-US Chromium locale (maximum compression was measured: no gain). Electron itself is ~74 MB compressed; only a switch to Tauri would shrink the exe further.
- Planning marks (right-click arrows/squares) live in `makeMarks()` in 20-ui-core.js and are attached to the review, puzzle and play boards. A plain right-click square uses the same red as a king in check (`CHECK_RED`).
- `renderBoard()` only replaces squares whose signature (`data-sig`) changed, so a running move animation survives re-renders. Canvas boards animate through `drawBoardCanvas(cv, fen, { animate, redraw, drag })` (state per canvas in `CV_MOTION`).
- **WCAG 2.2 AA is a requirement (Kasper asked for it on desktop and phone).** Text colours must reach 4.5:1: use `inkFor(colour, background)` for any coloured text, and `curInk(colour)` (or `curInkVar('--bad')`) for coloured text in a row that can be the highlighted current move (move list, move grid, phone move strip): the `--accent-bg` tint is the hardest background there, and curInk inks against it over both `--panel` and `--bg`. The inked colour is written into the HTML, so a list that keeps its HTML between renders must have `inkKey()` (theme, accent, phone or not) in its redraw key, or it keeps the old theme's shades after a theme change (fixed in 3.18.0; v318 tests both). Keep the theme greys (`--mute`, `--faint`) as they are now; the phone call-to-action green is #567f2f. Every board has a keyboard "Type a move" field; announce moves with `announce()`. Run `test/e2e/a11y.test.mjs` after UI changes.
- Moves written in texts are linked with `hiBest(text, sans, ctx)` (ctx = `moveCtx(i)`); only moves legal in the context positions are linked, bare pawn moves only with a move number or when they are the best move (so square names stay text).
- Sounds: the default "Wood" set is generated by `tools/sounds/synth.py` (numpy/scipy/ffmpeg) into `src/assets/sounds/wood/`; `build.mjs` embeds it as `wood/<name>`. Move sounds have variants `-1..-3`, picked at random with a little pitch jitter.
- Chess.com puzzle history in the desktop app: a hidden window loads `chess.com/member/<user>/stats/puzzles` and reads the `GetPuzzlesStats` response it receives (`cc-puzzle-stats` in main.cjs); parsed by `parseTacticsChart`.
- `cc-puzzle-stats` gotchas (found in real Electron, 3.10.0): the webContents debugger never answers in a window that has loaded nothing, so load `about:blank` first; use the `Fetch` domain (pause the response) because `Network.getResponseBody` sometimes loses the body; Cloudflare's check can take ~15 s (timeout is 40 s); the request body's `timeWindow` is rewritten to `TIME_WINDOW_ALL_TIME`; the all-time history starts with a placeholder dated 1969-12-31 (dropped by the parser). To test without the UI: run `electron .` with `--remote-debugging-port` and `--user-data-dir=<temp>` and drive it with playwright-core `connectOverCDP`.
- Opponent countries (Fun statistics): `ccCountryStats` (16-funstats.js) + `ccLoadCountries`/`renderCountries` (24-chesscom.js) look up each opponent's profile one at a time via `ccClient.country` (30-day cache).
- The Chess.com public API has no puzzle-rating history. The app reads the unofficial `https://www.chess.com/callback/tactics/stats/{user}/chart?daysAgo=N`. The browser may block this (CORS); the Electron IPC `fetch-json` is the fallback and only allows `chess.com/callback/` URLs.
- Respect licences: GPL-3.0 app; Stockfish GPL; flags from country-flag-icons (MIT); see THIRD_PARTY_NOTICES.md. Don't commit Chess.com's sounds or other copyrighted assets.
- **Openings page** (3.16.0, `32-openings.js`): data is `OPENINGS_DATA` (06-openings-data.js, Lichess chess-openings, CC0); the pure logic (`openingCatalogue`, `searchOpenings`, `openingRecord`, `lineSans`, `lineMovetext`) is in 06-openings.js and unit-tested. The Library also has an "Openings" *tab* with its own `renderOpenings(host)` in 23-collection.js; the page's renderer is `renderOpeningsPage()`. "Analyse on the board" calls `openGame(pgn, { study: true })`: `S.study` makes `runAnalysis` skip `Store.saveAnalysis`, so studied lines never become Library games. "Practise vs the bot" is `opPractise()` (replays the line into Play in free mode, then switches to bot mode).
- **Learn this line** (3.17.0, `OP.drill` in 32-openings.js): results in `ca.opLearn` keyed `"<ucis>|<side>"`.
- **Fun statistics day logic** (3.16.0): `ccDaily`, `calendarGrid`, `dayStreaks`, `ccDayStats`, `ccAccuracyStats` (highest/lowest only for games with ≥10 of the player's moves), `puzzleDays` in 16-funstats.js; drawn by `calendarHtml`/`punchHtml` in 26-charts.js. Heat colours are theme variables `--l1..--l4`, `--n1..--n4`, `--hz`.
- **Motion:** `motionOK()` honours the device's Reduce Motion unless `SET.motionOverride` is on (adds `html.motion-ok`, which switches off the CSS reduced-motion rules). On iPhones with Reduce Motion on, nothing moves without it.
- **Android / install (3.17.0):** the web version is a PWA (`web/manifest.webmanifest` with shortcuts `?view=play|puzzles|openings|collection`, `web/sw.js`; bump `CACHE` in sw.js when those files change). `beforeinstallprompt` is kept in `INSTALL.evt` (25-settings.js) for the Settings → Install as an app button and the one-time phone offer `#instOffer` (30-app.js, dismissed via `ca.installOffer`). `setupAndroidBack()` keeps one history entry so the Android Back button runs `backAction()` (dialog → sheet → drill/opened line → `navBack` → Review → leave). **Not on iOS:** in-app history entries trigger WebKit bug 305546 (status-bar shadow). Tested in `test/e2e/v317.test.mjs` with a local server (`serveSite`).
- **iPhone status bar:** on phones `.topbar` is `position:fixed` with an opaque background (body has `padding-top`): iOS 26 then colours the status bar like the bar; a sticky bar got iOS's own blur/shadow. `theme-color` follows `--panel` (applySettings).
- **Phone board sizing for Puzzles/Play** (`fitLayout`): adds up the layout's other children (offsetTop/offsetHeight, not getBoundingClientRect: the page entrance animation moves things) and gives the board the rest; a ResizeObserver on those parts re-fits. The Play card under the board has a fixed height on phones (`#plCard`), so the board never moves when the card's content changes. Check with v317 ("does not move or shrink").
- **Planning marks:** `makeMarks` also does long-press (450 ms) → tap (arrow / same square = mark), cancelling the board's piece pick-up through `o.unselect` and a synthetic `pointercancel`; plain left click clears marks on release.
- **Bot levels 1–5** are `human: true` (29-play.js): `humanPick` (07-engine.js, unit-tested) samples MultiPV lines by win-% lost (`temp`) plus `wild` capture/check-biased moves. Measured with `calibration/reference` positions; re-measure if you change them.
- **Theme before the first paint** (3.18.0): an inline script in `<head>` of `src/index.html` reads `ca.settings` and sets `data-theme`, `data-accent`, `data-text`, `data-density` and the light `theme-color` before the CSS applies, so light-theme users never see the dark page first (axe also caught the half-switched colours). If `applySettings()` gets new root attributes that change colours or sizes, add them there too. The same script sets the layout mode `data-w` (and `data-pz`) with **the same rule as `fitLayout()`** (phone ≤ 640, narrow ≤ 1100, else wide, after the `uiScale` zoom): the 4.5 MB page can paint before its scripts run, and a phone would otherwise get the desktop layout first. Change both together. Because `data-w` is already set, `fitLayout()` remembers the mode in `UI.mode` (the first call must still run the phone set-up), and a mode switch adds `html.wswitch` for two frames, which turns transitions off so colours change at once instead of fading between the desktop and phone palettes. Test: `v318.test.mjs`.
- **Top bar on wider screens** (3.18.0): its buttons never shrink or wrap (`.topbar .btn{flex:none}`); `#status` shrinks first (`flex-shrink:40`). `fitLayout()` then checks whether `#nav` overflows and compacts the bar step by step with `html[data-tb=1|2|3]` (1: icon-only brand/Back/Windows app and "Import"; 2: tighter menu; 3: "Lab"). Checked with the Windows app button visible (served over http; it is hidden on file://).
- **Phone Review layout** (3.18.0): `#left::after` is a flexible spacer before `.pact`, so the button bar sits above the bottom tabs on tall phones. It is a pseudo-element on purpose: `fitLayout()` adds up `#left.children` and must not count it. The coach bubble (`.pcoach`) has a fixed height (62 px; 76 px when the screen is ≥ 740 px tall, 46 px under 620 px); its heading is one line (`.pcht`, ellipsis) and the text is clamped to 1 or 2 lines.
- Helpers added in 3.18.0: `nOf(n, word)` ("1 game", "3 games", 20-ui-core.js); `setLink(id, text)` + `openSettingsAt(id)` (25-settings.js) make "Settings → Library & accounts" hints into links (a document-level click handler on `[data-setgo]`); `scrollWithin(el, keep)` keeps an element `keep` × the box height away from its edges (the move lists use 0.3).
- **Web app start (3.18.1):** `web/sw.js` never lets a start wait on the network. With a saved copy, the page request gets `PAGE_WAIT` (3 s); after that, or on a 5xx or no connection, the saved copy is shown and the check finishes in the background, so a new release shows on the next start. The check is a conditional request (`cache: 'no-cache'`, Pages answers 304 when unchanged), and the cache is only rewritten when the ETag changes. Before, it was `no-store` with no timeout: the whole 4.4 MB downloaded before anything appeared. In an iPhone home-screen app a hanging or failed navigation is a **blank white screen** (there is no browser error page), which is what Kasper saw. Tested with a local server in `test/e2e/v3181.test.mjs`.
- **IndexedDB reconnect (3.18.1):** iOS closes a background app's database connection ("Connection to Indexed Database server lost"). `openDb()` forgets a connection on `close`, and `withStore()` reopens and retries once on `InvalidStateError` (connection closing) and forgets it on `UnknownError`. Each reset only clears `_dbp` if it still points at that connection.
- **Focus (3.18.1, 20-ui-core.js):** a MutationObserver gives the focus to the twin of a focused control that an `innerHTML` redraw replaced (same id, or same tag + `data-*` + text under the same parent with an id); focus that left on purpose is not brought back. Tab lists (`[role=tablist]`) take Left/Right/Home/End, except on a tab that was clicked (`TAB_CLICKED`), so arrows after a click still step through the game; `:focus-visible` cannot tell these apart, since a key press turns it on before the handler runs. The phone sheets (`phoneSheet`, `viewSheet`) make what is behind them `inert`, move focus to their Close button and give it back to the opener.
- **File pickers:** `<button data-file="inputId">` plus one document click handler (25-settings.js) opens the hidden `<input type=file>`. Don't wrap a hidden input in a `<label class="btn">`: it cannot be reached with Tab.
- **Status line:** `#status` is not a live region. `setStatus(m, quiet)` announces `m` through `announce()` unless `quiet` (analysis progress, engine loading).
- **Windows app (3.18.1):** single instance (`requestSingleInstanceLock`; a second launch focuses the window, since two copies would share the IndexedDB/localStorage files). `fetch-json` follows redirects only within https chess.com; `install-update` refuses non-https addresses. Not run in Electron yet: the electron binary was not installed on the PC.
- **Chess.com page on phones (3.18.2):** `#ccBody` is the scroll area (profile card and controls scroll away, `.cctabs` is sticky). It used to be `#ccStats` alone, which Profile details (`.ccdetopen`) or a short screen squeezed to a few pixels.
- **Activity calendar (3.18.2):** `renderFunCalendar()` takes no arguments: it filters `CCV.games` by time control and opponent for its own days (last 12 months or a year; years come from `CCV.archives`), not by the page's Period, and `ccLoadCalendarMonths()` fetches the months it shows that are missing (one at a time; `CCV.calTok`, `CCV.calLoading`, `CAL_FAILED`). It stays quiet while `ccLoadGames` runs; that redraw calls it again.
- **Engine lines (3.18.2):** `analyse()` keeps one line per first move (the deeper one) and, if Stockfish's `bestmove` was failing high when a time cap stopped it, puts that lowerbound line first. Complete searches are unchanged.
- **Play (3.18.2):** the bot is given `PL.startFen` plus `moves` (the game so far), so Stockfish sees repetitions. `plResume()` (end of `renderPlay()`, Edit → Cancel) finishes pending labels (`h.cgen`) and lets the bot move after `playPause()`. `#plCtl` has `max-height:max(140px, 100vh − 450px)` on phones.
- **Puzzle history (3.18.2):** entries are `[time, rating, solved]`; older `[time, rating]` entries still count "solved" as "the rating went up".
- **Speed (3.18.4):**
  - `afterRender(key, fn)` (20-ui-core.js) runs layout reads at the start of the next frame, before it is painted. Review's move list and the phone strip scroll there, so a step forces one layout instead of four. A test that reads `scrollTop`/`scrollLeft` straight after `goto()` must wait two `requestAnimationFrame`s.
  - `boardWidth()` keeps the review board's width from a ResizeObserver, for the move animation.
  - `evalChart`'s cursor-only path calls `chart.render()`: no theme read and no `update()`.
  - Chart.js is `<script type="text/plain" id="chartjs-src">`. `chartOk()` (26-charts.js) runs it on the first chart, so never use `Chart` without calling `chartOk()` first.
  - The WASM is embedded deflate-raw (`data-enc="deflate-raw"`, build.mjs). The worker inflates it with `DecompressionStream`, and `engineAvailable()` requires that (Chrome 103+, Safari 16.4+, Firefox 113+; share links already needed it). The HTML went from 4.45 to 3.63 MB.
  - Library: `Store.gen()` (10-store.js) counts completed writes to games, reviews and moves; other tabs hear about them through the BroadcastChannel `ca-library`.
    - `loadCollection()` reads the games again only when `Store.gen()` changed. The Games tab needs only `Store.allGames()`.
    - `colRows()` reads the move rows when another tab needs them.
    - `HIST_MEMO` keeps each game's statistics, keyed by review time, model, PGN length and date.
    - The first computation yields every ~40 ms with `yieldTask()` (a MessageChannel: `setTimeout(0)` is clamped to 4 ms or more and cost 0.3 s at 4×).
  - Eval bar: `#evalfill` covers the bar (`inset:0`) and is scaled with `transform` from White's side (`transform-origin`).
- **Chess.com statistics with big archives (3.18.5):**
  - `pgnFacts(g)` (16-funstats.js) keeps what the statistics read from a game's PGN in a WeakMap keyed by the game object: duration, opening name, and on demand the full moves (`gameFullMoves`) and one side's moves (`gamePlayerMoves`). A game whose `pgn` changed is read again. Use these in new statistics instead of parsing `g.pgn`.
  - `pgnFullMoves` takes the numbers with `match()` instead of `matchAll`. `pgnPlies` counts tokens without `split`/`filter`. Both were checked equal to the old code on 6,000 PGNs, odd ones included.
  - While months load (`ccLoadGames`), `ccLoadProgress()` redraws Fun statistics and Ratings & stats only after max(1 s, 4 × the last draw). Every `renderCcStats()` records when it drew and how long it took (`CC_DRAWN`). The loading line (`renderCcLoadMsg`) moves on every month, and only its text (`.cclt`) changes, so the Stop button keeps its focus.
  - Phones hide the loading line and its Stop button (since 3.11.1).
- **Statistics without long pauses (3.18.6):**
  - Library statistics never read every review. `Store.reviewIndex()` (10-store.js) lists `{ key, gid, saved }` with a key cursor on the `saved` index, and `Store.reviewsByKey(keys)` reads a few at a time. `loadLibraryHistory` (23-collection.js) reads only the games whose memo key changed: every review key with its save time, the model, the PGN length and the date. When the newest review has no moves, it falls back to older ones with `Store.getReview`. The rows keep the old order (by `gid + '|'`). `libHistRecord` holds the per-game work.
  - Move helpers (01-chess.js):
    - `genFrom(p, sq, out)` generates one square's pseudo-legal moves; `pseudoMoves` loops over it.
    - `isLegal(p, m)`, `legalCaptures(p)` and `hasLegalMove(p)` check only the moves needed. Use them instead of `legalMoves(p).filter(...)` or `.length`.
    - `sanBody` (02-pgn.js) is SAN without the check mark. `parseSan(p, san, legal)` takes the legal list once per position. `parseUci` generates moves only from its from-square.
    - `seeGain` (05-explain.js) returns 0 at once when nothing attacks the square.
    - Checked identical to 3.18.5 on 326 saved games and 16,712 positions: parsed games, labels, accuracy, features, explanations. `test/unit/speed-3186.test.mjs` compares them with the 3.18.5 versions, which it keeps.
  - The analysis's explanation pass (08-analysis.js) yields every 30 ms.
  - Charts (26-charts.js): `baseOptions` has no animation when `!motionOK()` (Reduce motion). `timeChart` with more than 400 points is drawn without the entrance animation: Chart.js animates every point, which cost 0.3 s per chart at 4×.
  - Each chart gets a task of its own, and its box has a `.chartwrap` placeholder of the chart's height, so nothing jumps:
    - Ratings & stats: `drawCcCharts` → `ccRatingChart`, `ccAccChart`, `ccPeriodChart`. `CC_CHART_JOB` ends an older drawing.
    - Library statistics: `chartOk()` first, then each chart.
  - Fun statistics (24-chesscom.js):
    - `renderFunStats` first reads the PGN facts of games that do not have them yet (`warmPgnFacts`, 16-funstats.js; 30 ms slices). It shows "Reading the games…" only when the box is empty.
    - `drawFunStats(gs, next)` then works in steps: the statistics, the day and accuracy numbers, the cards with the calendar, then the countries and bar charts. `FUN_JOB` ends an older drawing.
    - `#ccFun` is `aria-busy` until the last step. `drawCcStats` puts the old `#ccFun` box (same `data-user`) back in place of the new empty one, so redraws while months load keep the cards on screen.
    - Tests wait for `#ccFun:not([aria-busy]) .fun`.
  - `ccTimed` / `ccSpent` add drawing done in later tasks to `CC_DRAWN`, so the redraw throttle while months load (max(1 s, 4 × the drawing time)) still counts all of it.
- **Interface zoom and screen positions (3.18.7):** on big screens `fitLayout()` zooms the whole page with CSS `zoom` (`UI.z`, up to 1.5 with Interface size: Auto). `getBoundingClientRect()` and mouse `clientX/Y` are in window pixels, but `style.left/top` of a fixed element are in zoomed CSS pixels, so divide by `UI.z` (see `placeMovePreview` in 20-ui-core.js and `bindHeatTips` in 26-charts.js; the drag piece already did). Chart.js also maps the mouse wrongly under zoom; the global plugin `zoomSafeEvents` (26-charts.js, registered in `chartOk()`) recomputes `event.x/y` from `clientX/Y` and the canvas box. Without these, previews opened far below-right of the move, tooltips sat to the right of the mouse and graph clicks picked the wrong move. Tested at 2560×1400 in `test/e2e/v3187.test.mjs`.
- **Review board column (3.18.7):** `.evalgraph` has `contain:inline-size`. The board column is a grid `auto` track; without containment the Chart.js canvas and the column grew each other while the graph was drawn, so on wide windows the board jumped left and left an empty band before the side panel.
- **Text on chips (3.18.4):** `.chip` sits on `--panel2`, which is lighter than the panel in dark themes. Coloured chip text uses `chipInk('--bad')` (19-motion.js) inline, like `curInkVar`. The red loss chip was 4.30:1 in the dark theme; axe only caught it when the scanned move had lost win %, so it came and went.
- **SAN reading (3.18.2):** `parseSan()` falls back to over-specified and long algebraic moves (Nge2, Ng1-f3, e2e4) when exactly one legal move fits.
- Keep everything offline-capable: no runtime CDNs. Assets get embedded by `build.mjs`. (Exception that predates this note: the optional "Chess.com" sound theme streams from Chess.com's CDN; see §7.)

## 7. What to add next / make better (and how)

**Decision needed from Kasper first (found 13 Dec 2026): Chess.com artwork in a public GPL repo.** `src/assets/pieces.json` holds Chess.com's "Neo" piece images (fetched from assets-themes.chess.com; `build.mjs` embeds them), and they ship in the release HTML, the exe and the website. Those images are Chess.com's copyrighted artwork, not GPL. The optional "Chess.com" sound set also loads from Chess.com's CDN at run time (the only remaining runtime CDN). Safer: switch the default pieces to a freely licensed set (e.g. the cburnett set Lichess uses, GPLv2+, which fits this GPL-3.0 app), keep Neo only as a local opt-in that is not committed (like `npm run sounds`), and credit the new set in THIRD_PARTY_NOTICES.md. Changing the look is Kasper's call.

**Accessibility decisions for Kasper (audit of 14 Dec 2026, WCAG 2.2 AA):** (1) on short phone screens (landscape, 200–400 % zoom) some Review and Chess.com controls are cut off and cannot be scrolled to (styles.css ~798 and ~905). Fixing that means letting those panels scroll, against the no-scroll rule. (2) The classification icon symbols are low-contrast on their coloured discs. (3) In landscape "narrow" mode the board is taller than the screen. (4) The calendar and punch-card tips are mouse-only (`bindHeatTips`, 26-charts.js); they need a table equivalent or roving focus. Smaller: Review tabs could use a roving tabindex.

**Audit leftovers (14 Dec 2026; the logic and UI audits' confirmed bugs were fixed in 3.18.2):**
- Low: `parseFen` accepts impossible en passant squares (a pawn can then take its own piece; Stockfish ignores them), and a repetition counts an en passant capture that is illegal because of a pin.
- Minor: `humanPick`'s comment says a seen mate is never thrown away, but Beginner skips mate-in-1 about 26 % of the time. "1. … e5" with a separate "…" token is rejected. Three-check, Atomic and Antichess PGNs are reviewed as standard chess. `ccByPeriod` buckets by UTC month while the rest uses local days. An HTTP 5xx does not fall back to the cached Chess.com copy.
- Suspected: the Lichess id regex (10-store.js) accepts any 8-character path (`lichess.org/analysis`); `%clk` in daily games; a month cached right at month end may be incomplete; two analyses of the same game can overlap while the engine starts; changing the Puzzles source while a puzzle is being prepared.
- Accuracy audit, not fixed (3.18.3 fixed its findings 1–3 and the texts):
  - **Labels depend on what else the engine searched.** Review and interactive searches share one engine and one hash, and `ucinewgame` is only sent once per game. In a simulation, trying moves during a review changed 16 % of labels (accuracy by up to 6.7 points). Sending `ucinewgame` before every review search made runs identical, at no cost in time. Accuracy stayed within the calibrated error: MAE 4.08 against 4.02 calibrated, validation 4.22 against 4.21, but bias moved to +0.69. About 20 % of labels moved one step from today's. If this is adopted, the calibration runner must use the same mode. The multi-threaded desktop engine is not reproducible anyway (suspected).
  - **Possibly too harsh in decided positions:** walking into a forced mate when already lost is a Mistake (`rawLoss` 1e4), with no change in win %. There were 33 such Mistakes at d16 and 52 at d12; the thresholds are uncalibrated (item 7 below). Checking these moves in Chess.com's own Game Review would settle findings 1–3 and 8:
    - cc:173945034588: 21. Rg1 and 24. Rxh7
    - cc:173936009090: 44…f5+
    - cc:174179819086: 6. Nxe5
    - cc:173988698206: 22…Rxf2
    - cc:173827959886: 18. d4+
    - cc:173967597326: 51…Re3
    - cc:174174158380: 13…Bxe4
  - **Book includes trap lines:** Fool's mate 2. g4 is Book. Chess.com's behaviour here is unknown. One option is to end the book run at a move losing 10 % or more.
  - **Brilliant text names the wrong piece:** it names the piece the engine line takes, which is often not the real offer (Kasparov 25. Re7+ says "a piece"; Byrne–Fischer 17…Be6 is really a queen offer). No cheap fix.
  - **Smaller items:** Kasparov 24. Rxd4 is only Best, because the line declines it and 2 points is below the threshold of 3 at 2812. The Opera game's 15. Bxd7+ is a Mistake at depth 12 only. Great appears about once per game; Chess.com's rate is unknown.
- Speed after 3.18.6: no task over 0.16 s is left in the measured flows (4×-slowed phone; see §6 and HANDOFF-LOG.md). Smaller items:
  - Library statistics' first visit reads the move rows for the extra numbers (`colRows`, one ~0.12 s task at 4×).
  - Fun statistics with 10,000 games still do about 0.5 s of work at 4× on the first visit, in steps of at most 0.15 s.
  - The analysis's final pass (`summarise`) still runs as one task, now at most ~0.14 s at 4× on a 240-ply melee (the explanation pass yields).
  - Measured in 3.18.5 and fine:
    - memory after opening 30 saved games (the heap stays about 6 MB);
    - typing in the Openings search (about 0.13 s per redraw at 4×);
    - `fitLayout` (0.5 ms at 4×, no long tasks when the phone turns);
    - start-up with a 326-game library (+20 ms).
  - The audit's scripts are in the 14–15 Dec session scratchpad (`audit/perf`; gone after a cleanup):
    - `startup.mjs`, `review.mjs`, `library.mjs`;
    - `libphase.mjs` and `statphase.mjs`, which assign long tasks by start time; `libsplit.mjs` times the functions of the final Statistics task;
    - `funbench.mjs` and `funbench2.mjs`, with a mocked 10,722-game Chess.com archive; `funsplit.mjs` times functions per tab;
    - `chartanim.mjs` (a big chart with and without animation);
    - `dumpreviews.mjs` (the 326 saved reviews to JSON) and `equiv.mjs` in the scratchpad root (3.18.5 logic against the new, game by game);
    - `memgrow.mjs`, `opbench.mjs`, `fitbench.mjs`, `startlib.mjs`.

Kasper's own wish: **a smoother UI**. He likes how it looks; it should *feel* smoother. Ordered by value:

1. **Smoother UI.** *(Largely done 12–13 Dec: 3.12.0 motion, page/tab/dialog transitions, eval bar easing, mark fade-ins; layout shift measured at 0.003 over a whole game on desktop, 0 on phone.)* Left: skeleton placeholders while Chess.com data loads.
   - Short fade/slide transitions between pages (`showView`) and review tabs (`showTab`), using CSS only. Respect `prefers-reduced-motion`.
   - Animate the eval bar and the eval graph to new values instead of jumping.
   - Skeleton placeholders while Chess.com profiles, games and the quick start load, so the layout does not jump when data arrives.
   - Remove remaining layout shifts, e.g. panels changing height while stepping through moves, or the coach bubble resizing.
   - Arrows and highlights fade in; a softer piece lift when dragging; on phones, tap feedback that feels native.
   - *How to check:* record before/after in Playwright (screenshots at 1400×900 and 390×844) and count layout shifts with a `PerformanceObserver('layout-shift')`.
2. **A real Android APK (optional).** The PWA install already gives an app icon, full screen and offline use. If Kasper wants an .apk file to sideload or put on Google Play: wrap the site as a Trusted Web Activity with Bubblewrap (`@bubblewrap/cli`), host `/.well-known/assetlinks.json` (needs the site at a domain root, so a custom domain or a user-pages repo), and keep the signing key as a GitHub secret so updates install over the old version.
3. **Sync between phone and PC.** Data is per device today.
   - Simple, serverless options: an export/import file kept in OneDrive or Google Drive (Settings already has backup/restore to build on), or a QR/one-time-code transfer.
3. **Faster batch analysis on the desktop.** Run several games in parallel (one native engine per game, `Threads` 1–2 each) instead of one game on all cores. Stockfish does not scale perfectly over threads, so batches should finish faster. Measure before claiming numbers.
4. *(Done 11 Dec 2026.)* The engine download and the Chess.com puzzle graph were verified in real Electron on Kasper's PC (see HANDOFF-LOG.md). Still worth a look: running the released exe itself.
5. **More country statistics:** the Fun statistics country table could also show a world map; low priority.
6. **Wrong "Brilliant" reported by Kasper.** Still waiting for him to send the PGN and the move. *(3.18.0 fixed two causes: an even trade later in the engine line counted as a sacrifice, and a sacrifice made by a later move of the line credited to the move being judged. His case may be one of these; ask him to check the game again.)*
   - *How:* reproduce with the real engine like `test/helpers/engine.mjs`, find which `brilliantKind` branch fired, tighten it, and add the position as a regression test. Bump `ANALYSIS_VERSION`.
7. **Calibrate move labels, not just accuracy.** The 3.7.1 thresholds for decisive positions (≤60 cp Excellent, ≤150 Good, ≤350 Inaccuracy, else Mistake) are assumptions. So are the Great/Miss magnitudes.
   - *How:* extend the reference collector (`tools/calibrate/collect.mjs`, plus the in-app collector) to save Chess.com's per-move labels, then measure label agreement per class and tune.
8. **Training from his own games.**
   - Endgame practice: positions from his games where a win was not converted, played out against the engine.
   - Opening drill: his repertoire, taken from his games, tested move by move; the explorer (`openingTree`) already has the data.
   - *(Done: time trouble in the Report and Library insights, `18-insights.js`; opening drill = Learn this line, 3.17.0.)*
9. **Hard puzzles are sparse.** Levels 6–10 have only 47 / 20 / 12 / 4 / 5 puzzles.
   - *How:* run `npm run puzzles` much longer (e.g. `--minutes 240`). Better: import a filtered slice of the Lichess puzzle database (CC0), rating ≥ 2000, verified with our engine. Mind the bundle size (store compactly, or load lazily).
10. **Lichess import.** *(Game links done in 3.14.0: `importLichess`.)* A Lichess profile page like the Chess.com one is still open.
    - *How:* use `https://lichess.org/api/games/user/{name}` (NDJSON, CORS-enabled) with the same batch and ETA UI as Chess.com.
11. **Smaller desktop app (Tauri).** Electron is ~65–74 MB and cannot shrink further. Tauri uses Windows' own WebView2 (a few MB).
    - The UI stays; rewrite the desktop shell in Rust: updater, engine bridge, engine download, puzzle-graph window, native dialogs.
    - Needs careful testing on Kasper's PC.
12. **Smaller things.**
    - *(Done 3.17.0: human-like bot, `humanPick`.)*
    - *(Done 3.14.0: keyboard play, move announcements, contrast, lint in CI, `navigator.storage.persist()`.)* Left: `// @ts-check` + `tsc --checkJs`; testing with NVDA/VoiceOver/TalkBack. *(Done: long-press planning marks for WCAG 2.5.7 in 3.17.0; position read-out in 3.15.2.)*
    - Listen to the Wood sounds with Kasper and tune `synth.py` if needed.
    - Phones: lazy-load the puzzle and opening data; profile the first load.
    - *(Polish pass 3.18.0, see HANDOFF-LOG.md.)* Left from that review: phones could put the board coordinates inside the squares (like Chess.com) for a bigger board (a design change, ask first); the disabled tool buttons under an empty board could be hidden until a game is open; CI runs Node 22 while Kasper's PC has Node 26 (both pass).

Fixed since the first handoff: `myNameSet` (names are split on commas only); the Chess.com puzzle data format (now known).

## 8. Working style that has worked

- Make the change, build, run the unit and e2e tests, bump the version, write the changelog, push, check CI. Then give Kasper a short summary.
- Reproduce analysis bugs with the real engine in Node before changing rules (see the `/tmp/repro.mjs` pattern: `loadLogic()` + `nodeStockfish()` + `evaluateUserMove`).
- Be honest when something is unverified (real devices, unofficial endpoints).
- Electron cannot be installed in some sandboxes. The desktop pieces are built so they can be tested without it: `native-engine.cjs` in plain Node, and the page's `window.desktop.engine` bridge faked in Playwright (`test/e2e/v38.test.mjs`).

## 9. Before you finish: write your handoff back

Kasper switches between AI assistants, so whoever works on this next should leave notes for the one after. **When you stop, write `HANDOFF-LOG.md` in the repo root** (add a new dated section at the top, keep the older ones), commit it as Kasper, and push. Include:

- **What you changed**, by version, and *why*: the problem Kasper reported, in his words when possible.
- **What you verified, and how.** Name the tests you ran, and say what was checked on his real PC versus only in a sandbox or emulator.
- **What is unverified or half-done**: files, functions, and what to check next.
- **Anything you learned** that is not in this file: gotchas, failed approaches, measurements, his preferences.
- **Open questions** for Kasper.
- **Updates to this HANDOFF.md** when something here became wrong: paths, versions, the "next" list.

Also tell Kasper in chat, in a few lines, that the notes are written.

