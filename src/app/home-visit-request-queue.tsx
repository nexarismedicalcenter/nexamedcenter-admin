"use client";

import { useCallback, useEffect, useState } from "react";
import type { User } from "firebase/auth";
import { listHomeVisitRequests, updateHomeVisitRequestStatus, type AdminHomeVisitRequest } from "@/lib/nexa-api";

const statusLabels: Record<AdminHomeVisitRequest["status"], string> = {
  PENDING_REVIEW: "À examiner",
  CONTACTED: "Patient contacté",
  CONFIRMED: "Visite organisée",
  UNAVAILABLE: "Non disponible",
  UNKNOWN: "Statut inconnu",
};

function formatPreferredDate(value: string) {
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isNaN(date.getTime()) ? "Date souhaitée non valide" : new Intl.DateTimeFormat("fr-HT", {
    timeZone: "America/Port-au-Prince", dateStyle: "long",
  }).format(date);
}

export default function HomeVisitRequestQueue({ user }: { user: User }) {
  const [requests, setRequests] = useState<AdminHomeVisitRequest[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void listHomeVisitRequests(user).then((page) => {
      if (!active) return;
      setRequests(page.requests);
      setCursor(page.nextCursor);
    }).catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : "La file des visites à domicile ne peut pas être chargée.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [user]);

  const loadMore = useCallback(async () => {
    if (!cursor) return;
    setLoading(true); setError("");
    try {
      const page = await listHomeVisitRequests(user, cursor);
      setRequests((current) => [...current, ...page.requests]);
      setCursor(page.nextCursor);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "La file des visites à domicile ne peut pas être chargée.");
    } finally { setLoading(false); }
  }, [cursor, user]);

  async function setStatus(item: AdminHomeVisitRequest, status: "CONTACTED" | "CONFIRMED" | "UNAVAILABLE") {
    if (status === "CONFIRMED" && !window.confirm("Confirmez-vous que le patient a été joint et que la visite a été organisée avec lui ?")) return;
    if (status === "UNAVAILABLE" && !window.confirm("Confirmez-vous que NEXA ne peut pas organiser cette visite ?")) return;
    setUpdatingId(item.requestId); setError("");
    try {
      const result = await updateHomeVisitRequestStatus(user, { requestId: item.requestId, status });
      setRequests((current) => current.map((request) => request.requestId === item.requestId ? { ...request, status: result.status as AdminHomeVisitRequest["status"] } : request));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Le statut n’a pas pu être mis à jour.");
    } finally { setUpdatingId(""); }
  }

  return (
    <section className="admin-panel" aria-labelledby="admin-home-visit-title">
      <div><p className="admin-kicker">Nexa - Care · Historique</p><h2 id="admin-home-visit-title">Archives des anciennes demandes de visite</h2><p className="admin-copy">Ces demandes proviennent de l’ancien parcours avant la réservation directe d’un médecin, d’un créneau et le paiement. Les nouvelles visites sont gérées dans le parcours de réservation.</p></div>
      {error ? <p className="admin-error" role="alert">{error}</p> : null}
      {loading && requests.length === 0 ? <p className="admin-empty" role="status">Chargement des demandes…</p> : requests.length ? <div className="admin-application-list">{requests.map((item) => <article className="admin-application" key={item.requestId}>
        <div className="admin-application-heading"><div><h3>{item.patientName || "Patient NEXA"}</h3><p>{item.patientNumber || "Numéro patient non disponible"} · Demande du {item.createdAt ? new Intl.DateTimeFormat("fr-HT", { timeZone: "America/Port-au-Prince", dateStyle: "medium", timeStyle: "short" }).format(new Date(item.createdAt)) : "date non renseignée"}</p><p>Date souhaitée : {formatPreferredDate(item.preferredDate)}</p><p>Adresse : {[item.addressLine, item.commune, item.department].filter(Boolean).join(", ")}</p><p>Téléphone : <a href={`tel:${encodeURIComponent(item.contactPhone)}`}>{item.contactPhone || "Non renseigné"}</a></p></div><div className="admin-account-meta"><span>{statusLabels[item.status]}</span><small>Référence : {item.requestId}</small></div></div>
        <div className="admin-application-actions">
          {item.status === "PENDING_REVIEW" ? <button className="admin-button admin-button-light" disabled={Boolean(updatingId)} onClick={() => void setStatus(item, "CONTACTED")} type="button">{updatingId === item.requestId ? "Mise à jour…" : "Marquer comme contacté"}</button> : null}
          {item.status === "PENDING_REVIEW" || item.status === "CONTACTED" ? <><button className="admin-button" disabled={Boolean(updatingId)} onClick={() => void setStatus(item, "CONFIRMED")} type="button">{updatingId === item.requestId ? "Mise à jour…" : "Confirmer la visite organisée"}</button><button className="admin-button admin-button-danger" disabled={Boolean(updatingId)} onClick={() => void setStatus(item, "UNAVAILABLE")} type="button">NEXA indisponible</button></> : null}
        </div>
      </article>)}</div> : !loading ? <p className="admin-empty">Aucune demande de visite à domicile pour le moment.</p> : null}
      {cursor ? <button className="admin-button admin-button-light admin-account-more" disabled={loading} onClick={() => void loadMore()} type="button">{loading ? "Chargement…" : "Charger les demandes précédentes"}</button> : null}
    </section>
  );
}
