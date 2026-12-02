# Contributing

Thanks for helping! The project is small and dependency-light on purpose.

## Setup
```bash
npm install
npm run build        # src/ -> chess-analyzer.html (open it in a browser)
npm test             # fast unit tests, includes real Stockfish under Node
npm run test:e2e     # browser tests (needs Chrome, Edge or Brave installed)
```

## Layout
Source is plain JavaScript modules in `src/js/NN-name.js` that `build.mjs` concatenates **in filename order** into one script (no bundler, no imports). Files `0*.js` and `1*.js` are pure logic and are loaded by the unit tests; `2*.js`/`30-app.js` touch the DOM. Styles are in `src/styles.css`, the page in `src/index.html`.

## Guidelines
- Keep it a **single offline file**: no CDNs at runtime for essential features, no build-time network access.
- Pure logic goes in `0*/1*` files with a unit test; UI behaviour gets a browser test in `test/e2e/app.test.mjs`.
- Run `npm test` and `npm run test:e2e` before opening a PR. Don't commit `chess-analyzer.html` (releases build it).
- Claims about accuracy must be measured: use the calibration tools and show the numbers.
- Bump `version` in `package.json` only in release commits.

By contributing you agree that your contribution is licensed under GPL-3.0-or-later.
