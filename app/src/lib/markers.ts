// Treatments on a chart's time axis: procedures, medicine starts and stops, and the most recent
// injection of a series. One definition for every chart, so My Eyes and the overview never
// disagree about what happened on a date.
//
// A marker says when something happened, never what it did to a reading.

import type { AllData } from "./db";
import type { BodySystem, Eye, SourceType } from "./models";
import { systemOfMedication } from "./body";
import { isoToDateOnly } from "./util";

export interface TreatmentMarker {
  date: string;
  /** What happened, in the record's own words. */
  text: string;
  kind: "procedure" | "medication";
  source: SourceType;
}

/**
 * The markers for one body system, oldest first. For the eyes, a right or left eye gets its own
 * and both-eye entries; procedures are recorded against an eye, so only eye charts carry them.
 */
export function markersFor(data: AllData, system: BodySystem, eye?: Eye): TreatmentMarker[] {
  const side = system === "eyes" && (eye === "right" || eye === "left") ? eye : undefined;
  const forEye = (e: Eye) => side === undefined || e === side || e === "both";
  const out: TreatmentMarker[] = [];
  if (system === "eyes") {
    for (const p of data.procedures) {
      if (!forEye(p.eye)) continue;
      const name = p.procedure_type.trim().toLowerCase() === "other" ? "Other procedure" : p.procedure_type;
      out.push({ date: isoToDateOnly(p.date), text: capitalise(name), kind: "procedure", source: p.source_type });
    }
  }
  for (const m of data.medications) {
    if (systemOfMedication(m) !== system || (system === "eyes" && !forEye(m.eye))) continue;
    const start = isoToDateOnly(m.start_date);
    out.push({ date: start, text: `${m.name} started`, kind: "medication", source: m.source_type });
    if (m.pattern === "injection_series" && m.last_given) {
      const last = isoToDateOnly(m.last_given);
      if (last !== start) {
        const n = m.cycle_number ? ` (injection ${m.cycle_number})` : "";
        out.push({ date: last, text: `${m.name}${n}`, kind: "medication", source: m.source_type });
      }
    }
    // An ended treatment must not look ongoing.
    if (m.end_date) {
      out.push({ date: isoToDateOnly(m.end_date), text: `${m.name} stopped`, kind: "medication", source: m.source_type });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.text.localeCompare(b.text));
}

function capitalise(t: string) {
  return t.charAt(0).toUpperCase() + t.slice(1);
}
