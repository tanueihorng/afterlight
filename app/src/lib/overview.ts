// What the overview page shows for one body system, derived from the record on every render.
//
// One card per thing the person tracks: the latest value as it was written, its date and who
// recorded it, and the person's own earlier values. Never a reference range, a status word or a
// comparison with anyone else. A kind with nothing recorded is "Not recorded", never a zero.

import type { AllData } from "./db";
import type { BodySystem, Eye, MeasurementKind } from "./models";
import { MEASUREMENT_LABELS, MEASUREMENT_UNITS } from "./models";
import { kindsOf } from "./body";
import { bloodPressureSeries, bodySeries, bodySeriesByUnit, seriesFor, type Series, type SeriesPoint } from "./trends";

/** Shown even when empty, so the person sees where a value will go. */
const HEADLINE: Record<BodySystem, MeasurementKind[]> = {
  eyes: ["visual_acuity", "iop", "oct_cst"],
  heart: ["blood_pressure", "resting_heart_rate", "hrv_sdnn", "spo2", "vo2_max"],
};

export interface OverviewCard {
  key: string;
  kind: MeasurementKind;
  label: string;
  eye: Eye;
  /** The most recent point, absent when nothing is recorded. */
  latest?: SeriesPoint;
  unit?: string;
  /** Every plottable point, oldest first, for the person's own sparkline. */
  history: SeriesPoint[];
  /** The series the card opens in the chart. Blood pressure opens its systolic line. */
  series: Series;
  count: number;
}

function cardFor(kind: MeasurementKind, eye: Eye, series: Series): OverviewCard {
  const latest = series.points[series.points.length - 1];
  return {
    key: `${kind}-${eye}${series.unitKey !== undefined ? `-${series.unitKey}` : ""}`,
    kind,
    label: series.unitKey !== undefined ? series.label : MEASUREMENT_LABELS[kind],
    eye,
    latest,
    unit: latest?.unit ?? series.unit ?? MEASUREMENT_UNITS[kind][0],
    history: series.points.filter((p) => p.numeric),
    series,
    count: series.points.length,
  };
}

/** The cards for one system: its headline kinds first, then anything else recorded for it. */
export function overviewCards(data: AllData, system: BodySystem): OverviewCard[] {
  const recorded = kindsOf(system, [...new Set(data.measurements.map((m) => m.kind))]);
  const kinds = [...HEADLINE[system], ...recorded.filter((k) => !HEADLINE[system].includes(k))];
  const cards: OverviewCard[] = [];
  for (const kind of kinds) {
    if (system === "eyes") {
      for (const eye of ["right", "left"] as const) cards.push(cardFor(kind, eye, seriesFor(data, kind, eye)));
    } else if (kind === "blood_pressure") {
      cards.push(cardFor(kind, "not_applicable", bloodPressureSeries(data)[0]));
    } else {
      // A kind recorded in two units is two cards, so no first-and-latest pair crosses units.
      const byUnit = bodySeriesByUnit(data, kind);
      if (byUnit.length === 0) cards.push(cardFor(kind, "not_applicable", bodySeries(data, kind)));
      else for (const series of byUnit) cards.push(cardFor(kind, "not_applicable", series));
    }
  }
  return cards;
}

/** The series a system's chart can show, in the order of its cards, without empty ones. */
export function chartable(data: AllData, cards: OverviewCard[]): Series[] {
  const out: Series[] = [];
  for (const card of cards) {
    if (card.history.length === 0) continue;
    if (card.kind === "blood_pressure") out.push(...bloodPressureSeries(data));
    else out.push(card.series);
  }
  return out;
}

export interface SeriesFacts {
  first: SeriesPoint;
  latest: SeriesPoint;
  lowest: SeriesPoint;
  highest: SeriesPoint;
  /**
   * Where the latest sits between the person's own lowest (0) and highest (1). Undefined when they
   * are equal. "Lowest" follows the way the value is read: for visual acuity, 20/200 is the lowest
   * even though its logMAR number is the largest.
   */
  position?: number;
}

/**
 * Facts about the person's own readings, for the tiles and the arc: first, latest, lowest,
 * highest. Arithmetic only — nothing here is compared with anyone else or with a target.
 * Undefined until there is at least one plottable reading.
 */
export function seriesFacts(series: Series): SeriesFacts | undefined {
  const pts = series.points.filter((p) => p.numeric);
  if (pts.length === 0) return undefined;
  const smallest = pts.reduce((a, b) => (b.value < a.value ? b : a));
  const largest = pts.reduce((a, b) => (b.value > a.value ? b : a));
  const flip = series.invertForDisplay;
  const lowest = flip ? largest : smallest;
  const highest = flip ? smallest : largest;
  const latest = pts[pts.length - 1];
  const span = largest.value - smallest.value;
  const along = span > 0 ? (latest.value - smallest.value) / span : undefined;
  return {
    first: pts[0],
    latest,
    lowest,
    highest,
    position: along === undefined ? undefined : flip ? 1 - along : along,
  };
}
