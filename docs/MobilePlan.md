# Mobile apps plan: iOS and Android (React Native)

Status: **draft, 2026-12-07**. Decided: React Native (Expo) for iOS and Android; **Supabase** backend (free tier to start, chosen because Firebase needs a paid plan for photo storage). Open: timing, distribution (see the end of this document).

## Why React Native

The phone is where the work happens: a technician shooting 20 breakers in a dark basement. The goals:

- **Fast shutter, full image quality.** A native camera, not a browser file picker.
- **Starts with no signal.** The claude.ai version can't open offline.
- **Uploads keep going after the app is closed.** iOS Safari stops them.
- **Native feel.** Smooth long item lists and native gestures.

A single React Native codebase builds both the iOS and the Android app.

## Architecture

```
repo/
  packages/domain/   today's src/domain/: types, validation, hierarchy, merge,
                     naming, export/import plans, metrics, with their tests. Shared as is.
  packages/sync/     the sync engine (outbox, rebase, retries), reworked to call
                     two interfaces: LocalStore and Backend
  apps/web/          today's app: the office laptop tool (hierarchy, export, import)
  apps/mobile/       new Expo app: field capture
```

| Concern | Web (today) | Mobile (new) |
|---|---|---|
| UI | React DOM | React Native screens, same design tokens converted to a TS theme |
| Local store | IndexedDB (Dexie) | SQLite (`expo-sqlite`), files in the app's document directory |
| Camera | `<input capture>` | **VisionCamera** (below) |
| Previews and hashing | Web worker | `expo-image-manipulator` (resize), `expo-crypto` (SHA-256) |
| Upload | Foreground fetch | **Background upload sessions** (`expo-file-system` `uploadAsync` with `BACKGROUND` session on iOS; a background task on Android) |
| Backend | claude.ai runtime (`platform/claude.ts`) | New backend, shared by web and mobile |
| Excel export, folder import | Yes | No: laptop jobs, they stay on the web |

The `Backend` interface is the current `platform/claude.ts` surface: document get/set/update/subscribe, upload a file, file URL, current user. The web app switches to the same backend so every device sees the same data.

## Camera: speed and quality

[react-native-vision-camera](https://react-native-vision-camera.com) v4, through Expo's development build (it does not run in Expo Go).

- **Full sensor resolution.** Pick the device format with `useCameraFormat(device, [{ photoResolution: 'max' }])`.
- **Speed vs. quality per mode:**
  - Breaker loop: `photoQualityBalance="speed"`, for the shortest shutter-to-shutter time. Each shot is a new item, and speed matters most here.
  - Nameplates and panel overviews: `"quality"`, for extra processing (HDR, noise reduction).
- **Camera stays open between shots.** No re-opening a picker for each photo; this is the main speed gain over the web version.
- **The shot goes straight to a file** on disk. The record and outbox entry are written in one SQLite transaction (same rule as the web repo), then the next shot is ready.
  - Target: under 1 s shutter-to-ready on a 3-year-old phone.
- **Capture aids:**
  - Torch toggle (basements).
  - Tap to focus.
  - A haptic tick per shot.
  - A strip of the last 5 thumbnails with Undo.
- **JPEG at full quality.** The upload is the original file; only the 400 px preview is re-encoded.
  - No HEIC handling needed, because the app controls the format.
  - Confirm the output format on a real iPhone in M1.
- **Permissions:** camera only. No photo-library access is needed for capture; picking from the gallery uses the system picker.

## Offline and sync on the phone

- **Same outbox model as today.** Every change is a local transaction plus an outbox entry. Remote changes are rebased over unsent ones (`packages/domain/merge.ts`, already tested).
- **Originals stay on the phone until uploaded.** They are deleted 7 days after sync to save space (same rule as web).
- **Background uploads (iOS).**
  - Uploads are handed to the OS as URLSession background tasks, so they finish after the app is closed.
  - On completion, a short background task records the result and pushes the record patch.
- **"Synced before you leave" banner** stays, but it becomes less critical once background upload is proven.

## Backend options (decision needed)

| | Microsoft 365 (SharePoint + Microsoft Graph) | Supabase | Firebase |
|---|---|---|---|
| Sign-in | Work accounts (Entra ID), no new passwords | Email or Microsoft SSO | Email or Microsoft SSO |
| Data | SharePoint Lists, or Dataverse | Postgres + realtime | Firestore + realtime (closest to today's model) |
| Photos | Straight into each client's SharePoint folder; manual "save zip to SharePoint" disappears | Object storage | Cloud Storage |
| Live sync between devices | Polling or webhooks (no realtime feed) | Built-in realtime | Built-in realtime |
| Fit with Renteknik | Best: already lives in SharePoint | Neutral | Neutral |
| Effort / risk | Highest: needs an IT admin for app registration; Graph throttling at import scale | Low | Lowest (data model maps almost 1:1) |

**Decision (2026-12-07): Supabase.** Firebase was set aside because photo storage needs its paid Blaze plan.

- **Start on the free tier:** 1 GB of files, 500 MB database. Enough for development and testing, not for a real pilot (about 250 full-quality photos).
- **Free projects pause after 7 days without activity.** Resume from the dashboard; no data is lost.
- **Upgrade to Pro ($25/month, 100 GB) before technicians use it.** No code change and no migration.
- **Implementation:**
  - `supabase/schema.sql`: one `docs` table (JSON documents with deep-merge on update), a `roles` table, row-level security following the PRD permission table, and a private `assets` bucket.
  - `src/platform/supabase.ts`: the adapter.

## Milestones

| # | Milestone | Done when |
|---|---|---|
| M0 | Supabase set up; `platform/supabase.ts` adapter; web app runs on it (claude.ai build kept for the pilot) | Web app works end to end on the new backend; existing pilot data migrated |
| M1 | npm workspaces; `packages/domain` extracted (web app stays at the repo root); Expo app `apps/mobile` with sign-in and a live sites list; theme generated from tokens.css. `packages/sync` moves to M2, when the phone gets its own offline store | Domain tests pass; both apps typecheck and bundle; app runs on a real iPhone and Android phone |
| M2 | Sites / zones / panels / items screens, SQLite store, offline outbox | Create a site fully offline, reconnect, see it on the laptop |
| M3 | **Camera:** VisionCamera capture loop, previews, background upload | 20 breakers in under 5 min; shutter-to-ready under 1 s; uploads finish with the app closed |
| M4 | Item editing, photo viewer, hierarchy fields, sync screen, roles | Feature parity with the web phone screens |
| M5 | Store builds: TestFlight and Play internal testing, crash reporting | Technicians install from TestFlight / Play and run a live site |

Estimated at one developer: M0 1–2 weeks, M1 1 week, M2 2 weeks, M3 2 weeks, M4 1–2 weeks, M5 1 week.

## Store checklist

- **Accounts:** Apple Developer Program ($99/year) and Google Play Console ($25 once). Register as an organisation (needs a D-U-N-S number for Apple).
- **Staff-only distribution:**
  - iOS: TestFlight, then Apple Business Manager "custom app" or MDM if Renteknik uses one.
  - Android: Play internal or closed testing track.
- **Required for review:**
  - A privacy policy URL.
  - Camera usage text ("Photograph electrical panels and breakers for site scoping").
  - A demo account for the reviewer.
- **Builds:** EAS Build for both platforms (no Mac needed for building); EAS Submit to upload.

## Open decisions

1. ~~Backend~~: decided, Supabase.
2. **Timing:** start M0 now, or after the claude.ai pilot's 2 weeks?
3. **Distribution:** staff only, or public store listings?
4. **Devices:** the oldest iPhone and Android models technicians use (sets performance targets).
