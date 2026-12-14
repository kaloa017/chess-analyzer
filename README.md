<div align="center">

# ♟ Chess Analyzer

**A free, offline, Chess.com-style game review that lives in a single file.**
Paste a game, get move-by-move coaching, accuracy, a game rating, puzzles from your own mistakes, and a library of everything you have ever analysed. Nothing is uploaded, ever.

[![License: GPL v3](https://img.shields.io/badge/license-GPL--3.0--or--later-blue.svg)](LICENSE)
![Engine](https://img.shields.io/badge/engine-Stockfish%2019%20Lite%20(WASM)-green)
![Offline](https://img.shields.io/badge/works-100%25%20offline-brightgreen)
![Tests](https://img.shields.io/badge/tests-74%20unit%20%2B%2069%20browser-success)

<img src="docs/screenshots/review.png" alt="Game review: board, coach explanation, engine lines and move list" width="900">

</div>

---

## Why

Game-review tools are great, but they live on someone else's server, hide the good parts behind a subscription, and treat your games as their data. Chess Analyzer runs the engine **inside your browser**, stores everything **on your computer**, and is a **single `.html` file** you can keep on a USB stick, email to a friend, or wrap into a Windows `.exe`.

## Features

### Review
- **Stockfish 19 Lite (WebAssembly)**, bundled in the file; two-pass analysis (a quick pass shows labels in seconds, the deep pass refines them).
- **Move labels** in the style of Chess.com's *Classification V2*: Brilliant, Great, Best, Excellent, Good, Book, Inaccuracy, Mistake, Miss, Blunder, with plain-English explanations ("*c6 protects the pawn on b7, which was under attack*") and the **correct move highlighted in green bold italics**.
- **Accuracy** per player with a **CAPS2-style model fitted against real Chess.com accuracies** (cross-validated, see [`calibration/REPORT.md`](calibration/REPORT.md)), plus a **Game Rating** estimate.
- A **compact move list** — one move per line (*Nf5 · Blunder · −0.52*) — with the explanation of the current move in its own tab (<kbd>E</kbd>), insights underneath, and foldable engine lines, scoreboard and report sections.
- **Insights** for each game (unconverted wins, turning point, time trouble, quick errors, strongest/weakest phase…) and across your games.
- Live engine lines (top 3), threat arrows, evaluation bar and graph, keyboard-driven navigation, flip board, drag-and-drop to try your own moves, **"Retry mistakes"** mode.
- **Time spent per move** (from the clock tags in the PGN) next to every move.
- Opening recognition (Lichess chess-openings database), PDF export, share links that carry only the moves.

### Library, Chess.com & statistics
- **Library** of every analysed game with a *move quality per day* chart, filters, and statistics: blunders per 100 moves, most played opening, most accurate game, insights (trend, colour, time control, phases, conversion, time trouble, best/worst openings)… An **Openings** tree of your games with your score and weak spots. Switch to **any account's moves** with one click (recently viewed profiles are offered).
- **Batch analysis** of hundreds of games, picked by number and period (from/to dates, older months are downloaded automatically), with an estimate before you start and the **time left** while it runs; it learns how fast your computer is.
- **Chess.com profile page** (public API): ratings graph, your **puzzle rating** (card + line in the rating graph), recent games to open and analyse, **last online in your own timezone**, and a **Fun statistics** panel (streaks, favourite hours and weekdays, time at the board, upsets, peaks, finishes…).
- A **Back button** (also <kbd>Alt</kbd>+<kbd>←</kbd> and the mouse back button) that returns to exactly where you were, including the game, move and scroll position.

### Play
- **Free play** where every move is labelled live by Stockfish (Best, Inaccuracy, Blunder…), a **position editor** (any position, or a FEN), hints and undo.
- **Play the bot** at 10 levels (≈ 400 to 3000+), running locally, with a chosen opening or your own repertoire; statistics per session, all time and per bot level.

### Openings
- An **Openings page** with all 3,865 named lines of the Lichess opening database: search by name, ECO code or moves, step through a line, see the book moves and your own record with it.
- **Learn this line**: play your side of an opening from memory, with hints after a wrong try; or practise it against the bot.

### Puzzles
- **Review mistakes**: your own mistakes come back on a spaced-repetition schedule until you get them right.
- Three more sources: **randomly generated**, **from your own games**, or **from any analysed game**. Difficulty **1-10**, an Elo-style puzzle rating, hints, streaks and statistics.
- Every puzzle is verified with the engine (a unique, clearly winning solution; mate-in-N handled), and a pre-generated pool ships inside the app.
- Difficulty is this app's own estimate (how deep the engine has to look and how clear the win is), **not** a Chess.com/Lichess puzzle rating.

### Made to be configured
- **Fits any window**: board and panels are measured from the real window size, with automatic interface scaling on big screens and proper tablet/phone layouts.
- A searchable **Settings** page: engine depth & quick presets, themes and accent colours, interface size, density, text size, board size, sounds, animation, reduced motion, puzzle behaviour, accuracy model, start page, settings backup/restore.
- Everything works from the keyboard (see Settings → Keyboard shortcuts).

<div align="center">
<img src="docs/screenshots/puzzles.png" alt="Puzzles" width="440"> <img src="docs/screenshots/library.png" alt="Library" width="440">
<img src="docs/screenshots/settings.png" alt="Settings" width="890">
</div>

## Quick start

### On a phone
Open **https://kaloa017.github.io/chess-analyzer/** in Safari (iPhone) or Chrome (Android) and choose *Add to Home Screen*. It runs full-screen, offline after the first visit, with Stockfish on the phone itself.

### Just use it
1. Download **`chess-analyzer.html`** from the [latest release](../../releases/latest).
2. Open it in Chrome, Edge, Brave or Firefox. That is the whole installation.
3. Click **Import game**, paste a PGN (or pick a game from a Chess.com archive), and wait a few seconds.

### Windows app (`.exe`)
Download `ChessAnalyzer.exe` from the release page. It is a portable, self-contained app: no installer, nothing else needed. Windows SmartScreen may warn about an unsigned app ("More info → Run anyway").
Your data lives in `%APPDATA%\chess-analyzer` and survives updates.

### From source
```bash
git clone https://github.com/kaloa017/chess-analyzer.git
cd chess-analyzer
npm install
npm run build          # writes chess-analyzer.html
```

## Updating
The app **checks GitHub for a newer release every time it starts** (Settings → About & updates; on by default, source `kaloa017/chess-analyzer`) and **asks first**: a dialog shows what changed, with *Download and install*, *Not now*, *Skip this version* and *Stop checking*. The desktop app then downloads the new `chess-analyzer.html`, swaps it in, deletes the old download and reloads. After an update, *What's new* is shown once. The browser version shows a download link instead (a web page cannot replace its own file). You can also press *Check for updates* or use *Update from file…*. Updating never touches your games, reviews, collection, puzzles or settings: they are stored in the browser/app storage, not in the program file.

## Build, test, package

| Command | What it does |
|---|---|
| `npm run build` | `src/` → single-file `chess-analyzer.html` |
| `npm test` | unit tests (rules, PGN, scoring, puzzles, stats, real Stockfish under Node) |
| `npm run test:e2e` | browser tests with Playwright against Chrome/Edge/Brave (clicks, drags, imports, back button, layouts at many sizes…) |
| `npm run desktop` | run the desktop (Electron) window |
| `npm run exe` / `build-exe.bat` | build the portable Windows `.exe` into `dist/` (build on Windows) |
| `npm run puzzles` | grow the pre-generated puzzle pool (`src/data/puzzles-seed.json`) |
| `npm run sounds` | download Chess.com's default sound theme for offline use (not redistributed in this repo) |
| `python3 tools/sounds/synth.py` | regenerate the built-in *Wood* sound set (needs numpy, scipy, ffmpeg) |
| `npm run calibrate:collect` | collect more reference games from Chess.com for the accuracy model |
| `npm run calibrate:analyse`, `calibrate:evaluate` | re-fit and report the accuracy model |

### Releasing
Bump `version` in `package.json`, `package-lock.json` and `version.json`, add a section at the top of `CHANGELOG.md` (the app shows it as *What's new*), and push to `main`. The **Release** workflow sees the new version and builds `chess-analyzer.html` and the Windows `.exe` and attaches both to a GitHub release (which is what the in-app updater reads).

## How it works

```
src/js/0*.js        chess rules, PGN, scoring, draws, explanations, openings, engine wrapper, analysis pipeline
src/js/09-accuracy  accuracy models + Game Rating
src/js/1*.js        storage (IndexedDB), Chess.com API, PDF, share links, puzzles, fun statistics
src/js/2*.js, 30-*  UI: board, review, library, Chess.com page, settings, charts, accuracy lab, puzzles
calibration/        reference games with Chess.com accuracies, cached engine features, REPORT.md
tools/              build helpers: openings, sounds, puzzle factory, calibration
desktop/            Electron shell for the .exe
```

Three independent systems:

1. **Accuracy.** Engine output is turned into model-independent per-move features, so a different model can re-score a game instantly without re-running the engine. The default `caps2` was chosen and fitted against real Chess.com accuracies with cross-validation and a held-out set ([`REPORT.md`](calibration/REPORT.md)). Chess.com publishes no CAPS2 formula; this is an empirical approximation, not a copy.
2. **Move classification.** Chess.com's Classification V2 expected-points thresholds, with documented assumptions for the rating-dependent parts.
3. **Game Rating.** Accuracy compared with typical Chess.com accuracy at the player's rating and time class (1 SD ≈ 300 points, an assumption).

Honest caveat: results from a short, shallow engine search differ from Chess.com's. Use depth 16+ for review-quality numbers; the accuracy numbers are close to Chess.com's, not identical.

## Privacy
No accounts, no analytics, no server. The only network requests are the ones you trigger: the Chess.com public API on the Chess.com page, Lichess when you import a Lichess game link, the optional update check (GitHub), the one-time Stockfish download in the Windows app if you ask for it, and Chess.com's move sounds if you pick the *Chess.com* sound set (the default *Wood* set is built in).

## Contributing
Issues and pull requests are welcome, see [CONTRIBUTING.md](CONTRIBUTING.md). Good first areas: more puzzle themes, translations, more accuracy calibration data.

## License and credits
Released under the **GNU GPL v3 or later** ([LICENSE](LICENSE)), because the single-file build bundles Stockfish, which is GPL-3.0. Third-party components and their licenses are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

*Chess Analyzer is an independent project and is not affiliated with or endorsed by Chess.com, Lichess or the Stockfish team. "Chess.com", "Game Review", "CAPS2" and other names belong to their owners.*
