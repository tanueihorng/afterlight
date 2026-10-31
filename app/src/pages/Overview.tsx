import { useMemo, useState } from "react";
import Chart from "../components/Chart";
import RetinaDiagram from "../components/RetinaDiagram";
import { Icon } from "../components/Icon";
import { EyeBadge, PageHeader, ProvenanceBadge, SafetyNotice } from "../components/ui";
import { SYSTEM_LABELS, trackedSystems } from "../lib/body";
import { t } from "../lib/i18n";
import { EYE_SHORT, type BodySystem } from "../lib/models";
import { chartable, overviewCards, type OverviewCard } from "../lib/overview";
import { routeParams, useHashRoute } from "../lib/router";
import { toAllData, useStore } from "../lib/store";
import { describe, treatmentMarkers, type Series } from "../lib/trends";
import { formatDate, formatShortDate } from "../lib/util";

/**
 * Everything the person tracks for one part of the body, in one place: a hero on the left, a rail
 * of their own latest values on the right, and one chart with treatments marked on its time axis.
 *
 * Nothing on this page grades a value. There are no reference ranges, no status words and no
 * colour that means good or bad; a value is shown with its date and who recorded it, and a kind
 * with nothing recorded says so.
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

  const choose = (card: OverviewCard) => {
    setPicked(keyOf(card.series));
    document.getElementById("ov-chart")?.focus();
  };

  return (
    <>
      <PageHeader
        title={t("overview.title")}
        sub={t("overview.sub")}
        actions={
          <>
            <button className="btn subtle" onClick={() => nav("my-eyes", "add-measurement")}>
              <Icon name="plus" size={18} />
              {t("overview.add")}
            </button>
            <button className="btn primary" onClick={() => nav("appointments")}>
              <Icon name="brief" size={18} />
              {t("overview.report")}
            </button>
          </>
        }
      />

      {systems.length > 1 && (
        <div className="ov-systems glass" role="group" aria-label={t("overview.systems")}>
          {systems.map((s) => (
            <button
              key={s}
              aria-pressed={s === system}
              onClick={() => {
                setPicked(undefined);
                nav("overview", s);
              }}
            >
              {SYSTEM_LABELS[s]}
            </button>
          ))}
        </div>
      )}

      <div className="ov">
        <div className="ov-main">
          {system === "eyes" ? <EyesHero onExplore={() => nav("visualize")} /> : <HeartHero cards={cards} />}

          <section className="card ov-chart" id="ov-chart" tabIndex={-1} aria-labelledby="ov-chart-title">
            <div className="dash-head">
              <h2 id="ov-chart-title" className="card-title">
                {t("overview.chart_title")}
              </h2>
              {series.length > 1 && (
                <label className="ov-pick">
                  <span className="visually-hidden">{t("overview.chart_pick")}</span>
                  <select value={shown ? keyOf(shown) : ""} onChange={(e) => setPicked(e.target.value)}>
                    {series.map((s) => (
                      <option key={keyOf(s)} value={keyOf(s)}>
                        {s.label}
                        {s.eye === "right" || s.eye === "left" ? ` — ${EYE_SHORT[s.eye]}` : ""}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            {shown ? (
              <>
                <p style={{ color: "var(--text-2)", margin: "0 0 4px" }}>{describe(shown).summary}</p>
                <Chart series={shown} markers={markers} />
              </>
            ) : (
              <p className="muted" style={{ margin: 0 }}>
                {t("overview.chart_empty")}
              </p>
            )}
          </section>
        </div>

        <section className="ov-rail" aria-labelledby="ov-rail-title">
          <h2 id="ov-rail-title" className="ov-rail-title">
            {t("overview.tracking")}
          </h2>
          <ul className="ov-cards">
            {cards.map((card) => (
              <li key={card.key}>
                <ValueCard card={card} onOpen={() => choose(card)} />
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}

function ValueCard({ card, onOpen }: { card: OverviewCard; onOpen: () => void }) {
  const eyeSpecific = card.eye === "right" || card.eye === "left";
  if (!card.latest) {
    return (
      <div className="ov-card missing">
        <div className="ov-card-head">
          <span className="ov-card-label">{card.label}</span>
          {eyeSpecific && <EyeBadge eye={card.eye} />}
        </div>
        <span className="ov-card-value">{t("overview.not_recorded")}</span>
        <span className="ov-card-meta">{t("overview.nothing_yet")}</span>
      </div>
    );
  }
  const { latest } = card;
  const record = card.series.points.length;
  return (
    <button className="ov-card" onClick={onOpen} disabled={card.history.length === 0}>
      <span className="ov-card-head">
        <span className="ov-card-label">{card.label}</span>
        {eyeSpecific && <EyeBadge eye={card.eye} />}
      </span>
      <span className="ov-card-value">
        {latest.written ?? latest.raw}
        {latest.unit && <small> {latest.unit}</small>}
      </span>
      <Sparkline card={card} />
      <span className="ov-card-meta">
        {formatShortDate(latest.date)} · <ProvenanceBadge source={latest.source} />
        <span>
          {record === 1 ? t("overview.reading") : t("overview.readings", { n: record })}
        </span>
      </span>
    </button>
  );
}

/** The person's own values only, scaled to their own lowest and highest. Decorative: the chart and its table carry the numbers. */
function Sparkline({ card }: { card: OverviewCard }) {
  const pts = card.history.slice(-24);
  if (pts.length < 2) return null;
  const w = 120;
  const h = 28;
  const values = pts.map((p) => p.value);
  const min = Math.min(...values);
  const span = Math.max(...values) - min || 1;
  const invert = card.series.invertForDisplay;
  const d = pts
    .map((p, i) => {
      const x = (i / (pts.length - 1)) * (w - 4) + 2;
      const norm = (p.value - min) / span;
      const y = 2 + (invert ? norm : 1 - norm) * (h - 4);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <svg className="ov-spark" viewBox={`0 0 ${w} ${h}`} aria-hidden="true" focusable="false">
      <polyline points={d} fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

function EyesHero({ onExplore }: { onExplore: () => void }) {
  return (
    <section className="card ov-hero" aria-labelledby="ov-hero-title">
      <h2 id="ov-hero-title" className="card-title">
        {t("overview.eyes_hero")}
      </h2>
      <div className="ov-hero-figure">
        <RetinaDiagram
          state="healthy"
          labels
          width={460}
          ariaLabel="Generic schematic cross-section of an eye with its main parts labelled. Not your eye."
        />
      </div>
      {/* The boundary sits on the figure itself, not at the foot of the page. */}
      <SafetyNotice>
        Generic and educational: this is not your eye, and it does not reflect your scans, your
        measurements or your diagnosis.
      </SafetyNotice>
      <button className="btn subtle" onClick={onExplore} style={{ marginTop: 12 }}>
        {t("overview.explore")} <Icon name="arrow" size={16} />
      </button>
    </section>
  );
}

function HeartHero({ cards }: { cards: OverviewCard[] }) {
  const bp = cards.find((c) => c.kind === "blood_pressure")?.latest;
  return (
    <section className="card ov-hero" aria-labelledby="ov-hero-title">
      <h2 id="ov-hero-title" className="card-title">
        {t("overview.heart_hero")}
      </h2>
      {bp ? (
        <div className="ov-big">
          <span className="ov-big-value">
            {bp.written ?? bp.raw}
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
