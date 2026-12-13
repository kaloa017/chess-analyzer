# Accessibility (WCAG 2.2 AA)

Target: WCAG 2.2 level AA on desktop and phone layouts, in both themes. This is a self-assessment by the developers,
not a certification or an audit by an independent body.

## Automated checks (verified, 13 Dec 2026, version 3.14.0)

`test/e2e/a11y.test.mjs` runs [axe-core](https://github.com/dequelabs/axe-core) 4.x with the tags
`wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa` on every page:

- Review (empty; Moves, Explanation, Report and Method tabs with a game open), Library, Chess.com, Puzzles, Play,
  Accuracy lab, Settings, and the Import dialog;
- at 1400×900 (desktop) and 390×844 (phone);
- in the dark and the light theme.

Result: **no violations**. Automated tools find only part of the possible problems, so the manual checks below matter.

## Fixed in 3.14.0

| Criterion | Problem | Fix |
|---|---|---|
| 1.4.3 Contrast (minimum) | Faint text (move numbers, hints) 2.7:1; white text on green buttons 2.4:1; classification colours as text (e.g. light green on the white coach bubble 2.25:1, yellow on the light theme 1.5:1) | Grey levels raised to ≥4.5:1 on their backgrounds; button green #81b64c → #567f2f (4.7:1); `inkFor()` darkens/lightens a label colour only as far as needed for 4.5:1 on its surface, keeping the hue; on the highlighted current move (tinted with `--accent-bg`) `curInk()` inks for the tinted row, and lists redraw on a theme or layout change (3.18.0) |
| 2.1.1 Keyboard | Boards could not be used without a mouse (no moves in Review, Puzzles or Play) | A "Type a move" field on every board (Tab to it; SAN like `Nf3`, `O-O`, `e8=Q` or coordinates like `g1f3`) |
| 4.1.3 Status messages | Moves made by the opponent / bot and moves stepped through were not announced | A polite live region announces them ("Your opponent played Nf6", "12. Nf3, best.") |
| 2.4.7 Focus visible | Links, table rows, folding headings and other focusable elements had no focus indicator | A 2 px accent outline on everything that can take focus |
| 4.1.2 Name, role, value | The evaluation graph had a label but no role | `role="img"` with a descriptive label |
| 2.1.1 Keyboard | The Accuracy lab's per-game list scrolled but could not be reached by keyboard | Made focusable as a labelled region |
| 1.4.13 Content on hover | (New in 3.13.0) move previews | Dismissible with Esc, stays open while the pointer is on it, opens on focus too |
| 2.3.3 Animation from interactions | (3.12.0) piece and interface motion | Off with Settings → Reduce motion or the system setting |

## Manual checks done

- **Keyboard:** Tab through every page (script: every focused element has a visible indicator and is not covered by
  sticky bars or sheets). Review navigation: ← → Home End, Space, F, T, A, E, Esc; boards: the "Type a move" field.
- **Reflow (1.4.10):** phone layouts at 320, 375, 390 and 430 px wide without horizontal scrolling
  (`test/e2e/v311.test.mjs`).
- **Target size (2.5.8):** included in the axe run (`target-size`).
- **Reduced motion:** with it on, no scripted animation runs (`test/e2e/motion.test.mjs`).
- **2.5.7 Dragging movements (fixed in 3.17.0):** moves work with click-click, and planning marks no longer need a
  right-drag: long-press a square, then tap another square (arrow) or the same one (mark). This also works with a finger
  and is announced to screen readers (`test/e2e/v317.test.mjs`).

## Known gaps / not verified

- **Screen readers:** not tested with NVDA, JAWS, VoiceOver or TalkBack. The board is described by its label
  (side to move, check, last move) and moves are announced. Since 3.15.2, D (or `?` in the move field) reads the whole
  position: side to move, check/mate, and each side's pieces by square.
- **Charts:** the evaluation graph's label describes the game in words (who was better in the opening, middle and end,
  the biggest swing, the final result; since 3.15.0). The values themselves are not available as a table, and the rating
  history charts on the Chess.com page are described by a label only.
- **1.4.12 Text spacing** and **1.4.4 Resize text** were not tested systematically (the app has its own text-size and
  interface-size settings).
- **Native desktop shell** (Electron menus, dialogs, the update prompt) was not checked.
