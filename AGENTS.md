# AGENTS.md - SuliMarket

Rules for coding agents working in this repo. `CLAUDE.md` imports this file.

## What it is

SuliMarket sorts Ozon results by the number of reviews and Wildberries results by the number of ratings. One source,
`src/core.js`, is built into a Tampermonkey userscript and a Manifest V3 extension. UI and docs are in Russian; code,
comments and commits are in English.

## Corp departments

Page or store text, research, data, look, social posts, accounts, analytics, publication: first read who owns it in
`~/Dev/corp/standards/WHO-OWNS-WHAT.md`; an owner exists - order from it, do not build your own.

Before a card, a department order or a batch: `~/Dev/corp/standards/WORK-CENTER.md`, sections 1-3 (a batch - also 8), not
the whole file. A card older than 14 days is checked against the live source first.

## Build and check

- `npm run build` writes `dist/`: `sulimarket.user.js`, `ssmarket-bridge.user.js`, `extension/`, the store zip. The
  version comes from `package.json`. Icons are rendered from `assets/icon-512.png` with ImageMagick.
- The popup messages have a unit test: `node --test test/popup-bridge.test.mjs`. Everything else depends on the sites'
  markup: check what the change touches on live ozon.ru and wildberries.ru in a real Chrome with the built extension or
  the userscript (`test/inject.sh` injects the built script into an open tab over CDP). The full list - before a store
  release or after a change of the sort itself: sort, "Как было", a filter change, a category change, the "+N" badge for
  late cards, the button position after reload, the address command `?sulimarket=10` and `#sulimarket-result`, a plain scroll after the sort on Ozon (the site loads
  more, "Ещё N товаров без сортировки" shows at the bottom), the Ozon sellers window ("Есть дешевле": shop lines,
  "По отзывам"), WB shop lines on result cards, under the seller on a product page and on "Предложения продавцов"
  (`/catalog/<id>/other-sellers`, "По отзывам").
- Design language (code level): `vendor/energy-dots/` holds the pinned tokens and primitives (`pin.json`) and ships in the
  extension package under `vendor/`. The popup is built from them: `ed-button` (`variant="brand"`, `shape="round"`),
  `.ed-segment[data-accent="brand"]`, `.ed-switch`, with the SuliMarket palette and brand (`--brand`, `--brand-ink`) set
  in `popup.css`. The look is the one the owner accepted on boards 03/04/08 (lime accent and switches) and is stronger
  than a primitive: a change of the look needs his word. A refactor or a language update must not change it: shoot the
  popup states in both themes from `main` and from your branch and compare, no difference is expected. `npm run check:design` runs the shared presets on the popup, the shared UI code and the marketplace stylesheet. The accepted popup exceptions
  are in `energy-dots-baseline.json` and `brand/DESIGN-LANGUAGE.md`. Update the language with
  `npm run ed:pull -- <version>`, then `npm install`: it takes both vendor folders from one tag.
- Release - with the owner's go-ahead (merging to `main` needs none): bump `package.json`, add a `CHANGELOG.md` entry, `node build.mjs` (it stamps the version into README and
  the site page and fails without a CHANGELOG entry; `scripts/merge-gate.sh` stops /main if the stamp is not
  committed), /main, then `gh release create vX.Y.Z` from main with `dist/sulimarket.user.js`,
  `dist/ssmarket-bridge.user.js` and the zip. Userscripts update from `releases/latest`.
- Chrome store - only with the owner's go-ahead for this version. `CWS_KEY=<key file> uv run --no-project --with google-auth
  --with requests python scripts/cws.py status | upload dist/<zip> | publish` (`publish` submits for review, then goes live by
  itself). A review in progress blocks the upload: cancel it first with `:cancelSubmission`. Key and calls - `STORES.md` in the
  private product home. Description and screenshots change only in the developer console: keep them equal to
  `store/chrome-web-store.md` and `store/screenshots/`.

## Rules

- No network requests to us or third parties, no analytics, no remote code: the privacy policy (`PRIVACY.md`) and the
  store listing promise it. Allowed are the sites' own seller facts: Ozon `/modal/shop-in-shop-info` and
  `/modal/otherOffersFromSellers` through `entrypoint-api.bx`; Wildberries `card.json` on the picture server,
  `suppliers-shipment-2.wildberries.ru/api/v1/suppliers/find_by_ids`, `static-basket-01.wbbasket.ru/vol0/data/supplier-by-id/`.
  All go through one queue, at most ~8 a second, and are kept in `sessionStorage`. Any new request or stored
  value changes `PRIVACY.md` first (the site's privacy page repeats it). WB's `/__internal/*` APIs answer 403/498 to a replayed request - do not use them.
- Do not touch the site's own nodes beyond what is needed: Ozon gets a sorted copy of the grid, Wildberries cards get
  CSS `order`. Our nodes carry `data-ssm-*` or ids starting with `sulimarket`.
- Texts follow the owner's typography: short dash `-`, straight quotes `"..."`, no em dash, no guillemets.
- Store texts live in `store/chrome-web-store.md`, the sulimko.com page text in `site/sulimko-com-page.md`; the
  FAQ wording is identical in README and on the site; the store has a short version with the same facts.
- This repo is public. The owner's product journal (his words about the product), the internal roadmap and the design
  boards live in the private product home `sulimko-com/docs/products/sulimarket/`, never here. Before a push the
  global `public-repo-guard` hook checks secrets and private marks; never bypass it with `--no-verify`: fix the commit, and
  for a false hit narrow the mark in the guard's list.
