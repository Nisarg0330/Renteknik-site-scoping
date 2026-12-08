# Renteknik Site Scoping App

Source of truth, in `docs/`:
- `PRD.pdf` — behaviour (wins on behaviour conflicts)
- `TRD.pdf` — implementation rules
- `DESIGN.pdf` — UI spec (wins on look conflicts); `CONFIRM` items keep their default + `// TODO(design): CONFIRM`
- `PhasePlan.pdf` — build order
- `spike-results.md` — claude.ai platform limits that override the TRD (data model, no service worker, asset types)

Rules
- Colours, sizes, radii, spacing only in `src/styles/tokens.css`; `npm run check:tokens` enforces it.
- All claude.ai runtime access goes through `src/platform/claude.ts`.
- Domain logic in `packages/domain/` (shared by web and `apps/mobile`) stays pure and unit-tested (`npm test`).
- Phone app: `apps/mobile` (Expo). Its theme is generated from tokens.css: `npm run tokens:mobile`. Install its packages with `npx expo install` from `apps/mobile`.
- Publish: `npm run build`, then publish `dist/` to artifact `72842200-0643-4e99-95d3-af7b6057b1c2`
  (remove stale `assets/*` files from the artifact).
