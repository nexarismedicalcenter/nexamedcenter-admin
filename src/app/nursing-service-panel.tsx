"use client";

import { useEffect, useState } from "react";
import type { User } from "firebase/auth";
import {
  DEFAULT_NURSING_PERIOD_RULES,
  getNursingServiceSettings,
  reviewNursingServiceProfile,
  saveNursingServiceSettings,
  type NursingPeriod,
  type NursingPeriodRule,
  type NursingPeriodRules,
  type NursingProfileReview,
  type NursingZone,
} from "@/lib/nexa-api";

const periods: { id: NursingPeriod; label: string }[] = [
  { id: "DAY", label: "AM" },
  { id: "NIGHT", label: "PM" },
  { id: "WEEKEND", label: "Week-end" },
];

const weekdays = [
  { id: 1, label: "Lun" }, { id: 2, label: "Mar" }, { id: 3, label: "Mer" },
  { id: 4, label: "Jeu" }, { id: 5, label: "Ven" }, { id: 6, label: "Sam" }, { id: 0, label: "Dim" },
];

const qualifications: Record<string, string> = {
  general_nursing: "Infirmier·ère généraliste",
  intensive_care: "Soins intensifs",
  geriatrics: "Gériatrie",
  pediatrics: "Pédiatrie",
  palliative_care: "Soins palliatifs",
  community_health: "Santé communautaire",
  anesthesia: "Anesthésie",
  instrumentation: "Instrumentation",
};

const services: Record<string, string> = {
  vital_signs: "Prise des signes vitaux",
  medication_administration: "Administration de médicaments et perfusions",
  wound_care: "Soins de plaies et escarres",
  sample_collection: "Prélèvements médicaux",
  postoperative_care: "Soins postopératoires",
  chronic_care: "Suivi des maladies chroniques",
  elderly_assistance: "Assistance aux personnes âgées",
  hygiene_comfort: "Soins d’hygiène et de confort",
  medical_devices: "Gestion de dispositifs médicaux",
  therapeutic_education: "Éducation thérapeutique",
  palliative_care: "Accompagnement en soins palliatifs",
};

function money(value: number | null | undefined) {
  return value === null || value === undefined ? "À configurer" : `${new Intl.NumberFormat("fr-HT").format(value)} HTG`;
}

function scheduleDescription(rule: NursingPeriodRule) {
  const dayNames = weekdays.filter((entry) => rule.daysOfWeek.includes(entry.id)).map((entry) => entry.label);
  const endDay = rule.endDayOffset === 0 ? "même jour" : rule.endDayOffset === 1 ? "lendemain" : "+" + rule.endDayOffset + " jours";
  return (dayNames.join(", ") || "Aucun jour") + " · " + rule.startTime + "–" + rule.endTime + " (" + endDay + ")";
}

function weekPeriods(week: { weekStart: string; periods: NursingPeriod[] }, rules: NursingPeriodRules) {
  return week.weekStart + " · " + week.periods.map((period) => {
    const label = periods.find((entry) => entry.id === period)?.label || period;
    return label + " (" + scheduleDescription(rules[period]) + ")";
  }).join(", ");
}

export default function NursingServicePanel({ user }: { user: User }) {
  const [zones, setZones] = useState<NursingZone[]>([]);
  const [periodRules, setPeriodRules] = useState<NursingPeriodRules>(DEFAULT_NURSING_PERIOD_RULES);
  const [profiles, setProfiles] = useState<NursingProfileReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [reviewingUid, setReviewingUid] = useState("");
  const [scopeChecks, setScopeChecks] = useState<Record<string, boolean>>({});
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    void getNursingServiceSettings(user)
      .then((result) => {
        if (!active) return;
        setZones(result.zones);
        setPeriodRules(result.periodRules);
        setProfiles(result.pendingProfiles);
      })
      .catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : "Les paramètres infirmiers ne sont pas accessibles."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [user]);

  function updateZone(id: string, update: Partial<NursingZone>) {
    setZones((current) => current.map((zone) => zone.id === id ? { ...zone, ...update } : zone));
  }

  function updatePeriodRule(period: NursingPeriod, update: Partial<NursingPeriodRule>) {
    setPeriodRules((current) => ({ ...current, [period]: { ...current[period], ...update } }));
  }

  function updateTariff(id: string, period: NursingPeriod, value: string) {
    const amount = value === "" ? null : Number(value);
    setZones((current) => current.map((zone) => zone.id === id
      ? { ...zone, tariffs: { ...zone.tariffs, [period]: amount } }
      : zone));
  }

  function addZone() {
    setZones((current) => [...current, {
      id: crypto.randomUUID(), department: "", commune: "", active: true,
      tariffs: { DAY: null, NIGHT: null, WEEKEND: null },
    }]);
  }

  async function saveZones() {
    setSaving(true); setError(""); setNotice("");
    try {
      const saved = await saveNursingServiceSettings(user, zones, periodRules);
      setZones(saved.zones);
      setPeriodRules(saved.periodRules);
      setNotice("Les règles horaires, zones et tarifs infirmiers ont été enregistrés. Les zones ou tarifs vides restent indisponibles.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Les tarifs infirmiers n’ont pas pu être enregistrés."); }
    finally { setSaving(false); }
  }

  async function review(profile: NursingProfileReview, decision: "approve" | "reject") {
    setReviewingUid(profile.uid); setError(""); setNotice("");
    try {
      await reviewNursingServiceProfile(user, {
        uid: profile.uid,
        decision,
        ...(decision === "approve" ? { scopeVerified: scopeChecks[profile.uid] === true } : { reason: reasons[profile.uid] || "" }),
      });
      setNotice(decision === "approve" ? "Profil infirmier vérifié. Il reste hors du répertoire et sans réservation jusqu’à l’ouverture du parcours Care." : "Profil infirmier refusé; le motif est transmis au professionnel.");
      setProfiles((current) => current.filter((entry) => entry.uid !== profile.uid));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "La revue du profil n’a pas abouti."); }
    finally { setReviewingUid(""); }
  }

  return <>
    <section className="admin-panel nursing-settings-panel" aria-labelledby="nursing-settings-title">
      <div><p className="admin-kicker">Nexa - Care · Soins infirmiers</p><h2 id="nursing-settings-title">Règles, zones et tarifs administrés</h2><p className="admin-copy">Définissez les jours et horaires des blocs AM, PM et Week-end, en heure locale d’Haïti. Les professionnels choisissent uniquement les blocs et semaines où ils sont disponibles. Chaque tarif par zone représente le prix total de la période de la semaine ou du week-end. Aucun tarif n’est présélectionné.</p></div>
      <div className="nursing-period-rules">{periods.map((period) => {
        const rule = periodRules[period.id];
        return <fieldset className="nursing-period-rule" key={period.id}><legend>{period.label}</legend><p>{scheduleDescription(rule)}</p>
          <div className="nursing-period-time-fields"><label>Début<input type="time" value={rule.startTime} onChange={(event) => updatePeriodRule(period.id, { startTime: event.target.value })} /></label><label>Fin<input type="time" value={rule.endTime} onChange={(event) => updatePeriodRule(period.id, { endTime: event.target.value })} /></label><label>Jour de fin<select value={rule.endDayOffset} onChange={(event) => updatePeriodRule(period.id, { endDayOffset: Number(event.target.value) })}><option value={0}>Le même jour</option><option value={1}>Le lendemain</option><option value={2}>Deux jours plus tard</option></select></label></div>
          <fieldset className="nursing-period-days"><legend>Jours de début</legend><div>{weekdays.map((day) => <label key={day.id}><input aria-label={period.label + " · " + day.label} checked={rule.daysOfWeek.includes(day.id)} onChange={() => updatePeriodRule(period.id, { daysOfWeek: rule.daysOfWeek.includes(day.id) ? rule.daysOfWeek.filter((value) => value !== day.id) : [...rule.daysOfWeek, day.id].sort((a, b) => a - b) })} type="checkbox" />{day.label}</label>)}</div></fieldset>
        </fieldset>;
      })}</div>
      <div className="nursing-zone-list">
        {loading ? <p className="admin-empty" role="status">Chargement des paramètres infirmiers…</p> : zones.map((zone) => <article className="nursing-zone-card" key={zone.id}>
          <div className="nursing-zone-heading"><strong>{zone.commune || "Nouvelle commune"}{zone.department ? ` · ${zone.department}` : ""}</strong><label className="admin-credential-check"><input checked={zone.active} onChange={(event) => updateZone(zone.id, { active: event.target.checked })} type="checkbox" />Zone active</label></div>
          <div className="nursing-zone-fields">
            <label>Département<input required maxLength={80} value={zone.department} onChange={(event) => updateZone(zone.id, { department: event.target.value })} /></label>
            <label>Commune<input required maxLength={80} value={zone.commune} onChange={(event) => updateZone(zone.id, { commune: event.target.value })} /></label>
            {periods.map((period) => <label key={period.id}>{period.label} · tarif total (HTG)<input min="0" max="10000000" step="1" type="number" value={zone.tariffs[period.id] ?? ""} onChange={(event) => updateTariff(zone.id, period.id, event.target.value)} /></label>)}
          </div>
        </article>)}
        <div className="nursing-settings-actions"><button className="admin-button admin-button-light" disabled={saving || loading} onClick={addZone} type="button">Ajouter une zone</button><button className="admin-button" disabled={saving || loading} onClick={() => void saveZones()} type="button">{saving ? "Enregistrement…" : "Enregistrer règles, zones et tarifs"}</button></div>
        {notice ? <p className="admin-notice" role="status">{notice}</p> : null}{error ? <p className="admin-error" role="alert">{error}</p> : null}
      </div>
    </section>

    <section className="admin-panel nursing-review-panel" aria-labelledby="nursing-review-title">
      <div><p className="admin-kicker">Contrôle NEXARIS</p><h2 id="nursing-review-title">Profils infirmiers à examiner</h2><p className="admin-copy">Vérifiez les services proposés au regard des qualifications validées. L’approbation du profil n’active pas encore le répertoire patient ni les réservations infirmières.</p></div>
      <div className="admin-application-list">
        {loading ? <p className="admin-empty" role="status">Chargement des profils…</p> : profiles.length ? profiles.map((profile) => {
          const selectedZones = zones.filter((zone) => profile.serviceProfile.zoneIds.includes(zone.id));
          const year = profile.serviceProfile.experienceStartYear;
          const experience = Math.max(0, new Date().getFullYear() - year);
          return <article className="admin-application nursing-review-card" key={profile.uid}>
            <div className="admin-application-heading"><div><h3>{profile.name || "Profil infirmier"}</h3><p>{profile.qualifications.map((item) => qualifications[item] || item).join(" · ") || "Qualification non renseignée"}</p><p>{experience} an{experience === 1 ? "" : "s"} d’expérience · début déclaré en {year}</p><p>Services : {(profile.serviceProfile.serviceIds || []).map((id) => services[id] || id).join(" · ")}</p><p>Zones : {selectedZones.map((zone) => `${zone.commune}, ${zone.department} (AM ${money(zone.tariffs.DAY)}, PM ${money(zone.tariffs.NIGHT)}, week-end ${money(zone.tariffs.WEEKEND)})`).join("; ") || "Aucune zone active"}</p><p>Disponibilités : {(profile.serviceProfile.weeklyAvailability || []).map((week) => weekPeriods(week, periodRules)).join("; ")}</p><small>UID professionnel : {profile.uid}</small></div></div>
            <label className="admin-credential-check"><input checked={scopeChecks[profile.uid] === true} onChange={(event) => setScopeChecks((current) => ({ ...current, [profile.uid]: event.target.checked }))} type="checkbox" />Je confirme avoir vérifié que les services choisis correspondent aux qualifications infirmières attestées.</label>
            <label>Motif de refus (obligatoire en cas de refus)<textarea maxLength={500} rows={2} value={reasons[profile.uid] || ""} onChange={(event) => setReasons((current) => ({ ...current, [profile.uid]: event.target.value }))} /></label>
            <div className="admin-application-actions"><button className="admin-button" disabled={Boolean(reviewingUid) || scopeChecks[profile.uid] !== true} onClick={() => void review(profile, "approve")} type="button">{reviewingUid === profile.uid ? "Traitement…" : "Approuver le profil"}</button><button className="admin-button admin-button-danger" disabled={Boolean(reviewingUid) || !reasons[profile.uid]?.trim()} onClick={() => void review(profile, "reject")} type="button">Refuser avec motif</button></div>
          </article>;
        }) : <p className="admin-empty">Aucun profil infirmier n’attend de validation.</p>}
      </div>
    </section>
  </>;
}
