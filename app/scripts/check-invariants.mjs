#!/usr/bin/env node
// Mechanical enforcement of the non-negotiables in AGENTS.md.
// Cheap, boring checks that catch the failures an agent is most likely to introduce.
// Anything that needs judgement is deliberately NOT here — see "What requires a human".

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, extname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const srcDir = join(appDir, "src");
const repoDir = resolve(appDir, "..");

const failures = [];
const warnings = [];

const fail = (file, line, rule, detail) =>
  failures.push({ file: relative(repoDir, file), line, rule, detail });
const warn = (file, line, rule, detail) =>
  warnings.push({ file: relative(repoDir, file), line, rule, detail });

function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else if ([".ts", ".tsx", ".css", ".html"].includes(extname(entry))) out.push(full);
  }
  return out;
}

const files = walk(srcDir);

/* ---------- 1. Local-first: no network, no third-party assets ---------- */

const NETWORK_PATTERNS = [
  [/\bfetch\s*\(/, "fetch() call"],
  [/\bXMLHttpRequest\b/, "XMLHttpRequest"],
  [/navigator\.sendBeacon/, "sendBeacon"],
  [/\bnew\s+WebSocket\b/, "WebSocket"],
  [/\bnew\s+EventSource\b/, "EventSource"],
  [/https?:\/\/(?!localhost|127\.0\.0\.1)[a-z0-9.-]+\.[a-z]{2,}/i, "remote URL"],
];

// Allowed: links a user may deliberately open, and the mm-accurate anatomy citations in comments.
//
// A `const SOMETHING_URL = "https://…"` declaration is also allowed. The rule exists to catch
// runtime *requests*, and the fetch-shaped patterns above catch those directly; a constant holding
// a destination for an anchor is not one. `npm run nonetwork` is the backstop: it reads the built
// output and fails on any URL a browser would actually load.
const URL_ALLOW =
  /(^\s*(\/\/|\*|<!--))|href=|xmlns|schema|w3\.org|shields\.io|\b[A-Z0-9_]*(?:URL|LINK)\s*=/;

for (const file of files) {
  const text = readFileSync(file, "utf8");
  const lines = text.split("\n");
  lines.forEach((line, i) => {
    for (const [re, label] of NETWORK_PATTERNS) {
      if (!re.test(line)) continue;
      if (label === "remote URL" && URL_ALLOW.test(line)) continue;
      if (/eslint-disable.*local-first/.test(line)) continue;
      fail(file, i + 1, "local-first", `${label}: ${line.trim().slice(0, 100)}`);
    }
  });
}

/* ---------- 2. No diagnosis, no risk scores, no false reassurance ---------- */

const BANNED_COPY = [
  [/\byou (probably|likely|may|might|could|most likely|appear to) have\b/i, "tells the user what they have"],
  [/\brisk score\b|\brisk level\b|\bseverity score\b/i, "risk scoring"],
  [/\b\d+\s?%\s?(chance|risk|probability|likelihood)\b/i, "probability estimate"],
  [/your (vision|sight|eyes?) (is|are|has been)? ?(getting )?(worse|declining|deteriorating)/i, "prognosis"],
  [/\b(you'?re|you are) (fine|okay|ok|safe|healthy)\b/i, "false reassurance"],
  [/\b(looks|appears|seems) (normal|healthy|fine)\b/i, "interpretation as normal"],
  [/\bno cause for concern\b|\bnothing to worry about\b/i, "false reassurance"],
  [/\b(diagnos(is|e|ed) suggests?|suggests? (that )?you)\b/i, "diagnostic suggestion"],
];

for (const file of files) {
  if (file.endsWith(".css")) continue;
  // Tests quote the very phrases they assert are absent; scanning them flags the guard's own
  // safety net as a violation.
  if (/\.test\.tsx?$/.test(file)) continue;
  const text = readFileSync(file, "utf8");
  const copyLines = text.split("\n");
  copyLines.forEach((line, i) => {
    if (/^\s*(\/\/|\*)/.test(line)) return; // comments are not user-facing
    // A sentence that denies making a claim is not making one: "never suggests what you might
    // have" is the opposite of what this rule exists to catch. Prose wraps, so judge the
    // surrounding sentence rather than a fragment of it.
    const sentence = [copyLines[i - 1] ?? "", line, copyLines[i + 1] ?? ""].join(" ");
    const denies = /\b(never|not|cannot|does not|doesn't|no)\b/i.test(sentence);
    for (const [re, label] of BANNED_COPY) {
      if (re.test(line) && !denies) {
        fail(file, i + 1, "no-interpretation", `${label}: ${line.trim().slice(0, 100)}`);
      }
    }
  });
}

/* ---------- 3. Provenance: every record type declares a source ---------- */

const models = readFileSync(join(srcDir, "lib/models.ts"), "utf8");
const RECORD_EXEMPT = new Set([
  // Not clinical records: app plumbing, derived views, and value objects.
  "AppMeta", "StoredFile", "BriefSection", "BriefPayload", "DrawingMark",
  "TimelineEvent", "GeneratedBrief",
  // The id is the eye ("right" | "left"), and a baseline is always the person's own words.
  "EyeBaseline",
  // A line of an already-per-eye brief panel; the eye is the panel it sits in.
  "BriefItem",
]);

for (const match of models.matchAll(/export interface (\w+) \{([\s\S]*?)\n\}/g)) {
  const [, name, body] = match;
  if (RECORD_EXEMPT.has(name)) continue;
  const hasDate = /\b(date|date_time|first_documented|first_seen|start_date)\b/.test(body);
  if (!hasDate) continue;
  if (!/\bsource_type\b/.test(body)) {
    fail(join(srcDir, "lib/models.ts"), 0, "provenance", `${name} has a date but no source_type`);
  }
  // A daily log deliberately spans the whole day, not one eye; its symptoms carry the eye.
  if (name !== "DailyLog" && !/\beye\b/.test(body)) {
    warn(join(srcDir, "lib/models.ts"), 0, "provenance", `${name} has no eye field — is it eye-specific?`);
  }
}

/* ---------- 4. Dependencies stay minimal ---------- */

const pkg = JSON.parse(readFileSync(join(appDir, "package.json"), "utf8"));
const ALLOWED_RUNTIME = new Set(["react", "react-dom", "three"]);
for (const dep of Object.keys(pkg.dependencies ?? {})) {
  if (!ALLOWED_RUNTIME.has(dep)) {
    fail(join(appDir, "package.json"), 0, "dependencies", `unapproved runtime dependency: ${dep}`);
  }
}
const TELEMETRY = /analytics|telemetry|sentry|posthog|mixpanel|amplitude|gtag|segment|datadog/i;
for (const dep of [...Object.keys(pkg.dependencies ?? {}), ...Object.keys(pkg.devDependencies ?? {})]) {
  if (TELEMETRY.test(dep)) {
    fail(join(appDir, "package.json"), 0, "local-first", `telemetry dependency: ${dep}`);
  }
}

/* ---------- 5. Generic visualizations carry their boundary ---------- */

const visualize = join(srcDir, "pages/Visualize.tsx");
const visualizeText = readFileSync(visualize, "utf8");
if (!/not a reconstruction of your own|not your (eye|anatomy)|generic and educational/i.test(visualizeText)) {
  fail(visualize, 0, "generic-boundary", "Visualize is missing its 'generic, not your eye' boundary");
}

// The overview puts a generic eye beside the person's own values, so it carries its own boundary.
const overview = join(srcDir, "pages/Overview.tsx");
if (existsSync(overview) && !/this is not your eye/i.test(readFileSync(overview, "utf8"))) {
  fail(overview, 0, "generic-boundary", "Overview's generic eye is missing its 'not your eye' boundary");
}

/* ---------- 6. Self-tests are never presented as clinical measurements ---------- */

const selfTestFiles = files.filter(
  (f) => /selftest|SelfTests|components\/tests\//i.test(f) && !/\.test\.tsx?$/.test(f),
);

if (selfTestFiles.length > 0) {
  const selfTestSource = selfTestFiles.map((f) => readFileSync(f, "utf8")).join("\n");

  // The boundary sentence must exist and must be used, not merely defined.
  if (!/not a measurement of your vision/i.test(selfTestSource)) {
    fail(
      join(srcDir, "lib/selftest.ts"),
      0,
      "self-test-boundary",
      "the self-test boundary wording is missing",
    );
  }

  // A bare Snellen fraction in self-test UI would read as a clinical acuity.
  for (const file of selfTestFiles) {
    const text = readFileSync(file, "utf8");
    text.split("\n").forEach((line, i) => {
      if (/^\s*(\/\/|\*)/.test(line)) return;
      if (/["`>]\s*\d+\/\d+\s*["`<]/.test(line)) {
        fail(file, i + 1, "self-test-boundary", `bare acuity fraction: ${line.trim().slice(0, 80)}`);
      }
      // Options the person picks (room lighting "Normal") describe conditions, not results.
      const isChoice = /<option|value=/.test(line);
      if (!isChoice && /\b(pass|fail|passed|failed|normal|abnormal)\b/i.test(line) && /["`]/.test(line)) {
        warn(file, i + 1, "self-test-boundary", `pass/fail language: ${line.trim().slice(0, 80)}`);
      }
    });
  }
}

/* ---------- 7. The ask layer never invents ---------- */

const askPath = join(srcDir, "lib/ask.ts");
const askText = readFileSync(askPath, "utf8");
if (!/I could not find that in your stored records\./.test(askText)) {
  fail(askPath, 0, "no-invention", "the exact not-found sentence is missing from ask.ts");
}
for (const bad of ["openai", "anthropic", "generateText", "llm", "completion("]) {
  if (askText.toLowerCase().includes(bad)) {
    fail(askPath, 0, "no-invention", `ask.ts must stay deterministic — found "${bad}"`);
  }
}

/* ---------- 7b. The atlas is a reference, never a suggestion engine ---------- */

const atlasFiles = files.filter((f) => /engine\/conditions\/|components\/Atlas/.test(f) && !f.includes(".test."));
for (const file of atlasFiles) {
  const text = readFileSync(file, "utf8");
  text.split("\n").forEach((line, i) => {
    if (/^\s*(\/\/|\*)/.test(line)) return;
    // Ranking conditions against someone's own symptoms would turn a reference into a diagnosis.
    if (/(likely|possible|probable|suspected)\s+(condition|diagnos|cause)/i.test(line)) {
      fail(file, i + 1, "no-interpretation", `suggests a diagnosis: ${line.trim().slice(0, 80)}`);
    }
    if (/(match|rank|score).*(symptom|yourSymptoms)/i.test(line) && !/never|not /i.test(line)) {
      fail(file, i + 1, "no-interpretation", `ranks conditions against symptoms: ${line.trim().slice(0, 80)}`);
    }
  });
}

/* ---------- 7c. Vision simulations keep their soft edges and their boundary ---------- */

const simPath = join(srcDir, "engine/simulate/vision.ts");
if (existsSync(simPath)) {
  const simText = readFileSync(simPath, "utf8");
  if (!/not a measurement of anyone's vision/i.test(simText)) {
    fail(simPath, 0, "simulation-boundary", "the simulation boundary wording is missing");
  }
  simText.split("\n").forEach((line, i) => {
    if (/^\s*(\/\/|\*)/.test(line)) return;
    // The hard black tunnel is the most misleading picture in this whole subject.
    if (/(fillStyle|strokeStyle|addColorStop)[^\n]*(#000\b|rgba?\(\s*0\s*,\s*0\s*,\s*0)/.test(line)) {
      fail(simPath, i + 1, "simulation-boundary", `field loss painted black: ${line.trim().slice(0, 80)}`);
    }
  });
}

/* ---------- 7d. Trends describe, they never judge ---------- */

const trendsPath = join(srcDir, "lib/trends.ts");
if (existsSync(trendsPath)) {
  const trendsText = readFileSync(trendsPath, "utf8");
  const VERDICT_WORDS =
    /"(?:[^"]*\b(worse|worsening|better|improving|improved|declining|deteriorating|stable|normal|abnormal|elevated|concerning|significant)\b[^"]*)"/i;
  trendsText.split("\n").forEach((line, i) => {
    if (/^\s*(\/\/|\*)/.test(line)) return;
    const match = line.match(VERDICT_WORDS);
    if (match) {
      fail(trendsPath, i + 1, "no-interpretation", `trend copy passes judgement: ${match[1].slice(0, 80)}`);
    }
  });
}

/* ---------- 8. Condition profiles never become diagnoses ---------- */

const conditionsPath = join(srcDir, "lib/conditions.ts");
const conditionsText = readFileSync(conditionsPath, "utf8");
for (const [, blurb] of conditionsText.matchAll(/blurb:\s*"([^"]+)"/g)) {
  if (/\byou have\b(?! had)|\byou are diagnosed\b/i.test(blurb)) {
    fail(conditionsPath, 0, "no-interpretation", `profile blurb reads as a diagnosis: "${blurb}"`);
  }
}

/* ---------- 9. A shared extract is scoped narrowly by default ---------- */

const sharePath = join(srcDir, "lib/share.ts");
if (existsSync(sharePath)) {
  const shareText = readFileSync(sharePath, "utf8");
  const defaults = shareText.match(/export function defaultScope[\s\S]*?\n}/)?.[0] ?? "";
  // Handing over four years of scans because the default was convenient is a privacy failure the
  // app would have caused, not one the person chose.
  for (const store of ["imaging", "documents", "diagnoses", "procedures", "medications", "prescriptions"]) {
    if (new RegExp(`\\b${store}:\\s*true`).test(defaults)) {
      fail(sharePath, 0, "share-scope", `defaultScope includes ${store} — the default must be the narrowest useful scope`);
    }
  }
  if (!/includeFiles:\s*false/.test(defaults)) {
    fail(sharePath, 0, "share-scope", "defaultScope must leave original scans and documents out");
  }
  if (!/QR_BOUNDARY[\s\S]{0,200}not encrypted/i.test(shareText)) {
    fail(sharePath, 0, "share-scope", "the QR handoff must say plainly that it is not encrypted");
  }
}

/* ---------- 9b. Nothing read out of a file is confirmed by the app ---------- */

const ingestFiles = files.filter(
  (f) => /lib\/ingest\.ts$|components\/IngestFiles/.test(f) && !f.includes(".test."),
);
for (const file of ingestFiles) {
  const text = readFileSync(file, "utf8");
  const lines = text.split("\n");
  lines.forEach((line, i) => {
    if (/^\s*(\/\/|\*)/.test(line)) return;
    // Confirmation is a human action. An extracted value written as confirmed is a fact the app
    // invented about someone's eye.
    if (/confirmed:\s*true/.test(line)) {
      fail(file, i + 1, "no-invention", `extraction marks a value confirmed: ${line.trim().slice(0, 80)}`);
    }
  });
  if (/source_type:\s*"(patient_reported|clinician_reported|device_measurement)"/.test(text)) {
    fail(file, 0, "provenance", "ingestion must write document_extracted, never a stronger provenance");
  }
}

/* ---------- 9c. The PDF writer stays deterministic ---------- */

const pdfPath = join(srcDir, "lib/pdf.ts");
if (existsSync(pdfPath)) {
  const pdfText = readFileSync(pdfPath, "utf8");
  const NON_DETERMINISTIC = [
    [/\bDate\.now\b/, "Date.now()"],
    [/\bnew Date\b/, "new Date()"],
    [/\bMath\.random\b/, "Math.random()"],
    [/getRandomValues/, "getRandomValues()"],
    [/toLocale(Date|Time|)String/, "locale formatting"],
  ];
  pdfText.split("\n").forEach((line, i) => {
    if (/^\s*(\/\/|\*)/.test(line)) return;
    for (const [re, label] of NON_DETERMINISTIC) {
      if (re.test(line)) {
        // Same record and range, same bytes — that is what makes "did the brief change?" answerable.
        fail(pdfPath, i + 1, "deterministic-pdf", `${label} in the PDF writer: ${line.trim().slice(0, 80)}`);
      }
    }
  });
}

/* ---------- 9d. Every printed page says what the document is ---------- */

const briefPdfPath = join(srcDir, "lib/briefpdf.ts");
if (existsSync(briefPdfPath)) {
  const text = readFileSync(briefPdfPath, "utf8");
  if (!/PATIENT_GENERATED_FOOTER[\s\S]{0,600}not a clinical record/i.test(text)) {
    fail(briefPdfPath, 0, "generic-boundary", "the printed brief's footer must say it is not a clinical record");
  }
  if (!/footer:\s*PATIENT_GENERATED_FOOTER/.test(text)) {
    fail(briefPdfPath, 0, "generic-boundary", "the generated document must carry that footer");
  }
}

/* ---------- 10. Unreviewed clinical wording is admitted where people look ---------- */

const reviewPath = join(repoDir, "docs/clinical-review.md");
if (existsSync(reviewPath)) {
  const reviewStatus = readFileSync(reviewPath, "utf8").match(/\*\*Status:\s*([A-Z ]+)\*\*/)?.[1]?.trim();
  const admits = /has not (?:yet )?been reviewed by an ophthalmologist or optometrist/i;
  // Prose wraps. A check that depends on where a line break happens to fall is a check that will
  // pass or fail for the wrong reason.
  const flat = (file) => readFileSync(file, "utf8").replace(/\s+/g, " ");

  // Where someone actually looks before deciding whether to trust this: the app itself, and the
  // page that invites them in. A caveat only a developer would find is not a caveat.
  const mustAdmit = [join(srcDir, "pages/Settings.tsx"), join(repoDir, "site/index.html")];

  if (reviewStatus !== "REVIEWED") {
    for (const file of mustAdmit) {
      if (!existsSync(file)) continue;
      if (!admits.test(flat(file))) {
        fail(
          file,
          0,
          "clinical-review",
          "docs/clinical-review.md says the clinical wording is unreviewed, and this does not say so",
        );
      }
    }
  } else {
    for (const file of mustAdmit) {
      if (!existsSync(file)) continue;
      if (admits.test(flat(file))) {
        warn(file, 0, "clinical-review", "the review is recorded — this notice is now out of date");
      }
    }
  }
}

/* ---------- report ---------- */

const line = (f) => `  ${f.file}${f.line ? `:${f.line}` : ""}  [${f.rule}] ${f.detail}`;

if (warnings.length) {
  console.log(`\n⚠  ${warnings.length} warning(s):`);
  warnings.forEach((w) => console.log(line(w)));
}

if (failures.length) {
  console.error(`\n✖ ${failures.length} invariant violation(s):\n`);
  failures.forEach((f) => console.error(line(f)));
  console.error(`\nThese are the non-negotiables in AGENTS.md. Fix them, or if a check is wrong,`);
  console.error(`change the check deliberately and say so in the PR — never silence it quietly.\n`);
  process.exit(1);
}

console.log(`✓ invariants: ${files.length} files checked, no violations`);
