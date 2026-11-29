import { describe, expect, it } from "vitest";
import { treatmentMarkers as eyeMarkers } from "./eyedash";
import {
  bloodPressureSeries,
  bodySeries,
  describe as describeSeries,
  splitBloodPressure,
  systemSeries,
  treatmentMarkers,
  seriesFor,
} from "./trends";
import { anAllData, aMeasurement, aMedication, aProcedure } from "../test/factories";

const bp = (date: string, value: string, over = {}) =>
  aMeasurement({ date, value, kind: "blood_pressure", unit: "mmHg", eye: "not_applicable", ...over });

describe("blood pressure", () => {
  it("splits the usual ways it is written, and nothing else", () => {
    expect(splitBloodPressure("128/82")).toEqual([128, 82]);
    expect(splitBloodPressure(" 128 / 82 mmHg ")).toEqual([128, 82]);
    expect(splitBloodPressure("128")).toBeUndefined();
    expect(splitBloodPressure("high")).toBeUndefined();
  });

  it("charts one reading as two series and keeps the reading as written on both", () => {
    const [sys, dia] = bloodPressureSeries(anAllData({ measurements: [bp("2026-10-01", "128/82")] }));
    expect(sys.points[0]).toMatchObject({ value: 128, raw: "128", written: "128/82", numeric: true });
    expect(dia.points[0]).toMatchObject({ value: 82, raw: "82", written: "128/82", numeric: true });
  });

  it("carries a reading it cannot split without plotting a guess", () => {
    const [sys] = bloodPressureSeries(anAllData({ measurements: [bp("2026-10-01", "about 130")] }));
    expect(sys.points[0].numeric).toBe(false);
    expect(sys.points[0].raw).toBe("about 130");
  });
});

describe("body readings", () => {
  it("treat a heart reading as one series whatever eye the form recorded", () => {
    const data = anAllData({
      measurements: [
        aMeasurement({ kind: "resting_heart_rate", value: "58", date: "2026-10-01", eye: "not_applicable" }),
        aMeasurement({ kind: "resting_heart_rate", value: "61", date: "2026-10-02", eye: "right" }),
      ],
    });
    expect(bodySeries(data, "resting_heart_rate").points.map((p) => p.raw)).toEqual(["58", "61"]);
  });

  it("keeps heart readings out of the eye series and eye readings out of the heart's", () => {
    const data = anAllData({
      measurements: [
        bp("2026-10-01", "120/80"),
        aMeasurement({ kind: "iop", value: "15", eye: "right", date: "2026-10-01" }),
      ],
    });
    expect(systemSeries(data, "eyes").map((s) => s.kind)).toEqual(["iop"]);
    expect(systemSeries(data, "heart").map((s) => s.kind)).toEqual(["bp_systolic", "bp_diastolic"]);
  });

  it("does not count an unchecked transcription as a reading", () => {
    const data = anAllData({
      measurements: [bp("2026-10-01", "120/80", { source_type: "document_extracted", confirmed: false })],
    });
    expect(systemSeries(data, "heart")).toEqual([]);
  });
});

describe("treatment markers", () => {
  const data = anAllData({
    procedures: [
      aProcedure({ date: "2026-05-01", eye: "right", procedure_type: "vitrectomy" }),
      aProcedure({ date: "2026-06-01", eye: "left", procedure_type: "cataract surgery" }),
    ],
    medications: [
      aMedication({ name: "Timolol", eye: "both", start_date: "2026-04-01" }),
      aMedication({
        name: "Amlodipine",
        eye: "not_applicable",
        body_system: "heart",
        start_date: "2026-07-01",
        end_date: "2026-09-01",
      }),
    ],
    measurements: [
      aMeasurement({ kind: "iop", value: "15", eye: "right", date: "2026-10-01" }),
      bp("2026-10-01", "120/80"),
    ],
  });

  it("puts only that eye's procedures and the eyes' medicines on an eye chart", () => {
    const labels = treatmentMarkers(data, seriesFor(data, "iop", "right")).map((m) => m.text);
    expect(labels).toEqual(["Timolol started", "Vitrectomy"]);
  });

  it("puts heart medicines on heart charts, with their stop date, and no eye surgery", () => {
    const [sys] = bloodPressureSeries(data);
    expect(treatmentMarkers(data, sys).map((m) => [m.date, m.text])).toEqual([
      ["2026-07-01", "Amlodipine started"],
      ["2026-09-01", "Amlodipine stopped"],
    ]);
  });
});

describe("treatment markers are the same on every page", () => {
  it("gives the overview's eye chart the most recent injection that My Eyes marks", () => {
    const data = anAllData({
      medications: [
        aMedication({
          name: "Aflibercept",
          eye: "right",
          start_date: "2026-01-15",
          pattern: "injection_series",
          cycle_number: 3,
          last_given: "2026-04-02",
        }),
      ],
      measurements: [aMeasurement({ kind: "iop", value: "15", eye: "right", date: "2026-05-01" })],
    });
    const overview = treatmentMarkers(data, seriesFor(data, "iop", "right"));
    expect(overview).toEqual(eyeMarkers(data, "right"));
    expect(overview.map((m) => m.text)).toContain("Aflibercept (injection 3)");
  });
});


describe("a body reading's setting is never guessed", () => {
  const data = anAllData({
    measurements: [
      aMeasurement({ kind: "heart_rate", value: "62", unit: "bpm", eye: "not_applicable", date: "2026-09-01", source_type: "clinician_reported" }),
      aMeasurement({ kind: "heart_rate", value: "71", unit: "bpm", eye: "not_applicable", date: "2026-09-08", source_type: "device_measurement" }),
    ],
  });

  it("keeps a device reading with no setting off the clinic line", () => {
    const [clinic, device] = bodySeries(data, "heart_rate").points;
    expect(clinic.provenance).toBe("clinic");
    expect(device.provenance).toBe("unknown");
  });

  it("does not compare readings across settings", () => {
    const d = describeSeries(bodySeries(data, "heart_rate"));
    expect(d.notes.join(" ")).toMatch(/where some of these were taken is not recorded/i);
    expect(d.notes.join(" ")).not.toMatch(/higher|lower/);
  });
});

describe("a kind recorded in two units", () => {
  const data = anAllData({
    measurements: [
      aMeasurement({ kind: "spo2", value: "98", unit: "%", eye: "not_applicable", date: "2026-09-01", source_type: "patient_reported" }),
      aMeasurement({ kind: "spo2", value: "0.98", unit: "fraction", eye: "not_applicable", date: "2026-09-08", source_type: "patient_reported" }),
    ],
  });

  it("is two series, each saying its unit", () => {
    const series = systemSeries(data, "heart").filter((s) => s.kind === "spo2");
    expect(series.map((s) => s.label)).toEqual(["Blood oxygen (%)", "Blood oxygen (fraction)"]);
    expect(series.map((s) => s.points.length)).toEqual([1, 1]);
  });

  it("never does arithmetic across the units", () => {
    const d = describeSeries(bodySeries(data, "spo2"));
    expect(d.notes.join(" ")).toMatch(/different units/);
    expect(d.notes.join(" ")).not.toMatch(/lower|higher|%\s*lower/);
  });
});
