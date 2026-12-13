# Third-party notices

| Component | Use | License |
|---|---|---|
| [Stockfish](https://github.com/official-stockfish/Stockfish) 19 via [stockfish.js](https://github.com/nmrugg/stockfish.js) 19.0.1 (Lite, single-threaded WASM) | chess engine, embedded in the built file (`src/assets/stockfish-19-lite.*`) | GPL-3.0 |
| [Stockfish](https://github.com/official-stockfish/Stockfish) (official native Windows release) | desktop engine; not part of the exe or this repository: downloaded once at the user's request from the official GitHub release into the app's data folder (`<userData>/engine`) | GPL-3.0 |
| [Chart.js](https://www.chartjs.org/) 4.6.2 | charts (`src/assets/chart-4.6.2.umd.min.js`) | MIT (`src/assets/chartjs-LICENSE.md`) |
| [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings) | opening names (`src/data/openings-*.tsv`) | CC0 (`src/data/OPENINGS-LICENSE.txt`) |
| [Playwright](https://playwright.dev/) (dev) | browser tests | Apache-2.0 |
| [Electron](https://www.electronjs.org/), [electron-builder](https://www.electron.build/) (dev) | Windows `.exe` | MIT |

Because the distributed single-file build contains Stockfish (GPL-3.0), the project as a whole is distributed under GPL-3.0-or-later. The corresponding source of Stockfish is available at the links above; this repository contains the complete source of the application.

Chess.com's accuracy values used for calibration (`calibration/reference/`) are numbers shown by Chess.com for publicly visible games and are used only to fit an independent approximation. Chess.com's sound files are not included in this repository; `npm run sounds` downloads them for personal use. The built-in *Wood* sounds (`src/assets/sounds/wood/`) are this project's own, synthesised by `tools/sounds/synth.py`, and are covered by the project's licence.

## country-flag-icons
Country flags on the Chess.com profile page: [country-flag-icons](https://gitlab.com/catamphetamine/country-flag-icons) by catamphetamine, MIT License (see `src/assets/flags-LICENSE.txt`).
