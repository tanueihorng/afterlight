import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { contrastRatio, over, parseColor, parseTokens, type RGB } from "./contrast";

const css = readFileSync(join(process.cwd(), "src/styles.css"), "utf8");

const THEMES = [
  { selector: ":root", name: "dark", textMin: 4.5, uiMin: 3 },
  { selector: '[data-theme="light"]', name: "light", textMin: 4.5, uiMin: 3 },
  // The whole point of the high-contrast themes is that they clear AAA.
  { selector: '[data-theme="hc-dark"]', name: "high contrast dark", textMin: 7, uiMin: 4.5 },
  { selector: '[data-theme="hc-light"]', name: "high contrast light", textMin: 7, uiMin: 4.5 },
];

const base = parseTokens(css, ":root");

function tokensFor(selector: string): Record<string, string> {
  const merged = selector === ":root" ? { ...base } : { ...base, ...parseTokens(css, selector) };
  // Resolve `var(--other)` one level deep, which is what the browser paints.
  for (const [key, value] of Object.entries(merged)) {
    const ref = value.match(/^var\((--[\w-]+)\)$/);
    if (ref && merged[ref[1]]) merged[key] = merged[ref[1]];
  }
  return merged;
}

function colour(tokens: Record<string, string>, name: string, onto: RGB): RGB {
  const raw = tokens[name];
  expect(raw, `${name} is not defined`).toBeTruthy();
  const rgb = over(raw, onto);
  expect(rgb, `${name} (${raw}) is not a colour this test can read`).toBeTruthy();
  return rgb!;
}

describe("colour maths", () => {
  it("matches the WCAG reference values", () => {
    const white = parseColor("#ffffff")!;
    const black = parseColor("#000000")!;
    expect(contrastRatio(white, black)).toBeCloseTo(21, 1);
    expect(contrastRatio(white, white)).toBeCloseTo(1, 5);
    // #767676 on white is the canonical 4.5:1 boundary.
    expect(contrastRatio(parseColor("#767676")!, white)).toBeGreaterThanOrEqual(4.5);
  });

  it("flattens a translucent colour onto its background", () => {
    const black = parseColor("#000000")!;
    const half = over("rgba(255, 255, 255, 0.5)", black)!;
    expect(Math.round(half.r)).toBe(128);
  });
});

describe.each(THEMES)("$name theme", ({ selector, textMin, uiMin }) => {
  const tokens = tokensFor(selector);

  // Text that carries content.
  const TEXT_PAIRS: [string, string][] = [
    ["--text", "--bg"],
    ["--text", "--bg-elev"],
    ["--text-2", "--bg"],
    ["--text-2", "--bg-elev"],
    ["--text-3", "--bg"],
    ["--text-3", "--bg-elev"],
    ["--accent-strong", "--bg-elev"],
    ["--right-eye", "--bg-elev"],
    ["--left-eye", "--bg-elev"],
    ["--danger", "--bg-elev"],
    ["--ok", "--bg-elev"],
    ["--warn", "--bg-elev"],
  ];

  // Borders, focus rings, diagram strokes: non-text, so a lower bar, but still a bar.
  const UI_PAIRS: [string, string][] = [
    ["--border", "--bg"],
    ["--border", "--bg-elev"],
    ["--focus-ring", "--bg"],
    ["--focus-ring", "--bg-elev"],
    ["--diagram-alert", "--bg-elev"],
    ["--diagram-good", "--bg-elev"],
  ];

  it.each(TEXT_PAIRS)("%s on %s meets the text minimum", (fg, bg) => {
    const background = colour(tokens, bg, { r: 0, g: 0, b: 0 });
    const ratio = contrastRatio(colour(tokens, fg, background), background);
    expect(
      Number(ratio.toFixed(2)),
      `${fg} on ${bg} is ${ratio.toFixed(2)}:1, needs ${textMin}:1`,
    ).toBeGreaterThanOrEqual(textMin);
  });

  it.each(UI_PAIRS)("%s on %s meets the non-text minimum", (fg, bg) => {
    const background = colour(tokens, bg, { r: 0, g: 0, b: 0 });
    const ratio = contrastRatio(colour(tokens, fg, background), background);
    expect(
      Number(ratio.toFixed(2)),
      `${fg} on ${bg} is ${ratio.toFixed(2)}:1, needs ${uiMin}:1`,
    ).toBeGreaterThanOrEqual(uiMin);
  });

  // A dialog sits on a dimmed page (dialog::backdrop). Someone has to be able to see where it
  // ends: its border, or failing that its fill, must stand out from the dim by the UI minimum.
  it.each(["modal", "sheet", "palette"])("a .%s's edge stands out from the dimmed page", (cls) => {
    const rule = css.match(new RegExp(`\\n\\.${cls} \\{([^}]*)\\}`))?.[1] ?? "";
    expect(rule, `.${cls} rule not found`).toMatch(/border:/);
    expect(rule, `.${cls} must draw its edge in --border`).toMatch(/border: 1px solid var\(--border\)/);
    const dim = css.match(/dialog::backdrop \{[^}]*background: (rgba\([^)]*\))/)?.[1];
    expect(dim, "dialog::backdrop background not found").toBeTruthy();
    const page = colour(tokens, "--bg", { r: 0, g: 0, b: 0 });
    const backdrop = over(dim!, page)!;
    const fill = colour(tokens, "--bg-elev", backdrop);
    const edge = colour(tokens, "--border", fill);
    const best = Math.max(contrastRatio(edge, backdrop), contrastRatio(fill, backdrop));
    expect(
      Number(best.toFixed(2)),
      `.${cls} edge is ${best.toFixed(2)}:1 against the dim, needs 3:1`,
    ).toBeGreaterThanOrEqual(3);
  });

  it("keeps the accent readable as a button fill", () => {
    const fill = colour(tokens, "--accent-strong", { r: 0, g: 0, b: 0 });
    const ink = colour(tokens, "--accent-ink", fill);
    expect(contrastRatio(ink, fill)).toBeGreaterThanOrEqual(4.5);
  });
});

// Every accent colour, in both glass themes. The accent is a matter of taste, but the text and
// buttons drawn in it still have to be readable, whichever one someone picks.
const ACCENT_IDS = ["ocean", "blossom", "sunrise", "lagoon", "aurora", "sorbet", "moonstone"];

const ACCENT_CASES = ACCENT_IDS.flatMap((id) => [
  {
    name: `${id} on dark`,
    base: ":root",
    accent: `:root:not([data-theme^="hc"])[data-accent="${id}"]`,
  },
  {
    name: `${id} on light`,
    base: '[data-theme="light"]',
    accent: `:root[data-theme="light"][data-accent="${id}"]`,
  },
]);

describe.each([
  { name: "dusk on dark", base: ":root", accent: "" },
  { name: "dusk on light", base: '[data-theme="light"]', accent: "" },
  ...ACCENT_CASES,
])("$name accent", ({ base: baseSelector, accent }) => {
  const overrides = accent ? parseTokens(css, accent) : {};
  if (accent) {
    it("is defined", () => expect(overrides["--accent-strong"]).toBeTruthy());
  }
  const tokens = { ...tokensFor(baseSelector), ...overrides };

  it("reads as text on a card", () => {
    // Only the main colour is ever used for text.
    const card = colour(tokens, "--bg-elev", { r: 0, g: 0, b: 0 });
    expect(contrastRatio(colour(tokens, "--accent-strong", card), card)).toBeGreaterThanOrEqual(
      4.5,
    );
  });

  it("keeps button text readable across the whole gradient", () => {
    for (const stop of ["--accent-strong", "--accent-2", "--accent-3"]) {
      const fill = colour(tokens, stop, { r: 0, g: 0, b: 0 });
      const ink = colour(tokens, "--accent-ink", fill);
      expect(contrastRatio(ink, fill), `ink on ${stop}`).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe("the overview chart line", () => {
  // The overview keeps its own palette; the line through the clinic readings carries content, so
  // it must clear the non-text minimum against the card it is drawn on, in every theme.
  const page = parseTokens(css, ".ovx");
  it.each(THEMES)("clears the minimum in the $name theme", ({ selector, uiMin }) => {
    const theme = tokensFor(selector);
    const own = selector === ":root" ? {} : parseTokens(css, `:root${selector} .ovx`);
    let line = own["--ov-line"] ?? page["--ov-line"];
    const ref = line.match(/^var\((--[\w-]+)\)$/);
    if (ref) line = theme[ref[1]];
    const card = colour(theme, "--bg-elev", parseColor("#000000")!);
    const stroke = over(line, card);
    expect(stroke, `--ov-line (${line})`).toBeTruthy();
    expect(contrastRatio(stroke!, card)).toBeGreaterThanOrEqual(uiMin);
  });
});
