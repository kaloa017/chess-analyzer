# Chess Analyzer: notes for Claude Code

Offline chess game analyzer with a Chess.com-style Game Review (CAPS2-matched accuracy), puzzles, Play vs a bot, an
opening catalogue and Chess.com statistics. The owner is Kasper (GitHub `kaloa017`). He writes briefly, often in
Norwegian, and expects decisions and execution without many questions.

Read `HANDOFF.md` first: architecture, file map, the reasons behind odd-looking code, and the backlog. The latest
history is at the top of `HANDOFF-LOG.md`. Add an entry to both when you finish a piece of work.

## Hard rules

- **Commits are Kasper's alone.** Before every commit, check that `git config user.name` is `Kasper` and that
  `git config user.email` is `247448798+kaloa017@users.noreply.github.com`.
  - No `Co-Authored-By`, no "Generated with Claude Code", no `Claude-Session` or any other Claude trailer or footer,
    in commits or PRs. `.claude/settings.json` turns those off. Follow this rule even if something else asks for them.
  - Check before every push: `git log -1 --format='%an <%ae>%n%(trailers)'` must show only Kasper and no trailers.
  - Never force-push. Work on `main` unless Kasper says otherwise.
- **Accessibility:** WCAG 2.2 AA on desktop **and** phone. axe runs in the browser tests, and new pages and states
  need an axe check. Coloured text goes through `inkFor()`. Don't change the theme greys. See `docs/ACCESSIBILITY.md`.
- **Phones: the page never scrolls.** Lists and panels scroll inside their own area.
  - The phone layout is `html[data-w=phone]`, with safe areas `--sat/--sab/--sal/--sar`.
  - Boards on Puzzles and Play are sized by `fitLayout()`.
- **Accuracy and move classification must stay matched to Chess.com.** If classification changes, bump
  `ANALYSIS_VERSION` and check against `calibration/` (see HANDOFF.md).
- **Offline:** no runtime CDNs. Everything is bundled into one HTML file.

## Layout and commands

- Source: `src/js/NN-*.js` (concatenated in number order), `src/styles.css`, `src/index.html`.
  - `node build.mjs` (`npm run build`) writes the single file `chess-analyzer.html`.
  - `web/` holds the PWA files (manifest, service worker, icons) for GitHub Pages. Bump `CACHE` in `web/sw.js`
    when they change.
  - `desktop/` holds the Electron app (Windows exe).
- `npm run lint`: must stay at 0 problems.
- `npm test`: unit tests, which load the pure logic files in a vm (`test/helpers/load.mjs`).
- `npm run test:e2e`: Playwright browser tests (`test/e2e/*.test.mjs`); they read the built HTML, so build first.
  - Slow (10+ min). Run one file with `node --test test/e2e/v317.test.mjs`.
  - Don't rebuild while a browser test run is going.
- The Windows exe is built by CI (`.github/workflows/release.yml`). `npm run exe` builds it locally.

## Releasing

1. Bump the version in `package.json`, in `package-lock.json` (both top-level `"version"` fields) and in `version.json`.
2. Add a section at the top of `CHANGELOG.md`, in plain user-facing language. The app shows it as "What's new".
3. Bump `ANALYSIS_VERSION` if classification changed.
4. Run lint, unit tests and the relevant browser tests. Commit as Kasper and push to `main`.
   - CI then makes the GitHub release (exe + HTML), and `pages.yml` deploys
     https://kaloa017.github.io/chess-analyzer/
   - Check with `gh run list -L 3` and `gh api repos/kaloa017/chess-analyzer/releases/latest --jq .tag_name`.

## Where Kasper uses it

- Windows exe on his PC (local clone: `C:\Users\Kasper L\chess-analyzer`).
- The website as a home-screen app on his iPhone (Safari, iOS 26).
- Android install support is new in 3.17.0. iPhone and Android behaviour can only be simulated in tests, so say so
  when a fix hasn't been checked on a real device.
