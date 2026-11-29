import { useEffect, useState } from "react";
import { useStore, newRecord } from "../lib/store";
import {
  EYE_LABELS,
  MEASUREMENT_LABELS,
  MEASUREMENT_UNITS,
  type Eye,
  type Measurement,
  type MeasurementKind,
  LENS_LABELS,
  type LensType,
  type Prescription,
  type Procedure,
  MODALITY_LABELS,
} from "../lib/models";
import { ConfirmButton, Field, Modal, NeedsCheckingBadge, PageHeader, ProvenanceBadge, StatusBadge } from "../components/ui";
import Trends from "../components/Trends";
import EyeDashboard from "../components/EyeDashboard";
import { DiagnosisModal, MedicationModal, ProcedureModal } from "../components/RecordModals";
import { formatDate, isoToDateOnly, localNaiveNow, nowISO, todayLocal } from "../lib/util";
import { t } from "../lib/i18n";
import { routeParams } from "../lib/router";
import { systemOfKind, trackedSystems } from "../lib/body";

type EyeSide = "right" | "left";
type ModalKind = "baseline" | "diagnosis" | "procedure" | "medication" | "measurement" | "prescription" | null;

export default function MyEyes() {
  // `#/my-eyes/add-measurement` opens the measurement form, for the overview's "Add a reading".
  const [modal, setModal] = useState<ModalKind>(() =>
    routeParams()[0] === "add-measurement" ? "measurement" : null,
  );
  const [editEye, setEditEye] = useState<EyeSide>("right");
  const [editRx, setEditRx] = useState<Prescription | undefined>(undefined);
  const [editProc, setEditProc] = useState<Procedure | undefined>(undefined);
  const wantsCharts = routeParams()[0] === "trends";

  // `#/my-eyes/trends` lands on the charts, which otherwise sit below both eye profiles.
  useEffect(() => {
    // Arriving from another page: jump, since a smooth scroll is cut short while the page settles.
    if (wantsCharts) showCharts(false);
  }, [wantsCharts]);

  return (
    <>
      <PageHeader
        title="My Eyes"
        sub="A longitudinal profile for each eye: your baseline, what clinicians documented, and what treatment happened. Missing values are shown as “Not recorded” — never as normal."
        actions={
          <a
            className="btn subtle no-print"
            href="#/my-eyes/trends"
            style={{ minHeight: "var(--target)" }}
            onClick={(e) => {
              // Same hash already in the bar would not fire hashchange, so scroll directly.
              e.preventDefault();
              showCharts();
            }}
          >
            {t("charts.jump")}
          </a>
        }
      />
      <EyeDashboard />
      <div className="grid-2">
        <EyeProfile eye="right" onEditBaseline={() => { setEditEye("right"); setModal("baseline"); }} onAdd={(k) => { setEditProc(undefined); setModal(k); }} onEditProcedure={(p) => { setEditProc(p); setModal("procedure"); }} />
        <EyeProfile eye="left" onEditBaseline={() => { setEditEye("left"); setModal("baseline"); }} onAdd={(k) => { setEditProc(undefined); setModal(k); }} onEditProcedure={(p) => { setEditProc(p); setModal("procedure"); }} />
      </div>
      <Trends />
      <PrescriptionsCard
        onAdd={() => {
          setEditRx(undefined);
          setModal("prescription");
        }}
        onEdit={(rx) => {
          setEditRx(rx);
          setModal("prescription");
        }}
      />
      {modal === "baseline" && <BaselineModal eye={editEye} onClose={() => setModal(null)} />}
      {modal === "diagnosis" && <DiagnosisModal onClose={() => setModal(null)} />}
      {modal === "procedure" && <ProcedureModal existing={editProc} onClose={() => setModal(null)} />}
      {modal === "medication" && <MedicationModal onClose={() => setModal(null)} />}
      {modal === "measurement" && <MeasurementModal onClose={() => setModal(null)} />}
      {modal === "prescription" && (
        <PrescriptionModal existing={editRx} onClose={() => setModal(null)} />
      )}
    </>
  );
}

function showCharts(smooth = true) {
  const section = document.getElementById("trends");
  if (!section) return;
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  section.scrollIntoView?.({ behavior: smooth && !reduce ? "smooth" : "auto", block: "start" });
  section.focus({ preventScroll: true });
}

/* ---------------- profile column ---------------- */

function EyeProfile({
  eye,
  onEditBaseline,
  onAdd,
  onEditProcedure,
}: {
  eye: EyeSide;
  onEditBaseline: () => void;
  onAdd: (k: Exclude<ModalKind, "baseline" | "prescription">) => void;
  onEditProcedure: (p: Procedure) => void;
}) {
  const store = useStore();
  const baseline = store.baselines.list.find((b) => b.id === eye);
  const diagnoses = store.diagnoses.list
    .filter((d) => d.eye === eye || d.eye === "both")
    .sort((a, b) => (a.first_documented < b.first_documented ? 1 : -1));
  const procedures = store.procedures.list
    .filter((p) => p.eye === eye || p.eye === "both")
    .sort((a, b) => (a.date < b.date ? 1 : -1));
  const meds = store.medications.list
    .filter((m) => (m.eye === eye || m.eye === "both") && (!m.end_date || m.end_date >= todayLocal()))
    .sort((a, b) => (a.start_date < b.start_date ? 1 : -1));
  const recentSymptoms = store.symptoms.list
    .filter((s) => (s.eye === eye || s.eye === "both") && isoToDateOnly(s.date_time) >= daysBack(14))
    .sort((a, b) => (a.date_time < b.date_time ? 1 : -1));
  const lastImaging = store.imaging.list
    .filter((i) => i.eye === eye || i.eye === "both")
    .sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  const lastAcuity = store.measurements.list
    .filter((m) => (m.eye === eye || m.eye === "both") && m.kind === "visual_acuity" && (m.source_type !== "document_extracted" || m.confirmed === true))
    .sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  const lastIop = store.measurements.list
    .filter((m) => (m.eye === eye || m.eye === "both") && m.kind === "iop" && (m.source_type !== "document_extracted" || m.confirmed === true))
    .sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  const uncheckedMeasurements = store.measurements.list
    .filter((m) => (m.eye === eye || m.eye === "both") && m.source_type === "document_extracted" && m.confirmed !== true)
    .sort((a, b) => (a.date < b.date ? 1 : -1));
  const nextAppt = store.appointments.list
    .filter((a) => a.date_time >= localNaiveNow())
    .sort((a, b) => (a.date_time > b.date_time ? 1 : -1))[0];

  return (
    <section className={`card eye-panel ${eye}`} aria-label={EYE_LABELS[eye]}>
      <div className="eye-heading">
        <span className="eye-name">{eye === "right" ? "Right Eye" : "Left Eye"}</span>
        <span className="eye-clinical">{eye === "right" ? "OD" : "OS"}</span>
      </div>

      <div className="card-title">Your baseline</div>
      {baseline ? (
        <p style={{ color: "var(--text-2)", fontSize: "var(--fs-base)" }}>
          {baseline.text}
          <span className="muted"> · established {formatDate(baseline.established_date)}</span>
        </p>
      ) : (
        <p className="muted">No baseline recorded yet.</p>
      )}
      <div className="btn-row" style={{ marginBottom: 6 }}>
        <button className="btn subtle" style={{ minHeight: "var(--target)", fontSize: "var(--fs-sm)" }} onClick={onEditBaseline}>
          Edit baseline
        </button>
      </div>

      <hr className="divider" />
      <div className="card-title">Recent symptoms (14 days)</div>
      {recentSymptoms.length === 0 ? (
        <p className="muted">Nothing recorded in the last two weeks.</p>
      ) : (
        recentSymptoms.slice(0, 6).map((s) => (
          <div key={s.id} style={{ display: "flex", gap: 8, alignItems: "baseline", marginBottom: 6, fontSize: "var(--fs-sm)" }}>
            <StatusBadge status={s.status} />
            <span>
              <strong>{s.symptom_type}</strong>
              {s.description ? ` — ${s.description}` : ""}
              <span className="muted"> · {formatDate(isoToDateOnly(s.date_time))}</span>
            </span>
          </div>
        ))
      )}

      <hr className="divider" />
      <div className="card-title">Key clinical values</div>
      <dl className="kv">
        <dt>Last visual acuity</dt>
        <dd>{lastAcuity ? `${lastAcuity.value} · ${formatDate(lastAcuity.date)}` : "Not recorded"}</dd>
        <dt>Last eye pressure</dt>
        <dd>{lastIop ? `${lastIop.value}${lastIop.unit ?? " mmHg"} · ${formatDate(lastIop.date)}` : "Not recorded"}</dd>
        <dt>Last imaging</dt>
        <dd>
          {lastImaging ? (
            <>
              {MODALITY_LABELS[lastImaging.modality]} · {formatDate(lastImaging.date)}{" "}
              <ProvenanceBadge source={lastImaging.source_type} />{" "}
              <NeedsCheckingBadge source={lastImaging.source_type} confirmed={lastImaging.confirmed} />
              {lastImaging.thumb && (
                <img src={lastImaging.thumb} alt={`${lastImaging.modality} thumbnail`} style={{ display: "block", marginTop: 6, maxWidth: 190, borderRadius: 8, border: "1px solid var(--border-soft)" }} />
              )}
            </>
          ) : (
            "Not recorded"
          )}
        </dd>
        <dt>Next appointment</dt>
        <dd>
          {nextAppt ? `${formatDate(isoToDateOnly(nextAppt.date_time))}${nextAppt.reason ? ` · ${nextAppt.reason}` : ""}` : "Not recorded"}
        </dd>
      </dl>
      {uncheckedMeasurements.length > 0 && (
        <div className="unchecked-measurements">
          <div className="card-title">{t("eyes.unchecked_values")}</div>
          {uncheckedMeasurements.map((m) => {
            const source = store.documents.list.find((d) => d.id === m.source_document_id);
            return (
              <div key={m.id} className="unchecked-measurement">
                <strong>{MEASUREMENT_LABELS[m.kind]}: {m.value}{m.unit ? ` ${m.unit}` : ""}</strong>
                <span className="muted"> · {formatDate(m.date)}</span>{" "}
                <ProvenanceBadge source={m.source_type} />{" "}
                <NeedsCheckingBadge source={m.source_type} confirmed={m.confirmed} />
                {source && <div className="muted">{t("eyes.source_document", { title: source.title })}</div>}
                {m.note && <div className="muted">{m.note}</div>}
              </div>
            );
          })}
        </div>
      )}

      <hr className="divider" />
      <div className="card-title">Diagnoses</div>
      {diagnoses.length === 0 ? (
        <p className="muted">No diagnoses recorded.</p>
      ) : (
        diagnoses.map((d) => (
          <div key={d.id} style={{ display: "flex", gap: 8, alignItems: "baseline", marginBottom: 6, fontSize: "var(--fs-sm)" }}>
            <StatusBadge status={d.status === "active" ? "new" : d.status === "monitored" ? "same" : d.status === "resolved" || d.status === "historical" ? "resolved" : "same"} />
            <span>
              <strong>{d.name}</strong>
              <span className="muted"> · first documented {formatDate(d.first_documented)}</span>
              {!d.confirmed && <span className="muted"> · unconfirmed</span>}
            </span>
          </div>
        ))
      )}

      <hr className="divider" />
      <div className="card-title">Procedures</div>
      {procedures.length === 0 ? (
        <p className="muted">No procedures recorded.</p>
      ) : (
        procedures.map((p) => (
          <div key={p.id} style={{ marginBottom: 6, fontSize: "var(--fs-sm)" }}>
            <strong>{p.procedure_type}</strong>
            <span className="muted"> · {formatDate(p.date)}</span>{" "}
            <ProvenanceBadge source={p.source_type} />{" "}
            <button
              className="btn subtle"
              style={{ minHeight: "var(--target)", fontSize: "var(--fs-sm)" }}
              onClick={() => onEditProcedure(p)}
              aria-label={`Edit ${p.procedure_type}, ${formatDate(p.date)}`}
            >
              Edit
            </button>
            {p.outcome && <div className="muted">{p.outcome}</div>}
          </div>
        ))
      )}

      <hr className="divider" />
      <div className="card-title">Current medication</div>
      {meds.length === 0 ? (
        <p className="muted">No active medication recorded.</p>
      ) : (
        meds.map((m) => (
          <div key={m.id} style={{ marginBottom: 6, fontSize: "var(--fs-sm)" }}>
            <strong>{m.name}</strong>
            <span className="muted"> · {[m.dose, m.frequency].filter(Boolean).join(", ")}</span>
            <span className="badge" style={{ marginLeft: 6 }}>{m.kind === "prescription" ? "Prescription" : "Self-care"}</span>
          </div>
        ))
      )}

      <hr className="divider" />
      <div className="btn-row">
        <button className="btn subtle" style={{ minHeight: "var(--target)", fontSize: "var(--fs-sm)" }} onClick={() => onAdd("diagnosis")}>+ Diagnosis</button>
        <button className="btn subtle" style={{ minHeight: "var(--target)", fontSize: "var(--fs-sm)" }} onClick={() => onAdd("procedure")}>+ Procedure</button>
        <button className="btn subtle" style={{ minHeight: "var(--target)", fontSize: "var(--fs-sm)" }} onClick={() => onAdd("medication")}>+ Medication</button>
        <button className="btn subtle" style={{ minHeight: "var(--target)", fontSize: "var(--fs-sm)" }} onClick={() => onAdd("measurement")}>+ Measurement</button>
      </div>
    </section>
  );
}

function daysBack(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/* ---------------- prescriptions card ---------------- */

function PrescriptionsCard({
  onAdd,
  onEdit,
}: {
  onAdd: () => void;
  onEdit: (rx: Prescription) => void;
}) {
  const store = useStore();
  const list = [...store.prescriptions.list].sort((a, b) => (a.date < b.date ? 1 : -1));
  return (
    <section className="card" style={{ marginTop: 16 }}>
      <div className="eye-heading">
        <h2 className="card-title" style={{ marginBottom: 0 }}>Glasses & contact prescription history</h2>
        <button className="btn subtle" style={{ minHeight: "var(--target)", fontSize: "var(--fs-sm)" }} onClick={onAdd}>
          + Add prescription
        </button>
      </div>
      {list.length === 0 ? (
        <p className="muted">No prescriptions recorded.</p>
      ) : (
        // position: relative keeps the visually hidden "Actions" header inside this scroller.
        <div style={{ overflowX: "auto", position: "relative" }}>
          <table className="table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Type</th>
                <th>Right (OD) SPH / CYL / AXIS</th>
                <th>Left (OS) SPH / CYL / AXIS</th>
                <th>Provider</th>
                <th>
                  <span className="visually-hidden">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {list.map((p) => (
                <tr key={p.id}>
                  <td>{formatDate(p.date)}</td>
                  <td>{LENS_LABELS[p.lens ?? "not_recorded"]}</td>
                  <td className="mono">{fmtRx(p.right_eye)}</td>
                  <td className="mono">{fmtRx(p.left_eye)}</td>
                  <td>{p.provider ?? "—"}</td>
                  <td>
                    <div className="btn-row" style={{ flexWrap: "nowrap" }}>
                      <button
                        className="btn subtle"
                        style={{ minHeight: "var(--target)" }}
                        onClick={() => onEdit(p)}
                        aria-label={`Edit the prescription from ${formatDate(p.date)}`}
                      >
                        Edit
                      </button>
                      <ConfirmButton label="Delete" onConfirm={() => store.prescriptions.del(p.id)} className="btn danger" />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function fmtRx(e: { sphere?: number; cylinder?: number; axis?: number; acuity?: string }): string {
  const parts = [
    e.sphere != null ? (e.sphere > 0 ? `+${e.sphere}` : `${e.sphere}`) : "—",
    e.cylinder != null ? (e.cylinder > 0 ? `+${e.cylinder}` : `${e.cylinder}`) : "—",
    e.axis != null ? `×${e.axis}` : "—",
  ];
  const rx = parts.join(" ");
  // Acuity goes in at add time; if it was recorded it must come back out, not vanish.
  return e.acuity ? `${rx} · ${e.acuity}` : rx;
}

/* ---------------- modals ---------------- */

function BaselineModal({ eye, onClose }: { eye: EyeSide; onClose: () => void }) {
  const store = useStore();
  const existing = store.baselines.list.find((b) => b.id === eye);
  const [text, setText] = useState(existing?.text ?? "");
  return (
    <Modal title={`Baseline — ${EYE_LABELS[eye]}`} onClose={onClose}>
      <p className="muted">
        Describe what this eye is <em>normally</em> like: usual floaters, glare, anything persistent.
        Daily logging compares against this. Missing values are never treated as normal.
      </p>
      <Field label="Baseline description">
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} />
      </Field>
      <div className="modal-actions">
        <button className="btn" onClick={onClose}>Cancel</button>
        <button
          className="btn primary"
          onClick={async () => {
            const base = {
              id: eye as "right" | "left",
              text,
              established_date: existing?.established_date ?? todayLocal(),
              revisions: [...(existing?.revisions ?? []), { date: todayLocal(), text }],
              demo: undefined,
              updated_at: new Date().toISOString(),
            };
            await store.baselines.put(existing ? { ...base, drawing_ref: existing.drawing_ref } : base);
            onClose();
          }}
          disabled={!text.trim()}
        >
          Save baseline
        </button>
      </div>
    </Modal>
  );
}

function MeasurementModal({ onClose }: { onClose: () => void }) {
  const store = useStore();
  const [m, setM] = useState({ kind: "visual_acuity", eye: "right" as Eye, date: todayLocal(), value: "", unit: "", note: "", source_type: "", source_document_id: "" });
  const tracked = trackedSystems(store.meta);
  // Heart readings, blood pressure among them, are offered only to someone who tracks the heart:
  // a reading saved here must have a chart the person can reach, and the heart's charts appear
  // only once it is tracked. Readings already saved are kept and reappear when it is turned on.
  const kinds = (Object.keys(MEASUREMENT_LABELS) as MeasurementKind[]).filter((k) =>
    tracked.includes(systemOfKind(k)),
  );
  const bodyWide = systemOfKind(m.kind as MeasurementKind) !== "eyes";
  const pickKind = (kind: string) => {
    const wide = systemOfKind(kind as MeasurementKind) !== "eyes";
    setM({
      ...m,
      kind,
      // A heart reading is not about an eye; an eye reading needs one chosen again.
      eye: wide ? "not_applicable" : m.eye === "not_applicable" ? "right" : m.eye,
      unit: wide ? (MEASUREMENT_UNITS[kind as MeasurementKind][0] ?? "") : m.unit,
    });
  };
  const placeholder =
    m.kind === "blood_pressure" ? "e.g. 120/80" : m.kind === "iop" ? "e.g. 14" : bodyWide ? "e.g. 58" : "e.g. 20/25";
  return (
    <Modal title="Add measurement" onClose={onClose}>
      <div className="grid-2">
        <Field label="Type">
          <select value={m.kind} onChange={(e) => pickKind(e.target.value)}>
            {kinds.map((k) => (
              <option key={k} value={k}>{MEASUREMENT_LABELS[k]}</option>
            ))}
          </select>
        </Field>
        {bodyWide ? (
          <div className="field">
            <span className="field-label">Eye</span>
            <p className="muted" style={{ margin: "10px 0 0" }}>Not eye-specific</p>
          </div>
        ) : (
          <Field label="Eye">
            <select value={m.eye} onChange={(e) => setM({ ...m, eye: e.target.value as Eye })}>
              <option value="right">Right Eye (OD)</option>
              <option value="left">Left Eye (OS)</option>
              <option value="both">Both Eyes (OU)</option>
            </select>
          </Field>
        )}
      </div>
      <div className="grid-2">
        <Field label="Date"><input type="date" value={m.date} onChange={(e) => setM({ ...m, date: e.target.value })} /></Field>
        <Field label="Value"><input type="text" value={m.value} onChange={(e) => setM({ ...m, value: e.target.value })} placeholder={placeholder} /></Field>
      </div>
      <Field label="Unit (optional)"><input type="text" value={m.unit} onChange={(e) => setM({ ...m, unit: e.target.value })} placeholder="e.g. mmHg" /></Field>
      <Field label="Source">
        {/* No default: a guessed source would put a home reading on a clinic line. */}
        <select required value={m.source_type} onChange={(e) => setM({ ...m, source_type: e.target.value })}>
          <option value="" disabled>
            Choose who recorded it
          </option>
          <option value="clinician_reported">Clinician documented</option>
          <option value="device_measurement">Device measurement</option>
          <option value="patient_reported">Patient reported</option>
          <option value="document_extracted">{t("eyes.document_source")}</option>
        </select>
      </Field>
      {m.source_type === "document_extracted" && (
        <Field label={t("eyes.source_record")}>
          <select value={m.source_document_id} onChange={(e) => setM({ ...m, source_document_id: e.target.value })}>
            <option value="">{t("eyes.select_document")}</option>
            {store.documents.list.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}
          </select>
        </Field>
      )}
      <Field label="Note (optional)"><input type="text" value={m.note} onChange={(e) => setM({ ...m, note: e.target.value })} placeholder="e.g. taken with the new drops" /></Field>
      <div className="modal-actions">
        <button className="btn" onClick={onClose}>Cancel</button>
        <button
          className="btn primary"
          disabled={
            !m.value.trim() ||
            !m.source_type ||
            (m.source_type === "document_extracted" && !m.source_document_id)
          }
          onClick={async () => {
            const rec: Measurement = newRecord({
              date: m.date,
              eye: m.eye,
              kind: m.kind as Measurement["kind"],
              value: m.value.trim(),
              unit: m.unit || undefined,
              note: m.note || undefined,
              source_type: m.source_type as Measurement["source_type"],
              confirmed: m.source_type !== "document_extracted",
              source_document_id: m.source_type === "document_extracted" ? m.source_document_id : undefined,
            });
            await store.measurements.put(rec);
            onClose();
          }}
        >
          Save measurement
        </button>
      </div>
    </Modal>
  );
}

function PrescriptionModal({ existing, onClose }: { existing?: Prescription; onClose: () => void }) {
  const store = useStore();
  const num = (v: string) => (v === "" ? undefined : Number(v));
  const str = (v?: number) => (v == null ? "" : String(v));
  const [p, setP] = useState({
    date: existing?.date ?? todayLocal(),
    // A new entry starts unchosen: the type is never assumed.
    lens: (existing?.lens ?? "") as LensType | "",
    rs: str(existing?.right_eye.sphere),
    rc: str(existing?.right_eye.cylinder),
    ra: str(existing?.right_eye.axis),
    rAcuity: existing?.right_eye.acuity ?? "",
    ls: str(existing?.left_eye.sphere),
    lc: str(existing?.left_eye.cylinder),
    la: str(existing?.left_eye.axis),
    lAcuity: existing?.left_eye.acuity ?? "",
    provider: existing?.provider ?? "",
  });
  return (
    <Modal
      title={existing ? "Edit glasses / contact prescription" : "Add glasses / contact prescription"}
      onClose={onClose}
    >
      <Field label="Date"><input type="date" value={p.date} onChange={(e) => setP({ ...p, date: e.target.value })} /></Field>
      <Field label="Glasses or contact lenses">
        <select value={p.lens} onChange={(e) => setP({ ...p, lens: e.target.value as LensType | "" })}>
          <option value="" disabled>
            Choose one
          </option>
          <option value="glasses">{LENS_LABELS.glasses}</option>
          <option value="contact_lenses">{LENS_LABELS.contact_lenses}</option>
          <option value="not_recorded">I'm not sure</option>
        </select>
      </Field>
      <div className="grid-2">
        <fieldset className="plain-fieldset">
          <legend className="card-title">Right eye (OD)</legend>
          <Field label="Sphere"><input type="number" step="0.25" value={p.rs} onChange={(e) => setP({ ...p, rs: e.target.value })} /></Field>
          <Field label="Cylinder"><input type="number" step="0.25" value={p.rc} onChange={(e) => setP({ ...p, rc: e.target.value })} /></Field>
          <Field label="Axis"><input type="number" step="1" value={p.ra} onChange={(e) => setP({ ...p, ra: e.target.value })} /></Field>
          <Field label="Acuity"><input type="text" value={p.rAcuity} onChange={(e) => setP({ ...p, rAcuity: e.target.value })} placeholder="e.g. 20/25" /></Field>
        </fieldset>
        <fieldset className="plain-fieldset">
          <legend className="card-title">Left eye (OS)</legend>
          <Field label="Sphere"><input type="number" step="0.25" value={p.ls} onChange={(e) => setP({ ...p, ls: e.target.value })} /></Field>
          <Field label="Cylinder"><input type="number" step="0.25" value={p.lc} onChange={(e) => setP({ ...p, lc: e.target.value })} /></Field>
          <Field label="Axis"><input type="number" step="1" value={p.la} onChange={(e) => setP({ ...p, la: e.target.value })} /></Field>
          <Field label="Acuity"><input type="text" value={p.lAcuity} onChange={(e) => setP({ ...p, lAcuity: e.target.value })} placeholder="e.g. 20/20" /></Field>
        </fieldset>
      </div>
      <Field label="Provider"><input type="text" value={p.provider} onChange={(e) => setP({ ...p, provider: e.target.value })} /></Field>
      <div className="modal-actions">
        <button className="btn" onClick={onClose}>Cancel</button>
        <button
          className="btn primary"
          // Without a date the entry cannot be placed on the chart, and an edit must not erase one.
          disabled={!p.date || !p.lens}
          onClick={async () => {
            if (!p.date || !p.lens) return;
            const fields = {
              date: p.date,
              lens: p.lens,
              right_eye: { sphere: num(p.rs), cylinder: num(p.rc), axis: num(p.ra), acuity: p.rAcuity || undefined },
              left_eye: { sphere: num(p.ls), cylinder: num(p.lc), axis: num(p.la), acuity: p.lAcuity || undefined },
              provider: p.provider || undefined,
            };
            // An edit keeps the record's identity, creation time and notes. It drops the demo flag:
            // once someone has typed their own values in, removing demo data must not delete them.
            const rec: Prescription = existing
              ? { ...existing, ...fields, demo: undefined, updated_at: nowISO() }
              : newRecord({ ...fields, eye: "both" as const, source_type: "clinician_reported" as const });
            await store.prescriptions.put(rec);
            onClose();
          }}
        >
          Save prescription
        </button>
      </div>
    </Modal>
  );
}
