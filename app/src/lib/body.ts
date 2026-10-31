// Which part of the body a record belongs to.
//
// Afterlight began as an eye diary and is growing one body system at a time. The system is derived
// from what a record already says (a measurement's kind, a medication's optional field) rather than
// stored on every record, so nothing written before this existed changes shape.

import type { AppMeta, BodySystem, Medication, MeasurementKind } from "./models";

export const BODY_SYSTEMS: BodySystem[] = ["eyes", "heart"];

export const SYSTEM_LABELS: Record<BodySystem, string> = {
  eyes: "Eyes",
  heart: "Heart and circulation",
};

/** Measurement kinds that belong to the heart and circulation. Everything else is the eyes'. */
const HEART_KINDS: MeasurementKind[] = [
  "blood_pressure",
  "resting_heart_rate",
  "heart_rate",
  "hrv_sdnn",
  "walking_heart_rate",
  "vo2_max",
  "spo2",
];

export function systemOfKind(kind: MeasurementKind): BodySystem {
  return HEART_KINDS.includes(kind) ? "heart" : "eyes";
}

/** The kinds a system offers, in the order a form lists them. `other` stays with the eyes. */
export function kindsOf(system: BodySystem, all: MeasurementKind[]): MeasurementKind[] {
  return all.filter((k) => systemOfKind(k) === system);
}

export function systemOfMedication(m: Pick<Medication, "body_system">): BodySystem {
  return m.body_system ?? "eyes";
}

/** The systems the person chose, eyes first. Absent or empty means the eyes only. */
export function trackedSystems(meta: Pick<AppMeta, "tracked_systems"> | undefined): BodySystem[] {
  const chosen = new Set(meta?.tracked_systems ?? []);
  chosen.add("eyes");
  return BODY_SYSTEMS.filter((s) => chosen.has(s));
}
