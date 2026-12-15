# Handoff log

Newest first. Each assistant that works on the project adds a section here before stopping (see HANDOFF.md §9).

## 2026-12-15 · Claude Code (Opus 5.5), on Kasper's PC · 3.18.6 → 3.18.7, new README

**Release check:** the 3.18.6 Release run failed on a flaky unit test (parallel test files copied the engine into one temp folder, EBUSY on Windows). Fixed in b2f16eb (a temp folder per process); the re-run published v3.18.6.

Kasper sent a Review screenshot from a ~2000 px wide window, plus two complaints:
- "Whats with all this empty space?, and why does the chess board switch posotion?"
- "hovering for the day graph and such are too far away from the cursor" and "still the move evaluations hover dont work?"

**Causes and fixes:**
- **Board jump:** the eval graph's canvas widened the `auto` board column (782 → 1025 px) while it was drawn, so the board moved left and a band opened next to it. Present since at least 3.18.2. Fixed with `contain:inline-size` on `.evalgraph`. The board's flip is intended: his own side (Black) is at the bottom.
- **Hovers far from the cursor:** all due to the interface zoom on big screens (Auto gives 1.15 at 2000×1000, 1.5 at 2560×1400). The move preview was placed at window pixels inside a zoomed page (at 1.5 it opened 280 px right and 280 px below the move, often off screen, which looks like "the hover doesn't work"). Calendar tips had the same bug. Chart.js mapped the mouse to the wrong point (at 1.5: the mouse at 40 % picked the point at 60 %), and clicks on the eval graph went to the wrong move. Fixes: divide by `UI.z` and add a `zoomSafeEvents` Chart.js plugin (HANDOFF §6). On a normal-size window nothing changes (zoom 1).
- These explain his hover reports, but the fix was checked only in Playwright at zoom 1.15 and 1.5, not in the exe on his screen.

**Tests:** new `test/e2e/v3187.test.mjs` (2 tests: the board stays put at 2000×1000; at zoom 1.5 the graph tooltip and click match the mouse, the preview opens next to the move and calendar tips sit above the square). Both fail on 3.18.6 and pass now. Lint 0, unit 85/85, browser 89/89.

**README:** rewritten for the public repo: hero with icon, badges (release, CI, Pages, WCAG, licence), direct download links, highlight grid, screenshots (desktop and phone, taken with the new `tools/readme-shots.mjs`), install table per platform, folding feature sections, the calibration numbers from `calibration/REPORT.md` (held-out MAE 4.2, r 0.966, 97 % within 10 points), privacy, accessibility, a mermaid diagram of the analysis, development commands and credits. The screenshots show the Neo pieces, like the old ones; the piece-artwork question in HANDOFF §7 is still open.

## 2026-12-15 · Claude Code (Opus 5.5), on Kasper's PC · 3.18.5 → 3.18.6

Kasper: "Yes, continue" (to: go after the remaining 0.3–0.7 s pauses).

**Hover question:** mid-way he asked whether the move hover had been removed. It has not. These all behave as in 3.17 to 3.18.5, checked side by side on desktop and with a phone tap:
- previews on moves named in the text;
- the engine-line arrows;
- the graph tooltip;
- the move-list highlight.

Moves inside a suggested line and the move-list rows never had preview pop-ups. He has not said yet which hover he meant (asked by phone notification).

**Measured** (Edge headless, phone 390×844, CPU 4× slower; the longest task):

| Flow | 3.18.5 | 3.18.6 |
|---|---|---|
| Library → Statistics, 326 games, first visit | 0.46 s; ready after 3.8–4.4 s | 0.12 s; ready after 2.4 s |
| Chess.com Ratings & stats, 10,722 games | 0.62 s | 0.09 s |
| Fun statistics, first visit | 0.98 s | 0.15 s |
| Fun statistics, later visit | 0.27 s | 0.12 s |
| Loading All time | 0.15 s | 0.13 s |
| End of an analysis, 240-ply melee (desktop 4×, depth 8) | 39 long tasks after the last pass, longest 0.36 s | 2 (0.12 and 0.14 s) |

In Node at 1× over the 326 saved games: parsing went from 685 to 348 ms, relabelling from 4.3 to 1.3 s, and explanations from 19.9 to 4.5 s.

**Done (3.18.6):** see HANDOFF.md §6 "Statistics without long pauses".
- Library statistics list the reviews and read only the ones needed.
- Faster move helpers (legality checked only where needed), with identical results.
- Charts: each in a task of its own. Big charts and Reduce motion skip the entrance animation.
- Fun statistics are worked out in steps, and the panel keeps its cards while months load. An intermediate build flashed a spinner on every redraw while loading; that was fixed before the release.

**Verified:**
- Lint 0, unit 85/85, browser 87/87.
- New tests:
  - `test/unit/speed-3186.test.mjs`: the new move helpers against the 3.18.5 versions on about 3,500 positions, and PGN facts in slices.
  - `test/e2e/v3186.test.mjs`: 4 tests, all of which fail on the 3.18.5 build.
- Changed tests:
  - v3184: Statistics now lists the reviews instead of reading them all.
  - v3185 and app: they wait for the cards and charts, which now come a task later.
- The "Reading the games…" state and the cards pass axe on desktop and phone.
- Only simulated: no real iPhone or Android. The changes are plain JavaScript with no platform-specific parts.

## 2026-12-14 (late night) · Claude Code (Opus 5.5), on Kasper's PC · 3.18.4 → 3.18.5

Continuing "do as far as you possibly can": the areas the speed audit had not measured.

**Also:** Kasper asked to take `CLAUDE.md` out of the repository. It is no longer tracked (b6ee306) and is in `.gitignore`. It stays on his PC, and Claude Code still reads it there. It remains in older commits; removing it from the history would need a force-push, which his rules forbid.

**Measured** (Edge headless, phone 390×844, CPU 4× slower):
- Memory after opening 30 saved games: the heap stays about 6 MB, with no growth.
- Openings search: about 0.13 s per redraw, settled 0.13 s after the last key.
- `fitLayout`: 0.5 ms; turning the phone gives no long tasks.
- Start-up with the 326-game library: 388 ms, against 366 ms empty.
- Chess.com with a mocked 10,722-game archive: problems, fixed below.

| Chess.com, 10,722 games, phone 4× | 3.18.4 | 3.18.5 |
|---|---|---|
| Loading All time with Fun statistics open | 39.6 s (37.8 s blocked, 60 long tasks) | 1.6 s (0.7 s blocked) |
| Fun statistics, first visit (longest task) | 1.18 s | 0.73 s |
| Fun statistics, later visits | 1.07 s | 0.20 s |
| One Fun statistics pass in Node, first / again | 245 / 232 ms | 188 / 49 ms |

**Done (3.18.5):** see HANDOFF.md §6 "Chess.com statistics with big archives".
- PGN facts are kept per game.
- Move counting is faster, with the same answers on 6,000 PGNs.
- The heavy tabs redraw less often while months load.
- The Stop button keeps its focus.

**Verified:**
- Lint 0, unit 83/83, browser 83/83.
- The new tests are in `test/e2e/v3185.test.mjs`. Both fail on the 3.18.4 build ("drawn 38 times in 4005 ms for 36 months"; the focus is lost).
- Only simulated: no real iPhone. The changes are plain JavaScript with no platform-specific parts.

## 2026-12-14 (night) · Claude Code (Opus 5.5), on Kasper's PC · 3.18.3 → 3.18.4

Kasper: "yes, do as far as you possibly can" (the speed audit's fixes).

**Done (3.18.4):** see HANDOFF.md §6 "Speed (3.18.4)":
- Review: batched layout reads (`afterRender`), the board width from a ResizeObserver, and a cursor-only graph redraw.
- Library: the Games tab without the move rows, `Store.gen()`, `HIST_MEMO`, and yielding.
- Start-up: Chart.js on first use, and the WASM embedded compressed.
- The eval bar animates with `transform`.
- The axe run also found the red loss chip at 4.30:1 in the dark theme. Fixed with `chipInk()`.

**Measured** with the audit's scripts: Edge headless, phone at 390×844, CPU throttled, 3.18.3 against 3.18.4, interleaved.

| Measure | 3.18.3 | 3.18.4 |
|---|---|---|
| Start-up, ready (1×) | 91 ms | 81 ms |
| Start-up, ready (4×) | 438 ms | 385 ms |
| Start-up, first paint (4×) | 208 ms | 180 ms |
| Review, JS per step (phone 4×) | 62.8 ms | 27.7 ms |
| Review, key to frame (phone 4×) | 58.8 ms | 43.8 ms |
| Review, held key (phone 4×) | 24 fps, 44 long tasks per 3 s | 67 fps, 0.5 |
| Review, JS per step (desktop 4×) | 44 ms | 15 ms |
| Review, held key (desktop 4×) | 16 fps | 21 fps |
| Library → Games (1×) | ~156 ms | ~64 ms |
| Library → Games (4×) | 300–574 ms | 330–380 ms |
| Statistics, longest freeze (1×) | 0.53 s | 0.08 s |
| Statistics, longest freeze (4×) | 2.7–2.8 s | 0.33 s |
| Statistics, first visit total (4×) | 3.2 s | 3.4 s |

The extra ~0.2 s on the first Statistics visit is the move read moved off the Games tab. Later visits read nothing.

**Verified:** lint 0, unit 82/82, browser 81/81. The new tests are in `test/e2e/v3184.test.mjs`; v311's eval-bar check now reads the transform.
**Not verified:** a real iPhone (Safari must inflate the engine; DecompressionStream is in Safari 16.4+), Electron.

## 2026-12-14 (late evening) · Claude Code (Opus 5.5), on Kasper's PC · 3.18.2 → 3.18.3

This follows the 3.18.2 session below: it applies the accuracy audit, which reported after 3.18.2 was ready.

**Done (3.18.3, `ANALYSIS_VERSION` 9 → 10):**
- Trades are no longer sacrifices (`pvSacrifice`).
- Mate distances in `moveScores` count from the root.
- `altMate` also compares with the engine's own move.
- Fixed the contradictory texts: "costing about 0%", "lasting edge" for the side that is losing, "(an exchange sacrifice)" for a bishop offer, and "the next best move" when the brilliant move was not the engine's first.
- Comment fix in `brilliantKind`: the mate kind does not need the position to be undecided.

**Checked:**
- The audit's stored engine runs (72 games: the 65 calibration games plus 7 famous ones), re-labelled with HEAD and with the new code. HEAD reproduces the stored labels exactly.

  | Depth | Brilliants | Labels changed |
  |---|---|---|
  | d12 | 11 → 8 | 13 |
  | d16 | 11 → 6 | 27 |
  | d18 | — | 2 |

  - Flagged texts: "0%" went from 79 to 0, "lasting edge" from 51 to 0.
  - The 6 Brilliants left at d16: Opera 16. Qb8+, Immortal 22. Qf6+, Evergreen 21. Qxd7+, Kasparov 36. Bf1, cc:174049756866 21. Rxf7+, h:f46cac026e1f 24. Ne4+.
- `node tools/calibrate/evaluate.mjs --depth 16`: the shipped model's numbers are identical (validation MAE 4.21).
  - The only differences in `results-d16.json` were two retired comparison presets (txclaudes and ginzoh, no longer computed) and digits in the 16th place, so the committed file was kept.
- Lint 0, unit 82/82, browser 78/78.

**Not fixed:** audit findings 4 and 7–10 (HANDOFF.md §7, with the moves to compare in Chess.com's Game Review).

## 2026-12-14 (evening) · Claude Code (Opus 5.5), on Kasper's PC · 3.18.1 → 3.18.2

Kasper: "Fix bug not being able to scroll on a profile page on phone", "The github date thing also seems to only account for the period like the graphs other than the period which is on the dates. Fix this", "Just resume whatever you did before" (the four audit subagents stopped by the usage limit).

**Done (3.18.2):**
- Chess.com profile on phones: `#ccBody` scrolls. Reproduced first: with Profile details open the stats area was 21 px tall at 390×844 and 10 px at 375×667.
- Activity calendar: its own data and months (see HANDOFF.md §6). Before, with Period = Last month, it showed 12 months of squares with one month of games.
- Logic audit (10 findings): fixed the draw reason on time vs insufficient material, bot game history, engine lines on a time cap, daily-game durations, the b-pawn openings search, the 2-field FEN crash, over-specified and long-algebraic SAN, and the puzzle calendar's solved count. Left: the two low en passant items and the minor ones (HANDOFF.md §7).
- UI audit (8 findings): fixed all of them. That is the Elo-tag XSS in the Report (a share link could run script; in the desktop app it could reach `installUpdate`), the Library crash on a missing accuracy, the bot stuck after a pause, Retry on phones (feedback in the bubble, Next after solving), Ctrl/Cmd and Space in the Review shortcuts, stale "Your games" on Openings, the Play controls on small phones, and puzzle keys behind dialogs.
- Perf audit: applied the one-line cut in `captureGain` (03-scoring.js). Values are identical; the worst case went from a 15 s main-thread block to 0.3 s. The rest is in the HANDOFF.md §7 backlog (Review step layouts, Library statistics, Chart.js on first use, compressed engine, eval bar).
- Tests: `test/unit/fixes-3182.test.mjs` (6) plus one engine test; `test/e2e/v3182.test.mjs` (4).

**Verified:** lint 0, unit 81/81, browser 78/78. One 3.18.1 axe check had run while the Puzzles sheet was still sliding in (blended colours); the test now waits for the slide.
**Not verified:** real iPhone (Chromium phone viewports only), Electron.

## 2026-12-14 · Claude Code (Opus 5.5), on Kasper's PC · 3.18.0 → 3.18.1

Kasper: "continue improving the project. Summon some sub agents if needed. Improve general quality and accuracy", then "why does my iOS web app just randomly being completely white and the app not working?"

**Diagnosis, iPhone white screen:** `web/sw.js` fetched the page network-first with `cache: 'no-store'` and no timeout, so every start downloaded all 4.4 MB before anything appeared. On a weak connection, or when iOS relaunches a home-screen app it evicted, that is a white screen until the download finishes or fails, and a 5xx from Pages was shown as the page itself. Second cause: when iOS closed the IndexedDB connection in the background, `openDb()` kept handing out the dead connection.

**Done (3.18.1):**
- sw.js: conditional request (304 when unchanged), the saved copy after 3 s or on error/5xx/offline, the cache rewritten only when the ETag changes, and `'./'` dropped from the install list (it was a second 4.4 MB download). Measured with a local server: the old worker took 15 s on a stuck page and showed a dead 503 page; the new one opened the app in about 3 s in both cases.
- 10-store.js: reconnects after a closed or lost connection (one retry).
- desktop/main.cjs: single instance; redirects only within https chess.com; install-update refuses non-https addresses.
- Accessibility (from an audit subagent): file pickers as buttons; focus ring on filled buttons; `--field` border colour (3:1); aria-selected/aria-pressed and role=group on segmented controls; status messages (`#pgnMsg`, Chess.com errors, analysis results) announced while progress stays quiet; the coach bubble is rewritten only when it changes; phone page headings visually hidden instead of `display:none`; `.page` sections are `role=main`; move-strip labels and `aria-current`; phone sheets inert behind and handing focus back; tab-list arrow keys; a focus keeper for `innerHTML` redraws. See HANDOFF.md §6.
- README refreshed (test counts, releasing, privacy, Openings).
- New browser tests: `test/e2e/v3181.test.mjs` (5: web app start on a hanging/503/offline connection, database reconnect, keyboard, phone sheets/headings/axe, field borders).

**Verified:** lint 0, unit 74/74, browser 74/74 (4.4 min), before the push.
**Not verified:** a real iPhone (simulated in Chromium only); Electron (the binary is not installed here, and downloading it needs Kasper's OK).

**Left:** the accessibility decisions and the unfinished audits listed at the top of HANDOFF.md §7.

## 2026-12-13 (night) · Claude Code (Opus 5.5), on Kasper's PC · 3.17.0 → 3.18.0

Kasper: take over from the previous assistant, run the checks, then "look through the entire project again, and find ways to really polish the project. UI fixes, and much more… if you can't complete give a large list of things needed to be added".

**Setup:** `C:\Users\Kasper L\chess-analyzer` did not exist; cloned it fresh, set the git identity (Kasper / noreply), installed Node via winget (26.15, not 22). Baseline: lint 0, unit 73/73, browser 61/64. The three failures: axe dark + light (the current move's `0.00` in the move list, `#altArrows` under 24 px, and the light theme painted dark for a moment at load), and v312's report summary, which named 12. O-O-O as the brilliant move instead of 16. Qb8+.

**Done (3.18.0):**
- `pvSacrifice`, two false-Brilliant causes. (1) An even trade later in the engine line (Bxf6 gxf6) was counted as a sacrifice when an exchange sacrifice earlier in the line still left the mover behind (12. O-O-O; reproduced with node Stockfish at depth 10). (2) A piece the mover gives up with a later quiet move was credited to the move being judged (10. Nxb5 with the line Nxb5 Na6 O-O-O Rb8 Nd6+ Qxd6 …; found by running the v312 report flow 12 times in the browser: 3 of 12 runs had it). The browser analysis is not deterministic, so this test was flaky before too. After both fixes: node depths 10/12/14/16 (± deep) and 12 of 12 browser runs give only 16. Qb8+. `ANALYSIS_VERSION` 8 → 9; unit tests with the Opera positions.
- Accessibility: `.btn.xs` min-height 24 px; `.mr.cur .val.zero` contrast; the theme head script in `index.html` (no dark flash), which also sets the layout mode `data-w` before the first paint (a phone got the desktop layout until the app's scripts ran; then the Import button faded gold → green, and axe once caught it half-way at 2.8:1); `fitLayout` keeps the mode in `UI.mode` and turns transitions off for the switch frame (`html.wswitch`); new `v318.test.mjs` (both checks fail on a build without the fix); phone dark palette `--bad` #ff7f70 (Delete / losses reached 3.5:1 on the warm greys; axe found it once the Library cards made the button visible). a11y test now also scans Openings, the Library statistics and an opened opening line.
- Top bar: buttons never wrap; `#status` gives way; `fitLayout` compacts the bar in steps (`data-tb` 1–3) only when the menu overflows. Checked over http with the Windows app button at 1000 and 768 px.
- Review: eval-graph placeholder while empty, empty scoreboard strip hidden, move list keeps the current move 30 % from the edges (`scrollWithin(el, keep)`). Phones: button bar pinned above the bottom tabs (`#left::after` spacer), coach bubble clamped (1 line; 2 lines and 76 px on screens ≥ 740 px tall), player name ellipsis instead of overlapping the rating/accuracy; `showTab` scrolls the sheet so the tab card's top border sits under the sticky header's border (it left a 6 px gap that read as a double line).
- Library on phones: saved games as cards (`.savedg`), "Catalogue" tab label; "1 games" plural (`nOf`). Library: a hint under the games list when there are fewer than 3 (`.libhint`, link to the Chess.com page); the opening tree says "Starting position" and shows an explanation instead of an empty tree (no player chosen and no names set → how to pick one; an account without games → `colNoneFor`).
- Contrast on the current move: the a11y scan failed (light theme) only in runs where the engine happened to label move 20 an inaccuracy or worse. A coloured label (or a red/green value) on the `--accent-bg` tinted current row or phone strip chip reached 3.6–4.2:1; forcing each label in every theme × accent × layout found 95 failing combinations, in both themes. `curInk()` / `curInkVar()` (19-motion.js) ink against the tint laid over `--panel` and `--bg`; the move list, grid and strip put `inkKey()` in their redraw keys and a layout-mode switch redraws the open tab. Play's move list (same `.mr.cur` row) uses `curInk()` too and is redrawn on a layout switch. That also fixed an older bug: after switching theme the list kept the old theme's shades (dark-theme red on a light row) until the game was opened again. Three v318 tests (every label forced, in Review and in Play; a theme and a layout switch without a forced redraw); each fails on a build without its fix.
- CSS: two `.wdl` rules overrode each other (the Chess.com "This selection" bar was stuck at 110 px, the Library's inline bar became a block). Now one rule plus `.wdl.wdli` for the inline one.
- Openings: Learn / Analyse / Practise buttons moved above the book moves. Puzzles: "By level" heading, caption under the bars (before the first puzzle: "Solve puzzles to see how you do at each level", like the calendar and rating chart), screen-reader summary.
- Stale "Settings → General" hints → "Library & accounts"; on Chess.com, Library and Openings they are links (`setLink` / `openSettingsAt`).
- Tooling: `npm run serve` (tools/serve.mjs, the site as Pages serves it), `tools/shots.mjs` (screenshots of every page per size/theme), `.claude/launch.json` for the Claude Code preview.

**Verified:** lint 0; unit 74/74; full browser suite 68/68 (on the build before the last small Play change), then on the final build v318 5/5 and the Play and axe files (a11y, v311, v316, v317) 17/17; screenshots of every page at 1400, 1150, 768, 390×844 and 320×568 (dark); the live preview over http at 1000 and 768 px, and at 375×812 (phone layout from the start, no page scroll).
**Only simulated, not on a real device:** all phone changes (Playwright with a mobile viewport and touch, not Safari on the iPhone or Chrome on Android). Still open from 3.17.0: the iPhone top-bar blur and the Android install.
**Found, not changed (Kasper's decision):** `src/assets/pieces.json` is Chess.com's Neo piece artwork, committed and shipped in a public GPL repo; the optional Chess.com sound set streams from Chess.com's CDN. See HANDOFF.md §7 (top).

## 2026-12-13 (late evening) · Claude (claude.ai) · 3.16.0 → 3.17.0

Kasper: the iPhone top bar "should look better" (tappable now, still blurred); Play animations confirmed working; "are there more things to add or improve? Do it"; the Play board shifts on the first move; "add a way to get this as an app for android".

**Done (3.17.0):** Android install (button, one-time offer, steps, manifest shortcuts, Back button), Learn this line, human-like bot levels 1–5 (measured), Play board fixed on phones (+ one-row button tiles, short screens), long-press planning marks (WCAG 2.5.7), fixed top bar for the iOS status bar, narrow-phone tab labels.
**Verified:** unit 73; browser tests app, v311, v312, v316, v317 (4 new tests incl. Android UA + local server), motion, a11y.
**Not verified:** a real Android phone (install dialog was simulated with a fake `beforeinstallprompt`), and whether the fixed bar removes the blur on Kasper's iPhone (iOS behaviour per WebKit's documented sampling, not testable here).

## 2026-12-13 (evening) · Claude (claude.ai) · 3.15.2 → 3.16.0

Kasper asked for: GitHub-style day diagrams and more fun stats; highest accuracy only from games with ≥10 moves; the iPhone home-screen app's analysis sheet top was under the status bar (blurred, untappable); "no animations in Play, and why do the icons look different"; an opening catalogue.

**Done (3.16.0)**
- Activity calendar (games/results/rating/time/accuracy, last 12 months or a year), weekday × hour grid, 12 new day cards, puzzle-days calendar.
- Phone sheet: the desktop `.side{top:62px}` pinned it under the status bar → `html[data-w=phone] #right{top:auto}` + a max-height below the top bar.
- Play: animations work in Chromium (free and bot moves, drag); the likely cause on Kasper's iPhone is **iOS Reduce Motion**, so there is a new setting "Animate even if the device asks for less motion". Play badges now draw the real SVG icons (`drawClsBadge`) instead of text glyphs.
- Openings page (see HANDOFF.md §6).

**Verified:** unit 72; browser tests app 26, v311 6, v312 6, motion 2, a11y 3, v316 4 (incl. axe on the new pages, dark/light, desktop/phone); lint clean.
**Not verified:** on Kasper's iPhone (the sheet fix was simulated with `--sat:59px`; whether Reduce Motion was the cause of "no animations").

 + Kasper's requests · 3.11.1 → 3.15.2

Kasper asked, in order: a mandatory phone board layout (7.5), Project Nighthawk (accuracy/engine/classification audit, WCAG 2.2 AA, EU review), "WCAG 2.2 for desktop UI as well", smooth and unusual animations (pieces, menus), king shake + red square on check, right-click red squares and planning arrows, "real chess noises like chess.com", the iPhone icon bug and green-for-Great chip (screenshot), "the move strip seems to be very buggy", a short human summary on the report, hover/tap move previews with underline, puzzle animations and drag, "is on-device puzzle generation possible" (yes: the Random source), and a whole-project review.

**Releases**
- **3.11.2** phone board: horizontal eval bar above the board, exact centring, 320–430 px checked.
- **3.12.0** motion (`src/js/19-motion.js`): piece lift/glide/landing, knight arcs, knock-over captures, promotion pop, check shake + red square (same red as right-click marks), mated king tilt, inchworm tab ink, card entrance, dialogs; only changed squares are re-rendered (`renderBoard` diffs `data-sig`) so animations survive re-renders. Analysis: `evPosBefore/After` shown everywhere (coach = bar = graph); MultiPV lines shallower than line 1 are `approx` and never used as the second line (`exactLine`). `ANALYSIS_VERSION` 8.
- **3.13.0** "Wood" sound set (`tools/sounds/synth.py`, original, modal synthesis; 3 variants per move sound + playback jitter; `SET.soundTheme` wood|chesscom; sound on by default for new users). Report: "The game in brief" (`gameStory`) + labelled sections. Move references (`hiBest(text, sans, ctx)`, `.mvref`, popover `#mvpop`). Puzzle/Play drag on canvas (`o.drag`), puzzle intro move (`unmoveFen`), wrong move slides there and back. iPhone icon fix (`.ico>svg{width:74%}`), strip cache key includes labels. Engine watchdog (`UciEngine._watch`, `graceMs`), dead engine replaced in `getEngine`.
- **3.14.0** WCAG 2.2 AA: contrast (theme greys, CTA green #567f2f, `inkFor()` for coloured text), "Type a move" field on every board (`attachMoveInput`), live announcements (`announce`), focus outlines, graph role. Privacy section + **Delete all data** (`Store.eraseEverything`), `navigator.storage.persist()`. Lichess game links (`LICHESS_RX`, `importLichess`). Analysis auto-restarts once after an engine death. Chess.com: a month cached while still running is re-fetched after it ends (`validAfter`). PGN: e.p., en dashes, figurines, clear errors for Chess960 / null moves. `npm run lint` (tools/lint.mjs) in CI.

- **3.15.0–3.15.2** the report summary says "you" in your own games; report columns spaced; the evaluation graph's label describes the game in words; the phone sheet scrolls the chosen tab to its top; "turning point" only when the balance changes (`band()`); D / `?` reads the whole position aloud (`describePosition`). Final report: `docs/NIGHTHAWK-REPORT.md` (also in the claude.ai Project).

**Verified (how)**
- Unit 69, browser tests: app 26, v32 7, v38 6, v311 6, v312 6, motion 2, a11y 3 (56) — all passing; lint clean.
- `test/e2e/a11y.test.mjs`: axe-core, WCAG 2.2 AA tags, every page, dark + light, 1400×900 + 390×844: no violations. Tab walk on every page: every focused element shows an outline and is not covered.
- Accuracy: controlled games with the real engine (self-play ≈99–100, random ≈30, injected inaccuracies/mistakes/blunders lower it as expected). **`matedCap: 50` was questioned and kept on evidence:** on the 19 sides in the 65 reference games that faced a forced mate, MAE vs Chess.com is 3.98 with the cap and 7.00 without (all games: 4.02 vs 4.46). Chess.com itself scores moves while being mated harshly. Don't remove it.
- Sounds: decoded in Chromium, analysed (onset, decay to −40 dB ≈ 180 ms for moves, spectral centroid ≈ 1.0–1.8 kHz). **Nobody has listened to them yet**; ask Kasper.
- Performance: ready in 0.22 s (desktop) / 0.67 s (4× CPU throttling); layout shift over a whole game 0.003 (desktop), 0 (phone).

**Not verified**
- iOS Safari (icon fix, `:has()`, drag on canvas), a real phone, the released exe, NVDA/VoiceOver, Lichess against the live server (tested with a mocked endpoint only).

**Open for Kasper / next steps**
- Do the Wood sounds sound right? Tune `tools/sounds/synth.py` (pitch/brightness/decay per sound) if not.
- Planning arrows need right-drag (WCAG 2.5.7 gap, documented in `docs/ACCESSIBILITY.md`).
- `docs/EU-COMPLIANCE.md`: whether the Norwegian ICT regulation applies to a hobby project needs a legal answer; consider the update check off by default on the web build.
- Lichess *profile* import (like the Chess.com page): `https://lichess.org/api/games/user/{name}` (NDJSON).

## 2026-12-11 · Claude (claude.ai), from CLAUDE-UI-HANDOFF.md · 3.10.2 → 3.11.1

Kasper added mid-task: **"Phone UI is unacceptable, there shouldn't be any vertical scrolling."** That rule now covers every phone page.

**Changed (before → after, Chromium phone emulation)**
1. **Empty Review on phones.** Before, the PGN box was at y=956, below the screen. After, the quick start replaces the empty board: PGN box at y=110, Analyse at y=185–221, at 390×844 and 320×568. Typed text survives resizes (the element is moved, not re-rendered), and it comes first in focus order.
2. **Open file….** Before: two clicks, through the Import dialog. After: it opens the picker directly. Cancel changes nothing. One game opens directly. Two games and an invalid file open the dialog, with the chooser or a readable message. The same file works twice.
3. **Chess.com profile on phones.** Before: tabs at y=577, Games at y=681, first Review below the screen. After: tabs at y=266 and the first Review at y=386–422. Name, flag and a ratings strip stay visible; the rest is under **Profile details** (state kept in `CCV.detOpen`), and the games scroll inside the page.
4. **Settings on phones.** Before: an 11-chip strip and a 7,064 px page. After: a **Jump to section** dropdown showing one section at a time; the page doesn't scroll, search spans all sections, and the desktop sidebar is unchanged.
5. **Play/Puzzles data actions.** Reset and delete are under a closed **Manage training data**. The Play reset isn't rendered while you edit a position (and isn't bound when missing). Confirmations are unchanged.
6. **One screen on phones (Kasper's rule).**
   - Review with a game: before 1,706 px; after 844, where the move list, report, lines, tools and graph moved into a ☰ sheet.
   - Puzzles: 1,574 → 844, with "Options & record" in a sheet.
   - Play: 1,354 → 844, with "Moves & statistics" in a sheet, the bot settings folded, and the buttons in one swipeable row.
   - Library, Chess.com and Settings scroll inside the page.
   - Checked at 390×844, 375×667 and 320×568.
7. **Bug fixed:** when the window switched to phone width with a game open, the phone action bar stayed empty until the next move.

**Verified**
- 59 unit and 44 browser tests. The new `test/e2e/v311.test.mjs` covers the handoff's scenario table plus the one-screen checks.

**Not verified**
- A physical phone, iOS Safari (it relies on `:has()`, Safari 15.4+), and the packaged exe.
- Light theme on the new sheets.
- A keyboard-only walkthrough beyond the DOM-order check.

**Open questions for Kasper**
- Is internal scrolling acceptable for long lists (Settings sections, Library, games)? They can't fit one screen; only the page itself is locked.
- On a 320×568 phone, Play-the-bot's board gets small (140 px).

## 2026-12-11 · PGN edge cases · 3.10.2

- Reproduced legal moves being joined across comments and variations, wrong move numbers for a Black-to-move FEN at move 42, and an overnight timestamp built from one day's date and the next day's time.
- Parsed plies now retain the position's full move number (`full`); `ply` remains the index within the imported game. Review labels, exports and newly generated library rows use `full` for display. Existing stored rows have not been migrated.
- Fixed one-sided accuracy PGN export and minute rollover in move-time labels. Covered parsing, exports and history with unit tests; checked the desktop grid and 390 px move strip in Chromium. No changes to engine scoring or classifications.

## 2026-12-11 · UI and game-loading fixes · 3.10.1

- Fixed stale account and archive responses, late results after Stop, and Quick Start skipping playable games after a variant-only month. Its All games link now returns to the configured player's Games tab.
- Corrected phone light-theme navigation contrast, added country table column labels and compact phone layout, stopped off-tab country lookups, and corrected the night-game description to match the finish timestamps.
- Checked navigation at desktop and phone widths, the country table at 320 px, and account routing in Chromium. Passed 57 unit and 39 browser tests, including delayed-response and cancellation cases. Physical phone and packaged executable not tested in this pass.

## 2026-12-11 · GitHub Copilot CLI (Claude Opus 5.5), on Kasper's PC · 3.9.1 → 3.10.0

**Changed**
- Kasper: "Also add in fun stats the amount of times you have played against different countries".
  - Fun statistics → **Opponents by country**: games, distinct players, W/D/L and score per country, with flags; top 12 then "Show all".
  - Chess.com games have no country, so each opponent's profile is fetched once (serial, `ccClient.country`, 30-day IndexedDB cache). The table fills in live with a progress counter; errors show a Try again button. Logic: `ccCountryStats` (16-funstats.js); UI: `renderCountries`/`ccLoadCountries` (24-chesscom.js).
- Chess.com puzzle graph in the exe (`cc-puzzle-stats`, desktop/main.cjs) was **broken in real Electron** (always timed out). Fixes: load `about:blank` before using the debugger (it never answers otherwise), read the body via the `Fetch` domain (`Network.getResponseBody` lost it sometimes), ignore the Cloudflare-reload rejection of `loadURL`, timeout 25 → 40 s, and ask for `TIME_WINDOW_ALL_TIME` instead of the page's 90 days (hikaru: 3 → 76 points). `parseTacticsChart` drops the 1969-12-31 placeholder point.

**Verified (on Kasper's PC, Windows, Node 24)**
- 57 unit + 37 e2e tests pass (new: country unit test; e2e checks the Norway row in the mocked Chess.com test).
- Real Electron 33 (`electron .` with a temp `--user-data-dir`, driven via playwright-core `connectOverCDP`): puzzle history via preload/IPC for several users, repeated calls; native engine detected; **3.9.1 engine download via net.fetch works** (uninstall → download 24 s → bestmove from the engine).
- Country table with live Chess.com data in Electron (hikaru: 50 countries; ~180 ms per opponent lookup, so ~1–2 min the first time for 400+ opponents).
- Kasper already had 3.9.0 exe installed with the engine downloaded at 09:25 today, so the ENOTFOUND was not permanent.

**Not verified**
- The released 3.10.0 exe itself (built by CI) — only the source run in Electron.
- Headless Brave and curl get 403 from api.chess.com on this PC (Cloudflare); the normal app/Electron works. Node's fetch works.

**Learned**
- `%APPDATA%\chess-analyzer\` is the data folder for both the exe and `npm run desktop` here (HANDOFF said `Chess Analyzer`).
- In a throwaway Electron script, closing the last window quits the app, which makes the next window's loads fail with ERR_FAILED — keep a window alive or handle `window-all-closed`.

**Open questions for Kasper**
- Still the wrong "Brilliant" PGN.
- Should the country lookup also run for very large selections (e.g. "All" with thousands of opponents), or be capped / started by a button?

## 2026-12-10 → 2026-12-11 · Claude (claude.ai) · 3.7.0 → 3.9.1

**Changed**
- 3.7.0–3.7.1
  - Chess.com puzzle rating in the profile graph, and a Moves column in the profile games list.
  - "Best" was given to almost any move once a side was 10+ pawns ahead: win-% saturates and scores were capped. Now only the engine's move (or an equal one) is Best, and decisive positions are graded by raw centipawn loss.
- 3.8.0. Kasper: "annoying to use, too much scrolling".
  - The empty Review page shows a quick start (latest Chess.com games, recent reviews, paste PGN, Ctrl+V), and there is no import pop-up at start.
  - The Chess.com page has tabs with Games first and a side column; the whole row and a big Review button open a game.
  - Right-click arrows and highlights like Chess.com.
  - Native Stockfish in the exe; a "Windows app" download button on the website.
- 3.8.1, bug hunt:
  - The exe had shipped without the engine: the asset name changed to `stockfish-windows-x86-64-universal.zip`.
  - Fixed the phone games table, PGN splitting without blank lines, promotions written as `a8Q`, and a clear warning when a PGN move can't be read.
- 3.9.0. Kasper: "how big the exe is".
  - The exe went 144 → 65 MB: the engine is downloaded on request into `<userData>/engine` instead of bundled.
  - Trimming the locales and maximum compression gave no measurable gain.
- 3.9.1. Kasper's PC failed with `getaddrinfo ENOTFOUND api.github.com`.
  - The download now uses Electron `net.fetch` (Chromium network stack) and retries once.
  - Added **Choose a file…** (install from a downloaded .zip or .exe).

**Verified**
- Unit tests (56) and browser tests (37) at 1400×900 and 390×844 (emulated).
- A linter pass over the combined bundle, a click-through of every page, a fuzz of 300 random games through the PGN parser, and edge-case games.
- The engine installer in plain Node against a fake release server and the real GitHub API; the desktop engine path through a faked `window.desktop.engine` bridge running a real UCI process.
- A local Windows exe build (electron-builder) to measure its size.

**Not verified on Kasper's PC**
- The 3.9.1 engine download (net.fetch) and Choose a file….
- The hidden-window Chess.com puzzle graph (`cc-puzzle-stats`).
- The real Electron app was never run here (it can't be installed in the sandbox).

**Learned**
- The official Stockfish Windows release is now a single "universal" exe (103 MB; 7 CPU variants plus one embedded network).
- The Electron runtime is ~65–74 MB compressed, and that's the floor.
- The full e2e suite takes more than 10 minutes, so run the files separately.
- WebFetch and other direct requests to Chess.com's internal services were refused in this environment. The real data shape was taken from the network log of Kasper's own browser pane.

**Open questions for Kasper**
- The PGN and move of the wrong "Brilliant".
- Whether he wants sync between phone and PC, and how (a file in OneDrive or a QR transfer).
