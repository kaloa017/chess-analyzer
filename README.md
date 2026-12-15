<div align="center">

<img src="web/icon.svg" alt="" width="84" height="84">

# Chess Analyzer

**Game Review, puzzles, openings and a sparring bot that run entirely on your own device.**<br>
Stockfish 19 in the browser · accuracy calibrated against Chess.com · no account, no server, no upload.

[![Latest release](https://img.shields.io/github/v/release/kaloa017/chess-analyzer?label=release&color=d9a441)](https://github.com/kaloa017/chess-analyzer/releases/latest)
[![CI](https://github.com/kaloa017/chess-analyzer/actions/workflows/ci.yml/badge.svg)](https://github.com/kaloa017/chess-analyzer/actions/workflows/ci.yml)
[![Web app](https://github.com/kaloa017/chess-analyzer/actions/workflows/pages.yml/badge.svg)](https://kaloa017.github.io/chess-analyzer/)
[![Accessibility: WCAG 2.2 AA](https://img.shields.io/badge/accessibility-WCAG%202.2%20AA-6f42c1)](docs/ACCESSIBILITY.md)
[![License: GPL-3.0-or-later](https://img.shields.io/badge/license-GPL--3.0--or--later-blue)](LICENSE)

[**Open the web app**](https://kaloa017.github.io/chess-analyzer/) &nbsp;·&nbsp;
[**Download for Windows**](https://github.com/kaloa017/chess-analyzer/releases/latest/download/ChessAnalyzer.exe) &nbsp;·&nbsp;
[Single HTML file](https://github.com/kaloa017/chess-analyzer/releases/latest/download/chess-analyzer.html) &nbsp;·&nbsp;
[What's new](CHANGELOG.md)

<br>

<img src="docs/screenshots/review.png" alt="Game Review: the board with its evaluation bar and graph, the scoreboard with accuracy per player, engine lines, and the classified move list" width="920">

</div>

<br>

## Contents

- [Highlights](#highlights)
- [Screenshots](#screenshots)
- [Get started](#get-started)
- [Features](#features)
- [How accurate is it?](#how-accurate-is-it)
- [Privacy](#privacy)
- [Accessibility](#accessibility)
- [Architecture](#architecture)
- [Development](#development)
- [License and credits](#license-and-credits)

## Highlights

<table>
<tr>
<td width="33%" valign="top">

**A full Game Review**<br>
Every move classified (Brilliant to Blunder) and explained in plain English, with the better move, engine lines, threats and a "retry your mistakes" mode.

</td>
<td width="33%" valign="top">

**Accuracy you can trust**<br>
A model fitted to Chess.com's own Game Review scores: on games it never saw, 97 % of scores land within 10 points ([report](calibration/REPORT.md)).

</td>
<td width="33%" valign="top">

**Private by design**<br>
The engine runs on your device and your games stay in its storage. No sign-up, no analytics, no server of its own.

</td>
</tr>
<tr>
<td valign="top">

**Learn from your games**<br>
Your mistakes come back as puzzles on a spaced-repetition schedule, next to generated puzzles and an opening trainer.

</td>
<td valign="top">

**Your statistics**<br>
A library of every analysed game, accuracy trends and insights, plus a Chess.com profile page with ratings, activity calendars and fun statistics.

</td>
<td valign="top">

**Runs everywhere**<br>
Install it as an app on iPhone or Android, run the portable Windows app, or open one HTML file in any modern browser. It works offline.

</td>
</tr>
</table>

## Screenshots

<div align="center">
<img src="docs/screenshots/explanation.png" alt="The Explanation tab: the coach explains a mistake and names the better move" width="452">
<img src="docs/screenshots/puzzles.png" alt="Puzzles: a position from one of your own mistakes, with a hint" width="452">
<img src="docs/screenshots/openings.png" alt="Openings: the catalogue of named lines with the moves of the selected line" width="452">
<img src="docs/screenshots/play.png" alt="Play: a game against the bot, with every move labelled as it is played" width="452">
<br>
<img src="docs/screenshots/phone-review.png" alt="Game Review on a phone" width="220">
<img src="docs/screenshots/phone-puzzles.png" alt="Puzzles on a phone" width="220">
<img src="docs/screenshots/phone-play.png" alt="Play on a phone" width="220">
</div>

## Get started

| Where | How |
|---|---|
| **iPhone / iPad** | Open [kaloa017.github.io/chess-analyzer](https://kaloa017.github.io/chess-analyzer/) in Safari, then *Share → Add to Home Screen*. It runs full screen and offline after the first visit. |
| **Android** | Open the same address in Chrome and choose *Install app* (or *Add to Home screen*). |
| **Windows** | Download [`ChessAnalyzer.exe`](https://github.com/kaloa017/chess-analyzer/releases/latest/download/ChessAnalyzer.exe). It is portable: no installer, nothing else to set up. SmartScreen may warn about an unsigned app (*More info → Run anyway*). |
| **Any browser** | Download [`chess-analyzer.html`](https://github.com/kaloa017/chess-analyzer/releases/latest/download/chess-analyzer.html) and open it in Chrome, Edge, Firefox or Safari. That one file is the whole app. |

Then press **Import game**: paste a PGN or a Chess.com or Lichess game link, or pick one of your recent Chess.com games. The first labels appear within seconds and the deeper pass refines them.

## Features

<details open>
<summary><b>Game Review</b></summary>

- **Stockfish 19 Lite** (WebAssembly), built into the app. A quick pass labels the game in seconds, then a deeper pass refines every move.
- **Move classification** in the style of Chess.com's Classification V2: Brilliant, Great, Best, Excellent, Good, Book, Inaccuracy, Mistake, Miss and Blunder.
- **Explanations in plain English** for each move ("*c6 protects the pawn on b7, which was under attack*"), with the better move named. Moves in the text show a small board preview when you point at them.
- **Accuracy** for both players, a **game rating** estimate, and a report with turning points, time trouble and the strongest and weakest phase.
- **Engine lines** (top three, with arrows on hover), threat arrows, an evaluation bar and a clickable evaluation graph.
- **Retry mistakes:** replay the positions where you went wrong and find the better move.
- **Time per move** from the clock data in the PGN, opening names from the Lichess opening database, PDF export, and share links that carry only the moves.

</details>

<details>
<summary><b>Library and statistics</b></summary>

- Every analysed game is kept on your device, with filters, search and an **opening tree** of your games showing your score and weak spots.
- **Statistics** over all your games: accuracy over time, results per month, blunders per 100 moves and insights (trends, colour, time control, game phases, converting won positions, time trouble).
- **Batch analysis** of hundreds of games at once, with an estimate up front and the time left while it runs.

</details>

<details>
<summary><b>Chess.com profiles</b></summary>

- Any player's public profile: ratings and their history, puzzle rating, recent games to open and review, and "last online" in your own time zone.
- **Activity calendars** in the style of GitHub's contribution graph, a weekday-by-hour chart, and **fun statistics**: streaks, sessions, your luckiest hour, upsets, peaks, nemeses and how your games end.
- Large archives load month by month in the background, without freezing the page.

</details>

<details>
<summary><b>Puzzles</b></summary>

- **Your own mistakes** return on a spaced-repetition schedule until you solve them.
- Puzzles from your games, from any analysed game, or **generated** on the spot, with difficulty from 1 to 10, hints, streaks and a puzzle rating.
- Every puzzle is verified by the engine: one clearly winning solution, with mates handled correctly. A pool of pre-generated puzzles ships with the app.

</details>

<details>
<summary><b>Play and openings</b></summary>

- **Play the bot** at ten levels, from about 400 to over 3000, with every move labelled live. Start from a chosen opening, your own repertoire or any position.
- **Free play and a position editor** with hints and take-backs.
- **Openings catalogue** with all 3,865 named lines of the Lichess opening database: search by name, ECO code or moves, see your own record with each line, and **learn a line** by playing it from memory.

</details>

<details>
<summary><b>Built to fit</b></summary>

- Layouts for desktop, tablet and phone, measured from the real window. On phones the page itself never scrolls, only lists and panels do.
- Light and dark themes, accent colours, interface size, density, text size, board size, sounds, animations and reduced motion.
- Fully usable from the keyboard (*Settings → Keyboard shortcuts*), with a **Back** button that returns to exactly where you were.
- Checks for updates on start (and asks first). Your games and settings are never touched by an update.

</details>

## How accurate is it?

Chess.com does not publish how its accuracy (CAPS2) is calculated, so Chess Analyzer fits its own model to Chess.com's numbers. The reference set is 65 real Chess.com games with Chess.com's Game Review accuracy for both players. The model was fitted on 50 of them with cross-validation; the remaining 15 games (30 player scores) were set aside and never used for fitting or choosing the model.

| On the held-out games | Result |
|---|---|
| Mean absolute error | **4.2 points** |
| Correlation with Chess.com (Pearson r) | **0.966** |
| Within 5 points of Chess.com | 63 % |
| Within 10 points of Chess.com | **97 %** |

For comparison, the published Lichess accuracy formula is off by 10.2 points on average on the same games. The full method, every candidate model and their numbers are in [`calibration/REPORT.md`](calibration/REPORT.md).

> [!NOTE]
> This is an independent approximation, not Chess.com's code. Numbers from a short, shallow search differ more; use depth 16 or more for review-quality results.

## Privacy

There are no accounts, no analytics and no server of its own. The app only goes online when you ask it to:

- the Chess.com public API, when you open a profile or import a Chess.com game;
- Lichess, when you import a Lichess game link;
- GitHub, for the update check (can be turned off);
- the optional native Stockfish download in the Windows app, and Chess.com's move sounds if you choose that sound set.

Everything else, including the engine, your library, puzzles and settings, stays on your device.

## Accessibility

Chess Analyzer aims for **WCAG 2.2 level AA** on desktop and on phones. Every page is checked with [axe-core](https://github.com/dequelabs/axe-core) in both themes and at desktop and phone sizes as part of the automated tests. The board, move list, dialogs and charts are usable with a keyboard and a screen reader, colour is never the only signal, and *Reduce motion* turns off animations. Details and known limits are in [`docs/ACCESSIBILITY.md`](docs/ACCESSIBILITY.md).

## Architecture

The app is plain JavaScript with no framework and no runtime dependencies from the network. The build concatenates the sources and embeds the engine, chart library, opening database and assets into **one self-contained HTML file**, which is also what the Windows app and the website serve.

```mermaid
flowchart LR
  A[PGN or game link] --> B[Parse and replay]
  B --> C[Quick pass<br>every position]
  C --> D[Deep pass<br>Stockfish 19 WASM<br>in a Web Worker]
  D --> E[Per-move features]
  E --> F[Accuracy model]
  E --> G[Move classification]
  G --> H[Explanations]
  F --> I[Review]
  G --> I
  H --> I
  I --> J[(Library<br>IndexedDB)]
```

Accuracy is computed from model-independent per-move features, so a saved game can be re-scored with another model instantly, without running the engine again.

| Path | Contents |
|---|---|
| `src/js/00–09` | chess rules, PGN, scoring, draws, explanations, openings, engine wrapper, analysis pipeline, accuracy models |
| `src/js/10–18` | storage (IndexedDB), Chess.com and Lichess, PDF, share links, puzzles, statistics |
| `src/js/19–33` | interface: board, Review, Library, Chess.com page, charts, settings, Puzzles, Play, Openings |
| `src/styles.css`, `src/index.html` | styles and page shell |
| `calibration/` | reference games, cached engine features and the calibration report |
| `desktop/`, `web/` | the Windows app (Electron) and the installable web app (manifest, service worker, icons) |
| `test/` | unit tests (Node) and browser tests (Playwright) |

## Development

Requires **Node.js 20 or newer** (CI uses 22) and, for the browser tests, Chrome, Edge, Brave or Chromium.

```bash
git clone https://github.com/kaloa017/chess-analyzer.git
cd chess-analyzer
npm ci
npm run build        # writes chess-analyzer.html
```

| Command | What it does |
|---|---|
| `npm run build` | build the single-file app `chess-analyzer.html` |
| `npm run serve` | serve it like the website, with the installable web app, on `localhost:4173` |
| `npm run lint` | lint the combined script |
| `npm test` | unit tests: rules, PGN, scoring, accuracy, puzzles, statistics, and real Stockfish under Node |
| `npm run test:e2e` | browser tests with Playwright, including the axe accessibility checks |
| `npm run desktop` | run the Windows app (Electron) from source |
| `npm run exe` | build the portable `ChessAnalyzer.exe` into `dist/` |

Every change runs lint, the unit tests and the browser tests in CI. **Releases are automatic:** bump the version in `package.json`, `package-lock.json` and `version.json`, add a section to [`CHANGELOG.md`](CHANGELOG.md) (the app shows it as *What's new*) and push to `main`. The Release workflow then builds the HTML file and the Windows app and publishes them, and the website is deployed to GitHub Pages.

Contributions are welcome; see [CONTRIBUTING.md](CONTRIBUTING.md).

## License and credits

Chess Analyzer is free software under the **GNU General Public License v3.0 or later** ([LICENSE](LICENSE)), because the single-file build includes Stockfish, which is GPL-3.0.

It builds on [Stockfish](https://stockfishchess.org/) (via [stockfish.js](https://github.com/nmrugg/stockfish.js)), [Chart.js](https://www.chartjs.org/), the [Lichess opening database](https://github.com/lichess-org/chess-openings) and [country-flag-icons](https://gitlab.com/catamphetamine/country-flag-icons). All third-party components and their licences are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

<sub>Chess Analyzer is an independent project. It is not affiliated with or endorsed by Chess.com, Lichess or the Stockfish team. "Chess.com", "Game Review", "CAPS2" and other names belong to their owners.</sub>
