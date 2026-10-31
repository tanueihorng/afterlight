import { useId, useLayoutEffect, useRef, useState } from "react";
import type { Series, TreatmentMarker } from "../lib/trends";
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
  listMarkers = true,
}: {
  series: Series;
  height?: number;
  /**
   * "soft" draws the overview's look: a curve through the readings that never overshoots them,
   * a faint fill beneath, and markers as numbered badges under the axis. Same data, same table.
   */
  variant?: "plain" | "soft";
  /** Off only where the page lists the markers in words itself, as the overview does. */
  listMarkers?: boolean;
  /**
   * Treatments and procedures on the time axis. Drawn as numbered dashed lines across the whole
   * height, never on a value, and listed in words beneath: a marker says when something happened,
   * not what it did to the readings.
   */
  markers?: TreatmentMarker[];
}) {
  const id = useId();
  const points = series.points.filter((p) => p.numeric);
  // The drawing is laid out at the width it is actually shown at, one unit per CSS pixel, so it
  // is never scaled: labels stay at the text size the person chose (they used to shrink to ~6px
  // on a phone), and the marks stay the size they were drawn at.
  const box = useRef<HTMLDivElement>(null);
  const [measured, setMeasured] = useState({ width: 520, font: 14 });
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const read = () => {
      const font = parseFloat(getComputedStyle(el).fontSize) || 14;
      setMeasured((m) =>
        m.width === (el.clientWidth || 520) && m.font === font
          ? m
          : { width: el.clientWidth || 520, font },
      );
    };
    read();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(read);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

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
  const soft = variant === "soft";
  const spanStart = new Date(points[0].date).getTime();
  const spanEnd = new Date(points[points.length - 1].date).getTime();
  const anyMarkerInside = markers.some((m) => {
    const t = new Date(m.date).getTime();
    return t >= spanStart && t <= spanEnd && spanEnd > spanStart;
  });
  // The soft variant puts its marker badges in a row of their own under the plot.
  const badgeRoom = soft && anyMarkerInside ? Math.ceil(font * 2.4) : 0;
  // Room for the labels at their real size: values down the left, the two dates along the foot.
  const pad = {
    top: Math.ceil(font * 0.7) + 4,
    right: 12,
    // Two date rows when the first and last dates cannot sit side by side without colliding.
    bottom: Math.ceil(font * 1.6) + (stackDates ? Math.ceil(font * 1.3) : 0) + badgeRoom,
    left: Math.ceil(longest * font * 0.62) + 10,
  };
  const height =
    Math.max(minHeight, Math.ceil(font * 8)) + (stackDates ? Math.ceil(font * 1.3) : 0) + badgeRoom;
  const dates = points.map((p) => new Date(p.date).getTime());
  const firstDate = Math.min(...dates);
  const lastDate = Math.max(...dates);
  const dateSpan = lastDate - firstDate || 1;

  const x = (p: (typeof points)[number]) =>
    pad.left +
    ((new Date(p.date).getTime() - firstDate) / dateSpan) * (width - pad.left - pad.right);
  const y = (p: (typeof points)[number]) => {
    const t = (p.value - min) / span;
    // logMAR runs the opposite way to how acuity reads, so the axis flips for display only.
    const norm = series.invertForDisplay ? t : 1 - t;
    return pad.top + norm * (height - pad.top - pad.bottom);
  };

  // Only markers inside the span of the readings are drawn; every marker is still listed below.
  const drawn = markers
    .map((m, i) => ({ ...m, n: i + 1, t: new Date(m.date).getTime() }))
    .filter((m) => m.t >= firstDate && m.t <= lastDate && lastDate > firstDate);
  const markerX = (t: number) =>
    pad.left + ((t - firstDate) / dateSpan) * (width - pad.left - pad.right);
  // Markers closer together than a label is wide share one line and one label ("1–5"), so the
  // numbers never print on top of each other.
  const groups: { x: number; numbers: number[] }[] = [];
  for (const m of drawn) {
    const x = markerX(m.t);
    const last = groups[groups.length - 1];
    if (last && x - last.x < font * 2.2) last.numbers.push(m.n);
    else groups.push({ x, numbers: [m.n] });
  }
  const groupLabel = (numbers: number[]) => {
    const contiguous = numbers.every((n, i) => i === 0 || n === numbers[i - 1] + 1);
    if (numbers.length === 1) return String(numbers[0]);
    return contiguous ? `${numbers[0]}–${numbers[numbers.length - 1]}` : numbers.join(",");
  };

  const clinic = points.filter((p) => p.provenance === "clinic");
  const home = points.filter((p) => p.provenance === "home");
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
          aria-describedby={`${id}-table`}
        >
          <title id={`${id}-title`}>
            {series.label}, {EYE_LABELS[series.eye]}, {series.points.length}{" "}
            {series.noun?.many ?? "readings"} from {formatDate(points[0].date)} to{" "}
            {formatDate(points[points.length - 1].date)}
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
              <text x={4} y={g.yy + font * 0.35} fontSize={font * 0.85} fill="var(--text-3)">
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

          {!soft &&
            groups.map((g) => (
              <g key={`m${g.numbers[0]}`} aria-hidden="true">
                <line
                  x1={g.x}
                  x2={g.x}
                  y1={pad.top}
                  y2={plotBottom}
                  stroke="var(--text-3)"
                  strokeDasharray="4 4"
                />
                <text
                  x={Math.min(g.x + 4, width - pad.right - font * 2.5)}
                  y={pad.top + font * 0.8}
                  fontSize={font * 0.85}
                  fill="var(--text-2)"
                >
                  {groupLabel(g.numbers)}
                </text>
              </g>
            ))}

          {soft &&
            groups.map((g) => {
              const label = groupLabel(g.numbers);
              const r = Math.max(font * 0.85, (label.length * font * 0.55) / 2 + 4);
              const cy = plotBottom + badgeRoom / 2 + 2;
              const cx = Math.min(Math.max(g.x, pad.left + r), width - pad.right - r);
              return (
                <g key={`b${g.numbers[0]}`} aria-hidden="true">
                  <line
                    x1={g.x}
                    x2={g.x}
                    y1={pad.top}
                    y2={cy - r}
                    stroke="var(--border-soft)"
                    strokeDasharray="3 5"
                  />
                  <rect
                    x={cx - r}
                    y={cy - font * 0.85}
                    width={r * 2}
                    height={font * 1.7}
                    rx={font * 0.85}
                    fill="var(--ov-badge, var(--accent-soft))"
                    stroke="var(--ov-badge-edge, var(--accent))"
                  />
                  <text x={cx} y={cy + font * 0.32} fontSize={font * 0.85} fill="var(--text)" textAnchor="middle">
                    {label}
                  </text>
                </g>
              );
            })}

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

          {/* Clinic readings joined; home checks left as separate marks. */}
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
                    (p.provenance === "home" ? "Check done at home" : "Measured at a clinic")}
                  {p.method ? ` — ${p.method}` : ""}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>

      {markers.length > 0 && soft && listMarkers && (
        <details className="chart-markers">
          <summary className="muted" style={{ cursor: "pointer", fontSize: "var(--fs-sm)" }}>
            What the numbers under the chart mark ({markers.length})
          </summary>
          <MarkerList markers={markers} firstDate={firstDate} lastDate={lastDate} />
        </details>
      )}
      {markers.length > 0 && !soft && listMarkers && (
        <div className="chart-markers">
          <p className="muted" style={{ fontSize: "var(--fs-sm)", margin: "4px 0" }}>
            Numbered dashed lines mark when these happened. They show the date only.
          </p>
          <MarkerList markers={markers} firstDate={firstDate} lastDate={lastDate} />
        </div>
      )}
      {home.length > 0 && clinic.length > 0 && (
        <p className="muted" style={{ fontSize: "var(--fs-sm)" }}>
          Diamonds are checks you did yourself and circles are clinic measurements. They are not the
          same kind of measurement, so they are not joined into one line.
        </p>
      )}
    </figure>
  );
}

/** Every marker in words, numbered to match the chart. The text equivalent of the badges. */
function MarkerList({
  markers,
  firstDate,
  lastDate,
}: {
  markers: TreatmentMarker[];
  firstDate: number;
  lastDate: number;
}) {
  return (
    <ol>
      {markers.map((m, i) => {
        const t = new Date(m.date).getTime();
        return (
          <li key={i} value={i + 1}>
            {formatDate(m.date)} — {m.label}{" "}
            <span className="muted">({SOURCE_LABELS[m.source]})</span>
            {(t < firstDate || t > lastDate) && (
              <span className="muted"> · outside the dates of these readings</span>
            )}
          </li>
        );
      })}
    </ol>
  );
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
