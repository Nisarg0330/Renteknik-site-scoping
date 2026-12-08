# Renteknik Site Scoping

An offline-first web app for scoping client sites. Technicians walk a building on their phone and photograph every electrical panel and breaker. One photo becomes one numbered item. The office then wires up the panel hierarchy on a laptop and exports an Excel workbook plus a photo zip, ready for SharePoint and quoting.

It runs as a [claude.ai artifact](https://claude.ai/artifact/F9B8QZaeDvkpcgNFCbMjb7) (private until shared from claude.ai's Share menu). Storage, file uploads, user identity and downloads all come from the claude.ai runtime.

**Status:** pilot release 1.0. All five phases of the plan are built. Device testing on iPhone, Android and laptop happens during the pilot.

## What it does

| Area | Features |
|---|---|
| **Capture** (phone) | Sites › zones › panels › items. A big shutter button: each photo becomes the next item (Item 1, 2, 3…) with no typing, plus Undo. Photos on zones, panels and items. Full-screen viewer. |
| **Offline** | Every change and photo is saved on the device first (IndexedDB), then synced with retries. Edits from other devices arrive live and never overwrite unsent local edits. |
| **Hierarchy** (laptop) | Every panel on one screen: type, fed-from, amps, volts. Loop prevention. A tree from Utility down. An issues list (type not set, missing ratings, child rated above its parent). Printable. |
| **Export** | Excel (Scope and Hierarchy sheets, frozen headers, filters) plus photos named `Zone-Panel-Item_3-1.jpg`, foldered by zone, split into 1 GB zip parts. Warns before export if photos are still waiting on another device. |
| **Import** (laptop) | Drag in an existing site folder: first level → zones, second → panels, third → items. Preview before committing. Uploads continue in the background and resume after a reload. HEIC photos are converted to JPEG. |
| **Pilot** | Getting-started guide, a "Synced before you leave" banner, role checks, and pilot metrics measured against the PRD targets. |

## Getting started

```bash
npm install
npm run dev          # local dev server (no claude.ai runtime: sync/upload show "This device only")
npm test             # Vitest: domain logic, repository, import, export golden tests
npm run typecheck    # tsc --noEmit
npm run check:tokens # fails if a colour or size appears outside src/styles/tokens.css
npm run build        # production build into dist/
```

Requires Node 20+.

## Project layout

```
src/
  domain/      Pure logic, unit-tested: types, validation, hierarchy, merge,
               file naming, export plan, import plan, metrics
  data/        IndexedDB store (Dexie), repository (all writes), sync engine, importer
  platform/    claude.ts: the only file that touches the claude.ai runtime
  export/      Workbook builder (ExcelJS) and zip/save runner (client-zip)
  workers/     Photo worker: SHA-256 + preview off the main thread
  screens/     Dashboard, sites, capture, hierarchy/export/documents, import, help
  components/  UI kit, form fields, photo tiles and viewer
  styles/      tokens.css (every colour/size/radius) + app.css
docs/          PRD, TRD, design spec, phase plan, platform spike results
```

## Rules for contributors

- **Design tokens:** colours, sizes, radii and spacing live only in `src/styles/tokens.css`. `npm run check:tokens` enforces this.
- **Platform access:** all claude.ai runtime access goes through `src/platform/claude.ts`.
- **Domain logic:** `packages/domain/` stays pure and unit-tested; the web app and the phone app (`apps/mobile`) both use it.
- **Writes:** every data change goes through `src/data/repo.ts`. One local transaction updates the record and queues it for sync.
- **Specs:** behaviour follows `docs/PRD.pdf` and the look follows `docs/DESIGN.pdf`. Items marked `CONFIRM` in the design spec keep their default and carry a `// TODO(design): CONFIRM` comment.

## Platform limits

These are claude.ai limits found in the Phase 0 spikes; details are in `docs/spike-results.md`.

- **No service worker.** The app can't *open* without signal. Open it before going into the basement; once open, capture works fully offline.
- **20 MB per file, and only images, PDF, CSV and text can be stored.** Excel, Word and DWG files are skipped on import, so keep those in SharePoint.
- **Each exported file asks the viewer to confirm the save.**
- **Deep links (`#/sites/…`) work inside the app but can't be shared as URLs.**

## Publishing

```bash
npm run build
```

Then publish `dist/` to the claude.ai artifact `72842200-0643-4e99-95d3-af7b6057b1c2`, replacing stale `assets/*` files.

## Open decisions

- Official logo file.
- Brand colours: the design spec uses blue; the Renteknik logo uses teal and orange.
- Amp and voltage quick-pick values.
- Whether PDF-only site documents are acceptable.
