import { describe, expect, it } from "vitest";
import { chartable, overviewCards } from "./overview";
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
