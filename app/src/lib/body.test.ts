import { describe, expect, it } from "vitest";
import { MEASUREMENT_LABELS, type MeasurementKind } from "./models";
import { kindsOf, systemOfKind, systemOfMedication, trackedSystems } from "./body";

const ALL = Object.keys(MEASUREMENT_LABELS) as MeasurementKind[];

describe("body systems", () => {
  it("keeps every eye measurement with the eyes", () => {
    for (const k of ["visual_acuity", "iop", "oct_cst", "hba1c", "other"] as MeasurementKind[]) {
      expect(systemOfKind(k)).toBe("eyes");
    }
  });

  it("puts blood pressure and the heart readings with the heart", () => {
    expect(kindsOf("heart", ALL)).toEqual([
      "blood_pressure",
      "resting_heart_rate",
      "heart_rate",
      "hrv_sdnn",
      "walking_heart_rate",
      "vo2_max",
      "spo2",
    ]);
  });

  it("treats a medication with no system as an eye medication, as before", () => {
    expect(systemOfMedication({})).toBe("eyes");
    expect(systemOfMedication({ body_system: "heart" })).toBe("heart");
  });

  it("always tracks the eyes, and nothing else unless chosen", () => {
    expect(trackedSystems(undefined)).toEqual(["eyes"]);
    expect(trackedSystems({ tracked_systems: [] })).toEqual(["eyes"]);
    expect(trackedSystems({ tracked_systems: ["heart"] })).toEqual(["eyes", "heart"]);
  });
});
