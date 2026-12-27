"use client";

import { useCallback, useEffect, useState } from "react";
import type { User } from "firebase/auth";
import { getLabSupportTicket, listLabSupportTickets, replyToLabSupportTicket, setLabSupportTicketStatus, type LabSupportStatus, type LabSupportTicket } from "@/lib/nexa-api";

const statusLabels: Record<LabSupportStatus, string> = {
  OPEN: "Ouvert",
  IN_PROGRESS: "En cours",
  RESOLVED: "Résolu",
  CLOSED: "Fermé",
};

const categoryLabels: Record<LabSupportTicket["category"], string> = {
  commande: "Commande",
  examen: "Examen",
  resultat: "Résultat",
  paiement: "Paiement",
  remboursement: "Remboursement",
  decaissement: "Décaissement",
  compte: "Compte",
  technique: "Technique",
};

export default function LabSupportQueue({ user }: { user: User }) {
  const [tickets, setTickets] = useState<LabSupportTicket[]>([]);
  const [selected, setSelected] = useState<LabSupportTicket | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [statusDrafts, setStatusDrafts] = useState<Record<string, LabSupportStatus>>({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    try {
      setTickets(await listLabSupportTickets(user));
      setError("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Les tickets support ne peuvent pas être chargés."); }
    finally { setLoading(false); }
  }, [user]);

  useEffect(() => { const timer = window.setTimeout(() => { void load(); }, 0); return () => window.clearTimeout(timer); }, [load]);

  async function openTicket(ticketId: string) {
    setBusyId(ticketId); setError(""); setNotice("");
    try { setSelected(await getLabSupportTicket(user, ticketId)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Le fil du ticket n’est pas accessible."); }
    finally { setBusyId(""); }
  }

  async function reply(ticket: LabSupportTicket) {
    const message = (drafts[ticket.id] || "").trim();
    if (message.length < 2) { setError("La réponse doit contenir au moins deux caractères."); return; }
    setBusyId(ticket.id); setError(""); setNotice("");
    try {
      await replyToLabSupportTicket(user, ticket.id, message);
      setDrafts((current) => ({ ...current, [ticket.id]: "" }));
      setSelected(await getLabSupportTicket(user, ticket.id));
      setNotice("La réponse a été envoyée au partenaire.");
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "La réponse n’a pas été enregistrée."); }
    finally { setBusyId(""); }
  }

  async function saveStatus(ticket: LabSupportTicket) {
    const status = statusDrafts[ticket.id] || ticket.status;
    setBusyId(ticket.id); setError(""); setNotice("");
    try {
      await setLabSupportTicketStatus(user, ticket.id, status);
      setSelected(await getLabSupportTicket(user, ticket.id));
      setNotice("Le statut du ticket a été mis à jour.");
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Le statut n’a pas été enregistré."); }
    finally { setBusyId(""); }
  }

  return <section className="admin-panel" aria-labelledby="lab-support-queue-title">
    <div><p className="admin-kicker">Partenaires laboratoire</p><h2 id="lab-support-queue-title">Support NEXA</h2><p>{tickets.filter((ticket) => ticket.status === "OPEN" || ticket.status === "IN_PROGRESS").length} ticket(s) ouvert(s) ou en cours.</p><p className="admin-copy">Les réponses et changements de statut sont journalisés. N’inscrivez aucun renseignement médical dans les messages de support.</p><button className="admin-button admin-button-light" disabled={loading || Boolean(busyId)} onClick={() => void load()} type="button">Actualiser la file</button></div>
    <div className="admin-application-list">
      {error ? <p role="alert" className="admin-results-error">{error}</p> : null}{notice ? <p role="status">{notice}</p> : null}
      {loading ? <p role="status">Chargement des tickets…</p> : tickets.length ? tickets.map((ticket) => <article className="admin-application" key={ticket.id}>
        <div className="admin-application-heading"><div><h3>{ticket.subject}</h3><p>{categoryLabels[ticket.category]} · {statusLabels[ticket.status]} · UID partenaire {ticket.requesterUid}</p><p>{ticket.description}</p><p>{ticket.messageCount} réponse(s) · {ticket.updatedAt ? new Intl.DateTimeFormat("fr-HT", { dateStyle: "medium", timeStyle: "short" }).format(new Date(ticket.updatedAt)) : "Date indisponible"}</p></div></div>
        <div className="admin-application-actions"><button className="admin-button admin-button-light" disabled={Boolean(busyId)} onClick={() => void openTicket(ticket.id)} type="button">{selected?.id === ticket.id ? "Actualiser l’échange" : "Ouvrir l’échange"}</button></div>
        {selected?.id === ticket.id ? <div className="admin-support-thread">
          {selected.messages?.length ? <ol>{selected.messages.map((message) => <li key={message.id}><strong>Support NEXA</strong><p>{message.message}</p><small>{message.createdAt ? new Intl.DateTimeFormat("fr-HT", { dateStyle: "medium", timeStyle: "short" }).format(new Date(message.createdAt)) : "Date indisponible"}</small></li>)}</ol> : <p>Aucune réponse envoyée.</p>}
          <label className="admin-alert-label">Réponse<textarea maxLength={3000} rows={4} value={drafts[ticket.id] || ""} disabled={Boolean(busyId)} onChange={(event) => setDrafts((current) => ({ ...current, [ticket.id]: event.target.value }))} /></label>
          <div className="admin-application-actions"><button className="admin-button" disabled={Boolean(busyId) || !(drafts[ticket.id] || "").trim()} onClick={() => void reply(ticket)} type="button">{busyId === ticket.id ? "Enregistrement…" : "Envoyer la réponse"}</button><select aria-label="Statut du ticket" value={statusDrafts[ticket.id] || ticket.status} disabled={Boolean(busyId)} onChange={(event) => setStatusDrafts((current) => ({ ...current, [ticket.id]: event.target.value as LabSupportStatus }))}>{Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select><button className="admin-button admin-button-light" disabled={Boolean(busyId) || (statusDrafts[ticket.id] || ticket.status) === ticket.status} onClick={() => void saveStatus(ticket)} type="button">Enregistrer le statut</button></div>
        </div> : null}
      </article>) : <p className="admin-empty">Aucun ticket de laboratoire.</p>}
    </div>
  </section>;
}
