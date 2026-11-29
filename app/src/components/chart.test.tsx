import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import Chart from "./Chart";
import { expectNoA11yViolations } from "../test/axe";
import { bodySeries, seriesFor } from "../lib/trends";
import { anAllData, aMeasurement } from "../test/factories";

const clinicAndHome = anAllData({
  measurements: [
    aMeasurement({
      kind: "visual_acuity",
      value: "6/6",
      unit: undefined,
      eye: "right",
      date: "2026-01-01",
      source_type: "device_measurement",
    }),
    aMeasurement({
      kind: "visual_acuity",
      value: "6/12",
      unit: undefined,
      eye: "right",
      date: "2026-03-01",
      source_type: "patient_reported",
      method: "home_screen_test",
    }),
  ],
});

describe("Chart", () => {
  it("renders the same readings as a table, not only as a picture", () => {
    render(<Chart series={seriesFor(clinicAndHome, "visual_acuity", "right")} />);
    const table = screen.getByRole("table");
    expect(within(table).getByText("6/6")).toBeInTheDocument();
    expect(within(table).getByText("6/12")).toBeInTheDocument();
  });

  it("says how each reading was taken, in the table", () => {
    render(<Chart series={seriesFor(clinicAndHome, "visual_acuity", "right")} />);
    expect(screen.getByText(/Measured at a clinic/)).toBeInTheDocument();
    expect(screen.getByText(/Check done at home/)).toBeInTheDocument();
  });

  it("does not join clinic and home readings into one line, and says so", () => {
    render(<Chart series={seriesFor(clinicAndHome, "visual_acuity", "right")} />);
    expect(screen.getByText(/not the same kind of measurement/i)).toBeInTheDocument();
  });

  it("describes itself for a screen reader", () => {
    render(<Chart series={seriesFor(clinicAndHome, "visual_acuity", "right")} />);
    const figure = screen.getByRole("img");
    expect(figure).toHaveAccessibleName(/visual acuity/i);
    expect(figure).toHaveAccessibleName(/2 readings/i);
  });

  it("says plainly when nothing can be plotted rather than drawing an empty chart", () => {
    const nonNumeric = anAllData({
      measurements: [
        aMeasurement({ kind: "visual_acuity", value: "HM", unit: undefined, eye: "right" }),
      ],
    });
    render(<Chart series={seriesFor(nonNumeric, "visual_acuity", "right")} />);
    expect(screen.getByText(/not numbers/i)).toBeInTheDocument();
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<Chart series={seriesFor(clinicAndHome, "visual_acuity", "right")} />);
    await expectNoA11yViolations(container);
  });
});

describe("treatment badges on a chart", () => {
  it("never prints two numbers on top of each other, even crowded at the right edge", async () => {
    const { layoutBadges } = await import("./Chart");
    const xs = [40, 40, 40, 230, 236, 241, 241];
    const { slots, badge } = layoutBadges(xs, 28, 263);
    for (let i = 0; i < slots.length; i++) {
      for (let j = i + 1; j < slots.length; j++) {
        if (slots[i].row !== slots[j].row) continue;
        expect(Math.abs(slots[i].x - slots[j].x)).toBeGreaterThanOrEqual(badge * 2);
      }
      expect(slots[i].x).toBeGreaterThanOrEqual(badge);
      expect(slots[i].x).toBeLessThanOrEqual(263 - badge);
    }
  });
});

describe("Chart — a reading whose setting is not recorded", () => {
  const data = anAllData({
    measurements: [
      aMeasurement({ kind: "heart_rate", value: "62", unit: "bpm", eye: "not_applicable", date: "2026-09-01", source_type: "clinician_reported" }),
      aMeasurement({ kind: "heart_rate", value: "66", unit: "bpm", eye: "not_applicable", date: "2026-09-04", source_type: "clinician_reported" }),
      aMeasurement({ kind: "heart_rate", value: "71", unit: "bpm", eye: "not_applicable", date: "2026-09-08", source_type: "device_measurement" }),
    ],
  });

  it("joins only the clinic readings and says who recorded each one", () => {
    const { container } = render(<Chart series={bodySeries(data, "heart_rate")} />);
    const line = container.querySelector("svg polyline");
    // Two clinic points joined; the device reading is not part of the line.
    expect(line?.getAttribute("points")?.trim().split(/\s+/)).toHaveLength(2);
    const table = screen.getByRole("table");
    expect(within(table).getByText("Setting not recorded")).toBeTruthy();
    expect(within(table).getByText("Device measurement")).toBeTruthy();
    expect(within(table).getAllByText("Clinician documented")).toHaveLength(2);
  });
});
