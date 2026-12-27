"use client";

import { useCallback, useEffect, useState } from "react";
import type { ChangeEvent } from "react";
import type { User } from "firebase/auth";
import {
  completeDiagnosticPartnerContractUpload,
  getDiagnosticPartnerContractDownloadUrl,
  listDiagnosticPartnerContractDocuments,
  startDiagnosticPartnerContractUpload,
  type DiagnosticPartnerContractDocument,
} from "@/lib/nexa-api";

const allowedTypes = new Set(["application/pdf", "image/jpeg", "image/png"]);
const maxFileBytes = 10 * 1024 * 1024;
const maxDocuments = 20;

function safeUploadUrl(value: string) {
  try {
    const url = new URL(value);
    const local = process.env.NODE_ENV !== "production" && url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    return local || (url.protocol === "https:" && (url.hostname === "storage.googleapis.com" || url.hostname.endsWith(".storage.googleapis.com"))) ? url : null;
  } catch { return null; }
}

function safeDownloadUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && (url.hostname === "storage.googleapis.com" || url.hostname.endsWith(".storage.googleapis.com")) ? url.toString() : "";
  } catch { return ""; }
}

function fileSize(value: number) {
  return value < 1024 * 1024 ? `${Math.ceil(value / 1024)} Ko` : `${(value / (1024 * 1024)).toFixed(1)} Mio`;
}

export default function DiagnosticPartnerContracts({ user, providerUid, providerName, onClose }: {
  user: User;
  providerUid: string;
  providerName: string;
  onClose: () => void;
}) {
  const [documents, setDocuments] = useState<DiagnosticPartnerContractDocument[]>([]);
  const [remainingSlots, setRemainingSlots] = useState(0);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState("");
  const [downloadBusyId, setDownloadBusyId] = useState("");
  const [downloadLinks, setDownloadLinks] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const refresh = useCallback(async () => {
    const result = await listDiagnosticPartnerContractDocuments(user, providerUid);
    setDocuments(result.documents);
    setRemainingSlots(result.remainingSlots);
  }, [providerUid, user]);

  useEffect(() => {
    let active = true;
    listDiagnosticPartnerContractDocuments(user, providerUid)
      .then((result) => { if (active) { setDocuments(result.documents); setRemainingSlots(result.remainingSlots); setError(""); } })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : "Les documents ne peuvent pas être chargés."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [providerUid, user]);

  async function upload(files: File[]) {
    if (!files.length) return;
    if (files.length > remainingSlots) { setError(`Il reste ${remainingSlots} emplacement(s) pour ce partenaire.`); return; }
    const invalid = files.find((file) => !allowedTypes.has(file.type) || file.size < 1 || file.size > maxFileBytes);
    if (invalid) { setError("Choisissez uniquement des PDF, JPG ou PNG de 10 Mio maximum chacun."); return; }
    setError(""); setNotice(""); setUploading(`Préparation de ${files.length} document(s)…`);
    try {
      for (let index = 0; index < files.length; index += 1) {
        const file = files[index];
        setUploading(`Téléversement ${index + 1}/${files.length} · ${file.name}`);
        const policy = await startDiagnosticPartnerContractUpload(user, { providerUid, fileName: file.name, contentType: file.type, size: file.size });
        const target = safeUploadUrl(policy.uploadUrl);
        if (!target) throw new Error("Le lien de téléversement sécurisé n’est pas valide.");
        const form = new FormData();
        Object.entries(policy.fields).forEach(([name, value]) => form.append(name, value));
        form.append("file", file, file.name);
        const response = await fetch(target, { method: "POST", body: form, cache: "no-store" });
        if (!response.ok) throw new Error(`Le document « ${file.name} » n’a pas été téléversé.`);
        setUploading(`Analyse antivirus ${index + 1}/${files.length} · ${file.name}`);
        await completeDiagnosticPartnerContractUpload(user, policy.uploadId);
      }
      await refresh();
      setNotice(`${files.length} document(s) privé(s) ajouté(s) après analyse antivirus.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Le téléversement n’a pas abouti.");
      await refresh().catch(() => undefined);
    }
    finally { setUploading(""); }
  }

  function onFilesSelected(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    void upload(files);
  }

  async function prepareDownload(document: DiagnosticPartnerContractDocument) {
    setDownloadBusyId(document.id); setError("");
    try {
      const result = await getDiagnosticPartnerContractDownloadUrl(user, providerUid, document.id);
      const downloadUrl = safeDownloadUrl(result.downloadUrl);
      if (!downloadUrl) throw new Error("Le lien de téléchargement privé n’est pas valide.");
      setDownloadLinks((current) => ({ ...current, [document.id]: downloadUrl }));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Le document ne peut pas être ouvert."); }
    finally { setDownloadBusyId(""); }
  }

  return <section className="admin-panel admin-contract-panel" aria-labelledby="partner-contract-heading">
    <div>
      <p className="admin-kicker">Documents privés · admin uniquement</p>
      <h3 id="partner-contract-heading">Documents de {providerName}</h3>
      <p className="admin-copy">Les fichiers sont analysés avant d’être conservés en stockage privé. Ils ne sont pas accessibles au partenaire ni au public.</p>
      <p className="admin-copy">PDF, JPG ou PNG · 10 Mio maximum par fichier · jusqu’à {maxDocuments} documents.</p>
      <button className="admin-button admin-button-light" onClick={onClose} type="button">Fermer</button>
    </div>
    <div>
      {error ? <p className="admin-error admin-results-error" role="alert">{error}</p> : null}
      {notice ? <p className="admin-success" role="status">{notice}</p> : null}
      <label className="admin-alert-label">Ajouter des documents contractuels ou justificatifs
        <input accept="application/pdf,image/jpeg,image/png" disabled={Boolean(uploading) || loading || remainingSlots === 0} multiple onChange={onFilesSelected} type="file" />
      </label>
      {uploading ? <p className="admin-empty" role="status">{uploading}</p> : null}
      {loading ? <p className="admin-empty" role="status">Chargement des documents…</p> : <p className="admin-copy">{documents.length} document(s) · {remainingSlots} emplacement(s) disponible(s)</p>}
      {documents.length ? <div className="admin-application-list">{documents.map((document) => <article className="admin-application" key={document.id}>
        <div><h4>{document.name}</h4><p>{document.contentType} · {fileSize(document.size)} · {document.uploadedAt ? new Intl.DateTimeFormat("fr-HT", { dateStyle: "medium", timeStyle: "short" }).format(new Date(document.uploadedAt)) : "Date indisponible"}</p><p>Antivirus : {document.antivirusStatus === "CLEAN" ? "propre" : "à vérifier"} · UID admin : {document.uploadedByUid || "—"}</p></div>
        {downloadLinks[document.id] ? <a className="admin-button admin-button-light" href={downloadLinks[document.id]} rel="noreferrer" target="_blank">Télécharger · lien 5 minutes</a> : <button className="admin-button admin-button-light" disabled={Boolean(downloadBusyId) || document.antivirusStatus !== "CLEAN"} onClick={() => void prepareDownload(document)} type="button">{downloadBusyId === document.id ? "Préparation…" : "Préparer le téléchargement"}</button>}
      </article>)}</div> : !loading ? <p className="admin-empty">Aucun document contractuel enregistré.</p> : null}
    </div>
  </section>;
}
