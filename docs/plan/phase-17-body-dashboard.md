# Phase 17 — Body-ready model, heart pilot and the overview dashboard

**State:** done, pending review (see STATUS.md). Origin: `docs/future.md` — "Vision board" and "Whole-body Afterlight"
(2026-10-27). The user asked for it to be built on 2026-10-31; Apple Health import is the next
phase and waits for the user's export.

## Goal

A wide "overview" page in the look of the vision board (glass shell, pill switcher, hero on the
left, a rail of measurement cards on the right, a trend chart with treatment markers), working on
today's eye record, plus the smallest additive model change that lets heart and circulation
readings be recorded by hand and shown there.

## Decisions

- **Body system is derived, not stored.** `lib/body.ts` maps each measurement kind to a system
  (`eyes` or `heart`). No stored record changes shape, so no migration and old exports load as
  they are. A stored location (system + site + side) on symptoms and diagnoses is a later phase.
- **New measurement kinds** (heart): resting heart rate, heart rate, heart rate variability
  (SDNN), walking heart rate average, VO2 max, blood oxygen. `blood_pressure` already existed and
  moves to the heart system; it is written `systolic/diastolic` and charted as two series.
- **Which systems appear** is the person's choice: `AppMeta.tracked_systems`, absent = eyes only.
  An untracked system never appears anywhere (non-negotiable 7).
- **Medication gets an optional `body_system`** (absent = eyes), so heart medicines can be
  markers on heart charts without appearing on eye charts. Additive and optional.
- **No clinical content for the heart.** Names of measurements only — no explainers, no ranges,
  no status words, no emergency sentence. Those are the heart clinical-review pack (human).

## Scope

`lib/body.ts` (new), `lib/models.ts`, `lib/trends.ts`, `lib/overview.ts` (new),
`components/Chart.tsx`, `pages/Overview.tsx` (new), `App.tsx`, `lib/router.ts`,
`pages/MyEyes.tsx` (measurement and medication forms), `pages/Settings.tsx`,
`lib/locales/en.ts`, `styles.css`, tests beside each, `docs/guide.md`, `docs/plan/STATUS.md`.

## Tasks

1. `lib/body.ts`: systems, labels, `systemOfKind`, `trackedSystems(meta)`. Tests.
2. Heart kinds and units in `models.ts`; `tracked_systems` on `AppMeta`; optional
   `body_system` on `Medication`.
3. `trends.ts`: series for not-eye-specific readings; blood pressure split into systolic and
   diastolic; `treatmentMarkers(data, series)` from procedures and medications, per eye/system.
4. `Chart.tsx`: optional markers drawn as labelled vertical lines, not told apart by colour
   alone, listed in text under the chart.
5. `lib/overview.ts`: latest value per kind for a system with source and date, "Not recorded"
   when absent, own-history points for a sparkline. No comparison with anyone else.
6. `pages/Overview.tsx`: pills for tracked systems (hidden with one), hero + rail on wide screens,
   one column on phones, chart with markers, "View full report" → appointments brief.
7. Settings: choose tracked systems. Forms: heart kinds only when tracked; eye defaults to
   "Not eye-specific" for heart kinds; blood pressure placeholder `120/80`.
8. a11y, keyboard, contrast and copy checks; reviewers; `npm run verify`.

## Acceptance

- With only eyes tracked, nothing about the heart is visible anywhere.
- A reading of `128/82` plots as two series and keeps `128/82` as the raw value.
- A missing kind shows "Not recorded", never an empty bar or zero.
- No word on the overview grades a value (guard passes; reviewer agrees).
- Every chart has a text equivalent including its markers.
- Old exports load unchanged; `migrations.test.ts` untouched and green.
