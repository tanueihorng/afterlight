import { useId, useLayoutEffect, useRef, useState } from "react";
import type { Series } from "../lib/trends";
import { formatDate } from "../lib/util";
import { EYE_LABELS, SOURCE_LABELS } from "../lib/models";

/**
 * A small series chart, and the same data as a table.
 *
 * The table is not a fallback: it is rendered for screen readers and available to everyone,
 * because for a lot of the people using this app the numbers are more legible than the picture.
 *
 * Clinic measurements and home checks are drawn as different marks and never joined into one
 * line — they are not the same kind of measurement, and a line implies they are.
 */
export default function Chart({
  series,
  height: minHeight = 160,
  markers = [],
  variant = "plain",
  markerListId,
}: {
  series: Series;
  height?: number;
  /**
   * "soft" draws the overview's look: a curve through the clinic readings that never overshoots
   * them, dashed gridlines and hollow points. Same data, same marks for home checks, same table.
   */
  variant?: "plain" | "soft";
  /**
   * The id of the page's list of these markers in words. The drawing points to it, so a screen
   * reader reaches the list from the chart wherever the page places it.
   */
  markerListId?: string;
  /**
   * Dated events drawn as numbered lines across the chart (a treatment, a procedure). The caller
   * lists the same numbers in words; on the chart they only say "something happened here".
   */
  markers?: { date: string; n: number }[];
}) {
  const id = useId();
  const points = series.points.filter((p) => p.numeric);
  // The drawing is laid out at the width it is actually shown at, one unit per CSS pixel, so it
  // is never scaled: labels stay at the text size the person chose (they used to shrink to ~6px
  // on a phone), and the marks stay the size they were drawn at.
  const box = useRef<HTMLDivElement>(null);
  const [measured, setMeasured] = useState({ width: 520, font: 14 });
  const read = () => {
    const el = box.current;
    if (!el) return;
    const font = parseFloat(getComputedStyle(el).fontSize) || 14;
    setMeasured((m) =>
      m.width === (el.clientWidth || 520) && m.font === font
        ? m
        : { width: el.clientWidth || 520, font },
    );
  };
  // Every render: a changed text size moves no box edge, so no observer would report it. The
  // state only changes when the numbers do, so this settles after one pass.
  useLayoutEffect(read);
  const plottable = points.length > 0;
  useLayoutEffect(() => {
    // Keyed on whether the box exists: a series with nothing plottable renders no box, and the
    // next one must still get an observer.
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(read);
    observer.observe(el);
    return () => observer.disconnect();
  }, [plottable]);

  if (points.length === 0) {
    return (
      <p className="muted">
        {series.label}: nothing that can be plotted.{" "}
        {series.points.length > 0 && "The recorded values are not numbers."}
      </p>
    );
  }

  const { width, font } = measured;
  const values = points.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const firstLabel = formatDate(points[0].date);
  const lastLabel = formatDate(points[points.length - 1].date);
  // An estimate of the text width is enough here: it only decides between one row and two.
  const stackDates = (firstLabel.length + lastLabel.length) * font * 0.58 + 24 > width;
  const valueLabels = (min === max ? [min] : [min, max]).map(
    (value) => points.find((p) => p.value === value)?.raw ?? String(value),
  );
  const longest = Math.max(...valueLabels.map((l) => l.length));
  // Room for the labels at their real size: values down the left, the two dates along the foot.
  const pad = {
    top: Math.ceil(font * 0.7) + 4,
    right: 12,
    // Two date rows when the first and last dates cannot sit side by side without colliding.
    bottom: Math.ceil(font * 1.6) + (stackDates ? Math.ceil(font * 1.3) : 0),
    left: Math.ceil(longest * font * 0.62) + 10,
  };
  const dates = points.map((p) => new Date(p.date).getTime());
  const firstDate = Math.min(...dates);
  const lastDate = Math.max(...dates);
  const dateSpan = lastDate - firstDate || 1;

  const xOf = (date: string) =>
    pad.left + ((new Date(date).getTime() - firstDate) / dateSpan) * (width - pad.left - pad.right);
  // With one reading there is no span of dates for an event to fall within.
  const drawn =
    points.length > 1
      ? markers.filter((m) => {
          const t = new Date(m.date).getTime();
          return t >= firstDate && t <= lastDate;
        })
      : [];
  const { badge, rowGap, slots, rows } = layoutBadges(drawn.map((m) => xOf(m.date)), font, width);
  pad.top += rows * rowGap;
  const height =
    Math.max(minHeight, Math.ceil(font * 8)) +
    (stackDates ? Math.ceil(font * 1.3) : 0) +
    rows * rowGap;

  const x = (p: (typeof points)[number]) =>
    pad.left +
    ((new Date(p.date).getTime() - firstDate) / dateSpan) * (width - pad.left - pad.right);
  const y = (p: (typeof points)[number]) => {
    const t = (p.value - min) / span;
    // logMAR runs the opposite way to how acuity reads, so the axis flips for display only.
    const norm = series.invertForDisplay ? t : 1 - t;
    return pad.top + norm * (height - pad.top - pad.bottom);
  };


  const clinic = points.filter((p) => p.provenance === "clinic");
  const home = points.filter((p) => p.provenance === "home");
  // Where the record does not say the setting, a reading is joined to nothing.
  const unknown = points.filter((p) => p.provenance === "unknown");

  const soft = variant === "soft";
  const plotBottom = height - pad.bottom;
  const curve = soft && clinic.length > 1 ? monotonePath(clinic.map((p) => [x(p), y(p)])) : "";
  // Four evenly spaced gridlines in the soft look, labelled with plain numbers. Acuity keeps only
  // its two labelled extremes: its axis is logMAR, a number nobody reads their vision in.
  const softGrid =
    soft && !series.invertForDisplay && max > min
      ? [0, 1 / 3, 2 / 3, 1].map((f) => ({
          yy: pad.top + (1 - f) * (plotBottom - pad.top),
          label: format(min + f * (max - min)),
        }))
      : [];

  return (
    <figure style={{ margin: "12px 0" }}>
      <div ref={box} className="chart-box">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          width={width}
          height={height}
          role="img"
          aria-labelledby={`${id}-title`}
          aria-describedby={
            drawn.length > 0 && markerListId ? `${id}-table ${markerListId}` : `${id}-table`
          }
        >
          <title id={`${id}-title`}>
            {series.label}, {EYE_LABELS[series.eye]},{" "}
            {series.points.length === 1
              ? `one ${series.noun?.one ?? "reading"} on ${formatDate(points[0].date)}`
              : `${series.points.length} ${series.noun?.many ?? "readings"} from ${formatDate(points[0].date)} to ${formatDate(points[points.length - 1].date)}`}
            {drawn.length > 0 &&
              `, ${drawn.length} treatment ${drawn.length === 1 ? "date" : "dates"} marked by number${markerListId ? ", listed in words with the chart" : ""}`}
          </title>

          {/* Two gridlines only: the extremes, labelled. Anything more is noise.
            Labelled with the value as it was written — "20/200", not the logMAR the axis uses,
            which means nothing to the person whose record this is. */}
          {softGrid.map((g, i) => (
            <g key={`g${i}`}>
              <line
                x1={pad.left}
                x2={width - pad.right}
                y1={g.yy}
                y2={g.yy}
                stroke="var(--border-soft)"
                strokeDasharray="3 4"
              />
              <text x={4} y={g.yy + font * 0.35} fontSize={font} fill="var(--text-3)">
                {g.label}
              </text>
            </g>
          ))}

          {softGrid.length === 0 && (min === max ? [min] : [min, max]).map((value, i) => {
            const yy =
              pad.top + (series.invertForDisplay === (i === 0) ? 0 : height - pad.top - pad.bottom);
            const label = points.find((p) => p.value === value)?.raw ?? String(value);
            return (
              <g key={i}>
                <line
                  x1={pad.left}
                  x2={width - pad.right}
                  y1={yy}
                  y2={yy}
                  stroke="var(--border-soft)"
                />
                <text x={4} y={yy + font * 0.35} fontSize={font} fill="var(--text-3)">
                  {label}
                </text>
              </g>
            );
          })}

          {/* Events under the data, so a reading is never hidden behind one. Each is a dashed
            line with its number at the top; the numbers match the list beside the chart. */}
          {drawn.map((m, i) => {
            const mx = xOf(m.date);
            const { x: bx, row } = slots[i];
            const cy = badge + 1 + row * rowGap;
            return (
              <g key={`m${m.n}`} className="chart-event">
                <polyline
                  points={`${bx},${cy + badge} ${mx},${pad.top} ${mx},${height - pad.bottom}`}
                  fill="none"
                  stroke="var(--text-3)"
                  strokeWidth={Math.max(1.5, font / 8)}
                  strokeDasharray="4 4"
                />
                <circle cx={bx} cy={cy} r={badge} fill="var(--bg-elev2)" stroke="var(--text-3)" />
                <text
                  x={bx}
                  y={cy + font * 0.35}
                  fontSize={font}
                  fill="var(--text)"
                  textAnchor="middle"
                >
                  {m.n}
                </text>
              </g>
            );
          })}

          {/* Clinic readings joined; home checks left as separate marks. */}
          {soft && curve && (
            <path
              d={curve}
              fill="none"
              stroke="var(--ov-line, var(--accent-strong))"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
          {!soft && clinic.length > 1 && (
            <polyline
              points={clinic.map((p) => `${x(p)},${y(p)}`).join(" ")}
              fill="none"
              stroke="var(--accent-strong)"
              strokeWidth="2"
            />
          )}
          {clinic.map((p, i) =>
            soft ? (
              <circle
                key={`c${i}`}
                cx={x(p)}
                cy={y(p)}
                r="3.5"
                fill="var(--bg-elev)"
                stroke="var(--ov-line, var(--accent-strong))"
                strokeWidth="2"
              />
            ) : (
              <circle key={`c${i}`} cx={x(p)} cy={y(p)} r="4" fill="var(--accent-strong)" />
            ),
          )}
          {home.map((p, i) => (
            // A different shape, not just a different colour.
            <rect
              key={`h${i}`}
              x={x(p) - 4}
              y={y(p) - 4}
              width="8"
              height="8"
              transform={`rotate(45 ${x(p)} ${y(p)})`}
              fill="none"
              stroke="var(--text-2)"
              strokeWidth="2"
            />
          ))}

          {unknown.map((p, i) => (
            // A third shape: a hollow square, upright, so it reads as neither of the others.
            <rect
              key={`u${i}`}
              x={x(p) - 4}
              y={y(p) - 4}
              width="8"
              height="8"
              fill="none"
              stroke="var(--text-2)"
              strokeWidth="2"
            />
          ))}

          <text
            x={stackDates ? 4 : pad.left}
            y={height - font * 0.35 - (stackDates ? Math.ceil(font * 1.3) : 0)}
            fontSize={font}
            fill="var(--text-3)"
          >
            {firstLabel}
          </text>
          <text
            x={width - pad.right}
            y={height - font * 0.35}
            fontSize={font}
            fill="var(--text-3)"
            textAnchor="end"
          >
            {lastLabel}
          </text>
        </svg>
      </div>

      <details>
        <summary className="muted" style={{ cursor: "pointer", fontSize: "var(--fs-sm)" }}>
          The same readings as a table
        </summary>
        <table className="table" id={`${id}-table`}>
          <caption className="visually-hidden">
            {series.label}, {EYE_LABELS[series.eye]}: the date, value and how each was taken
          </caption>
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col">Value</th>
              <th scope="col">How it was taken</th>
              <th scope="col">Recorded as</th>
            </tr>
          </thead>
          <tbody>
            {series.points.map((p, i) => (
              <tr key={i}>
                <td>{formatDate(p.date)}</td>
                <td>
                  {p.unit ? `${p.raw} ${p.unit}` : p.raw}
                  {p.written && p.written !== p.raw ? ` (written as ${p.written})` : ""}
                </td>
                <td>
                  {p.howLabel ??
                    (p.provenance === "home"
                      ? "Check done at home"
                      : p.provenance === "unknown"
                        ? "Setting not recorded"
                        : "Measured at a clinic")}
                  {p.method ? ` — ${p.method}` : ""}
                </td>
                <td>{SOURCE_LABELS[p.source]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>

      {home.length > 0 && clinic.length > 0 && unknown.length === 0 && (
        <p className="muted" style={{ fontSize: "var(--fs-sm)" }}>
          Diamonds are checks you did yourself and circles are clinic measurements. They are not the
          same kind of measurement, so they are not joined into one line.
        </p>
      )}
      {unknown.length > 0 && (clinic.length > 0 || home.length > 0) && (
        <p className="muted" style={{ fontSize: "var(--fs-sm)" }}>
          Upright squares are readings where the record does not say where they were taken
          {clinic.length > 0 ? ", circles are clinic measurements" : ""}
          {home.length > 0 ? ", diamonds are checks you did yourself" : ""}. Readings taken in
          different settings are not joined into one line.
        </p>
      )}
    </figure>
  );
}

/**
 * Where each event's numbered badge goes. A badge sits over its own date when there is room;
 * events close together go to another row rather than printing over each other, and a row that
 * runs off the right edge is pushed back left so every number stays readable.
 */
export function layoutBadges(xs: number[], font: number, width: number) {
  const badge = Math.ceil(font * 0.9);
  const gap = badge * 2.2;
  const rowGap = badge * 2 + 4;
  const lo = badge + 1;
  const hi = width - badge - 1;
  const rowsLast: number[] = [];
  const slots = xs.map((want) => {
    let row = rowsLast.findIndex((last) => want - last >= gap);
    // A few badges for days close together sit side by side before a second row is started.
    if (row === -1) row = rowsLast.findIndex((last) => last + gap - want <= gap * 2 && last + gap <= hi);
    // Otherwise a new row: a taller chart is better than a number printed over another.
    if (row === -1) row = rowsLast.length;
    const x = rowsLast[row] === undefined ? want : Math.max(want, rowsLast[row] + gap);
    rowsLast[row] = x;
    return { x, row };
  });
  // Right to left within each row: keep the last badge on the drawing, then its neighbours a
  // badge-width apart from it.
  for (let row = 0; row < rowsLast.length; row++) {
    let next = Infinity;
    for (let i = slots.length - 1; i >= 0; i--) {
      if (slots[i].row !== row) continue;
      slots[i].x = Math.max(lo, Math.min(slots[i].x, hi, next - gap));
      next = slots[i].x;
    }
  }
  return { badge, rowGap, slots, rows: rowsLast.length };
}

/**
 * A smooth path through the points that never rises above or dips below a reading between two
 * readings (monotone cubic, Fritsch–Carlson). A curve that overshoots would draw values nobody
 * measured.
 */
function monotonePath(pts: [number, number][]): string {
  const n = pts.length;
  if (n < 2) return "";
  const dx: number[] = [];
  const slope: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx.push(pts[i + 1][0] - pts[i][0] || 1e-6);
    slope.push((pts[i + 1][1] - pts[i][1]) / dx[i]);
  }
  const tangent: number[] = [slope[0]];
  for (let i = 1; i < n - 1; i++) {
    tangent.push(slope[i - 1] * slope[i] <= 0 ? 0 : (slope[i - 1] + slope[i]) / 2);
  }
  tangent.push(slope[n - 2]);
  for (let i = 0; i < n - 1; i++) {
    if (slope[i] === 0) {
      tangent[i] = 0;
      tangent[i + 1] = 0;
      continue;
    }
    const a = tangent[i] / slope[i];
    const b = tangent[i + 1] / slope[i];
    const h = a * a + b * b;
    if (h > 9) {
      const k = 3 / Math.sqrt(h);
      tangent[i] = k * a * slope[i];
      tangent[i + 1] = k * b * slope[i];
    }
  }
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < n - 1; i++) {
    const third = dx[i] / 3;
    d += ` C${pts[i][0] + third},${pts[i][1] + tangent[i] * third} ${pts[i + 1][0] - third},${pts[i + 1][1] - tangent[i + 1] * third} ${pts[i + 1][0]},${pts[i + 1][1]}`;
  }
  return d;
}

function format(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, "");
}
