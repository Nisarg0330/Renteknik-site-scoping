# Phase 0 spike results (gate G0)

Source: claude.ai artifact runtime contract 0.2.103, read 2026-12-06. Rows marked **device** still need
the platform-check page run on a real iPhone, Android phone and laptop.

Artifact: `72842200-0643-4e99-95d3-af7b6057b1c2` — https://claude.ai/artifact/F9B8QZaeDvkpcgNFCbMjb7
Declared: `db`, `user`, `assets {upload: "interact"}`, `downloads`.

| Spike | Finding | Verdict |
|---|---|---|
| S1 change feed / queries | `db` has `onSnapshot` (realtime, ~30 s polling fallback), `where` / `orderBy` / `limit` (≤1000), `update()` deep-merges nested objects. **No transactions.** Caps: **25,000 docs per artifact**, 256 KiB per doc, 64 live subscriptions per view. Queries scan without indexes: keep collections in the low thousands. | Pass with redesign (below). Latency: **device** |
| S2 roles | Enforced server-side: `view` < `interact` (Contributor) < `admin` (Editor) < `owner`, with per-path rules. Role checks in the UI can be backed by real `db` rules. | Pass |
| S3 file storage | `assets.upload`: **20 MiB per file**, no chunked/resumable upload, types limited to png/jpeg/gif/webp/pdf/csv/json/text, svg, video, fonts. **No HEIC, no xlsx/docx/dwg.** Contributors can upload only where the platform has `upload:"interact"` switched on. Per-artifact quota readable from `assets.list().usage`. | Partial: quota + byte-exactness **device** |
| S4 offline | **Service workers are refused** in the artifact frame → the app cannot *open* with no signal. IndexedDB works but "may be missing or throw". | **Fail as specified.** Fallback below |
| S5 camera | `getUserMedia` refused; `<input type=file capture>` allowed. Burst mode is out. | Re-arm timing: **device** |
| S6 large export | Page cannot start downloads itself; `downloads.save({filename, data: Blob})` works with a confirmation per file, no size cap in browsers. `xlsx` and `zip` are allowed extensions. No `showSaveFilePicker` stream. | 1 GB save: **device** |

## Design changes forced by the platform

1. **Data model** — not six collections. A site is `sites/{siteId}` (zones, zone photos, documents as
   id-keyed maps) plus `sites/{siteId}/panels/{panelId}` (items and photos as id-keyed maps).
   ~1 + panels docs per site instead of ~8,000. Field-level merge comes from `update()` on nested
   paths, so the TRD's `fieldTimes` / `rev` machinery is dropped.
   Ceiling: a panel doc holds ~600 items+photos before 256 KiB; split photos into their own doc if hit.
2. **Offline** — "open the app before the basement". The page must be loaded while online; once open,
   capture keeps working offline through the IndexedDB outbox. Losing the tab offline means no app
   until signal returns. Onboarding and the header must say this.
3. **HEIC** — iPhone photos must reach the app as JPEG (iOS usually converts for `accept="image/*"`;
   confirm on device) or be converted before upload. Answers the PRD open question: exports are JPEG.
4. **Site documents** — Excel/Word/DWG files cannot be stored (type allowlist). Options: wrap them
   (e.g. zip-as-`application/octet-stream` is also refused), keep PDFs only, or link to SharePoint.
   Needs a product decision.
5. **Exports** — one `downloads.save` per part with a viewer confirmation each; 1 GB parts stay.
6. **Uploads** — whole-file with retry (no chunking); fine under the 20 MiB cap.
