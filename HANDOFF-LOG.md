# Handoff log

Newest first. Each assistant that works on the project adds a section here before stopping (see HANDOFF.md §9).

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
