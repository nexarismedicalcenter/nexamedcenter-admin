"use client";

import { useEffect, useState } from "react";
import type { User } from "firebase/auth";
import { listHomeVisitProviders, saveHomeVisitProviderSettings, type AdminHomeVisitProvider } from "@/lib/nexa-api";

const services = [
  ["CONSULTATION_EXAMINATION", "Consultation et examen"],
  ["EVALUATION_ORIENTATION", "Évaluation et orientation"],
  ["CHRONIC_DISEASE_FOLLOW_UP", "Suivi des maladies chroniques"],
  ["GERIATRIC_CARE", "Soins gériatriques"],
  ["PEDIATRIC_CARE", "Soins pédiatriques"],
  ["PALLIATIVE_CARE", "Soins palliatifs"],
  ["NON_LIFE_THREATENING_URGENT_CARE", "Urgence non vitale"],
  ["PRESCRIPTION_RENEWAL", "Renouvellement d’ordonnance"],
  ["CERTIFICATE", "Certificat médical"],
  ["PREVENTION_COUNSELING", "Conseils de prévention"],
] as const;

type Draft = { enabled: boolean; serviceIds: string[]; serviceTariffs: Record<string, string>; zones: string };

function zoneLines(provider: AdminHomeVisitProvider) {
  return provider.zones.map((zone) => `${zone.commune}, ${zone.department}`).join("\n");
}

function parseZoneLines(value: string) {
  return value.split("\n").map((line) => line.trim()).filter(Boolean).map((line) => {
    const separator = line.lastIndexOf(",");
    if (separator < 1) throw new Error("Indiquez chaque zone sous la forme « Commune, Département », une par ligne.");
    return { commune: line.slice(0, separator).trim(), department: line.slice(separator + 1).trim() };
  });
}

export default function HomeVisitProviderSettings({ user }: { user: User }) {
  const [providers, setProviders] = useState<AdminHomeVisitProvider[]>([]);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [loading, setLoading] = useState(true);
  const [savingUid, setSavingUid] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    void listHomeVisitProviders(user).then((items) => {
      if (!active) return;
      setProviders(items);
      setDrafts(Object.fromEntries(items.map((provider) => [provider.uid, {
        enabled: provider.enabled,
        serviceIds: Object.keys(provider.serviceTariffs),
        serviceTariffs: Object.fromEntries(Object.entries(provider.serviceTariffs).map(([id, amount]) => [id, String(amount)])),
        zones: zoneLines(provider),
      }])));
    }).catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : "Les paramètres des visites à domicile ne sont pas disponibles.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [user]);

  async function save(provider: AdminHomeVisitProvider) {
    const draft = drafts[provider.uid];
    if (!draft) return;
    setSavingUid(provider.uid); setError(""); setNotice("");
    try {
      const serviceTariffs = Object.fromEntries(draft.serviceIds.map((id) => [id, Number(draft.serviceTariffs[id])])) as Record<string, number>;
      if (draft.enabled && (!draft.serviceIds.length || Object.values(serviceTariffs).some((amount) => !Number.isSafeInteger(amount) || amount < 1))) throw new Error("Sélectionnez au moins un service avec son tarif entier en HTG.");
      const zones = draft.enabled ? parseZoneLines(draft.zones) : [];
      const result = await saveHomeVisitProviderSettings(user, { uid: provider.uid, enabled: draft.enabled, serviceTariffs, zones });
      setProviders((current) => current.map((item) => item.uid === provider.uid ? { ...item, enabled: result.enabled, serviceTariffs: result.serviceTariffs, zones: result.zones } : item));
      setNotice(`Paramètres enregistrés pour ${provider.name}.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Les paramètres n’ont pas pu être enregistrés.");
    } finally { setSavingUid(""); }
  }

  function update(uid: string, patch: Partial<Draft>) {
    setDrafts((current) => ({ ...current, [uid]: { ...current[uid], ...patch } }));
  }

  return <section className="admin-panel" aria-labelledby="admin-home-visit-providers-title">
      <div><p className="admin-kicker">Nexa - Care</p><h2 id="admin-home-visit-providers-title">Tarifs et zones des visites médicales</h2><p className="admin-copy">Le service devient réservable uniquement avec au moins un tarif par type de soin et des communes configurés. Les paramètres s’appliquent aux nouvelles réservations; les frais de transaction sont calculés séparément.</p></div>
    {error ? <p className="admin-error" role="alert">{error}</p> : null}
    {notice ? <p className="admin-copy" role="status">{notice}</p> : null}
    {loading ? <p className="admin-empty" role="status">Chargement des médecins vérifiés…</p> : providers.length ? <div className="admin-application-list">{providers.map((provider) => {
      const draft = drafts[provider.uid];
      if (!draft) return null;
      return <article className="admin-application" key={provider.uid}>
        <div className="admin-application-heading"><div><h3>{provider.name}</h3><p>{provider.specialty || "Médecin"} · UID : {provider.uid}</p><p>{provider.enabled ? "Visites à domicile publiées" : "Visites à domicile désactivées"}</p></div></div>
        <label className="admin-credential-check"><input checked={draft.enabled} onChange={(event) => update(provider.uid, { enabled: event.target.checked })} type="checkbox" />Activer les réservations de visites médicales à domicile</label>
        <fieldset><legend>Services et tarifs (HTG)</legend>{services.map(([id, label]) => <div className="admin-home-visit-service" key={id}><label className="admin-credential-check"><input checked={draft.serviceIds.includes(id)} onChange={(event) => update(provider.uid, { serviceIds: event.target.checked ? [...draft.serviceIds, id] : draft.serviceIds.filter((value) => value !== id) })} type="checkbox" />{label}</label>{draft.serviceIds.includes(id) ? <label>Tarif (HTG)<input max="10000000" min="1" step="1" type="number" value={draft.serviceTariffs[id] || ""} onChange={(event) => update(provider.uid, { serviceTariffs: { ...draft.serviceTariffs, [id]: event.target.value } })} /></label> : null}</div>)}</fieldset>
        <label>Zones desservies, une par ligne sous « Commune, Département »<textarea maxLength={2400} rows={4} value={draft.zones} onChange={(event) => update(provider.uid, { zones: event.target.value })} /></label>
        <p className="admin-copy">Les tarifs et commissions du professionnel restent des paramètres distincts. Aucun montant de rémunération n’est calculé ici.</p>
        <div className="admin-application-actions"><button className="admin-button" disabled={savingUid !== ""} onClick={() => void save(provider)} type="button">{savingUid === provider.uid ? "Enregistrement…" : "Enregistrer les paramètres"}</button></div>
      </article>;
    })}</div> : <p className="admin-empty">Aucun médecin vérifié n’est disponible pour cette configuration.</p>}
  </section>;
}
