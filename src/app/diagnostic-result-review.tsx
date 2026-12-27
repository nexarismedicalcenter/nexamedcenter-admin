"use client";

import { useCallback, useEffect, useState } from "react";
import type { User } from "firebase/auth";
import {
  createDiagnosticResultIssue,
  listDiagnosticResultIssues,
  listDiagnosticResultsForReview,
  openDiagnosticResultFile,
  resolveDiagnosticResultIssue,
  reviewDiagnosticResult,
  transferDiagnosticResultToPatient,
  type DiagnosticResultIssue,
  type DiagnosticResultReview,
} from "@/lib/nexa-api";

const queues: { status: DiagnosticResultReview["status"]; title: string; empty: string }[] = [
  { status: "RESULT_PENDING_REVIEW", title: "Résultats à vérifier", empty: "Aucun résultat n’attend une revue." },
  { status: "VALIDATED", title: "Résultats validés à transmettre", empty: "Aucun résultat validé n’attend un transfert." },
  { status: "RESULT_AVAILABLE", title: "Résultats déjà transmis", empty: "Aucun résultat n’est actuellement visible au patient." },
];

type IssueFilter = DiagnosticResultIssue["status"] | "ALL";

function safeStorageUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === "storage.googleapis.com" ? url.toString() : "";
  } catch {
    return "";
  }
}

function formatDate(value: string | null) {
  return value ? new Intl.DateTimeFormat("fr-HT", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value)) : "Date non disponible";
}

export default function DiagnosticResultReview({ user }: { user: User }) {
  const [results, setResults] = useState<Record<DiagnosticResultReview["status"], DiagnosticResultReview[]>>({
    RESULT_PENDING_REVIEW: [], VALIDATED: [], RESULT_AVAILABLE: [],
  });
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState("");
  const [error, setError] = useState("");
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [issueReasons, setIssueReasons] = useState<Record<string, string>>({});
  const [fileUrls, setFileUrls] = useState<Record<string, string>>({});
  const [openedFileKeys, setOpenedFileKeys] = useState<string[]>([]);
  const [issues, setIssues] = useState<DiagnosticResultIssue[]>([]);
  const [issueStatus, setIssueStatus] = useState<IssueFilter>("OPEN");
  const [issueCursor, setIssueCursor] = useState<string | null>(null);
  const [issueLoading, setIssueLoading] = useState(true);
  const [issueError, setIssueError] = useState("");
  const [resolutionNotes, setResolutionNotes] = useState<Record<string, string>>({});

  const refresh = useCallback(async () => {
    const loaded = await Promise.all(queues.map(({ status }) => listDiagnosticResultsForReview(user, status)));
    setResults({ RESULT_PENDING_REVIEW: loaded[0], VALIDATED: loaded[1], RESULT_AVAILABLE: loaded[2] });
  }, [user]);

  const loadIssues = useCallback(async (cursor: string | null = null, append = false) => {
    setIssueLoading(true);
    setIssueError("");
    try {
      const page = await listDiagnosticResultIssues(user, { status: issueStatus, cursor });
      setIssues((current) => append ? [...current, ...page.issues] : page.issues);
      setIssueCursor(page.nextCursor);
    } catch (cause) {
      setIssueError(cause instanceof Error ? cause.message : "Les anomalies de résultats ne peuvent pas être chargées.");
    } finally {
      setIssueLoading(false);
    }
  }, [issueStatus, user]);

  useEffect(() => {
    let active = true;
    Promise.all(queues.map(({ status }) => listDiagnosticResultsForReview(user, status)))
      .then((loaded) => {
        if (active) {
          setResults({ RESULT_PENDING_REVIEW: loaded[0], VALIDATED: loaded[1], RESULT_AVAILABLE: loaded[2] });
          setError("");
        }
      })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : "Les résultats ne peuvent pas être chargés."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [user]);

  useEffect(() => {
    let active = true;
    listDiagnosticResultIssues(user, { status: issueStatus })
      .then((page) => { if (active) { setIssues(page.issues); setIssueCursor(page.nextCursor); } })
      .catch((cause: unknown) => { if (active) setIssueError(cause instanceof Error ? cause.message : "Les anomalies de résultats ne peuvent pas être chargées."); })
      .finally(() => { if (active) setIssueLoading(false); });
    return () => { active = false; };
  }, [issueStatus, user]);

  async function prepareFile(result: DiagnosticResultReview, file: DiagnosticResultReview["files"][number]) {
    const key = `${result.id}:${file.id}`;
    setBusyKey(key); setError("");
    try {
      const response = await openDiagnosticResultFile(user, result.id, file.id);
      const url = safeStorageUrl(response.url);
      if (!url) throw new Error("Le lien sécurisé du fichier n’est pas valide.");
      setFileUrls((current) => ({ ...current, [key]: url }));
      setOpenedFileKeys((current) => current.filter((entry) => entry !== key));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Le fichier n’a pas pu être préparé."); }
    finally { setBusyKey(""); }
  }

  function allFilesOpened(result: DiagnosticResultReview) {
    return result.files.length > 0 && result.files.every((file) => openedFileKeys.includes(`${result.id}:${file.id}`));
  }

  async function decide(result: DiagnosticResultReview, action: "VALIDATE" | "REQUEST_CORRECTION" | "NOT_PERFORMED") {
    const reason = reasons[result.id]?.trim() || "";
    if (action !== "VALIDATE" && reason.length < 5) { setError("Ajoutez un motif d’au moins cinq caractères pour cette décision."); return; }
    setBusyKey(result.id); setError("");
    try {
      await reviewDiagnosticResult(user, { resultId: result.id, action, ...(reason ? { reason } : {}) });
      await refresh();
      setReasons((current) => ({ ...current, [result.id]: "" }));
      setOpenedFileKeys((current) => current.filter((entry) => !entry.startsWith(`${result.id}:`)));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "La décision n’a pas été enregistrée."); }
    finally { setBusyKey(""); }
  }

  async function reportIssue(result: DiagnosticResultReview) {
    const reason = issueReasons[result.id]?.trim() || "";
    if (reason.length < 5) { setError("Ajoutez une note administrative d’au moins cinq caractères."); return; }
    setBusyKey(`${result.id}:issue`); setError("");
    try {
      await createDiagnosticResultIssue(user, { resultId: result.id, reason });
      setIssueReasons((current) => ({ ...current, [result.id]: "" }));
      await loadIssues();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "L’anomalie n’a pas pu être signalée."); }
    finally { setBusyKey(""); }
  }

  async function resolveIssue(issue: DiagnosticResultIssue) {
    const reason = resolutionNotes[issue.id]?.trim() || "";
    if (reason.length < 5) { setIssueError("Ajoutez une note de clôture d’au moins cinq caractères."); return; }
    setBusyKey(issue.id); setIssueError("");
    try {
      await resolveDiagnosticResultIssue(user, { issueId: issue.id, reason });
      setResolutionNotes((current) => ({ ...current, [issue.id]: "" }));
      await loadIssues();
    } catch (cause) { setIssueError(cause instanceof Error ? cause.message : "L’anomalie n’a pas pu être clôturée."); }
    finally { setBusyKey(""); }
  }

  async function transfer(result: DiagnosticResultReview) {
    setBusyKey(result.id); setError("");
    try {
      await transferDiagnosticResultToPatient(user, result.id);
      await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Le résultat n’a pas été transféré."); }
    finally { setBusyKey(""); }
  }

  return <>
    <section className="admin-panel admin-results-panel" aria-labelledby="diagnostic-results-heading">
      <div>
        <p className="admin-kicker">Dossier médical · accès contrôlé</p>
        <h2 id="diagnostic-results-heading">Résultats labo et imagerie</h2>
        <p>Ouvrez chaque fichier sous votre compte avant de décider. Le patient ne voit le résultat qu’après validation et transfert.</p>
        <button className="admin-button admin-button-light admin-results-refresh" disabled={loading || Boolean(busyKey)} onClick={() => {
          setLoading(true); setError("");
          void refresh().catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Actualisation impossible."))
            .finally(() => setLoading(false));
        }} type="button">{loading ? "Actualisation…" : "Actualiser les résultats"}</button>
      </div>
      <div className="admin-result-queues">
        {error ? <p className="admin-error admin-results-error" role="alert">{error}</p> : null}
        {queues.map(({ status, title, empty }) => <section className="admin-result-queue" key={status} aria-labelledby={`queue-${status}`}>
          <h3 id={`queue-${status}`}>{title} <span>{results[status].length}</span></h3>
          {loading ? <p className="admin-empty" role="status">Chargement des résultats…</p> : results[status].length ? <div className="admin-application-list">
            {results[status].map((result) => <article className="admin-application admin-result-card" key={result.id}>
              <div className="admin-application-heading"><div>
                <h4>{result.examName}</h4>
                <p>{result.providerType === "laboratory" ? "Laboratoire" : "Imagerie"} · {result.providerName}</p>
                <p>Patient {result.patientNumber || "—"} · Commande {result.orderNumber || "—"} · Version {result.version}</p>
                <p>Réalisé le {result.performedAt || "date non fournie"}{result.createdAt ? ` · Déposé le ${formatDate(result.createdAt)}` : ""}</p>
                {result.comment ? <p>Note du centre : {result.comment}</p> : null}
              </div></div>
              <label className="admin-alert-label">Note d’anomalie interne<textarea maxLength={1000} rows={2} value={issueReasons[result.id] || ""} onChange={(event) => setIssueReasons((current) => ({ ...current, [result.id]: event.target.value }))} /></label>
              <small>Note administrative visible aux administrateurs. N’inscrivez ni nom, ni NMC, ni détail clinique.</small>
              <button className="admin-button admin-button-light" disabled={Boolean(busyKey) || (issueReasons[result.id] || "").trim().length < 5} onClick={() => void reportIssue(result)} type="button">Signaler une anomalie interne</button>
              {!result.filesClean ? <p className="admin-error">Un fichier n’a pas le statut antivirus requis. Aucune décision n’est possible.</p> : null}
              <div className="admin-result-files" aria-label="Fichiers médicaux privés">
                {result.files.map((file) => {
                  const key = `${result.id}:${file.id}`;
                  return <div className="admin-result-file" key={file.id}>
                    <div><strong>{file.category}</strong><span>{file.fileName} · {Math.ceil(file.size / 1024)} Ko</span></div>
                    <button className="admin-button admin-button-light" disabled={!result.filesClean || busyKey === key} onClick={() => void prepareFile(result, file)} type="button">{busyKey === key ? "Préparation…" : fileUrls[key] ? "Renouveler le lien" : "Préparer le fichier"}</button>
                    {fileUrls[key] ? <a className="admin-result-open" href={fileUrls[key]} rel="noreferrer" target="_blank" onClick={() => setOpenedFileKeys((current) => current.includes(key) ? current : [...current, key])}>Ouvrir le fichier (5 minutes)</a> : null}
                  </div>;
                })}
              </div>
              {status === "RESULT_PENDING_REVIEW" || status === "RESULT_AVAILABLE" ? <>
                <label className="admin-alert-label">Motif de correction{status === "RESULT_PENDING_REVIEW" ? " ou de non-réalisation" : ""}<input maxLength={1000} value={reasons[result.id] || ""} onChange={(event) => setReasons((current) => ({ ...current, [result.id]: event.target.value }))} /></label>
                <div className="admin-application-actions">
                  {status === "RESULT_PENDING_REVIEW" ? <button className="admin-button" disabled={Boolean(busyKey) || !result.filesClean || !allFilesOpened(result)} onClick={() => void decide(result, "VALIDATE")} type="button">Valider le résultat</button> : null}
                  <button className="admin-button admin-button-light" disabled={Boolean(busyKey) || !result.filesClean || !allFilesOpened(result) || (reasons[result.id] || "").trim().length < 5} onClick={() => void decide(result, "REQUEST_CORRECTION")} type="button">{status === "RESULT_AVAILABLE" ? "Suspendre et demander une correction" : "Demander une correction"}</button>
                  {status === "RESULT_PENDING_REVIEW" ? <button className="admin-button admin-button-danger" disabled={Boolean(busyKey) || !result.filesClean || !allFilesOpened(result) || (reasons[result.id] || "").trim().length < 5} onClick={() => void decide(result, "NOT_PERFORMED")} type="button">Marquer comme non réalisé</button> : null}
                </div>
                {!allFilesOpened(result) ? <small className="admin-result-hint">Ouvrez chaque fichier avant de choisir une décision.</small> : null}
              </> : null}
              {status === "VALIDATED" ? <div className="admin-application-actions"><button className="admin-button" disabled={Boolean(busyKey)} onClick={() => void transfer(result)} type="button">{busyKey === result.id ? "Transfert…" : "Transférer au patient"}</button></div> : null}
            </article>)}
          </div> : <p className="admin-empty">{empty}</p>}
        </section>)}
      </div>
    </section>

    <section className="admin-panel" aria-labelledby="diagnostic-result-issues-heading">
      <div>
        <p className="admin-kicker">Suivi administratif · résultats</p>
        <h2 id="diagnostic-result-issues-heading">Anomalies signalées</h2>
        <p>Ce suivi est séparé des décisions de revue clinique et ne modifie jamais le résultat transmis au patient.</p>
        <label className="admin-alert-label">Afficher les anomalies
          <select value={issueStatus} disabled={issueLoading || Boolean(busyKey)} onChange={(event) => { setIssueLoading(true); setIssueError(""); setIssueStatus(event.target.value as IssueFilter); }}>
            <option value="OPEN">À traiter</option><option value="RESOLVED">Clôturées</option><option value="ALL">Toutes</option>
          </select>
        </label>
        <button className="admin-button admin-button-light" disabled={issueLoading || Boolean(busyKey)} onClick={() => void loadIssues()} type="button">{issueLoading ? "Actualisation…" : "Actualiser les anomalies"}</button>
      </div>
      {issueError ? <p className="admin-error admin-results-error" role="alert">{issueError}</p> : null}
      {issueLoading ? <p className="admin-empty" role="status">Chargement des anomalies…</p> : issues.length ? <div className="admin-application-list">
        {issues.map((issue) => <article className="admin-application" key={issue.id}>
          <div className="admin-application-heading"><div>
            <h3>{issue.providerType === "laboratory" ? "Laboratoire" : "Imagerie"} · {issue.status === "OPEN" ? "À traiter" : "Clôturée"}</h3>
            <p>Résultat {issue.resultId} · Commande {issue.orderId} · Examen {issue.examLineId}</p>
            <p>Centre UID : {issue.partnerUid} · Signalée par : {issue.actorUid} · {formatDate(issue.createdAt)}</p>
            <p><strong>Motif administratif :</strong> {issue.issueReason}</p>
            {issue.status === "RESOLVED" ? <p><strong>Note de clôture :</strong> {issue.resolutionReason} · {formatDate(issue.resolvedAt)} · UID admin : {issue.resolvedByUid}</p> : null}
          </div></div>
          {issue.status === "OPEN" ? <>
            <label className="admin-alert-label">Note de clôture<textarea maxLength={1000} rows={2} value={resolutionNotes[issue.id] || ""} onChange={(event) => setResolutionNotes((current) => ({ ...current, [issue.id]: event.target.value }))} /></label>
            <div className="admin-application-actions"><button className="admin-button admin-button-light" disabled={Boolean(busyKey) || (resolutionNotes[issue.id] || "").trim().length < 5} onClick={() => void resolveIssue(issue)} type="button">{busyKey === issue.id ? "Clôture…" : "Clôturer avec cette note"}</button></div>
          </> : null}
        </article>)}
      </div> : <p className="admin-empty">Aucune anomalie pour ce filtre.</p>}
      {issueCursor && !issueLoading ? <button className="admin-button admin-button-light admin-account-more" disabled={Boolean(busyKey)} onClick={() => void loadIssues(issueCursor, true)} type="button">Charger les anomalies suivantes</button> : null}
    </section>
  </>;
}
