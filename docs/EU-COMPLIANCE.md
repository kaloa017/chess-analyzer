# EU / EEA compliance review

**This is not legal advice.** It is an engineering review written to help decide what is needed. Points marked
*legal review* should be confirmed by a lawyer or the relevant authority before relying on them. Nothing here claims
certification. Reviewed 13 Dec 2026 for version 3.14.0.

## What the app is, for this purpose

- A free, open-source (GPL-3.0) chess analysis app, published by a private individual (a student in Norway), with no
  company, no payments, no ads, no accounts and no server.
- Distributed as a website on GitHub Pages and as a Windows program from GitHub Releases.
- All processing happens on the user's own device. Data the user creates (settings, games, reviews, puzzles,
  statistics, caches) is stored locally (localStorage, IndexedDB) and never sent to the developer.
- Network requests, all from the user's device directly to a third party: Chess.com's public API (when the user opens
  the Chess.com page), GitHub (desktop app and downloaded HTML file only: update check at start-up, which can be turned
  off, and the release download when the user accepts an update; the website version never checks), Lichess's game export (only when the user pastes a Lichess game link), Chess.com's sound files (only if the user picks
  that sound set), and the Stockfish release
  on GitHub (desktop app, only when the user clicks Download).

## Accessibility

| Rule | Applies? | Reasoning |
|---|---|---|
| **European Accessibility Act** (Directive (EU) 2019/882; in Norway *lov om tilgjengelegheit for produkt og tenester*, from 28 June 2025) | **Most likely not** (*legal review*) | It covers a fixed list of products and services (e.g. computers and operating systems, banking, e-commerce, passenger transport, e-books, electronic communications). A chess analysis app is none of these, and microenterprises providing services are exempt. |
| **Web Accessibility Directive** (public sector) | No | Not a public-sector body. |
| **Norway: likestillings- og diskrimineringsloven + forskrift om universell utforming av IKT-løsninger** | **Unclear** (*legal review*) | Applies to public and private *virksomheter* whose ICT solutions are aimed at the general public (WCAG-based requirements). Whether a non-commercial hobby project by a private individual is a "virksomhet" is the open question. |
| **Best practice regardless** | Yes | The app targets WCAG 2.2 AA (stricter than the WCAG 2.1 / 2.0 criteria the Norwegian rules reference). See `ACCESSIBILITY.md`. |

## Privacy

| Rule | Applies? | What the app does |
|---|---|---|
| **GDPR** | Very limited (*legal review*) | The developer collects and receives no personal data, so there is little to which the controller duties apply. The player names and Chess.com usernames the user types are stored only on their own device. Third parties the device talks to (Chess.com, GitHub) are controllers for what they receive (e.g. IP addresses), under their own policies. |
| **ePrivacy Art. 5(3)** (storing or reading information on the user's device, incl. localStorage / IndexedDB) | Yes, exemption applies | Consent is not needed where storage is *strictly necessary* for a service the user explicitly requested. Everything stored is the user's own work and settings, needed for the features they use. Nothing is stored for analytics, advertising or tracking, so **no cookie banner is required or shown**. |
| **Transparency** (best practice; GDPR Art. 13 spirit) | — | Settings → Data & storage → *Privacy* explains what stays on the device and every network request the app can make, with a switch for the update check. |
| **User control** (best practice) | — | Clear each kind of data separately, export games and collection, and **Delete all data on this device** (database and all `ca.*` keys). |

## Recommended, not done

- A short `PRIVACY.md` linked from the README and the website, with the same content as the in-app Privacy section,
  for people who read it before installing.
- Decide whether the start-up update check of the **desktop app** should ask once before it is first used. It sends an IP
  address to GitHub before the user has done anything; it is disclosed and can be switched off. (The website version
  never checks.)
- If the project ever takes donations, ads or accounts, or becomes a company, re-check the EAA microenterprise exemption,
  GDPR controller duties and the Norwegian ICT regulation.
