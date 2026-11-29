import { describe, expect, it } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithStore } from "../test/renderWithStore";
import { expectNoA11yViolations } from "../test/axe";
import { aMeasurement, aMedication } from "../test/factories";
import Overview from "./Overview";

const heartRecord = {
  measurements: [
    aMeasurement({ kind: "blood_pressure", value: "128/82", unit: "mmHg", eye: "not_applicable", date: "2026-09-01" }),
    aMeasurement({ kind: "blood_pressure", value: "122/79", unit: "mmHg", eye: "not_applicable", date: "2026-10-01" }),
    aMeasurement({ kind: "iop", value: "15", unit: "mmHg", eye: "right", date: "2026-10-01" }),
  ],
  medications: [
    aMedication({ name: "Amlodipine", eye: "not_applicable", body_system: "heart" as const, start_date: "2026-09-15" }),
  ],
};

describe("Overview", () => {
  it("shows nothing about the heart to someone who tracks only their eyes", async () => {
    await renderWithStore(<Overview />, heartRecord);
    expect(screen.queryByText(/heart/i)).toBeNull();
    expect(screen.queryByText("128/82")).toBeNull();
    expect(screen.getAllByText(/this is not your eye/i).length).toBeGreaterThan(0);
  });

  it("says not recorded for an eye kind with nothing in it, never zero", async () => {
    await renderWithStore(<Overview />, {});
    const rail = screen.getByRole("region", { name: "What you're tracking" });
    expect(within(rail).getAllByText("Not recorded").length).toBeGreaterThan(0);
    expect(within(rail).queryByText(/^0\b/)).toBeNull();
  });

  it("shows heart readings as written, with the medicine start marked on the chart", async () => {
    window.location.hash = "#/overview/heart";
    await renderWithStore(<Overview />, heartRecord, { tracked_systems: ["heart"] });
    expect(await screen.findAllByText("122/79")).not.toHaveLength(0);
    expect(screen.getByText(/Amlodipine started/)).toBeTruthy();
    // No eye content leaks into the heart view.
    expect(screen.queryByText("Intraocular pressure")).toBeNull();
    window.location.hash = "";
  });

  it("switches between tracked systems with real buttons", async () => {
    window.location.hash = "#/overview";
    await renderWithStore(<Overview />, heartRecord, { tracked_systems: ["heart"] });
    // The first render on a cold test worker can take over a second; a timing miss is not a bug.
    const group = await screen.findByRole("group", { name: "Part of the body" }, { timeout: 5000 });
    const heart = within(group).getByRole("button", { name: "Heart and circulation" });
    expect(heart.getAttribute("aria-pressed")).toBe("false");
    await userEvent.click(heart);
    expect(window.location.hash).toBe("#/overview/heart");
    window.location.hash = "";
  });

  it("is free of axe violations with the heart tracked", async () => {
    window.location.hash = "#/overview/heart";
    const { container } = await renderWithStore(<Overview />, heartRecord, { tracked_systems: ["heart"] });
    await screen.findAllByText("122/79");
    await expectNoA11yViolations(container);
    window.location.hash = "";
  });
});

describe("the report tile promises only what the brief holds", () => {
  it("says the brief leaves out heart readings", async () => {
    window.location.hash = "#/overview/heart";
    await renderWithStore(<Overview />, heartRecord, { tracked_systems: ["heart"] });
    await screen.findAllByText("122/79");
    expect(screen.getByText(/covers your eyes only for now/i)).toBeTruthy();
    expect(screen.queryByText(/can include these eye readings/i)).toBeNull();
    window.location.hash = "";
  });

  it("names the brief option that adds eye readings", async () => {
    window.location.hash = "#/overview";
    await renderWithStore(<Overview />, heartRecord);
    expect(await screen.findByText(/Recorded numbers over this period/)).toBeTruthy();
    window.location.hash = "";
  });
});
