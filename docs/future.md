# Future enhancements

Ideas discussed but not planned. Nothing here is a commitment, and nothing here overrides the
non-negotiables in [`AGENTS.md`](../AGENTS.md). An idea moves out of this file when it becomes a
phase brief in [`plan/`](plan/README.md) or is rejected (record why).

Each entry: the idea, what was decided so far, what blocks it, and the open questions.

---

## AI assistant over the record (LLM "ask")

_Discussed 2026-10-01._

**Idea.** Let the user ask natural-language questions across their whole record ("when did the
distortion start, and what changed after the March appointment?"), including images and scanned
reports, with every answer citing the entries it came from.

**Decided so far.**

- **No fine-tuning.** Fine-tuning teaches style, not facts; the record changes daily; a tuned model
  cannot cite provenance and cannot forget a deleted entry. Use retrieval (or whole-record context)
  with a strong general model instead. Revisit LoRA only for a specific, repeatable failure that
  prompting and retrieval cannot fix.
- **Hosted API, not a local model.** The development Mac cannot run a capable local model.
- **Whole-record context before RAG.** One person's diary likely fits in a ~1M-token context. Send
  the record with prompt caching; add a search index only if the record outgrows it.
- **Must be multimodal** (photos, Amsler drawings, scanned reports, PDFs).

**Candidate models** (prices per 1M tokens, input / output, as researched 2026-10-01 — re-check
before building):

| Model | Price | Cached input | Inputs | Notes |
|---|---|---|---|---|
| GPT-6 Luna (OpenAI) | $0.10 / $0.50 | $0.01 | text, images | US-hosted; efficiency tier |
| DeepSeek V4.1 Flash | $0.15 / $0.60 off-peak (2× peak) | $0.003 | text, images | Open weights; first-party API in China |
| GLM-5.3 Flash (Zhipu) | $0.15 / $0.50 | $0.03 | text, images, video | Open weights; first-party API in China |
| Claude Sonnet 5.5 | $2 / $10 | $0.20 | text, images, PDF | US-hosted; stronger reasoning tier |
| Claude Haiku 4.5 | $1 / $5 | — | text, images, PDF | For bulk tagging / extraction |

At personal scale cost is negligible for all of them (~$0.002–0.05 per question with caching).
**Choose on data jurisdiction and answer accuracy, not price.** For DeepSeek / GLM, use a
non-China host of the open weights rather than the first-party API. Prefer providers with
zero-data-retention and no training on inputs.

**Blocked by.**

- **Non-negotiable 1 (local-first, no third-party requests).** Any hosted model sends health data
  off the device. Shipping this in the app requires rewriting that invariant first — e.g. an
  explicit, per-request opt-in that shows exactly what will be sent — plus a guard exception.
  Options considered: (a) stay non-LLM and improve `lib/ask.ts`; (b) opt-in AI with consent
  preview; (c) bring-your-own API key, device-to-provider, no Afterlight backend.
- **Non-negotiable 3 (no interpretation).** Model output must be constrained to organising and
  quoting the record, reviewed by `clinical-copy-reviewer`, and every claim must cite its source
  entry (non-negotiable 2).

**Next step when picked up.** Build a small eval: 10–20 real questions with known answers from an
exported record, run through each candidate (e.g. via one OpenRouter script), score date accuracy
and citation correctness. Pick the cheapest model that gets them right.

---

## Modern Web Guidance audit (native dialog, popover, theming)

_Discussed 2026-11-16._ Source: [GoogleChrome/modern-web-guidance](https://github.com/GoogleChrome/modern-web-guidance)
(242 guides, read from a local clone; its `legacy-scan` CLI was not run).

**Idea.** Swap hand-built UI plumbing for platform features where the guides say the browser now
does it better, without breaking the non-negotiables.

**Found, worth doing (small, low risk).** _Done 2026-11-16: all three fixed, with tests._

- **Startup theme flash.** `index.html` ships `data-theme="dark"` and `theme-color #0a0e16`, but
  the default theme is `light` (`lib/prefs.ts`) and prefs apply only after IndexedDB loads, so
  first paint is dark and the browser chrome stays dark in every theme. Add
  `<meta name="color-scheme">`, match the HTML default to the real default, and update
  `theme-color` in `applyPrefs`. Guides: `dark-mode`, `browser-ui-theming`.
- **IME Enter bug.** The new-question input (`pages/Appointments.tsx:334`) saves on raw `Enter`,
  which also ends a CJK composition: half-typed text gets saved. Use a `<form>` submit or check
  `isComposing` / `keyCode === 229`. Guide: `ime-safe-enter-submit`.
- **Body scroll lock.** The presentation view sets `document.body.style.overflow = "hidden"`; the
  guide says use `overscroll-behavior: contain` on the dialog and its `::backdrop` instead. Guide:
  `prevent-page-scroll-under-modal-dialog`.

**Found, a phase of its own (structural).** _Became phase 18 (`docs/plan/phase-18-native-dialog.md`), 2026-11-16._

- **Native `<dialog>`.** Five overlays are hand-built `role="dialog"` divs with their own focus
  trap, Escape stack, focus return and `inert` toggling: `Modal` (`components/ui.tsx`), `Sheet`,
  `CommandPalette`, `Onboarding`, and the brief's presentation view. `showModal()` gives all of
  that natively plus top layer and `::backdrop`. `closedby="any"` has no Safari support, so keep
  a click-outside fallback. Touches a11y and keyboard tests; needs the `a11y-auditor`.
- **Native popover.** The header `Popover` (`components/Chrome.tsx`) hand-rolls outside-click and
  Escape. `popover="auto"` + `popovertarget` does it natively (Baseline 2025-01, iOS 18.3+).
  Keep the current absolute positioning: anchor positioning is only in Safari 27.
- **Overlay animation** with `@starting-style` + `transition-behavior: allow-discrete` once the
  above land. Guide: `animate-to-from-top-layer`.

**Minor.** _Done 2026-11-18._ Atlas and palette search aren't inside `<search>` (now
`role="search"`, named; React 18's types lack the element); `.quick` hides its scrollbar on
phones (now thin and themed); two duplicate `prefers-reduced-motion` blocks in `styles.css`
(one removed).

**Deliberately not adopted.** Temporal (no Safari), CSS anchor positioning (Safari 27 only),
`interestfor` tooltips and `popover="hint"` (Chromium/Firefox only), `ariaNotify()` (Baseline only
since 2026-09), `<meta name="text-scale">` (Chromium only; the app already has its own type scale
and leaves the root font size at 100%), WebMCP and built-in AI (non-negotiables 1 and 3),
passkeys (there are no accounts).

**Already in line with the guides.** Root `font-size: 100%` with a rem-based scale,
`:focus-visible`, per-theme `color-scheme`, reduced-motion handling, local (non-UTC) day keys, no
`innerHTML`, `text-wrap: balance`, `oklch`/`color-mix`.

**Open question.** There's no written browser-support policy. The guides assume "Baseline Widely
available" unless told otherwise. Decide the target (likely: current and previous iOS Safari) and
write it into `AGENTS.md`.

---

## Clinical-dashboard look in the eye app

_Discussed 2026-11-18._ The user asked for the "clinical dashboard" visual style (the vision
board behind the separate body dashboard) in the eye app, and explicitly **not** the AI
assistant or whole-body work.

**Done 2026-11-18** (phase 19 in the ledger): measurement cards, the trend chart with treatment
dates, and the two-column wide layout, at the top of My Eyes.

**Left, needs a decision or a clinician.**

- Small neutral captions under the acuity bar's ends ("larger letters" / "smaller letters") —
  the clinical-copy reviewer suggested them; held until a clinician confirms the bar direction.
- A big latest-number readout (the vision board's gauge): the cards already show the latest in
  large type; a gauge would add nothing a grade-free version can say.
- Eye hero with the clinician-named region, and a "what my clinician asked me to do" card: both
  need a model change and `record-integrity-reviewer`.

**Done 2026-11-18 (chore/a11y-small-fixes).** `.card-title` and `.badge` now use `--fs-sm`
(14px at 100%): a heading and a provenance badge carry meaning, so they are not small print. The
eye toggle's focus ring no longer spills past its pill (`.seg` padding follows `--focus-width`;
ring on the button's edge). On phones the four Today shortcuts sit 2×2 instead of in a row that
scrolled sideways.

**Small print audited 2026-11-18 (chore/small-print-audit).** Every other `--fs-xs` use was
checked against the rule that small print is for labels and captions only. Moved to `--fs-sm`
because they are content: the drawing disclaimer, Today's latest-acuity line and recent-entry
dates, the search hit's date and source, Ask's "Read as" and "Source", the brief's identifier and
section headings, and the QR card's text. Left as captions: menu and palette footers, the "esc"
hint, swatch names, page kickers, OD/OS beside a named eye, drawing-tool and dock labels (each
has an icon and a name), table column headers, atlas region tags, the 14-day strip's day numbers
and the visit tile's month (both repeated in text), and the shortcut hints (hidden on phones).


---

## Verification loops: lessons from the Claude Code team and pstack

_Discussed 2026-11-19._ Sources: Anthropic's "How the Claude Code team thinks about verification",
"Building verification loops in Claude Code with skills", and Atlasnote's write-up of Lauren Tan's
pstack. (Her two X posts were paywalled and not read.)

**Idea.** Treat the gate, the e2e suite and the reviewer subagents as one verification loop, and
apply what those teams learned: done means runnable evidence; slow or flaky checks get run less and
gamed more; checks must sit where the change they judge cannot edit them; every miss becomes a
reviewed rule, and rules get pruned.

**Decided so far.**

- **Done (2026-11-19): e2e sharded by measured duration.** Desktop e2e was one 32–45 min serial
  run because software-GL pages starve each other (V-107). It now runs on 5 runners (phone on 3),
  each still one worker, packed by `scripts/e2e-shard.mjs` from `app/e2e/timings.json`. The script
  lists every test from Playwright and fails if any test is missing, doubled, or a shard is empty,
  so speed never comes from running less. Expected wall time ~10–12 min instead of ~33–45.
  Refresh the timings when the shard summary drifts: download a run's `e2e-results-*` artifacts and
  run `npm run e2e:shard -- --record *.json`.
- **Done (2026-11-19): superseded PR runs are cancelled.** A verdict on a commit nobody will merge
  is noise; runs on `main` are never cancelled.
- **Retries stay at zero.** Matches the article's rule exactly: a flaky test is fixed at the root
  or deleted with the reason written down — never retried, slept, or skipped into passing.

**Candidates, roughly in order of value.**

1. **Flaky-test ledger.** Three of the four desktop e2e runs on 2026-11-18 failed:
   `settings.spec.ts` "export re-imports as merge … danger zone" timed out in two,
   `engine.spec.ts` "turns with the keyboard" in one, and the appointment touch-target check in
   two (fixed in 29bd799). Each open flake gets a V-number, a root cause or a deletion. A failure
   that eats a 2-minute CI timeout also costs shard time.
2. **Checks a change cannot edit.** `check-invariants.mjs` enforces the non-negotiables but runs
   from the PR's own tree, so a PR can weaken the rule it is judged by. Run the guard from the base
   branch against the PR's files. Start in observe mode (report what would fail), then enforce.
3. **Diff-triggered checklist.** One file of items, each with a trigger readable from a diff, a
   check, and the V-number or PR it came from (e.g. touches `lib/` → record-integrity-reviewer;
   new user-facing health wording → clinical-copy-reviewer; touches the renderer → GPU-leak e2e).
   `/gate` runs only the matching items, typically a handful, instead of everything or nothing.
4. **Property tests for the record.** Hand-rolled seeded generators (no new dependency):
   export → import round-trips losslessly with provenance intact; import-as-merge is idempotent;
   every migration run twice equals once. These catch what example tests written by the same
   author don't think of.
5. **Escalate after three rounds.** An agent that fails the gate three times stops and reports to
   a human with the evidence, instead of loosening the check.
6. **Stamp commits with what was verified** (a `Verified:` trailer: gate, e2e projects, reviewers
   run, or "none") so unverified commits can be found later.
7. **Prune on a schedule.** The invariants script, reviewer prompts and e2e suite only grow; review
   them quarterly for rules that no longer catch anything.

**Not taken, and why.**

- More Playwright workers per runner: reintroduces V-107 starvation.
- Playwright's built-in `--shard`: splits by count into contiguous chunks, which put all of
  `engine.spec.ts` (15 of the 32 desktop minutes) on one runner.
- Skipping e2e on docs-only changes: saves runner time, not wall time, and nothing yet guarantees
  the path filter stays right. Revisit if runner minutes become a cost.
- Reusing the verify job's build in e2e: saves ~1 min per shard but makes e2e wait for verify.

**Open questions.** Is the base-branch guard worth the extra CI step for a one-person repo? Which
of the open flakes are real product bugs (the settings export timeout could be one)?

---

## Vision board: "clinical dashboard" look (MediFlex / Aurex Living reference)

_Discussed 2026-10-27._

**Shots.** `docs/vision-board/mediflex-reference-1.webp` … `-4.webp`. Kept on disk only and
git-ignored: they are third-party work (© Aurex Living) and this repo is public.

**Idea.** The user shared four reference shots of a hospital dashboard concept ("MediFlex",
© Aurex Living 2026) as the direction Afterlight should grow towards: a large glass shell over a
blurred landscape, pill navigation, a translucent 3D anatomy hero with a highlighted organ and a
hotspot, a right-hand rail of metric cards with range bars, a trend chart with event markers, a
big-number gauge, and a report/risk section underneath.

The reference is a multi-patient hospital tool about the heart and gut. Afterlight is a
single-person eye diary. What carries over is the **visual language and layout**, not most of the
content. Each element below is sorted into adopt, adapt, or reject against the non-negotiables.

### Adopt (fits as-is; mostly extends the liquid-glass work)

| Element in the reference | Afterlight version | Notes |
|---|---|---|
| Glass shell over a soft blurred backdrop | Already the liquid-glass direction | Keep `solid_surfaces` and contrast tests; blur must never sit behind body text. |
| Pill navigation with the active pill raised | Already the floating dock | Nothing new needed. |
| Large rounded cards, one idea per card, generous padding | Today and MyEyes cards | Cards are the right unit for low vision; keep them ≥ 44px targets. |
| Two-column wide layout: hero left, rail of cards right | New wide-screen layout for Today / MyEyes | Tablet and desktop only. Phones stay one column. |
| Zoom +, −, full-screen buttons on the visual | Visualize / explorer controls | Real buttons with names, not only pinch and scroll. |
| "View full report" call to action | Opens the appointment brief / PDF | The brief is already the "report"; this is just a better door to it. |
| Search pill in the header | Command palette / global search | Exists; could be shown as a pill on wide screens. |

### Adapt (the idea is good; the reference version breaks a rule)

1. **Anatomy hero with a highlighted organ and a hotspot.** → An eye hero (the explorer or a
   rendered cross-section) with the region the *clinician named* highlighted — macula, optic disc,
   retina.
   - Non-negotiable 5: the more realistic the render, the louder the "generic, educational, not
     your eye" label. A hotspot on a generic eye looks like "your problem is here", so the
     highlight must be labelled as the region named in a clinician-documented record, with the
     source shown, and must link to that record.
   - Only regions from clinician-documented or document-extracted records, never from symptoms
     the patient typed (that would be inference).
2. **Metric cards with a value, a range bar and "Normal / Optimal / Borderline High".** → Cards for
   the person's own measurements (visual acuity per eye, IOP, OCT central thickness): latest value,
   date, source tag, and a small line of *their own* history.
   - Drop the status words and the coloured reference ranges (non-negotiable 3).
   - A target line is allowed only if a clinician documented it (e.g. "target IOP below 18 set by
     Dr X, 3 Mar"), shown as a clinician-documented record.
   - No reading → "Not recorded", never an empty bar (non-negotiable 4).
   - Title "Key areas of concern" → something neutral like "What you're tracking".
3. **Trend chart with time markers (the "Health Plan" line with medication icons).** → The
   strongest idea in the set: one measurement over time with treatment events (injections, drop
   changes, surgery) as markers along the axis. It answers "what changed after the injection?"
   without saying whether it is good.
   - No shaded "healthy band" unless clinician-documented. Gaps in data stay visible gaps.
   - Needs a text equivalent (`lib/describe.ts`) and per-eye separation.
4. **Big single-number readout ("54 bpm" gauge).** → A large latest value is good for low vision.
   The red-to-green arc is not: it grades the reading. Use a plain number and date, or a neutral
   arc showing only position within the *person's own* recorded min–max.
5. **Stress / sleep sliders.** → Optional patient-reported context fields (sleep, screen time,
   glare), shown as the person's own words or ratings, never as "impact". Must stay optional to
   protect the 30-second daily loop (non-negotiable 7).
6. **"Lifestyle Actions" list.** → "What my clinician asked me to do": instructions copied from
   clinician-documented records, verbatim, with source and date. No generated advice and no
   "−15% risk" numbers.
7. **Bell and avatar in the header.** → An avatar is fine as a local profile picture (no account).
   A notification bell conflicts with non-negotiable 6 unless it only ever holds calm,
   user-scheduled reminders (e.g. drops, next visit) and never alerts about readings.

### Reject (cannot ship under the current non-negotiables)

| Element | Why |
|---|---|
| Risk Score bar ("High 35.4%") and "18.4% risk of a cardiovascular event over 10 years — Moderate Risk" | Non-negotiable 3: a risk score and a prognosis. Also alarm colour as decoration (6). |
| "Heart age 48 vs chronological age 40 — aging 4 years faster" | Interpretation plus a frightening comparison. No "eye age" equivalent. |
| Normal / Optimal / Borderline High labels on values | Telling someone a reading is normal is reassurance (3); borderline is alarm (6). |
| Red-to-green gradients on readings | Grades a result by colour; also carries meaning by colour alone (accessibility). |
| Biomarker percentile comparison | Comparing the person to a population is interpretation. |
| Patients / Doctors / Beds & Resources navigation | Hospital, multi-patient features; Afterlight has one user and no backend (1). |
| Heart and digestive content | Out of scope — see open question 1. |

### What this would take

Rough order, smallest first; none of it is planned yet.

1. **Measurement card component** — latest value per eye, source tag, own-history sparkline,
   "Not recorded" state. Reuses existing measurement records; no model change.
2. **Trend chart with treatment markers** — one measurement over time, events from treatment and
   procedure records. Needs `describe.ts` text, keyboard stepping through points, per-eye lines
   that are not told apart by colour alone.
3. **Wide-screen Today / MyEyes layout** — hero + right rail, phones unchanged.
4. **Eye hero with clinician-named region** — needs an anatomy-region field on clinician-documented
   records (a model change → `/new-record-type` or a migration, plus `record-integrity-reviewer`),
   and a boundary label review.
5. **Clinician instructions card** — needs a place to store instructions as clinician-documented
   text; wording on it goes through `clinical-copy-reviewer`.

Every step needs `a11y-auditor`; steps 2, 4 and 5 also need `clinical-copy-reviewer`.

**Open questions.**

1. ~~**Eyes only, or the whole body?**~~ **Decided 2026-10-27: grow to the whole body.** See
   "Whole-body Afterlight" below for what that changes.
2. **Who is the reader?** The reference is built for staff watching many patients. Afterlight is
   built for one frightened person. If a clinician view is wanted, it is the printed brief, not a
   second dashboard.
3. **Is the hero 3D?** The explorer is heavy for a home screen and needs WebGL; a static rendered
   eye may be enough for Today, with the explorer one tap away.
4. **Gauge or not?** Is a big number with a date enough, or is there a neutral way to show "where
   this sits in my own history" that does not read as a grade?

---

## Whole-body Afterlight

_Discussed 2026-10-27. Decision: the user wants Afterlight to grow from an eye diary into a
whole-body diary._

**What stays the same.** All seven non-negotiables. Local-first, provenance, no interpretation,
missing shown as missing, generic anatomy labelled, calm, a 30-second daily loop. Low-vision
accessibility stays the design baseline: it is a strength for any patient, not only eye patients.

**What changes.**

1. **Data model.** Every record carries `eye: Eye` (`right | left | both | not_applicable`), in
   about 20 places in `lib/models.ts`. That becomes a general body location: a body system
   (eyes, heart and circulation, digestion…), a site within it, and *laterality* (left/right also
   applies to knees, kidneys, ears). The eye is one site with laterality.
   - Must be **additive**: keep `eye`, add the new fields, map existing records on import. Old
     exports must still load. Needs `/new-record-type` discipline, a migration test and
     `record-integrity-reviewer`. An irreversible migration needs a human (AGENTS.md §5).
   - Measurement kinds and units grow per system (blood pressure, heart rate, HbA1c, cholesterol,
     weight). Units must be stored, never assumed (mmol/L vs mg/dL).
2. **Clinical review, the largest cost.** Every system brings condition explainers, procedure
   steps, symptom wording and its **own emergency sentence** (chest pain, stroke signs, a sudden
   loss of vision). None of it can be written by an agent and shipped; each system is a new
   clinical-review pack with a human sign-off. Plan review time per system, not per release.
3. **Lab reports and their printed flags.** Blood tests arrive with reference ranges and H/L flags
   printed by the lab. Showing those is not Afterlight interpreting; it is quoting the document.
   Proposal: show them only as **document-extracted**, verbatim, with the source, never recoloured
   or summarised as "normal". **Needs a human decision** before it ships, because it sits right on
   the line of non-negotiable 3.
4. **Pages and navigation.** `WhatISee`, `MyEyes`, `Imaging` and the self-tests (Amsler, home
   acuity, contrast, colour) are eye-specific. They become the **Eyes module**. Other systems get
   their own module pages. The person picks which systems they track; untracked systems never
   appear, so `Today` doesn't grow for everyone (non-negotiable 7).
5. **The hero visual.** A generic body with the person's *tracked* systems marked, drilling into a
   system; the current eye explorer becomes the Eyes drill-down. Needs an offline, licence-clean
   body model (`docs/asset-pipeline.md`) and the "generic, not your body" label, louder the more
   realistic it gets.
6. **The appointment brief.** A cardiologist doesn't want the eye diary. Briefs and shared extracts
   become **scoped by system** as well as by date range (`lib/brief.ts`, `lib/share.ts`).
7. **Data in.** Most non-eye readings come from home devices (BP cuff, glucose meter, watch).
   Manual entry first. Importing a file the person exports themselves (e.g. Apple Health export,
   Health Connect) stays local and fits non-negotiable 1; a live cloud sync would not.
8. **Wording in the repo.** AGENTS.md, product-context, boundaries, the guide, the landing page,
   the guard's banned-copy list and non-negotiable 5 ("not your eye") all say "eye". Rewording a
   non-negotiable needs a human (AGENTS.md §5).

**Suggested path: eye-first, body-ready.**

1. Generalise the model and the shell (body location, module registry, per-system brief scope)
   while the Eyes module stays exactly as it is. No new clinical content yet.
2. Pilot **one** second system end to end, including its clinical-review pack and emergency
   sentence, before adding more. Heart and circulation matches the reference and has simple home
   measurements (blood pressure, heart rate).
3. Then the body hero, then more systems one at a time.

**Open questions.**

1. ~~Which system is the pilot?~~ **Decided 2026-10-27: heart and circulation.**
2. Do lab-printed reference ranges and flags appear, verbatim and labelled as document-extracted?
3. Is it still "Afterlight"? The name works for eyes; it may or may not for the whole body.
4. Who signs off clinical copy outside ophthalmology? The current review is set up for eyes.

### To do — not started (recorded 2026-10-27, do not implement yet)

The user chose **heart and circulation** as the pilot and has **years of Apple Health data** to
bring in. Order:

- [ ] **Generalise the model** — body system + site + laterality alongside `eye`, additive,
      old exports still load, migration test, `record-integrity-reviewer`.
- [ ] **Heart and circulation measurement kinds** — blood pressure (systolic/diastolic as one
      reading), resting heart rate, heart rate, HRV, walking heart rate, VO2 max, SpO2. Units
      stored, never assumed.
- [ ] **Apple Health import** (see notes below).
- [ ] **Heart & circulation clinical-review pack** — explainers, emergency sentence; human
      sign-off before anything ships.
- [ ] **Trend chart with treatment markers** and **measurement cards** for the new kinds.
- [ ] **Brief scoped by system** so a cardiology brief excludes the eye diary.

**Apple Health import — notes.**

- **Input:** the `export.zip` the user makes in the Health app (Profile → Export All Health
  Data). Parsed entirely in the browser; nothing uploaded (non-negotiable 1).
- **Size:** years of data means `export.xml` can be gigabytes, mostly heart-rate samples every few
  minutes. Needs a **streaming** XML parser in a worker, progress shown, cancellable — never load
  the whole file into memory.
- **What to read first:** `HKQuantityTypeIdentifierBloodPressureSystolic/Diastolic` (paired
  inside a `Correlation`), `RestingHeartRate`, `HeartRate`, `HeartRateVariabilitySDNN`,
  `WalkingHeartRateAverage`, `VO2Max`, `OxygenSaturation`. Later: `electrocardiograms/*.csv`
  and `clinical-records/*.json` (FHIR, which would be clinician-documented or
  document-extracted, not device-measured).
- **Provenance:** every row is `device-measured`, keeping Apple's `sourceName` / device (Watch,
  a BP cuff app, manual entry in Health). Rows the user typed into Health are patient-reported,
  not device-measured — check `sourceName` and the metadata.
- **Volume:** keep raw samples or only daily summaries (min / max / resting)? Millions of
  heart-rate rows in IndexedDB affect export size, search and brief speed. Open decision.
- **Re-import:** the export has no stable IDs. Dedupe on type + start + end + source + value so
  importing a newer export adds only new rows. Every imported row is removable in one action
  per import batch.
- **Apple's own judgements:** irregular-rhythm notifications, high/low heart rate alerts, AFib
  burden and ECG classifications are Apple's interpretation. If shown at all, quote them verbatim
  as the device's output with the source, never restated by Afterlight. **Needs a human
  decision**, like lab flags.
- **Later:** the same importer shape for Android Health Connect exports.
