# Changelog

## 3.18.7
**Big screens: hovers in the right place, and a steady board**
- **Move previews:** on big screens, where the app enlarges itself (Settings → Interface size: Auto), the small board that shows a move named in an explanation opened far below and to the right of the move, often outside the window. It now opens right next to the move again.
- **Graph tooltips:** on those screens the evaluation graph and the statistics charts showed the tooltip for a point well to the right of the mouse, and a click on the evaluation graph jumped to the wrong move. Both now follow the mouse exactly. The tips on the activity calendars sit right above the square again.
- **Review on wide windows:** while a game was being analysed, the board jumped to the left when the evaluation graph appeared, leaving a wide empty band between the board and the moves. The board now stays where it is, with the moves right next to it.

## 3.18.6
**No more pauses in the statistics**
- **Library → Statistics** no longer freezes when it opens. It used to read every saved review at once and draw both charts in one go. Now it reads only the reviews it needs, a few at a time, and shows the numbers first and each chart just after. With 326 saved games on a slowed-down test phone, the longest pause went from 0.46 s to 0.12 s, and the tab is ready after 2.4 s instead of about 4 s.
- **Chess.com statistics with a big archive** (10,000 games, same test phone):
  - **Ratings & stats:** the longest pause went from 0.62 s to 0.09 s. Each chart is drawn on its own, and charts with many points skip the grow-in animation, which was most of the work.
  - **Fun statistics:** the longest pause went from 1.0 s to 0.15 s the first time, and from 0.27 s to 0.12 s after that. The games are read in small slices (with a "Reading the games…" note), then the statistics are worked out step by step. While more months load, the cards stay on screen until the new numbers are ready.
- **End of an analysis:** writing the explanations and labels no longer holds the page. On a long tactical game (240 half-moves) on a slowed-down computer, 39 pauses (the longest 0.36 s) became 2 short ones (0.14 s). Reading games and checking exchanges is 2 to 4 times faster. Move labels, accuracy and explanations are exactly the same as before (checked on 326 saved games).
- **Reduce motion** (Settings) now also turns off the charts' grow-in animation.

## 3.18.5
**Chess.com statistics with a big game archive**
- **Loading "All time" with Fun statistics open** no longer freezes the page. Every loaded month used to redraw every statistic: with a 10,000-game archive on a slowed-down test phone, the page was frozen for about 40 seconds. Now the longest pause is about half a second. While months load, Fun statistics and Ratings & stats update about once a second, and they are drawn in full when loading ends.
- **Fun statistics** read each game's details once and remember them. On that test phone, opening the tab the first time went from a 1.2 s pause to 0.7 s, and coming back to it from 1.1 s to 0.2 s. The numbers are exactly the same as before.
- **Keyboard:** the Stop button next to "Loading…" keeps the focus while months load. Before, it was replaced with every month and the focus was lost.

## 3.18.4
**Faster: stepping through a review, the Library and start-up**
- **Review:** each step through a game does much less work. The move list and the phone move strip are scrolled together, and the evaluation graph only moves its marker. On a slowed-down test phone, holding an arrow key now runs smoothly: about 67 frames a second, up from 24.
- **Library:** the Games tab opens without reading every saved move, up to twice as fast. Coming back to the Library reads nothing again until a game is saved or deleted. Statistics are worked out once per game and then remembered. On a slow phone the first time no longer freezes the screen for seconds: the longest pause went from 2.8 s to 0.3 s.
- **Smaller and quicker to start:** the app file is 0.8 MB smaller (3.6 MB instead of 4.5 MB), so the iPhone web app downloads updates faster. The chart library is only started when the first chart is drawn. Together the app is ready about 12% sooner.
- **Evaluation bar:** it slides without the page recalculating its layout on every frame.
- **Accessibility:** the red "−X% winning chances" label was slightly too faint in the dark theme (4.3:1). It now meets the 4.5:1 minimum everywhere.

## 3.18.3
**Fairer move labels in Game Review**
- **Brilliant:** a trade is no longer counted as a sacrifice. Some moves were marked Brilliant when the engine's line gave the piece back at once on another square, or took it back after a check in between. That was about a third of the Brilliants in our test games. Real sacrifices are still Brilliant.
- **Mates:** a move that still mates, but more slowly than the engine's move, is no longer marked Best or Brilliant. Only the fastest mate is Best.
- **Explanations:** in won or lost positions a mistake no longer "costs about 0% of the winning chances". The text now says the result is not in doubt, but the better move was clearly stronger. "Gets a lasting edge" is only said when that side really is better afterwards. The Brilliant text no longer calls a bishop offer "an exchange sacrifice". When a brilliant move is not the engine's first choice, it is compared with that choice.
- Your saved reviews get the new labels by themselves. The engine does not run again, and the accuracy percentages do not change.

## 3.18.2
**Fixes: scrolling the Chess.com profile on phones, the activity calendar, and bugs found in a code review**
- **Chess.com profile on phones:** you can scroll it again. With "Profile details" open, or on a small phone, the statistics were squeezed into a strip a few pixels high. Now everything under the search box scrolls, and the statistics tabs stay at the top.
- **Activity calendar (Fun statistics):** the calendar now counts every game on the days it shows, whatever Period the page is set to. With "Last month" selected it showed a year of squares but only last month's games. The months it needs are loaded when you open it.
- **Security:** a game file or share link with a crafted rating tag could run code when the Report tab opened. Ratings are now always shown as plain text.
- **Library:** a game where one side never moved (abandoned after 1. e4) no longer breaks the Games tab.
- **Play:** the bot no longer gets stuck when you leave Play while it is thinking, or cancel Edit position on its turn. It now knows the moves played so far, so it no longer repeats the position three times (a draw) when it is winning. On small phones the bot settings scroll inside their card instead of pushing the "Moves & statistics" button under the bottom bar.
- **Retry mistakes on phones:** the coach bubble shows whether your move was right, and a solved position offers Next instead of Skip.
- **Keyboard:** Ctrl and Cmd shortcuts (like Ctrl+F) are left to the browser instead of flipping the board. Space on a focused button presses that button instead of starting autoplay.
- **Puzzles:** keys no longer act behind an open dialog. The puzzle calendar counts solved puzzles correctly; an easy puzzle solved at a high rating used to count as failed.
- **Openings:** searching by moves finds lines that start with a b-pawn move (1. b4, 1. b3), and "Your games" updates without a reload.
- **Importing games:** games with over-specified moves (Nge2 where Ne2 is enough) or long notation (e2e4, Ng1-f3) are read instead of rejected, and so are positions without a castling field. Draws on time against insufficient material are described correctly. Daily games no longer show a made-up "time at the board".
- **Engine lines:** when a search is stopped by its time limit (puzzle checks, slow phones), the lines no longer repeat a move or put another move ahead of the engine's own choice.

## 3.18.1
**Fixes: no more white screen in the iPhone app, and better keyboard and screen-reader use**
- **iPhone and web app: no more blank white screen.** On a slow or patchy connection the home-screen app waited for the whole page (4.4 MB) to download before it showed anything, and a short server hiccup was shown as a blank page. Now the app opens from its saved copy after at most 3 seconds and checks for a new version in the background. An unchanged page is no longer downloaded again on every start, so starts are quicker and use less data.
- **Saved games after the app was in the background:** when iOS closed the app's storage while it was in the background, loading or saving games could fail until you restarted the app. The app now reconnects by itself.
- **Windows app:** opening it a second time brings the open window to the front instead of starting a second copy, which could clash over your saved games. Update downloads and Chess.com requests only follow secure (https) addresses.
- **Keyboard:** "Open .pgn file…", Library "Import…", and Settings "Restore from file…" and "Import…" can now be reached with Tab. In tab rows (Review, Library, Chess.com) the arrow keys move between tabs; after you click a tab with the mouse, they still step through the game. Focus no longer jumps back to the top of the page when a panel redraws (Play mode, Puzzles filters, Settings, Chess.com tabs and more). Filled buttons show a clear focus ring.
- **Phones:** while the analysis sheet or the Puzzles and Play panel is open, keyboard and screen-reader focus stays inside it, and returns to the button that opened it when it closes.
- **Screen readers:** errors when importing a game or looking up a Chess.com player are read out. Analysis progress is no longer read out at every step; the result is read once at the end. Every page has a heading on phones too. The move strip under the board says what each move was ("4. dxe5, Book"). Buttons you can turn on and off say whether they are on.
- **Easier to see:** text boxes, drop-down lists and switches have clearer outlines.

## 3.18.0
**Polish: fairer Brilliant labels, a tidier screen everywhere**
- **Fewer false Brilliant moves.** A move was sometimes called Brilliant for a sacrifice that only comes later in the engine's line (a piece given up two moves on), or for an even trade (bishop for knight) after an earlier sacrifice. Now only the move that actually gives up the material can be Brilliant. In the Opera game, 10. Nxb5 or 12. O-O-O was sometimes Brilliant; now only 16. Qb8+ is. Saved reviews get the corrected labels on their own, without being analysed again.
- **Top bar:** "Import game" and "Windows app" no longer break onto two lines when the status text is long. On narrower windows the bar gets shorter step by step (icons for Back and Windows app, "Import", then a tighter menu), so the whole menu stays visible instead of being cut off.
- **Phones, Review:** the button bar (☰, ‹, Next) sits just above the bottom tabs, where your thumb is, instead of floating in the middle of tall screens. The coach bubble no longer spills onto the player name on small phones; on tall phones it shows two lines of the explanation (tap for all of it). Long player names get "…" instead of running into the rating and accuracy. Switching tabs in the analysis sheet no longer leaves a double line under its header.
- **Phones, Library:** your games are shown as cards (players, result, accuracy, date, opening, Open and Delete), instead of a table with the buttons off the screen. The "Move catalogue" tab is called "Catalogue" so the tabs fit on one line.
- **Library:** with only a game or two saved, the Games tab says what the Library grows into and how to add many games at once. The opening tree says "Starting position" at the start, and when it has nothing to show it tells you how to pick a player, instead of showing a tree full of zeros.
- **Chess.com page:** the won/drawn/lost bar under "This selection" spans the whole panel again (it was stuck at a short fixed width).
- **Openings:** "Learn this line", "Analyse on the board" and "Practise vs the bot" are right under the moves of the line, so you no longer have to scroll down to them on a phone.
- **Puzzles:** the bars per level now have a heading ("By level") with their explanation right under them, and screen readers hear the numbers.
- **Empty Review page:** a placeholder says where the evaluation graph will be, and the empty strip above the tabs is gone.
- **Move list:** stepping through a game keeps the current move away from the bottom edge, so you can see what comes next.
- Hints that said "Settings → General" (a section that no longer exists) now say **Settings → Library & accounts**, and on the Chess.com, Library and Openings pages they are links that open that section.
- **Light theme:** the page no longer flashes dark for a moment when the app starts.
- **Phones:** the app starts straight in the phone layout, instead of sometimes showing the desktop layout for a moment while it loads. Turning a tablet or resizing the window between the phone and the desktop layout switches the colours at once, without a fade.
- **Accessibility:** small buttons (like "Show arrows") are at least 24 px tall. The "0.00" evaluation of the current move in the move list has enough contrast in the light theme, and red text (Delete buttons, losses) is easier to read on phones in the dark theme.
- **Coloured move labels** (Brilliant, Inaccuracy, Mistake, Blunder…) and red and green values are readable on the highlighted current move as well, in the move list, in Play's move list and in the phone's move strip, in both themes and with every accent colour. After you switch the theme they change shade at once (before, they kept the old theme's shade until the game was opened again).
- "1 games" now says "1 game" (also in the export and import messages).

## 3.17.0
**Android app, learn openings, a more human bot**
- **Get it as an app on Android:** open the website in Chrome and tap **Install** (a one-time offer at the bottom of the screen, or **Settings → Install as an app**). It gets its own icon in your app list, opens full screen and works offline. Long-press the icon for shortcuts to Play, Puzzles, Openings and Library. Settings → Install as an app also has the steps for iPhone and for Windows.
- **Android Back button:** closes an open sheet, dialog or line first, then goes to the previous page, instead of closing the app.
- **Learn this line** (Openings page): play your side of any opening line from memory; the app plays the other side. A wrong move is not played: try again, after two tries the piece to move is outlined, after three the move is shown. Learn as White or Black, then go on to the next line. Learned lines get a ✓.
- **The bot plays more like a person at levels 1–5:** it chooses among the engine's candidate moves, slipping more often at lower levels, and now and then grabs a capture or gives a check without thinking (instead of a random move like a3). Measured on real game positions: about 52 / 56 / 67 / 79 / 83 % accuracy for levels 1 to 5.
- **Play on phones:** the board no longer shrinks or moves when you make the first move. All seven buttons fit in one row (Edit position, Analyse and PGN were cut off), and the board keeps a usable size on small phones.
- **Planning arrows without dragging, and on touch screens:** long-press a square, then tap another square for an arrow, or the same square to mark it. Works on every board, with a finger or a mouse (and right-drag still works).
- **iPhone:** the top bar is now a fixed bar in the app's own colour, so iOS colours the status bar to match instead of blurring the bar under it.
- The bottom tab labels no longer run into each other on narrow phones.

## 3.16.0
**Opening catalogue, activity calendars, more fun statistics, iPhone fix**
- **New Openings page:** all 3,865 named opening lines (149 families, from the Lichess opening book), with their ECO codes.
  - Search by name (accents don't matter: "reti" finds Réti), by ECO code (`B90`), or by moves (`e4 c5 Nf3 d6`). Filter by first move (1.e4, 1.d4, 1.c4, 1.Nf3, other) and sort A–Z, by size, by ECO or by how often you play them.
  - Open a line to step through it on a board (buttons, or ← → Home End), see the **book moves** that continue it and where each one leads, and every other line in the family.
  - **Your games:** how often you played the opening (as White and as Black) and your score, from your Library. "Show in Library" lists those games.
  - **Analyse on the board** opens the line in Review with the engine; it is not added to your Library as a game. **Practise vs the bot** puts the line on the Play board and you continue from there against the bot.
  - On phones the list fills the screen, and a line opens full screen with a Back button.
- **GitHub-style activity calendar** in Chess.com → Fun statistics: one square per day, weeks as columns. Switch between **Games** (how much you played), **Results** (green good days, red bad days), **Rating** (gained or lost), **Time** at the board, and **Accuracy**. Pick the last 12 months or any year. Hover or tap a day for the details (games, W/D/L, rating change, minutes, accuracy).
- **When you play:** a weekday × hour grid of your games, with the busiest hour of the week.
- **New fun statistics:** longest and current daily streak, longest break, days played (and games per day played), most active month, longest session and number of sessions, **tilt check** (your score right after a loss vs after a win), first game of the day vs later games, **highest, lowest and average accuracy**. The highest and lowest only count games where you made **at least 10 moves**, so a 4-move game can't hold the record.
- **Puzzle days:** the Puzzles page has the same calendar for puzzles, with your puzzle-day streak.
- **iPhone home-screen app:** the analysis sheet no longer reaches up under the status bar, where iOS blurs the screen and keeps taps for itself. Its header and Close button are now always tappable. (The sheet had kept the desktop panel's "stay 62 px from the top" rule.)
- **Play board badges** use the same icons as the review board (they were text characters like ★ and ≡ that looked different on every device), and the Play verdict icon shows on iPhone.
- **New setting: "Animate even if the device asks for less motion".** If your phone's Reduce Motion is on (iPhone: Settings → Accessibility → Motion), the app turns pieces and menus still. Switch this on to get the animations in this app anyway.

## 3.15.2
- **Hear the position:** press **D** on the Review page (or type `?` in a board's "Type a move" field) and screen readers read the whole position: whose move it is, check or checkmate, and where every piece stands.

## 3.15.1
- Phones: opening the Report (or any other tab) in the analysis sheet now shows it from the top, right under the sheet header. Before, the sheet kept the old scroll position, so the report's summary could be scrolled out of view.
- "The game in brief" only names a **turning point** when a move actually changed who was better (ahead → level, or level → behind). A costly move that left the balance as it was is called the biggest slip instead.

## 3.15.0
**A friendlier report**
- **"The game in brief" talks to you** in your own games (when your names are set in Settings → Library & accounts): "You won by checkmate…", "a mistake by you", "Your accuracy fell from 88 in the opening to 61 in the middlegame".
- The report's player columns no longer run into each other when the names are long.
- Screen readers now hear the **evaluation graph in words**: who was better in the opening, middle and end, the biggest swing, and how it ended.
- Privacy section: the web version says that it never checks for updates (only the desktop app does), and Lichess game links are listed among the things that go online.
- New test: accuracy on controlled games (perfect play, regular inaccuracies, regular mistakes, a single blunder, random moves) must come out in that order.

## 3.14.0
**Accessibility (WCAG 2.2 AA) and privacy**
- **Keyboard play:** every board (Review, Puzzles, Play) has a **Type a move** field. Press Tab until it appears over the board, type `Nf3`, `e4`, `O-O`, `e8=Q` or `g1f3`, and press Enter. Before, the boards could only be used with a mouse or finger.
- **Moves are announced** to screen readers: your typed moves, the puzzle opponent's replies, the bot's moves, and each move while stepping through a review, with its classification.
- **Readable colours everywhere:** faint text, hints and move numbers are a little brighter; the green buttons on phones are a slightly deeper green, so their white text is readable; and coloured move labels (e.g. "Excellent" on the white coach bubble, "Inaccuracy" in the light theme) are automatically darkened or lightened just enough to read, keeping their colour. Both themes now pass an automated WCAG 2.2 AA check on every page, on desktop and phone.
- Every element that can take keyboard focus shows a clear outline. The evaluation graph is described to screen readers, and the Accuracy lab's game list can be scrolled by keyboard.
- **Privacy:** Settings → Data & storage now explains in plain words that everything stays on your device (no account, analytics or tracking) and lists every time the app goes online. New **Delete all data on this device** button.
- **Lichess games:** paste a Lichess game link (e.g. `https://lichess.org/abcd1234`) into the import box, the quick start, or anywhere on the Review page with Ctrl+V. The game opens straight away; `/black` in the link shows Black's side, and `#24` opens at that move.
- **Your data is safer:** after your first saved review, the app asks the browser to keep its data even when space runs low (browsers may otherwise delete it without asking). Settings → Data & storage shows whether it is protected.
- **Analysis recovers by itself** if the engine crashes or hangs in the middle of a game: it restarts the engine and continues where it was (finished positions come from the cache).
- Fixed: Chess.com games played at the very end of a month could stay missing for good, if you had opened your profile earlier that month. A month cached while still running is now fetched once more after it ends.
- PGNs from more sources are read: `e.p.` after en passant captures, results and castling written with en dashes (`1–0`, `0–0`, typical after copying from Word or websites), and figurine notation (`♘f3`). Chess960 games and null moves (`--`) now say clearly why they cannot be reviewed.
- Code health: a lint check runs in CI before every build; two calculations that were done for every explained move and never used are gone.
- New documents: `docs/ACCESSIBILITY.md` (what was checked, what was fixed, known gaps) and `docs/EU-COMPLIANCE.md` (EAA, Norwegian ICT rules, GDPR/ePrivacy; not legal advice).

## 3.13.0
**Sounds, report summary, move previews, puzzle motion**
- **New built-in sound set, "Wood":** wooden pieces on a wooden board, made for this app (`tools/sounds/synth.py`, physically modelled). Your moves get a warm "tock", the opponent's moves are slightly deeper, captures are a sharper double clack, castling is two knocks, check adds a short wooden accent, and promotion adds a rising shimmer. Game start/end use soft marimba notes. Each move sound has three variants with slight pitch variation, so stepping quickly through a game never sounds mechanical. Works offline; adds about 140 KB.
- Sound is **on by default** for new users. Settings → Sound & animation → *Sound set* switches between Wood and Chess.com (Chess.com's sounds load from chess.com and need internet, as before).
- **Report:** a three-sentence **"The game in brief"** at the top: how the game ended and who played more accurately, the turning point in plain words (e.g. "from about equal to winning for White") with the better move, and the highlight. Below it, the data in labelled sections with the players' names as column headers: Players, Accuracy by phase, Move quality, Key moments, Insights, Game, Analysis details.
- **Move previews:** moves written in the coach, explanations, report and insights are **underlined**. Hover on desktop, tap on a phone, or focus with the keyboard to see a small board with the position after that move. Esc closes it. A move is only linked when it is certainly legal in the position the text is about, so square names like "the queen on d4" stay plain text.
- **Puzzles and Play:** pieces can be **dragged**: they lift and follow your finger or mouse, and the target square gets a frame. Each puzzle starts by **playing in the opponent's move** that set it up, like Chess.com. A **wrong move** slides onto the board in red and back, instead of only flashing the squares.
- Fixed: on iPhone the classification icons (coach avatar, move strip, move list) showed as plain coloured dots; Safari collapsed the unsized symbol. The board badge symbol had the same problem in some browsers.
- **Engine watchdog:** a search that runs far past its time limit is stopped. If the engine doesn't answer at all, it is restarted automatically on the next request. Before, a hung engine left the analysis waiting forever, and a crashed one made every later analysis fail until the app was reloaded.
- Fixed: the phone **move strip** kept old colours after the deep analysis pass or an analysis update re-labelled moves (e.g. a Great move still showing Best's green dot). It now rebuilds whenever any label changes or another game opens.

## 3.12.0
**Motion, check and planning marks**
- **Pieces** are lifted, glide, and land with a small squash. **Knights hop** in an arc. In castling the rook follows the king a moment later. A **captured piece is knocked over**, tipping away from the attacker, with a faint ring on the square. A promoting pawn travels as a pawn and **pops into its new piece**. The puzzle and Play boards now animate too, including takebacks.
- **Check:** the king's square turns red and the king **shakes** briefly. On **checkmate** the king is left tilted. This works on all three boards. Screen readers hear "in check" / "checkmate" in the board's description.
- **Right-click marks** use exactly the check red. New marked squares fade in from the centre, and new planning arrows draw out from their start square (right-drag, as before; Shift / Ctrl / Alt for other colours).
- **Menus:** tab bars and the main navigation have an indicator that moves like an inchworm (leading edge first). A new tab's panel slides in from the side of the chosen tab. Pages lay their cards down one after another. Dialogs rise and settle, folding sections unfold, buttons give slightly when pressed, and phone sheets and the evaluation bar move on a softer curve.
- Re-rendering the board no longer rebuilds every square: only changed squares are replaced, so a move's animation isn't cut off by an update arriving mid-move.
- **Reduce motion** (Settings, or the system setting) turns all of this movement off. The red check square and marks still show.
- Analysis: the coach, report and PDF show the same before/after evaluations as the bar and graph. A MultiPV line searched less deeply than the main line is no longer used as the second-best move. Saved reviews are re-labelled once.

## 3.11.2
**Phones: board and evaluation bar**
- The evaluation bar is now **horizontal, directly above the board**, at the board's width. White's part grows from the left (from the right when the board is flipped) and shows White's winning chance, the same value as the desktop bar. The number sits on the side that is ahead, and the bar updates on every move.
- The board is **exactly centred**. The rank numbers on the left are balanced by an empty strip on the right, and the player rows line up with the board's edges.
- Checked at 320, 375, 390 and 430 px wide: square board, no sideways or vertical scrolling.
- Short screens (under 620 px tall) get a slightly smaller coach bubble, so the board stays usable.
- The bar tells screen readers its value (*Evaluation +1.3 from White's side, White's winning chance 70%*).
- Desktop is unchanged.

## 3.11.1
**Phones: the rest of the pages without page scrolling**
- **Chess.com**:
  - The profile shows your name, flag and a one-line ratings strip, then the search, filters, tabs and games. Your first game and its **Review** button are on screen straight away.
  - Followers, joined and last online, refresh, and the full rating cards are under **Profile details**, which stays open while you switch tabs.
  - The games list scrolls inside the page.
- **Settings**: a **Jump to section** list shows one section at a time, so *About & updates* or *Back up settings* is one tap away. Searching still shows matches from every section, and the desktop sidebar is unchanged.
- **Library** and the **Accuracy lab** scroll inside the page, so the top bar and the tabs stay put.

## 3.11.0
**Phones: one screen, no scrolling**
- **Review** fits the screen: coach bubble, board, move strip and buttons, sized to your phone.
  - The move list, report, engine lines, tools (Threats, Retry mistakes, Share, PDF, PGN, Re-analyse) and the evaluation graph are now in a sheet that slides up with **☰**.
  - Tapping a move in the sheet shows it on the board.
- **Before a game is open**, the Review page shows *Analyse a game* (paste box, Analyse, Open file…), your latest Chess.com games and recent reviews, instead of an empty board.
- **Puzzles** shows the board and the puzzle (Hint, Show solution, Skip) on one screen. Where from, difficulty and your record are under **Options & record**.
- **Play** shows the board and the controls on one screen. The bot's settings fold into one line, the buttons sit in one swipeable row, and Moves and Statistics are under **Moves & statistics**.

**Quicker**
- **Open file…** on the Review page opens the file picker straight away. One game opens directly. A file with several games shows the chooser, and a file without a game shows a clear message.

**Safer**
- *Reset record*, *Delete all stored puzzles* and *Reset all-time statistics* are now under a closed **Manage training data** section, and the reset no longer appears while you edit a position.

**Fixed**
- When the window became phone-sized with a game open, the phone buttons under the board stayed empty until the next move.

## 3.10.2
**PGN import, review and export**
- Comments and side lines can sit directly against moves without cutting the game short.
- Games that start from a custom position keep their original move numbers in the review, shared PGN and reports, including when Black moves first. Annotated PGN can be exported when only one side has an accuracy score.
- History uses a date and time from the same PGN tag pair, so crossing midnight no longer produces a timestamp nearly a day off. Rounded move times no longer display an impossible `1m 60s`.

## 3.10.1
**Review and profiles**
- Switching accounts while games are loading no longer mixes their results. **All games** opens your own games, and stopping an archive download no longer adds the cancelled month.
- Quick Start now looks in the previous archive if the newest one contains only variants or games without a PGN.

**Phone and Fun statistics**
- The active navigation label stays readable in light mode. The opponent-country table labels its columns and drops the decorative bars on phones so counts and scores fit.
- Leaving Fun statistics stops further country lookups after the current one. The Night owl statistic now correctly says it counts games by finish time.

## 3.10.0
**Opponents by country**
- **Fun statistics** now has an **Opponents by country** table: how many games you have played against each country, with flags, the number of different players, your wins/draws/losses and your score.
- Chess.com's game list doesn't include countries, so the app looks up each opponent once. The first time this takes a little while for many opponents (the table fills in as it goes); after that it is remembered for a month.

**Chess.com puzzle graph in the Windows app**
- The puzzle-rating line never appeared in the Windows app: the hidden Chess.com page it reads from was never opened. Fixed and tested in the real app.
- It now shows your **whole puzzle history**, not just the last 90 days.
- The Windows app has to be downloaded again for this (the fix is in the program, not the page).

## 3.9.1
**Desktop engine download fixed**
- The download could fail with `getaddrinfo ENOTFOUND api.github.com`. The app's background process looked GitHub up through Windows' DNS directly, ignoring the proxy, VPN and secure-DNS settings Chrome uses. It now downloads through the same network path as the rest of the app, with one automatic retry.
- New **Choose a file…** button (Settings → Engine): if the download still can't get through, download Stockfish for Windows in your browser (stockfishchess.org, or the official GitHub release) and pick the .zip or the .exe. It is unpacked and checked the same way.
- A file that isn't a Stockfish download gets a clear message instead of an unpacker error.
- The Windows app has to be downloaded again for this (the fix is in the program, not the page).

## 3.9.0
**Half the download size**
- The Windows app is back to about **74 MB** (3.8.1 was 144 MB). The native Stockfish engine is no longer packed into the exe.
- Instead, the desktop app downloads the engine **once, when you choose to** (about 80 MB, from the official Stockfish release), and keeps it in the app's data folder. New versions of the exe no longer bring the engine along each time.
- Get it from the offer on the empty Review page, or under **Settings → Engine → Download**. Both show the download progress, and the engine is checked before it is used. **Remove** frees the space again.
- Until it is downloaded, the app uses Stockfish 19 Lite, exactly as before.
- Chrome's own interface translations (54 languages the app never shows) were removed from the exe, so it unpacks a little faster at start-up.

## 3.8.1
**Bug fixes**
- **Desktop engine missing from the 3.8.0 exe.** The build looked for an old Stockfish download name, so the native engine was left out and the app quietly used Stockfish 19 Lite. The release now uses Stockfish's current single Windows build, which also runs on older processors. Download the new exe once to get it.
- **Chess.com games list on phones** no longer runs off the screen: type, rating and moves are hidden there, so Accuracy and the **Review** button fit.
- **PGN import**:
  - Games pasted back to back without an empty line between them were read as one game.
  - Promotions written without "=" or in lower case (`a8Q`, `a8=q`), as some older programs write them, stopped the import at that move.
- **A move that can't be read** cut the game short with only a small note in the status line. Now a clear message says which move failed and how many moves will be reviewed.
- Quick start: a saved game where only Black moved now shows its accuracy.
- Desktop app: the hidden window that reads the Chess.com puzzle graph is muted and can't open pop-ups.

## 3.8.0
**Quicker to analyse games**
- No more import pop-up at start-up. The Review page now opens on a **quick start**: your latest Chess.com games (one click to review), recently analysed games, and a box to paste a PGN. Pressing **Ctrl+V** anywhere on the Review page opens a copied PGN.
- **Chess.com page**:
  - Opens your own profile straight away.
  - Split into tabs (**Games**, Ratings & stats, Fun statistics, Opponents), so your games are right at the top instead of three screens down.
  - The games list has a side column with your record, recent form, the analyse box and your most-played opponents.
  - Every game has a big **Review** button, and you can click the row itself too.
- Analysing several games is one row (number of games, depth, *Analyse*); dates and the rest are under *Dates & more*.
- The Library opens on **Games**.
- Website: a **Windows app** download button (latest ChessAnalyzer.exe from GitHub).

**Draw on the board, like Chess.com**
- Hold the **right mouse button** and drag to draw an arrow (knight moves get an L-shaped arrow); right-click a square to mark it.
- Hold **Shift** for green, **Ctrl** for red, **Alt** for blue.
- The same mark again removes it. A left click, or the next move, clears everything.
- Works on the review, puzzle and play boards.

**Stronger engine in the desktop app**
- The Windows app now includes **official native Stockfish** with the full neural network, running on all CPU cores. It is much stronger per position and typically 10–20× faster than the browser engine.
- Reviews automatically search **4 plies deeper** than your depth setting.
- It is picked automatically; you can switch back to Stockfish 19 Lite in Settings → Engine. If it cannot start (for example on a very old processor), the app uses Stockfish 19 Lite.
- The website and phone version keep Stockfish 19 Lite.
- To get it, download the new exe once: in-app updates only replace the page, not the program.

**Chess.com puzzle rating**
- The desktop app now gets the full puzzle-rating history from the same data Chess.com's own puzzle stats page receives, and draws it in the rating graph. In the browser, a link opens the graph on Chess.com.

## 3.7.4
**Updates**
- The update dialog now always shows **what's new** before anything is installed. Before, the list was often empty right after a release.
- **Check for updates** in Settings opens the same dialog (*What's new & install*) instead of installing straight away.

## 3.7.3
**Fewer undeserved Best labels**
- When a mate was on the board, almost any move was labelled **Best**. Now:
  - Letting yourself be mated faster (for example not taking a free queen) is an Inaccuracy, not Best.
  - Choosing a slower mate when a quicker one exists is Excellent or Good, not Best.
- Saved reviews are re-labelled automatically (accuracy figures don't change).

## 3.7.2
**My names**
- Player names containing spaces (e.g. *Magnus Carlsen*) are now recognised as yours. Separate several names with commas.

## 3.7.1
**Move labels in clearly won or lost positions**
- Once one side was more than about ten pawns ahead, almost every move was labelled **Best**, even moves that left a piece hanging. The winning chances stop changing that far ahead, and scores were also capped at ten pawns. Now:
  - **Best** is only given to the engine's choice, or a move it scores just as high.
  - In decisive positions the real centipawn loss is used: missing a free piece is a Mistake, a smaller slip an Inaccuracy or Good. A slower mate is still fine.
- Saved reviews are re-labelled automatically (accuracy figures don't change).

## 3.7.0
**Chess.com profiles**
- **Chess.com puzzle rating in the rating graph**: the player's puzzle rating over time is drawn as a dashed line next to their game ratings (any profile, not just yours), with a *puzzles* switch to hide it. It replaces the line for this app's own puzzle rating.
- The **Puzzles** card shows the current Chess.com puzzle rating (your rating in this app is listed under it on your own profile).
- The games list has a **Moves** column.
- Note: Chess.com's public API has no puzzle-rating history, so this reads the chart behind Chess.com's own stats page. It works in the desktop app; in the browser and on phones Chess.com may block it, and the graph then says so.

## 3.6.0
**Phones: review in the style of the Chess.com app**
- **Coach bubble** above the board: "Nf6 is a mistake" with the label icon, the evaluation and the start of the explanation; tap it for the whole explanation.
- **Action bar** under the board: first / back, **Best** and **Retry** on errors, and a big green **Next** (*Start review* at the beginning, *Report* at the end). While exploring: *Back to game*.
- Chess.com's warm dark colours and green buttons on phones (dark theme), player names in bold, the green tab icon for the open page.
- After *Best*, *Back to game* returns to the move you were looking at.

**Web version**
- New releases show up the next time you open the app: the page is loaded from the internet first and the offline copy is only used without a connection (before, the old copy was shown first and the update only on the start after that).

## 3.5.1
- Puzzles and Play boards: the ring that marks a capture square was drawn with part of its inner edge missing, so a wedge of it looked cut off. It is now a complete ring.

## 3.5.0
**Phones**
- **Bottom tab bar** with icons (Review, Library, Chess.com, Puzzles, Play, Settings), like a native app; the top bar is a single row (the Accuracy lab is under Settings).
- **Swipe the board** left or right to step through the game (a touch that starts on a piece still moves it). A one-time hint shows how.
- **Move strip** under the board: every move as a chip with its label icon, the current one centred; tap to jump.
- Stepping through the moves no longer scrolls the page down to the move list; the board stays on screen and only the list scrolls.
- **Big move buttons** right under the board, tools in one swipeable row, larger tap targets in lists and tabs.
- Text fields no longer make iOS zoom in; dialogs use the full width; the evaluation bar shows a short number (2.4).

## 3.4.1
- iPhone home-screen app: the top menu no longer sits under the Dynamic Island / notch. Notifications and progress panels also stay clear of the home indicator, and in landscape the page keeps clear of the rounded corners.

## 3.4.0
**Training**
- **Review mistakes** (Puzzles): your own mistakes from analysed games come back on a spaced-repetition schedule — after 1, 3, 7, 14, 30 and 60 days while you keep solving them, ten minutes after a miss. The button shows how many are due.
- **More hard puzzles**: the built-in pool has more level 6–10 puzzles.
- **The bot plays openings** (Play): its own choice, any book opening for variety, a named opening from the full list (e.g. *Ruy Lopez*, it follows the line), or **your repertoire** — the moves your opponents actually played against you, as often as they played them.
- **Promotion choice** on the Play board: queen, rook, bishop or knight.

**Library**
- **Openings** tab: a tree of your games as White or Black. Click through the moves to see how often you reached each position, your score from there and how often your move there was an inaccuracy or worse. **Weak spots** lists the positions that go wrong most.

**PGN**
- **PGN** button in the review: downloads the game with the move labels (!!, !, ?!, ?, ??), evaluations (`[%eval]`), clocks (`[%clk]`) and the better move for every error, readable by Chess.com, Lichess and ChessBase (also copied to the clipboard).
- **PGN** button on the Play page.
- A PGN file with many games: **Analyse all into the Library**, with an estimate, progress, time left and Stop.

**Accuracy**
- **Collect reference games from Chess.com** (Accuracy lab): enter usernames (yours and recently viewed are filled in), optionally their opponents, and the app fetches games that have Chess.com's own accuracy, analyses them and lets you refit the accuracy model on them.

**Look & feel**
- **PDF report** restyled like the app: dark header with the brass accent, the side panel's scoreboard, round classification icons, the app's graph colours and the compact move list.
- **App icon** for the Windows program, and the download is now simply `ChessAnalyzer.exe`.
- The *Excellent* thumbs-up fits inside its circle.

**Phone (iPhone / Android)**
- The app is published as a web page at **https://kaloa017.github.io/chess-analyzer/** (once GitHub Pages is switched on): open it in Safari and use *Share → Add to Home Screen*. It starts full-screen, works offline after the first visit and updates itself.

## 3.3.1
- The capture ring now hugs the edges of the square (like Chess.com), so the piece standing there no longer hides part of it. Same on the Puzzles and Play boards.

## 3.3.0
**New: Play page**
- **Free play** on a board where every move is checked by Stockfish and labelled like in a review (Book, Best, Inaccuracy, Blunder…), with a short explanation, the best move, a hint (H) and undo (←).
- **Edit position**: place or remove any piece, choose who moves, start from the normal position, an empty board or a FEN; impossible positions are refused with a reason.
- **Play the bot**: Stockfish on this computer at **10 levels** (≈ 400 to 3000+), as White, Black or random; optionally the bot's moves are labelled too. *Analyse game* opens the finished game in the review.
- **Statistics**: per session (counts per label and an accuracy estimate for each side) and all time, including your results against every bot level.

**Review**
- The move explanation has its **own tab** (*Explanation*); the panel above the tabs no longer changes size when you switch, so nothing jumps around. **E** switches between Moves and Explanation, double-clicking a move opens its explanation. Retry, your own moves on the board and the threat view switch to it automatically and switch back afterwards.
- **Insights** are shown under the move list too.
- **A** turns the engine arrows on and off.
- Board **coordinates are outside the board** and always visible (also on Puzzles and Play).
- The ring that marks a capture square is centred inside the square (it used to spill over and get cut off).
- The brilliant-move celebration (sparkles) is gone.
- Unfolding explanations inside the move list is now optional (off by default).

**Updates**
- An update is **never downloaded without asking**: at start-up a dialog shows what changed and offers *Download and install*, *Not now*, *Skip this version* and *Stop checking for updates*.
- **What's new** is shown at start-up after an update (or every time / never, Settings → About & updates), and the full changelog is one click away there.

**Chess.com**
- Profiles show the player's **country flag** next to the name, with the country name on hover.

## 3.2.1
- Desktop app: text fields (Chess.com search, settings search, Library filters…) could stop accepting typing after a confirmation popup or after the app reloaded itself during an update. The popups are now native dialogs and the window gives the keyboard back to the page after reloads, dialogs and clicks into a text field.
- Releases are now published automatically when the version changes (GitHub Actions on Node 22).

## 3.2.0
**Move list & panels**
- New **compact move list**: one move per line with its classification and a number (*Nf5 · Blunder · −0.52*). Click a move to unfold the full explanation under it, click again (or Esc) to fold it; Enter toggles the current move.
- On the Moves tab the list now **uses the whole panel**: the explanation card folds into the list, the engine lines and the scoreboard shrink to one line (▸ opens them again), the game header is condensed.
- The explanation card, engine lines, scoreboard and every Report section can be folded; the app remembers what you closed.
- New settings group *Move list & review panel*: list style (compact / classic), when explanations open (on click / always / never), the number next to each move (evaluation change, evaluation, winning chances lost, nothing), classification words, focus mode, insights.

**Move rules**
- **Brilliant moves are stricter**: a move that escapes check (king move, block or capture) is never brilliant, nor is a move with three or fewer legal options, and material that is lost whatever you play (forks, pins) no longer counts as a sacrifice — only what you could have kept does.
- Saved reviews are **re-classified automatically from their stored engine data** when the rules change: no re-analysis, and the Library/statistics follow the new rules.

**Library, Chess.com, puzzles**
- Library: show **any account's moves** instead of yours (chips for recently viewed profiles, or type a name); works in the move catalogue and the statistics.
- **Batch analysis** rebuilt: up to 500 games or *all in the period*, from/to dates with quick ranges, depth choice, older months downloaded on demand, an estimate (time and storage) before starting, and **time left**, elapsed time and storage growth while it runs. The speed of your computer is learnt from finished games.
- Games already analysed show their accuracy on the Chess.com page again after reopening a profile.
- **Puzzle rating history**: kept for every attempt, charted on the Puzzles page, shown as a *Puzzles* card on your profile and as a line in your rating graph (Chess.com's highest/lowest puzzle rating is shown too).
- **Insights**: per game in the Report (unconverted wins, comebacks, turning point, missed chances, time trouble, quick errors, longest think, phases, best run) and across games in the Library statistics (trend, colour, time control, weakest phase, conversion rate, time trouble, best/worst openings, blunder rate).

**Updates & storage**
- **Automatic updates**: at start-up the app checks the GitHub releases of `kaloa017/chess-analyzer`; the desktop app downloads the new version, replaces the old file, removes leftover downloads and reloads (or offers *Restart now* when a game is open). A version that fails to install is not retried for 12 hours.
- **Storage limits raised**: up to 5,000 saved reviews (was 400) and 150,000 cached evaluations (was 40,000). Storage use grows accordingly — the batch panel and Settings → Data & storage show how much, and a batch reports how much it added. The app asks the browser to keep its storage persistent.

**Fixes**
- Overlapping update checks could overwrite each other's answer.
- Threats view stays visible in the new focus mode.
- Batch: a failed game no longer stops the whole batch; already-saved reviews made under older rules are upgraded instead of analysed again.

## 3.1.0
- **Puzzles**: random / from your games / from any analysed game, difficulty 1-10, rating, hints, shipped pool.
- **Fits any window**: measured layout, auto interface scale, tablet and phone modes.
- **Settings** rebuilt: search, sections, quick setups, per-section reset, backup/restore, many new options.
- **Time per move** from PGN clocks; **Back button**; **Fun statistics**; **last online** in local time.
- Move catalogue: real per-day chart, no more fake "1 November" dates.
- Correct move shown in green bold italics; faster stepping with held arrow keys.
- Windows portable `.exe` and updates from GitHub releases.
- Removed the TxClaudes and Ginzoh accuracy models (CAPS2-style `caps2`, Lichess and Wintrchess remain).
- Tooling to grow the accuracy reference set (`npm run calibrate:collect`).

## 3.0
- Offline single-file review with CAPS2-style accuracy, library, Chess.com page, retry mode, PDF export.
