// Numeric series from the record, described and never judged.
//
// This is the easiest place in the whole app to accidentally imply a prognosis. The rule here is
// absolute: state the numbers, the dates and the shape of the series. Never a threshold, never a
// direction word that carries a verdict ("worsening", "stable"), never a prediction, and never a
// colour that means good or bad.
//
// A clinician reading the brief gets the values. What they mean is their judgement, not ours.

import type { AllData } from "./db";
import { acuityForms, type AcuityNotation } from "./acuity";
import { select } from "./query";
import type { BodySystem, Eye, LensType, MeasurementKind, SourceType } from "./models";
import { MEASUREMENT_LABELS, METHOD_LABELS } from "./models";
import { kindsOf, systemOfKind } from "./body";
import { markersFor, type TreatmentMarker } from "./markers";
import { formatDate, isoToDateOnly } from "./util";

export interface SeriesPoint {
  date: string;
  value: number;
  /** As written by whoever recorded it, so the original is never lost. */
  raw: string;
  /** The whole reading when `raw` is one part of it — "128/82" behind a systolic "128". */
  written?: string;
  unit?: string;
  source: SourceType;
  /**
   * Clinic-measured and patient-performed values are never plotted as one line. "unknown" is a
   * reading whose setting the record does not say — a device reading could be a clinic machine or
   * a cuff at home — so it is never joined to either.
   */
  provenance: "clinic" | "home" | "unknown";
  method?: string;
  /** Values that cannot be compared numerically (CF, HM, LP) are carried but not plotted. */
  numeric: boolean;
  /** Overrides the clinic/home wording where neither is true, e.g. a copied prescription. */
  howLabel?: string;
}

/** Prescription components are charted alongside measurements but are not measurement kinds. */
export type RxComponent = "sphere" | "cylinder";

/** Blood pressure is written as one reading and drawn as its two numbers. */
export type BpComponent = "systolic" | "diastolic";

export interface Series {
  kind: MeasurementKind | `rx_${RxComponent}` | `bp_${BpComponent}`;
  label: string;
  eye: Eye;
  unit?: string;
  points: SeriesPoint[];
  /** Whether higher numbers mean "more of the thing"; used only for axis direction, not judgement. */
  invertForDisplay: boolean;
  /** What one point is called. Defaults to "reading"; a prescription is an entry, not a reading. */
  noun?: { one: string; many: string };
  /**
   * Set when differences between points may not be real changes — plus- and minus-cylinder forms
   * of one lens differ in both sphere and cylinder. The arithmetic notes are then left out.
   */
  mixedCylinderForms?: boolean;
  /** For prescriptions: glasses and contact lenses are separate series, never one line. */
  lens?: LensType;
  /**
   * Set when a kind was recorded in more than one unit and this series holds only one of them —
   * "98 %" and "0.98" are never drawn on one axis or compared with each other.
   */
  unitKey?: string;
}

/** logMAR runs the opposite way to how people read acuity, so the axis is flipped for display. */
const INVERTED: MeasurementKind[] = ["visual_acuity"];

function notationOf(unit?: string): AcuityNotation | undefined {
  if (unit === "logMAR") return "logmar";
  if (unit === "decimal") return "decimal";
  return undefined;
}

function provenanceOf(source: SourceType, method?: string): "clinic" | "home" {
  if (method === "home_screen_test") return "home";
  return source === "patient_reported" ? "home" : "clinic";
}

/** Methods that only happen at a clinic. Anything else leaves a device reading's setting open. */
const CLINIC_METHODS = new Set(["goldmann", "non_contact", "icare", "tonopen", "chart_clinic"]);

/**
 * The setting of a reading about the whole body. Eye measurements by device are clinic machines;
 * a heart rate or a blood pressure by device is as likely a watch or a cuff at home, so unless
 * the record says where, it is "unknown" and never joined to clinic readings.
 */
function bodyProvenanceOf(source: SourceType, method?: string): SeriesPoint["provenance"] {
  if (method === "home_screen_test" || source === "patient_reported") return "home";
  if (source === "clinician_reported" || source === "document_extracted") return "clinic";
  if (method && CLINIC_METHODS.has(method)) return "clinic";
  return "unknown";
}

/** The unit as recorded, trimmed; readings with no unit share one group. */
function unitOf(unit?: string): string {
  return (unit ?? "").trim();
}

export function seriesFor(data: AllData, kind: MeasurementKind, eye: Eye): Series {
  const rows = select(data, "measurements")
    .type(kind)
    .eye(eye)
    .where((row) => row.source_type !== "document_extracted" || row.confirmed === true)
    .order("asc")
    .all();

  const points: SeriesPoint[] = [];
  for (const row of rows) {
    const raw = row.value;
    let value = Number(raw);
    let numeric = Number.isFinite(value);

    if (kind === "visual_acuity") {
      // The unit the person chose says how a bare number was written; without it, "0.3" is
      // ambiguous and is not guessed at.
      const forms = acuityForms(raw, notationOf(row.unit));
      if (forms.logmar !== undefined) {
        value = forms.logmar;
        numeric = true;
      } else {
        numeric = false;
      }
    }

    points.push({
      date: isoToDateOnly(row.date),
      value: numeric ? value : Number.NaN,
      raw,
      unit: row.unit,
      source: row.source_type,
      provenance: provenanceOf(row.source_type, row.method),
      method: row.method ? METHOD_LABELS[row.method] : undefined,
      numeric,
    });
  }

  return {
    kind,
    label: MEASUREMENT_LABELS[kind],
    eye,
    unit: rows.find((r) => r.unit)?.unit,
    points,
    invertForDisplay: INVERTED.includes(kind),
  };
}

/** Every series with at least one value, for the eyes given. */
export function allSeries(data: AllData, eyes: Eye[] = ["right", "left"]): Series[] {
  const kinds = new Set(data.measurements.map((m) => m.kind));
  const out: Series[] = [];
  for (const kind of kinds) {
    for (const eye of eyes) {
      const series = seriesFor(data, kind, eye);
      if (series.points.length > 0) out.push(series);
    }
  }
  return out;
}

/* ------------------------------------------------- readings not about one eye */

/** Readings usable as values: an extraction nobody has checked is not one yet. */
function checkedRows(data: AllData, kind: MeasurementKind) {
  return select(data, "measurements")
    .type(kind)
    .where((row) => row.source_type !== "document_extracted" || row.confirmed === true)
    .order("asc")
    .all();
}

/**
 * A reading that belongs to the whole body rather than one eye — a heart rate, a blood oxygen —
 * as one series whatever eye the form happened to record.
 */
export function bodySeries(data: AllData, kind: MeasurementKind, unitKey?: string): Series {
  const rows = checkedRows(data, kind).filter((row) => unitKey === undefined || unitOf(row.unit) === unitKey);
  const points: SeriesPoint[] = rows.map((row) => {
    const value = Number(row.value);
    const numeric = row.value.trim() !== "" && Number.isFinite(value);
    return {
      date: isoToDateOnly(row.date),
      value: numeric ? value : Number.NaN,
      raw: row.value,
      unit: row.unit,
      source: row.source_type,
      provenance: bodyProvenanceOf(row.source_type, row.method),
      method: row.method ? METHOD_LABELS[row.method] : undefined,
      numeric,
    };
  });
  return {
    kind,
    label: unitKey === undefined ? MEASUREMENT_LABELS[kind] : `${MEASUREMENT_LABELS[kind]} (${unitKey || "no unit recorded"})`,
    eye: "not_applicable",
    unit: points.find((p) => p.unit)?.unit,
    points,
    invertForDisplay: false,
    unitKey,
  };
}

/**
 * One series per unit a kind was recorded in. With a single unit this is just `bodySeries`; with
 * more, each unit is its own series and says so in its label, so nothing is compared across them.
 * Empty when nothing is recorded.
 */
export function bodySeriesByUnit(data: AllData, kind: MeasurementKind): Series[] {
  const units = [...new Set(checkedRows(data, kind).map((row) => unitOf(row.unit)))];
  if (units.length <= 1) {
    const one = bodySeries(data, kind);
    return one.points.length > 0 ? [one] : [];
  }
  return units.map((u) => bodySeries(data, kind, u));
}

/** "128/82", "128 / 82 mmHg" → [128, 82]. Anything else is not split, and not guessed at. */
export function splitBloodPressure(raw: string): [number, number] | undefined {
  const match = /^\s*(\d{2,3}(?:\.\d+)?)\s*\/\s*(\d{2,3}(?:\.\d+)?)\s*(?:mm\s*hg)?\s*$/i.exec(raw);
  if (!match) return undefined;
  return [Number(match[1]), Number(match[2])];
}

/**
 * Blood pressure as two series, systolic then diastolic. Each point plots its own number and keeps
 * the whole reading as it was written, so "128/82" is still what the table and the cards show.
 */
export function bloodPressureSeries(data: AllData): [Series, Series] {
  const make = (component: BpComponent, index: 0 | 1): Series => {
    const points: SeriesPoint[] = checkedRows(data, "blood_pressure").map((row) => {
      const pair = splitBloodPressure(row.value);
      return {
        date: isoToDateOnly(row.date),
        value: pair ? pair[index] : Number.NaN,
        raw: pair ? String(pair[index]) : row.value,
        written: row.value,
        unit: row.unit ?? "mmHg",
        source: row.source_type,
        provenance: bodyProvenanceOf(row.source_type, row.method),
        method: row.method ? METHOD_LABELS[row.method] : undefined,
        numeric: !!pair,
      };
    });
    return {
      kind: `bp_${component}`,
      label: `Blood pressure — ${component}`,
      eye: "not_applicable",
      unit: "mmHg",
      points,
      invertForDisplay: false,
    };
  };
  return [make("systolic", 0), make("diastolic", 1)];
}

/**
 * Every series with something recorded for one body system. The eyes keep their per-eye series;
 * the heart's readings are one series each, and blood pressure is two.
 */
export function systemSeries(data: AllData, system: BodySystem): Series[] {
  const recorded = new Set(data.measurements.map((m) => m.kind));
  const kinds = kindsOf(system, [...recorded]);
  if (system === "eyes") {
    const out: Series[] = [];
    for (const kind of kinds) {
      for (const eye of ["right", "left"] as const) {
        const series = seriesFor(data, kind, eye);
        if (series.points.length > 0) out.push(series);
      }
    }
    return out;
  }
  const out: Series[] = [];
  for (const kind of kinds) {
    if (kind === "blood_pressure") out.push(...bloodPressureSeries(data).filter((s) => s.points.length > 0));
    else out.push(...bodySeriesByUnit(data, kind));
  }
  return out;
}

/* ------------------------------------------------- treatment markers */

export type { TreatmentMarker } from "./markers";

/** The body system a series belongs to. */
export function systemOfSeries(series: Series): BodySystem {
  if (series.kind.startsWith("bp_")) return "heart";
  if (series.kind.startsWith("rx_")) return "eyes";
  return systemOfKind(series.kind as MeasurementKind);
}

/**
 * The treatments that belong with a series: the same body system and, for an eye, the same eye or
 * both. The same markers My Eyes draws, so the two pages never disagree.
 */
export function treatmentMarkers(data: AllData, series: Series): TreatmentMarker[] {
  return markersFor(data, systemOfSeries(series), series.eye);
}

/** Signed the way a prescription is written, so "+1.25" never reads as "1.25". */
export function signedDioptres(value: number): string {
  const fixed = value.toFixed(2);
  return value > 0 ? `+${fixed}` : fixed;
}

const RX_COMPONENT: Record<RxComponent, string> = { sphere: "sphere", cylinder: "cylinder" };

const RX_LENS: Record<LensType, string> = {
  glasses: "Glasses",
  contact_lenses: "Contact lenses",
  not_recorded: "Prescription, type not recorded",
};

const RX_NOUN = { one: "entry", many: "entries" };

/**
 * One component of the glasses and contact prescriptions for one eye, oldest first.
 *
 * Axis is deliberately not offered: it is an angle that wraps at 180°, so 175° and 5° are nearly
 * the same and a line between them would draw a change that is not there.
 */
export function prescriptionSeries(
  data: AllData,
  component: RxComponent,
  eye: "right" | "left",
  lens: LensType,
): Series {
  const rows = select(data, "prescriptions")
    .where((row) => (row.lens ?? "not_recorded") === lens)
    .order("asc")
    .all();
  const cylinders = rows
    .map((row) => (eye === "right" ? row.right_eye : row.left_eye)?.cylinder)
    .filter((c): c is number => c != null && Number.isFinite(c));
  const mixedCylinderForms = cylinders.some((c) => c > 0) && cylinders.some((c) => c < 0);
  const points: SeriesPoint[] = [];
  for (const row of rows) {
    const value = (eye === "right" ? row.right_eye : row.left_eye)?.[component];
    if (value == null || !Number.isFinite(value)) continue;
    points.push({
      date: isoToDateOnly(row.date),
      value,
      raw: signedDioptres(value),
      unit: "D",
      // The record's own source, so the chart agrees with the timeline and search. A written
      // prescription is clinician content the person copied in, which is what howLabel says.
      // "clinic" here only means the points are one kind and may be joined.
      source: row.source_type,
      provenance: "clinic",
      howLabel:
        row.source_type === "patient_reported"
          ? "Entered by you"
          : "Copied by you from a written prescription",
      numeric: true,
    });
  }
  return {
    kind: `rx_${component}`,
    label: `${RX_LENS[lens]} — ${RX_COMPONENT[component]}`,
    eye,
    unit: "D",
    points,
    invertForDisplay: false,
    noun: RX_NOUN,
    mixedCylinderForms,
    lens,
  };
}

/** Sphere and cylinder for each lens type and eye, keeping only those with something recorded. */
export function allPrescriptionSeries(data: AllData): Series[] {
  const out: Series[] = [];
  for (const lens of ["glasses", "contact_lenses", "not_recorded"] as LensType[]) {
    for (const component of ["sphere", "cylinder"] as RxComponent[]) {
      for (const eye of ["right", "left"] as const) {
        const series = prescriptionSeries(data, component, eye, lens);
        if (series.points.length > 0) out.push(series);
      }
    }
  }
  return out;
}

/* ------------------------------------------------------------ describing */

export interface SeriesDescription {
  /** A factual sentence: the count, the span, and the values. */
  summary: string;
  /** Notes about the series' shape, all descriptive. */
  notes: string[];
  /** True when clinic and home values are mixed, which the reader must be told. */
  mixedProvenance: boolean;
}

/**
 * Describe a series without judging it.
 *
 * Everything here is arithmetic reported in words: how many readings, over what period, what the
 * values were, whether they were taken the same way. No verdict.
 */
/**
 * Range, first-to-last difference and spread, as facts about the numbers. Say only what the
 * arithmetic says, with no word implying whether it is good, bad, expected or concerning.
 */
function arithmeticNotes(values: number[], unit: string, prefix: string): string[] {
  const notes: string[] = [];
  const min = Math.min(...values);
  const max = Math.max(...values);
  notes.push(`${prefix}${prefix ? "recorded" : "Recorded"} values range from ${format(min)} to ${format(max)}${unit}.`);
  const change = values[values.length - 1] - values[0];
  if (change !== 0) {
    notes.push(
      `${prefix}${prefix ? "the" : "The"} most recent reading is ${format(Math.abs(change))}${unit} ${change > 0 ? "higher" : "lower"} than the first.`,
    );
  } else {
    notes.push(`${prefix}${prefix ? "the" : "The"} first and most recent readings are the same number.`);
  }
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const spread = Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length);
  if (spread > 0) notes.push(`${prefix}${prefix ? "they" : "They"} vary by about ${format(spread)}${unit} around their average.`);
  return notes;
}

/**
 * Acuity is plotted in logMAR, which nobody reads and which runs backwards (a smaller number is
 * finer detail). Stating its arithmetic — "0.9 lower than the first" — would read as the opposite
 * of what was recorded. So acuity is described only in the values as they were written, each
 * with its date, and never as a range a reader could take for a change over time.
 */
function acuityNotes(points: SeriesPoint[], prefix: string, someNotNumbers: boolean): string[] {
  const written = (p: SeriesPoint) =>
    p.unit && !p.unit.startsWith("Snellen") ? `${p.raw} ${p.unit}` : p.raw;
  // CF, HM and the like are not in `points`; the sentence must not claim to cover them.
  const lead = someNotNumbers ? `${prefix}${prefix ? "of" : "Of"} the readings written as numbers, ` : prefix;
  const cap = (t: string) => (lead ? t : t.charAt(0).toUpperCase() + t.slice(1));

  const coarsest = points.reduce((a, b) => (b.value > a.value ? b : a));
  const finest = points.reduce((a, b) => (b.value < a.value ? b : a));
  if (coarsest.value === finest.value) {
    const forms = [...new Set(points.map(written))];
    return [
      forms.length === 1
        ? `${lead}${cap(someNotNumbers ? "each was" : "every reading was")} recorded as ${forms[0]}.`
        : `${lead}${cap("these readings are the same acuity, written as")} ${forms.join(" and ")}.`,
    ];
  }
  return [
    `${lead}${cap(`${written(coarsest)} (${formatDate(coarsest.date)}) is the one with the largest letters and ${written(finest)} (${formatDate(finest.date)}) the one with the smallest.`)} This compares letter size, not the order they were taken in.`,
  ];
}

export function describe(series: Series): SeriesDescription {
  const numeric = series.points.filter((p) => p.numeric);
  const notes: string[] = [];
  const provenances = new Set(series.points.map((p) => p.provenance));
  const mixedProvenance = provenances.size > 1;

  if (series.points.length === 0) {
    return { summary: `${series.label}: nothing recorded.`, notes, mixedProvenance: false };
  }

  const first = series.points[0];
  const last = series.points[series.points.length - 1];
  // Acuity is converted to one scale from whatever chart it was read on; anything else written in
  // two units is two kinds of number, and none of the arithmetic below may run across them.
  const units = new Set(series.points.map((p) => unitOf(p.unit)));
  const mixedUnits = series.kind !== "visual_acuity" && units.size > 1;
  const unit = series.unit && !mixedUnits ? ` ${series.unit}` : "";

  const noun = series.noun ?? { one: "reading", many: "readings" };
  const summary =
    series.points.length === 1
      ? `${series.label}: one ${noun.one}, ${first.raw}${unit} on ${formatDate(first.date)}.`
      : `${series.label}: ${series.points.length} ${noun.many} from ${formatDate(first.date)} to ${formatDate(last.date)} — ${series.points.map((p) => (mixedUnits && p.unit ? `${p.raw} ${p.unit}` : p.raw)).join(", ")}${unit}.`;

  if (mixedUnits) {
    notes.push(
      `These were recorded in different units (${[...units].map((u) => u || "no unit").join(", ")}), so they are not compared with each other.`,
    );
  }

  if (mixedProvenance) {
    // "Shown separately" is only true of the chart; in the brief this lands as prose, so the
    // sentence must not claim a separation the reader cannot see there.
    notes.push(
      provenances.has("unknown")
        ? "Where some of these were taken is not recorded. Readings taken in different settings are not the same kind of measurement."
        : "Some of these were measured at a clinic and some were done at home. They are not the same kind of measurement.",
    );
  }

  const nonNumeric = series.points.filter((p) => !p.numeric);
  if (nonNumeric.length > 0) {
    notes.push(
      `${nonNumeric.length} of these (${nonNumeric.map((p) => p.raw).join(", ")}) are not numbers and are not plotted.`,
    );
  }

  if (!series.mixedCylinderForms && !mixedUnits) {
    // Clinic measurements and home checks are never one series, so the arithmetic never runs
    // across both: a mixed series gets one set of sentences per kind, each saying which it is.
    const groups: { prefix: string; points: SeriesPoint[] }[] = mixedProvenance
      ? [
          { prefix: "Clinic readings: ", points: numeric.filter((p) => p.provenance === "clinic") },
          { prefix: "Home checks: ", points: numeric.filter((p) => p.provenance === "home") },
          {
            prefix: "Readings with no setting recorded: ",
            points: numeric.filter((p) => p.provenance === "unknown"),
          },
        ]
      : [{ prefix: "", points: numeric }];
    for (const group of groups) {
      if (group.points.length < 2) continue;
      if (series.kind === "visual_acuity") {
        notes.push(...acuityNotes(group.points, group.prefix, nonNumeric.length > 0));
        continue;
      }
      notes.push(...arithmeticNotes(group.points.map((p) => p.value), unit, group.prefix));
    }
  }

  return { summary, notes, mixedProvenance };
}

function format(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, "");
}

/* ------------------------------------------------- same as last time? */

export interface PriorInstance<T> {
  record: T;
  date: string;
  /** How long before the one being compared. */
  daysBefore: number;
}

/**
 * Every earlier instance of the same thing, for the "is this the same as last time?" question a
 * clinician actually asks. The answer is the patient's to give; this only lays them side by side.
 */
export function priorInstances(
  data: AllData,
  symptomType: string,
  eye: Eye,
  beforeDate: string,
  limit = 8,
): PriorInstance<AllData["symptoms"][number]>[] {
  const rows = select(data, "symptoms")
    .type(symptomType)
    .eye(eye)
    .before(beforeDate)
    .order("desc")
    .limit(limit)
    .all();

  const target = new Date(beforeDate).getTime();
  return rows.map((record) => {
    const date = isoToDateOnly(record.date_time);
    return {
      record,
      date,
      daysBefore: Math.round((target - new Date(date).getTime()) / 86_400_000),
    };
  });
}
