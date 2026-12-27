"use client";

import { useEffect, useState } from "react";
import type { User } from "firebase/auth";
import { listHomeVisitMissionReviews, type AdminHomeVisitMissionReview } from "@/lib/nexa-api";

const ratingLabels: Record<string, string> = { punctuality: "Ponctualité", professionalism: "Professionnalisme", listening: "Écoute", explanations: "Explications", satisfaction: "Satisfaction" };
const completionLabels: Record<string, string> = { COMPLETED: "Complet", PARTIAL: "Partiel", NOT_COMPLETED: "Non réalisé" };

export default function HomeVisitMissionReview({ user }: { user: User }) {
  const [missions, setMissions] = useState<AdminHomeVisitMissionReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void listHomeVisitMissionReviews(user).then((items) => {
      if (active) { setMissions(items); setError(""); }
    }).catch((cause) => {
      if (active) setError(cause instanceof Error ? cause.message : "La liste de vérification n’est pas disponible.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [user]);

  return <section className="admin-panel" aria-labelledby="home-visit-mission-review-title">
    <div><p className="admin-kicker">Nexa - Care · Accès restreint</p><h2 id="home-visit-mission-review-title">Visites à vérifier</h2><p className="admin-copy">Les rapports affichent uniquement les éléments nécessaires à la vérification. Les décisions de remboursement ou de rémunération restent suspendues jusqu’à la validation des règles NEXA.</p></div>
    <div className="admin-home-visit-reviews">
      {error ? <p className="admin-error" role="alert">{error}</p> : null}
      {loading ? <p className="admin-empty" role="status">Chargement des visites à vérifier…</p> : missions.length ? missions.map((mission) => <article className="admin-home-visit-review" key={mission.appointmentId}>
        <div><h3>{mission.patientName} · {mission.providerName}</h3><p>{mission.serviceId} · {mission.startsAt ? new Intl.DateTimeFormat("fr-HT", { timeZone: "America/Port-au-Prince", dateStyle: "medium", timeStyle: "short" }).format(new Date(mission.startsAt)) : "Date à confirmer"}</p><p>Présence : {mission.providerPresent ? "oui" : "non"} · identité : {mission.identityMatched ? "correspondante" : "à vérifier"} · soin : {completionLabels[mission.serviceCompletion] || mission.serviceCompletion}</p>{mission.visitStartedAt && mission.visitEndedAt ? <p>Visite : {new Intl.DateTimeFormat("fr-HT", { timeZone: "America/Port-au-Prince", timeStyle: "short" }).format(new Date(mission.visitStartedAt))}–{new Intl.DateTimeFormat("fr-HT", { timeZone: "America/Port-au-Prince", timeStyle: "short" }).format(new Date(mission.visitEndedAt))}</p> : null}<p>{Object.entries(mission.ratings).filter(([, value]) => value !== null).map(([key, value]) => `${ratingLabels[key] || key} ${value}/5`).join(" · ") || "Aucune évaluation"}</p></div>
        <div className="admin-account-meta"><span>À examiner</span><small>Patient UID : {mission.patientUid}</small><small>Médecin UID : {mission.providerUid}</small><small>Soumis : {mission.submittedAt ? new Date(mission.submittedAt).toLocaleString("fr-HT") : "Date inconnue"}</small><small>Paiement : {mission.paymentStatus}</small></div>
      </article>) : <p className="admin-empty">Aucune visite ne nécessite une vérification.</p>}
    </div>
  </section>;
}
