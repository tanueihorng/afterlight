import { describe, expect, it } from "vitest";
import {
  bloodPressureSeries,
  bodySeries,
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
    const labels = treatmentMarkers(data, seriesFor(data, "iop", "right")).map((m) => m.label);
    expect(labels).toEqual(["Started Timolol", "vitrectomy"]);
  });

  it("puts heart medicines on heart charts, with their stop date, and no eye surgery", () => {
    const [sys] = bloodPressureSeries(data);
    expect(treatmentMarkers(data, sys).map((m) => [m.date, m.label])).toEqual([
      ["2026-07-01", "Started Amlodipine"],
      ["2026-09-01", "Stopped Amlodipine"],
    ]);
  });
});
