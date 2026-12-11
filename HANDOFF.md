# Handoff: Chess Analyzer (for an AI assistant taking over)

Owner: **Kasper** (GitHub `kaloa017`). He writes short messages, often in Norwegian, and expects you to decide and execute rather than ask many questions.

## 1. Where the code is

- GitHub: https://github.com/kaloa017/chess-analyzer (public, GPL-3.0, branch `main`)
- Clone: `git clone https://github.com/kaloa017/chess-analyzer.git`
- Web app (GitHub Pages): https://kaloa017.github.io/chess-analyzer/
- Releases (exe + single HTML): https://github.com/kaloa017/chess-analyzer/releases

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
src/js/2*-3*.js        UI: 20-ui-core  21-review  22-retry  23-collection (Library)  24-chesscom (profiles)
                       25-settings  26-charts  27-calibration  28-puzzles  29-play (bot)  30-app (startup, updater)
src/assets/            stockfish, flags.json, openings, puzzles, icons
desktop/               Electron main.cjs / preload.cjs (IPC: updates, native dialogs, fetch-json for chess.com callbacks)
web/                   manifest, service worker sw.js, icons (copied into the Pages site)
test/unit/*.test.mjs   node:test, logic only
test/e2e/*.test.mjs    Playwright (playwright-core) against the built HTML with a local Chromium-type browser
tools/                 openings compiler, puzzle factory, sound fetcher, accuracy calibration
calibration/           Chess.com reference data + REPORT.md for the accuracy model
CHANGELOG.md  version.json  package.json
```

Ignored and never committed: `node_modules/`, `dist/`, `backup/`, `chess-analyzer.html` (build output), downloaded sounds.

## 4. Build, test, run

Node 22 is recommended (CI uses it; older Node on Windows doesn't expand the test globs).

```
npm ci
npm run build        # -> chess-analyzer.html (open it directly in a browser)
npm test             # unit tests (fast)
npm run test:e2e     # browser tests; needs Brave/Chrome/Chromium/Edge, or set BROWSER_PATH
npm run desktop      # run in Electron
npm run exe          # Windows portable exe -> dist/ChessAnalyzer.exe
```

All unit and e2e tests must pass before pushing (currently 56 unit, 37 e2e). The full e2e run takes over 10 minutes; run the files one at a time if your tool has a time limit.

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

- **Accuracy must stay matched to Chess.com.** The CAPS2-fit model hit an exact match on Kasper's games. Don't change `03-scoring.js` / `09-accuracy.js` without re-running the calibration (`npm run calibrate:*`) and comparing.
- Win-% is capped at ±10 pawns (`MATE_CP = 1000`). Classification in decisive positions uses the raw centipawn loss (`rawCpLoss` / `decisiveScores`, added in 3.7.1).
- "Best" is only the engine's move or an equally scored one.
- Brilliant rules are in `brilliantKind` (05-explain.js). They are never brilliant when escaping check, with ≤3 legal moves, or for material that is lost anyway.
- Phone layout is selected by `html[data-w=phone]`, styled like the Chess.com app. Use the safe-area variables `--sat/--sar/--sab/--sal`. Don't use `scrollIntoView` (it jumps the page); use `scrollWithin()`.
- Canvas rings use `TAU` + `fill('evenodd')`. Earlier attempts drew broken rings.
- Desktop engine: not bundled (it doubled the exe). `installEngine()` in `desktop/native-engine.cjs` downloads the official Stockfish Windows build (universal, then older per-CPU names) from the GitHub release into `<userData>/engine` when the user clicks Download (Settings → Engine, or the offer on the empty Review page). `createHost` spawns it; the page reaches it through `window.desktop.engine` (IPC). `createEngine` prefers it unless the user picked an engine (`SET.engineChosen`) and falls back to Lite. Reviews on it use `SET.depth + NATIVE_EXTRA_DEPTH` (4). Test without Electron via `CA_ENGINE`/`CA_ENGINE_ARGS` (see test/e2e/v38.test.mjs). The exe keeps only the en-US Chromium locale (maximum compression was measured: no gain). Electron itself is ~74 MB compressed; only a switch to Tauri would shrink the exe further.
- Planning marks (right-click arrows/squares) live in `makeMarks()` in 20-ui-core.js and are attached to the review, puzzle and play boards.
- Chess.com puzzle history in the desktop app: a hidden window loads `chess.com/member/<user>/stats/puzzles` and reads the `GetPuzzlesStats` response it receives (`cc-puzzle-stats` in main.cjs); parsed by `parseTacticsChart`.
- The Chess.com public API has no puzzle-rating history. The app reads the unofficial `https://www.chess.com/callback/tactics/stats/{user}/chart?daysAgo=N`. The browser may block this (CORS); the Electron IPC `fetch-json` is the fallback and only allows `chess.com/callback/` URLs.
- Respect licences: GPL-3.0 app; Stockfish GPL; flags from country-flag-icons (MIT); see THIRD_PARTY_NOTICES.md. Don't commit Chess.com's sounds or other copyrighted assets.
- Keep everything offline-capable: no runtime CDNs. Assets get embedded by `build.mjs`.

## 7. What needs improvement (and how)

Ordered roughly by value.

1. **Verify the Chess.com puzzle-rating graph with real data (3.7.0).** The response format of the unofficial chart endpoint was never seen; the parser (`parseTacticsChart` in 11-chesscom.js) guesses common shapes.
   - *How:* in the desktop app, open a profile and log the raw JSON. Adjust the parser and add the real shape to the unit test.
   - If the web/phone version is blocked by CORS, either accept "desktop only" or add a tiny optional proxy (not on by default).
2. **Wrong "Brilliant" reported by Kasper.** Still waiting for him to send the PGN and the move.
   - *How:* reproduce with the real engine like `test/helpers/engine.mjs`, find which `brilliantKind` branch fired, tighten it, and add the position as a regression test. Bump `ANALYSIS_VERSION`.
3. **Calibrate move labels, not just accuracy.** The 3.7.1 thresholds for decisive positions (≤60 cp Excellent, ≤150 Good, ≤350 Inaccuracy, else Mistake) are assumptions. So are the Great/Miss magnitudes.
   - *How:* extend the reference collector (`tools/calibrate/collect.mjs`, plus the in-app collector) to save Chess.com's per-move labels, then measure label agreement per class and tune.
4. **Hard puzzles are sparse.** Levels 6–10 have only 47 / 20 / 12 / 4 / 5 puzzles.
   - *How:* run `npm run puzzles` much longer (e.g. `--minutes 240`). Better: import a filtered slice of the Lichess puzzle database (CC0), rating ≥ 2000, verified with our engine. Mind the bundle size (store compactly, or load lazily).
5. **Real-device testing.** The exe and the iPhone home-screen app were only tested in emulated sizes and CI.
   - *How:* ask Kasper for screenshots of the phone review, swipe, Dynamic Island area, the update dialog in the exe, and the typing in Electron.
6. **Bug: `myNameSet` splits player names on spaces** (names with spaces break "my side" detection). Split only on commas.
7. **Performance on phones.** One 4 MB HTML plus single-threaded WASM Stockfish.
   - Lazy-load puzzles and openings data.
   - Show depth presets tuned for phones.
   - Profile the first load time.
8. **Lichess import.** Only Chess.com and PGN are supported. `gameIdentity` already knows Lichess ids.
   - *How:* use `https://lichess.org/api/games/user/{name}` (NDJSON, CORS-enabled) with the same batch and ETA UI as Chess.com.
9. **Code health.**
   - Large UI files (21-review.js, 24-chesscom.js) could be split.
   - Add `// @ts-check` + JSDoc and run `tsc --noEmit --checkJs` in CI to catch mistakes.
   - Add a lint step.
10. **Bot (Play page).** Elo-limited Stockfish feels engine-like at low levels.
    - *How:* add human-like move choice, e.g. sampling from MultiPV weighted by level, occasional blunders at low levels, and time-use simulation.
11. **Accessibility.** Keyboard play on the board, screen-reader move announcements, and colour-blind-safe label colours.
12. **Data safety.** Everything is in IndexedDB.
    - Remind users to export a backup (Settings has backup/restore); maybe an auto-export reminder.
    - Ask for persistent storage (`navigator.storage.persist()`).

## 8. Working style that has worked

- Make the change, build, run the unit and e2e tests, bump the version, write the changelog, push, check CI. Then give Kasper a short summary.
- Reproduce analysis bugs with the real engine in Node before changing rules (see the `/tmp/repro.mjs` pattern: `loadLogic()` + `nodeStockfish()` + `evaluateUserMove`).
- Be honest when something is unverified (real devices, unofficial endpoints).
