import { lazy, Suspense, useMemo, useState } from "react";
import Chart from "../components/Chart";
import { Icon } from "../components/Icon";
import { EyeBadge, ProvenanceBadge, SafetyNotice } from "../components/ui";
import { SYSTEM_LABELS, trackedSystems } from "../lib/body";
import { nextAppointment } from "../lib/dashboard";
import { t } from "../lib/i18n";
import { EYE_SHORT, SOURCE_LABELS, type BodySystem } from "../lib/models";
import { chartable, overviewCards, seriesFacts, type OverviewCard } from "../lib/overview";
import { routeParams, useHashRoute } from "../lib/router";
import { toAllData, useStore } from "../lib/store";
import {
  describe,
  treatmentMarkers,
  type Series,
  type SeriesPoint,
  type TreatmentMarker,
} from "../lib/trends";
import { formatDate, formatShortDate, formatTime, isoToDateOnly, todayLocal } from "../lib/util";

// The 3D model is the heaviest thing in the app; it loads only when the eyes hero is shown.
const EyeCanvas = lazy(() => import("../components/EyeCanvas"));

/**
 * Everything the person tracks for one part of the body, in one glass frame, laid out after the
 * vision board: a tall hero on the left; on the right a title row, two tiles, the values they
 * track, a chart with treatments marked on its time axis, and the latest reading over an arc.
 *
 * Nothing on this page grades a value. There are no reference ranges, no status words and no
 * colour that means good or bad. Every bar and arc is drawn against the person's own lowest and
 * highest, and a kind with nothing recorded says so.
 */
export default function Overview() {
  const store = useStore();
  const [, nav] = useHashRoute();
  const data = useMemo(() => toAllData(store), [store]);
  const systems = trackedSystems(store.meta);
  const asked = routeParams()[0] as BodySystem | undefined;
  const system: BodySystem = asked && systems.includes(asked) ? asked : systems[0];

  const cards = useMemo(() => overviewCards(data, system), [data, system]);
  const series = useMemo(() => chartable(data, cards), [data, cards]);
  const [picked, setPicked] = useState<string | undefined>(undefined);
  const keyOf = (s: Series) => `${s.kind}-${s.eye}${s.unitKey !== undefined ? `-${s.unitKey}` : ""}`;
  const shown = series.find((s) => keyOf(s) === picked) ?? series[0];
  const markers = useMemo(() => (shown ? treatmentMarkers(data, shown) : []), [data, shown]);
  const facts = shown ? seriesFacts(shown) : undefined;
  const visit = nextAppointment(data, todayLocal());

  const choose = (card: OverviewCard) => {
    setPicked(keyOf(card.series));
    document.getElementById("ov-chart")?.focus();
  };

  return (
    <div className="ovx">
      <div className="ovx-backdrop" aria-hidden="true" />

      {systems.length > 1 && (
        <div className="ov-systems" role="group" aria-label={t("overview.systems")}>
          {systems.map((s) => (
            <button
              key={s}
              aria-pressed={s === system}
              onClick={() => {
                setPicked(undefined);
                nav("overview", s);
              }}
            >
              <Icon name={s === "eyes" ? "eyes" : "heart"} size={18} />
              {SYSTEM_LABELS[s]}
            </button>
          ))}
        </div>
      )}

      <div className="ovx-frame">
        <div className="ovx-left">
          {system === "eyes" ? (
            <EyesHero onDetails={() => nav("visualize")} />
          ) : (
            <HeartHero cards={cards} />
          )}
          <MarkersCard series={shown} markers={markers} />
        </div>

        <div className="ovx-right">
          <header className="ovx-head">
            <h1 className="ovx-title">
              <span className="ovx-chip" aria-hidden="true">
                <Icon name={system === "eyes" ? "eyes" : "heart"} size={20} />
              </span>
              {systems.length > 1 ? SYSTEM_LABELS[system] : t("overview.title")}
            </h1>
            <div className="ovx-visit">
              <span className="ovx-visit-label">{t("overview.next_visit")}</span>
              {visit ? (
                <span className="ovx-visit-when">
                  {formatShortDate(isoToDateOnly(visit.date_time))} ·{" "}
                  {formatTime(visit.date_time)}
                  {visit.clinic ? ` · ${visit.clinic}` : ""}
                </span>
              ) : (
                <span className="ovx-visit-when">{t("overview.no_visit")}</span>
              )}
            </div>
          </header>
          <p className="visually-hidden">{t("overview.sub")}</p>

          <div className="ovx-tiles">
            <FirstLatestTile series={shown} />
            <section className="ovx-report" aria-labelledby="ov-report-title">
              <div className="ovx-report-art" aria-hidden="true" />
              <h2 id="ov-report-title" className="ovx-report-text">
                {/* The brief carries eye readings only; the tile must not promise more than it holds. */}
                {t(system === "eyes" ? "overview.report_tile" : "overview.report_tile_heart")}
              </h2>
              <button className="ovx-report-btn" onClick={() => nav("appointments")}>
                {t("overview.report")}
              </button>
            </section>
          </div>

          <section className="ovx-panel" aria-labelledby="ov-rail-title">
            <div className="ovx-panel-head">
              <h2 id="ov-rail-title" className="ovx-panel-title">
                {t("overview.tracking")}
              </h2>
              <button
                className="ovx-round"
                onClick={() => nav("my-eyes", "add-measurement")}
                aria-label={t("overview.add")}
                title={t("overview.add")}
              >
                <Icon name="plus" size={18} />
              </button>
            </div>
            <ul className="ovx-cards">
              {cards.map((card) => (
                <li key={card.key}>
                  <ValueCard
                    card={card}
                    selected={!!shown && keyOf(card.series) === keyOf(shown)}
                    onOpen={() => choose(card)}
                  />
                </li>
              ))}
            </ul>
          </section>

          <div className="ovx-lower">
            <section
              className="ovx-panel ovx-chart"
              id="ov-chart"
              tabIndex={-1}
              aria-labelledby="ov-chart-title"
            >
              <div className="ovx-panel-head">
                <h2 id="ov-chart-title" className="ovx-panel-title">
                  {shown ? shown.label : t("overview.chart_title")}
                  {shown && (shown.eye === "right" || shown.eye === "left") && (
                    <span className="ovx-title-eye"> · {EYE_SHORT[shown.eye]}</span>
                  )}
                </h2>
                {facts && facts.first.date !== facts.latest.date && (
                  <span className="ovx-range">
                    <Icon name="calendar" size={16} />
                    {formatShortDate(facts.first.date)} – {formatShortDate(facts.latest.date)}
                  </span>
                )}
              </div>
              {series.length > 1 && (
                <label className="ov-pick">
                  <span className="visually-hidden">{t("overview.chart_pick")}</span>
                  <select
                    value={shown ? keyOf(shown) : ""}
                    onChange={(e) => setPicked(e.target.value)}
                  >
                    {series.map((s) => (
                      <option key={keyOf(s)} value={keyOf(s)}>
                        {s.label}
                        {s.eye === "right" || s.eye === "left" ? ` — ${EYE_SHORT[s.eye]}` : ""}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {shown ? (
                <>
                  <p className="visually-hidden">{describe(shown).summary}</p>
                  <Chart
                    series={shown}
                    markers={markers.map((m, i) => ({ date: m.date, n: i + 1 }))}
                    variant="soft"
                    markerListId="ov-markers-list"
                  />
                  {facts && (
                    <dl className="ovx-stats">
                      <Stat label={t("overview.latest")} point={facts.latest} />
                      <Stat label={t("overview.lowest")} point={facts.lowest} />
                      <Stat label={t("overview.highest")} point={facts.highest} />
                    </dl>
                  )}
                </>
              ) : (
                <p className="muted" style={{ margin: 0 }}>
                  {t("overview.chart_empty")}
                </p>
              )}
            </section>

            <Readout series={shown} onOpen={() => nav("my-eyes", "trends")} />
          </div>
        </div>
      </div>
    </div>
  );
}

/** A blood pressure point plots one number but is shown as the whole reading. */
function valueOf(p: SeriesPoint) {
  return p.written ?? p.raw;
}

function Num({ point, big }: { point: SeriesPoint; big?: boolean }) {
  return (
    <span className={big ? "ovx-num big" : "ovx-num"}>
      {valueOf(point)}
      {point.unit && <small> {point.unit}</small>}
    </span>
  );
}

function Stat({ label, point }: { label: string; point: SeriesPoint }) {
  return (
    <div>
      <dt>
        {label} · {formatShortDate(point.date)}
      </dt>
      <dd>
        <span className="ovx-num">
          {point.raw}
          {point.unit && <small> {point.unit}</small>}
        </span>
      </dd>
    </div>
  );
}

/**
 * The first and the latest reading side by side, with a small two-bar picture of the pair. The
 * bars are the person's own two numbers in one colour family; nothing marks either as better.
 */
function FirstLatestTile({ series }: { series?: Series }) {
  const facts = series ? seriesFacts(series) : undefined;
  const pair = !!facts && facts.first.date !== facts.latest.date;
  let heights = [0.6, 0.6];
  if (facts && pair) {
    const a = facts.first.value;
    const b = facts.latest.value;
    // For acuity the axis runs the other way, so the taller bar is the one read as higher.
    const h = series!.invertForDisplay
      ? (v: number) => Math.min(a, b) / (v || 1)
      : (v: number) => v / (Math.max(a, b) || 1);
    heights = [Math.max(0.2, h(a)), Math.max(0.2, h(b))];
  }
  return (
    <section
      className="ovx-panel ovx-pair"
      aria-label={
        series
          ? `${series.label}: ${t("overview.first")}, ${t("overview.latest")}`
          : t("overview.latest")
      }
    >
      <div className="ovx-bars" aria-hidden="true">
        <span style={{ height: `${heights[0] * 100}%` }} />
        <span className="strong" style={{ height: `${heights[1] * 100}%` }} />
      </div>
      {facts && pair ? (
        <>
          <div className="ovx-pair-item">
            <span className="ovx-dot" aria-hidden="true" />
            <div className="ovx-pair-label">{t("overview.first")}</div>
            <Num point={facts.first} big />
            <div className="ovx-stat-date">{formatDate(facts.first.date)}</div>
          </div>
          <span className="ovx-pair-sep" aria-hidden="true" />
          <div className="ovx-pair-item">
            <span className="ovx-dot strong" aria-hidden="true" />
            <div className="ovx-pair-label">{t("overview.latest")}</div>
            <Num point={facts.latest} big />
            <div className="ovx-stat-date">{formatDate(facts.latest.date)}</div>
          </div>
        </>
      ) : facts ? (
        <div className="ovx-pair-item">
          <div className="ovx-pair-label">{t("overview.latest")}</div>
          <Num point={facts.latest} big />
          <div className="ovx-stat-date">
            {formatDate(facts.latest.date)} · {t("overview.one_reading")}
          </div>
        </div>
      ) : (
        <div className="ovx-pair-item">
          <div className="ovx-pair-label">{t("overview.latest")}</div>
          <span className="ovx-num big">{t("overview.not_recorded")}</span>
        </div>
      )}
    </section>
  );
}

function ValueCard({
  card,
  selected,
  onOpen,
}: {
  card: OverviewCard;
  selected: boolean;
  onOpen: () => void;
}) {
  const eyeSpecific = card.eye === "right" || card.eye === "left";
  const head = (
    <span className="ov-card-head">
      <span className="ov-card-label">{card.label}</span>
      {eyeSpecific && <EyeBadge eye={card.eye} />}
    </span>
  );
  if (!card.latest) {
    return (
      <div className="ov-card missing">
        {head}
        <span className="ovx-num">{t("overview.not_recorded")}</span>
        <span className="ov-card-meta">{t("overview.nothing_yet")}</span>
      </div>
    );
  }
  const facts = seriesFacts(card.series);
  return (
    <button
      className="ov-card"
      onClick={onOpen}
      disabled={card.history.length === 0}
      aria-pressed={selected}
    >
      <span className="ov-card-top">
        {head}
        <span className="ovx-chev" aria-hidden="true">
          <Icon name="chevron" size={16} />
        </span>
      </span>
      <span className="ov-card-line">
        <Num point={card.latest} />
        {/* Where the reference prints "Normal", this card says who recorded the value. */}
        <span className="ov-card-source">{SOURCE_LABELS[card.latest.source]}</span>
      </span>
      {facts?.position !== undefined ? (
        // The person's own lowest and highest at the ends; nobody else's range.
        <span className="ovx-range-bar" aria-hidden="true">
          <span className="ovx-range-track">
            <span className="ovx-range-mark" style={{ left: `${facts.position * 100}%` }} />
          </span>
          <span className="ovx-range-ends">
            <span>{facts.lowest.raw}</span>
            <span>{facts.highest.raw}</span>
          </span>
        </span>
      ) : (
        <span className="ovx-range-bar empty" aria-hidden="true">
          <span className="ovx-range-track" />
          <span className="ovx-range-ends">
            <span>{t("overview.one_reading")}</span>
          </span>
        </span>
      )}
      <span className="ov-card-meta">
        {formatShortDate(card.latest.date)} ·{" "}
        {card.count === 1 ? t("overview.reading") : t("overview.readings", { n: card.count })}
      </span>
    </button>
  );
}

/** The latest reading large, over an arc against the person's own lowest and highest. */
function Readout({ series, onOpen }: { series?: Series; onOpen: () => void }) {
  const facts = series ? seriesFacts(series) : undefined;
  const ticks = 56;
  const filled = facts?.position !== undefined ? Math.round(facts.position * (ticks - 1)) : -1;
  const r = 100;
  const cx = 120;
  const cy = 116;
  return (
    <section className="ovx-panel ovx-readout" aria-labelledby="ov-readout-title">
      <div className="ovx-panel-head">
        <h2 id="ov-readout-title" className="ovx-panel-title">
          {t("overview.readout")}
        </h2>
        <button
          className="ovx-round"
          onClick={onOpen}
          aria-label={t("overview.open_charts")}
          title={t("overview.open_charts")}
        >
          <Icon name="arrow-out" size={18} />
        </button>
      </div>
      {facts && series ? (
        <>
          <div className="ovx-arc">
            <svg viewBox="0 0 240 128" aria-hidden="true" focusable="false">
              <defs>
                <linearGradient id="ovx-arc-fill" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="var(--ov-teal)" />
                  <stop offset="100%" stopColor="var(--ov-blue)" />
                </linearGradient>
              </defs>
              {Array.from({ length: ticks }, (_, i) => {
                const a = Math.PI - (i / (ticks - 1)) * Math.PI;
                const inner = r - 22;
                const on = facts.position !== undefined && i <= filled;
                return (
                  <line
                    key={i}
                    x1={cx + Math.cos(a) * inner}
                    y1={cy - Math.sin(a) * inner}
                    x2={cx + Math.cos(a) * r}
                    y2={cy - Math.sin(a) * r}
                    stroke={on ? "url(#ovx-arc-fill)" : "var(--ov-tick)"}
                    strokeWidth="3"
                    strokeLinecap="round"
                  />
                );
              })}
            </svg>
            <div className="ovx-arc-value">
              <Num point={facts.latest} big />
              <span className="ovx-stat-date">{formatDate(facts.latest.date)}</span>
            </div>
          </div>
          <div className="ovx-readout-row">
            <span>{t("overview.readings_label")}</span>
            <strong>{series.points.length}</strong>
          </div>
          <div className="ovx-mini">
            <div>
              <span className="ovx-mini-label">{t("overview.lowest")}</span>
              <Num point={facts.lowest} />
            </div>
            <div>
              <span className="ovx-mini-label">{t("overview.highest")}</span>
              <Num point={facts.highest} />
            </div>
          </div>
          {facts.position !== undefined && <p className="ovx-fine">{t("overview.readout_arc")}</p>}
        </>
      ) : (
        <p className="muted" style={{ margin: 0 }}>
          {t("overview.not_recorded")}
        </p>
      )}
    </section>
  );
}

/** What the numbered badges under the chart mark, in words: the chart's text equivalent for them. */
function MarkersCard({ series, markers }: { series?: Series; markers: TreatmentMarker[] }) {
  const facts = series ? seriesFacts(series) : undefined;
  const inside = (m: TreatmentMarker) =>
    !!facts && m.date >= facts.first.date && m.date <= facts.latest.date;
  return (
    <section className="ovx-panel ovx-markers" aria-labelledby="ov-markers-title">
      <h2 id="ov-markers-title" className="ovx-panel-title">
        {t("overview.markers_title")}
      </h2>
      {markers.length === 0 ? (
        <p className="muted" style={{ margin: 0 }}>
          {t("overview.markers_none")}
        </p>
      ) : (
        <ol className="ovx-marker-list" id="ov-markers-list">
          {markers.map((m, i) => (
            <li key={i}>
              <span className="ovx-marker-n" aria-hidden="true">
                {i + 1}
              </span>
              <span className="ovx-marker-text">
                <span className="visually-hidden">{i + 1}. </span>
                {m.text}
                <span className="ovx-stat-date">
                  {formatDate(m.date)} · {SOURCE_LABELS[m.source]}
                  {!inside(m) && ` · ${t("overview.marker_outside")}`}
                </span>
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function EyesHero({ onDetails }: { onDetails: () => void }) {
  const [zoom, setZoom] = useState(0.7);
  return (
    <section className="ovx-hero" aria-labelledby="ov-hero-title">
      <div className="ovx-hero-text">
        <h2 id="ov-hero-title">{t("overview.eyes_hero")}</h2>
        <p>{t("overview.eyes_hero_sub")}</p>
        <button className="ovx-pill-btn" onClick={onDetails}>
          {t("overview.view_details")}
        </button>
      </div>
      <div className="ovx-figure">
        <Suspense fallback={<p className="muted">{t("eye.preparing")}</p>}>
          <EyeCanvas options={{ view: "cross_section", slice: 0.5, zoom, transparent: true }} height={520} />
        </Suspense>
        <div className="ovx-controls">
          <button
            className="ovx-round"
            aria-label={t("overview.zoom_in")}
            title={t("overview.zoom_in")}
            disabled={zoom >= 1.6}
            onClick={() => setZoom((z) => Math.min(1.6, +(z + 0.3).toFixed(1)))}
          >
            <Icon name="plus" size={18} />
          </button>
          <button
            className="ovx-round"
            aria-label={t("overview.zoom_out")}
            title={t("overview.zoom_out")}
            disabled={zoom <= 0.7}
            onClick={() => setZoom((z) => Math.max(0.7, +(z - 0.3).toFixed(1)))}
          >
            <Icon name="minus" size={18} />
          </button>
        </div>
      </div>
      {/* The model carries its own boundary in its caption; this one is for the page around it. */}
      <SafetyNotice>
        Generic and educational: this is not your eye, and it does not reflect your scans, your
        measurements or your diagnosis.
      </SafetyNotice>
    </section>
  );
}

function HeartHero({ cards }: { cards: OverviewCard[] }) {
  const bp = cards.find((c) => c.kind === "blood_pressure")?.latest;
  return (
    <section className="ovx-hero heart" aria-labelledby="ov-hero-title">
      <div className="ovx-hero-text">
        <h2 id="ov-hero-title">{t("overview.heart_hero")}</h2>
        <p>{t("overview.heart_note")}</p>
      </div>
      <div className="ovx-heart-art" aria-hidden="true">
        <Icon name="heart" size={160} />
      </div>
      {bp ? (
        <div className="ov-big">
          <Num point={bp} big />
          <span className="ov-card-meta">
            {formatDate(bp.date)} · <ProvenanceBadge source={bp.source} />
            {bp.method ? ` · ${bp.method}` : ""}
          </span>
        </div>
      ) : (
        <p className="muted">{t("overview.heart_none")}</p>
      )}
    </section>
  );
}
