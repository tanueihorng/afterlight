import { useEffect, useMemo, useRef, useState } from "react";
import Chart from "../components/Chart";
import RetinaDiagram from "../components/RetinaDiagram";
import { Icon } from "../components/Icon";
import { EyeBadge, ProvenanceBadge, SafetyNotice } from "../components/ui";
import { SYSTEM_LABELS, trackedSystems } from "../lib/body";
import { t } from "../lib/i18n";
import { EYE_SHORT, type BodySystem } from "../lib/models";
import { chartable, overviewCards, seriesFacts, type OverviewCard } from "../lib/overview";
import { routeParams, useHashRoute } from "../lib/router";
import { toAllData, useStore } from "../lib/store";
import { describe, treatmentMarkers, type Series, type SeriesPoint } from "../lib/trends";
import { formatDate, formatShortDate } from "../lib/util";

/**
 * Everything the person tracks for one part of the body, in one glass frame: a hero on the left;
 * on the right a first-and-latest tile, a door to the brief, their values, one chart with
 * treatments marked on its time axis, and the latest reading large.
 *
 * Nothing on this page grades a value. There are no reference ranges, no status words and no
 * colour that means good or bad. Every bar and arc is drawn against the person's own lowest and
 * highest, in one colour, and a kind with nothing recorded says so.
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
  const keyOf = (s: Series) => `${s.kind}-${s.eye}`;
  const shown = series.find((s) => keyOf(s) === picked) ?? series[0];
  const markers = useMemo(() => (shown ? treatmentMarkers(data, shown) : []), [data, shown]);
  const facts = shown ? seriesFacts(shown) : undefined;

  const choose = (card: OverviewCard) => {
    setPicked(keyOf(card.series));
    document.getElementById("ov-chart")?.focus();
  };

  return (
    <div className="ovx glass">
      <header className="ovx-head">
        <div>
          <h1 className="ovx-title">
            <span className="ovx-chip" aria-hidden="true">
              <Icon name={system === "eyes" ? "eyes" : "heart"} size={20} />
            </span>
            {systems.length > 1 ? SYSTEM_LABELS[system] : t("overview.title")}
          </h1>
        </div>
        <div className="btn-row">
          <button className="btn subtle" onClick={() => nav("my-eyes", "add-measurement")}>
            <Icon name="plus" size={18} />
            {t("overview.add")}
          </button>
        </div>
      </header>
      <p className="page-sub ovx-sub">{t("overview.sub")}</p>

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

      <div className="ovx-grid">
        <div className="ovx-left">
          {system === "eyes" ? (
            <EyesHero onDetails={() => nav("visualize")} />
          ) : (
            <HeartHero cards={cards} />
          )}
        </div>

        <div className="ovx-right">
          <div className="ovx-tiles">
            <FirstLatestTile series={shown} />
            <section className="ovx-report" aria-labelledby="ov-report-title">
              <h2 id="ov-report-title" className="visually-hidden">
                {t("overview.report")}
              </h2>
              <p>{t("overview.report_tile")}</p>
              <button className="btn" onClick={() => nav("appointments")}>
                <Icon name="brief" size={18} />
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
                onClick={() => nav("my-eyes", "trends")}
                aria-label={t("overview.open_charts")}
                title={t("overview.open_charts")}
              >
                <Icon name="arrow-out" size={18} />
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
                  {t("overview.chart_title")}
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
                  <Chart series={shown} markers={markers} variant="soft" />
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

            <Readout series={shown} />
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

function Stat({ label, point }: { label: string; point: SeriesPoint }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        <span className="ovx-stat-value">{point.raw}</span>
        {point.unit && <small> {point.unit}</small>}
        <span className="ovx-stat-date">{formatShortDate(point.date)}</span>
      </dd>
    </div>
  );
}

/** The first and the latest reading side by side. No arrow and no word of judgement between them. */
function FirstLatestTile({ series }: { series?: Series }) {
  const facts = series ? seriesFacts(series) : undefined;
  const value = (p: SeriesPoint) => (
    <div className="ovx-pair-value">
      {valueOf(p)}
      {p.unit && <small> {p.unit}</small>}
    </div>
  );
  return (
    <section
      className="ovx-panel ovx-pair"
      aria-label={series ? `${series.label}: ${t("overview.first")}, ${t("overview.latest")}` : t("overview.latest")}
    >
      {facts && facts.first.date !== facts.latest.date ? (
        <>
          <div>
            <span className="ovx-dot" aria-hidden="true" />
            <div className="ovx-pair-label">{t("overview.first")}</div>
            {value(facts.first)}
            <div className="ovx-stat-date">{formatDate(facts.first.date)}</div>
          </div>
          <span className="ovx-pair-sep" aria-hidden="true" />
          <div>
            <span className="ovx-dot strong" aria-hidden="true" />
            <div className="ovx-pair-label">{t("overview.latest")}</div>
            {value(facts.latest)}
            <div className="ovx-stat-date">{formatDate(facts.latest.date)}</div>
          </div>
        </>
      ) : facts ? (
        <div>
          <div className="ovx-pair-label">{t("overview.latest")}</div>
          {value(facts.latest)}
          <div className="ovx-stat-date">
            {formatDate(facts.latest.date)} · {t("overview.one_reading")}
          </div>
        </div>
      ) : (
        <div>
          <div className="ovx-pair-label">{t("overview.latest")}</div>
          <div className="ovx-pair-value">{t("overview.not_recorded")}</div>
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
        <span className="ov-card-value">{t("overview.not_recorded")}</span>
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
      <span className="ov-card-value">
        {valueOf(card.latest)}
        {card.latest.unit && <small> {card.latest.unit}</small>}
      </span>
      {facts?.position !== undefined && (
        // The person's own lowest and highest at the ends; nobody else's range, no colours.
        <span className="ovx-range-bar" aria-hidden="true">
          <span className="ovx-range-track">
            <span className="ovx-range-mark" style={{ left: `${facts.position * 100}%` }} />
          </span>
          <span className="ovx-range-ends">
            <span>{facts.lowest.raw}</span>
            <span>{facts.highest.raw}</span>
          </span>
        </span>
      )}
      <span className="ov-card-meta">
        {formatShortDate(card.latest.date)} · <ProvenanceBadge source={card.latest.source} />
        <span>
          {card.count === 1 ? t("overview.reading") : t("overview.readings", { n: card.count })}
        </span>
      </span>
    </button>
  );
}

/** The latest reading large, with an arc in one colour against the person's own lowest and highest. */
function Readout({ series }: { series?: Series }) {
  const facts = series ? seriesFacts(series) : undefined;
  const ticks = 44;
  const filled = facts?.position !== undefined ? Math.round(facts.position * (ticks - 1)) : -1;
  const r = 92;
  const cx = 110;
  const cy = 108;
  return (
    <section className="ovx-panel ovx-readout" aria-labelledby="ov-readout-title">
      <h2 id="ov-readout-title" className="ovx-panel-title">
        {t("overview.readout")}
      </h2>
      {facts && series ? (
        <>
          <div className="ovx-arc">
            {facts.position !== undefined && (
              <svg viewBox="0 0 220 120" aria-hidden="true" focusable="false">
                {Array.from({ length: ticks }, (_, i) => {
                  const a = Math.PI - (i / (ticks - 1)) * Math.PI;
                  const inner = r - 16;
                  return (
                    <line
                      key={i}
                      x1={cx + Math.cos(a) * inner}
                      y1={cy - Math.sin(a) * inner}
                      x2={cx + Math.cos(a) * r}
                      y2={cy - Math.sin(a) * r}
                      stroke={i <= filled ? "var(--accent-strong)" : "var(--border-soft)"}
                      strokeWidth="3.2"
                      strokeLinecap="round"
                    />
                  );
                })}
              </svg>
            )}
            <div className="ovx-arc-value">
              <span>
                {valueOf(facts.latest)}
                {facts.latest.unit && <small> {facts.latest.unit}</small>}
              </span>
              <span className="ovx-stat-date">{formatDate(facts.latest.date)}</span>
            </div>
          </div>
          <p className="ov-card-label" style={{ margin: "6px 0 0" }}>
            {series.label}
          </p>
          {facts.position !== undefined && <p className="muted ovx-fine">{t("overview.readout_arc")}</p>}
        </>
      ) : (
        <p className="muted" style={{ margin: 0 }}>
          {t("overview.not_recorded")}
        </p>
      )}
    </section>
  );
}

function EyesHero({ onDetails }: { onDetails: () => void }) {
  const [zoom, setZoom] = useState(1);
  const figure = useRef<HTMLElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const supportsFullscreen =
    document.fullscreenEnabled && typeof document.documentElement.requestFullscreen === "function";
  useEffect(() => {
    const onChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  return (
    <section className="ovx-hero" aria-labelledby="ov-hero-title">
      <div className="ovx-hero-text">
        <h2 id="ov-hero-title">{t("overview.eyes_hero")}</h2>
        <button className="btn primary" onClick={onDetails}>
          {t("overview.view_details")}
        </button>
      </div>
      <figure className="ovx-figure" ref={figure}>
        <div className="ovx-figure-zoom" style={{ transform: `scale(${zoom})` }}>
          <RetinaDiagram
            state="healthy"
            labels
            width={520}
            ariaLabel="Generic schematic cross-section of an eye with its main parts labelled. Not your eye."
          />
        </div>
        <div className="ovx-controls">
          <button
            className="ovx-round"
            aria-label={t("overview.zoom_in")}
            title={t("overview.zoom_in")}
            disabled={zoom >= 2.5}
            onClick={() => setZoom((z) => Math.min(2.5, z + 0.5))}
          >
            <Icon name="plus" size={18} />
          </button>
          <button
            className="ovx-round"
            aria-label={t("overview.zoom_out")}
            title={t("overview.zoom_out")}
            disabled={zoom <= 1}
            onClick={() => setZoom((z) => Math.max(1, z - 0.5))}
          >
            <Icon name="minus" size={18} />
          </button>
          {/* Hidden where the browser has no element fullscreen (iOS Safari), never a dead button. */}
          {supportsFullscreen && (
            <button
              className="ovx-round"
              aria-label={t("overview.fullscreen")}
              title={t("overview.fullscreen")}
              aria-pressed={fullscreen}
              onClick={() => {
                if (document.fullscreenElement) void document.exitFullscreen();
                else void figure.current?.requestFullscreen?.();
              }}
            >
              <Icon name="expand" size={18} />
            </button>
          )}
        </div>
      </figure>
      {/* The boundary sits on the figure itself, not at the foot of the page. */}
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
      </div>
      {bp ? (
        <div className="ov-big">
          <span className="ov-big-value">
            {valueOf(bp)}
            <small> {bp.unit ?? "mmHg"}</small>
          </span>
          <span className="ov-card-meta">
            {formatDate(bp.date)} · <ProvenanceBadge source={bp.source} />
            {bp.method ? ` · ${bp.method}` : ""}
          </span>
        </div>
      ) : (
        <p className="muted">{t("overview.heart_none")}</p>
      )}
      <p className="muted" style={{ marginBottom: 0 }}>
        {t("overview.heart_note")}
      </p>
    </section>
  );
}
