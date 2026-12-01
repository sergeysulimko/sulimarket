# AGENTS.md - SuliMarket

Rules for coding agents working in this repo. `CLAUDE.md` imports this file.

## What it is

SuliMarket sorts Ozon results by the number of reviews and Wildberries results by the number of ratings. One source,
`src/core.js`, is built into a Tampermonkey userscript and a Manifest V3 extension. UI and docs are in Russian; code,
comments and commits are in English.

## Corp departments

A task a corp department owns (page or store text, research, data, the look of a screen, social posts, accounts and
access, analytics, publication) - before the first line read the map `~/Dev/corp/standards/WHO-OWNS-WHAT.md`: owner,
door, law. An owner exists - do not build your own on top; the order carries everything needed (CORP-661).

Where work lives - before the first card, department order or batch read `~/Dev/corp/standards/WORK-CENTER.md`: the
queue follows the executor (a department seat - Paperclip, a session - Linear); a finding is a line, not a card; a card
older than 14 days is checked against the live source first; process changes, deletions and database writes never run
in batches.

## Build and check

- `npm run build` writes `dist/`: `sulimarket.user.js`, `ssmarket-bridge.user.js`, `extension/`, the store zip. The
  version comes from `package.json`. Icons are rendered from `assets/icon-512.png` with ImageMagick.
- There are no unit tests: the sites change their markup, so every change is checked on live ozon.ru and
  wildberries.ru in a real Chrome with the built extension or the userscript (`test/inject.sh` injects the built
  script into an open tab over CDP). Check: sort, "Как было", a filter change, a category change, the "+N" badge for
  late cards, the button position after reload, the address command `?sulimarket=10` and `#sulimarket-result`, a plain scroll after the sort on Ozon (the site loads
  more, "Ещё N товаров без сортировки" shows at the bottom), the Ozon sellers window ("Есть дешевле": shop lines,
  "По отзывам"), WB shop lines on result cards, under the seller on a product page and on "Предложения продавцов"
  (`/catalog/<id>/other-sellers`, "По отзывам").
- Design language (code level): `vendor/energy-dots/` holds the pinned tokens and primitives (`pin.json`) and ships in the
  extension package under `vendor/`. The popup is built from them: `ed-button` (`variant="brand"`, `shape="round"`),
  `.ed-segment[data-accent="brand"]`, `.ed-switch`, with the SuliMarket palette and brand (`--brand`, `--brand-ink`) set
  in `popup.css`. The look is the one Sergey accepted on boards 03/04/08 (lime accent and switches) and is stronger
  than a primitive: a change that moves a popup pixel needs his word. Check it by re-shooting the popup states and
  diffing against the accepted frames (max diff 0). `npm run check:design` runs the shared presets on the popup, the shared UI code and the marketplace stylesheet. The accepted popup exceptions
  are in `energy-dots-baseline.json` and `brand/DESIGN-LANGUAGE.md`. Update both vendor folders from one
  sulimko-com commit.
- Release: bump `package.json`, add a `CHANGELOG.md` entry, `node build.mjs` (it stamps the version into README and
  the site page and fails without a CHANGELOG entry; `scripts/merge-gate.sh` stops /main if the stamp is not
  committed), /main, then `gh release create vX.Y.Z` from main with `dist/sulimarket.user.js`,
  `dist/ssmarket-bridge.user.js` and the zip. Userscripts update from `releases/latest`.
- Chrome store after a release: `scripts/cws.py upload dist/<zip>`, then `publish` (submits for review with automatic publishing); key and calls - `STORES.md` in
  sulimko-com, `docs/products/sulimarket/`); a review in progress is cancelled first. Description and screenshots
  change only in the developer console: keep them equal to `store/chrome-web-store.md` and `store/screenshots/`.

## Rules

- No network requests to us or third parties, no analytics, no remote code: the privacy policy (`PRIVACY.md`) and the
  store listing promise it. Allowed are the sites' own seller facts: Ozon `/modal/shop-in-shop-info` and
  `/modal/otherOffersFromSellers` through `entrypoint-api.bx`; Wildberries `card.json` on the picture server,
  `suppliers-shipment-2.wildberries.ru/api/v1/suppliers/find_by_ids`, `static-basket-01.wbbasket.ru/vol0/data/supplier-by-id/`.
  All go through one queue, at most ~8 a second, and are kept in `sessionStorage`. Any new request changes
  `PRIVACY.md` first. WB's `/__internal/*` APIs answer 403/498 to a replayed request - do not use them.
- Do not touch the site's own nodes beyond what is needed: Ozon gets a sorted copy of the grid, Wildberries cards get
  CSS `order`. Our nodes carry `data-ssm-*` or ids starting with `sulimarket`.
- Texts follow the owner's typography: short dash `-`, straight quotes `"..."`, no em dash, no guillemets.
- Store texts live in `store/chrome-web-store.md`, the sulimko.com page text in `site/sulimko-com-page.md`; keep the
  FAQ wording identical in README, store and site.
- This repo is public. The owner's product journal (his words about the product), the internal roadmap and the design
  boards live in the private product home `sulimko-com/docs/products/sulimarket/`, never here. Before a push the
  global `public-repo-guard` hook checks secrets and private marks; do not pass it with `--no-verify` unread.
