import { describe, expect, it } from "vitest";
import { chartable, overviewCards, seriesFacts } from "./overview";
import { bodySeries, seriesFor } from "./trends";
import { anAllData, aMeasurement } from "../test/factories";

describe("overview cards", () => {
  it("shows the headline kinds even with nothing recorded, as not recorded", () => {
    const cards = overviewCards(anAllData(), "heart");
    expect(cards.map((c) => c.kind)).toEqual([
      "blood_pressure",
      "resting_heart_rate",
      "hrv_sdnn",
      "spo2",
      "vo2_max",
    ]);
    expect(cards.every((c) => c.latest === undefined && c.count === 0)).toBe(true);
  });

  it("keeps each eye on its own card", () => {
    const data = anAllData({
      measurements: [aMeasurement({ kind: "iop", value: "15", eye: "right", date: "2026-10-01" })],
    });
    const iop = overviewCards(data, "eyes").filter((c) => c.kind === "iop");
    expect(iop.map((c) => [c.eye, c.latest?.raw])).toEqual([
      ["right", "15"],
      ["left", undefined],
    ]);
  });

  it("shows blood pressure as written and adds kinds beyond the headline ones", () => {
    const data = anAllData({
      measurements: [
        aMeasurement({ kind: "blood_pressure", value: "128/82", eye: "not_applicable", date: "2026-10-01" }),
        aMeasurement({ kind: "walking_heart_rate", value: "96", eye: "not_applicable", date: "2026-10-01" }),
      ],
    });
    const cards = overviewCards(data, "heart");
    expect(cards[0].latest?.written).toBe("128/82");
    expect(cards[cards.length - 1].kind).toBe("walking_heart_rate");
    expect(chartable(data, cards).map((s) => s.kind)).toEqual([
      "bp_systolic",
      "bp_diastolic",
      "walking_heart_rate",
    ]);
  });
});

describe("series facts", () => {
  it("reports first, latest, lowest and highest, and where the latest sits in the person's own range", () => {
    const data = anAllData({
      measurements: ["60", "52", "70", "58"].map((value, i) =>
        aMeasurement({ kind: "resting_heart_rate", value, eye: "not_applicable", date: `2026-10-0${i + 1}` }),
      ),
    });
    const facts = seriesFacts(bodySeries(data, "resting_heart_rate"))!;
    expect([facts.first.raw, facts.latest.raw, facts.lowest.raw, facts.highest.raw]).toEqual(["60", "58", "52", "70"]);
    expect(facts.position).toBeCloseTo((58 - 52) / (70 - 52));
  });

  it("has no position with a single reading, rather than a made-up one", () => {
    const data = anAllData({
      measurements: [aMeasurement({ kind: "spo2", value: "97", eye: "not_applicable", date: "2026-10-01" })],
    });
    expect(seriesFacts(bodySeries(data, "spo2"))?.position).toBeUndefined();
  });
});

describe("series facts for visual acuity", () => {
  it("calls 20/200 the lowest, the way acuity is read, not by its logMAR number", () => {
    const data = anAllData({
      measurements: ["20/200", "20/40", "20/25"].map((value, i) =>
        aMeasurement({ kind: "visual_acuity", value, eye: "right", date: `2026-10-0${i + 1}` }),
      ),
    });
    const facts = seriesFacts(seriesFor(data, "visual_acuity", "right"))!;
    expect([facts.lowest.raw, facts.highest.raw]).toEqual(["20/200", "20/25"]);
    expect(facts.position).toBe(1);
  });
});
