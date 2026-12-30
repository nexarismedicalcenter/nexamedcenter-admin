import { auth, requestNexaAdminFunction, NexaAdminError } from "./firebase-client.js";

const list = document.querySelector("#doctor-application-list");
const count = document.querySelector("#doctor-application-count");
const loading = document.querySelector("#doctor-application-loading");
const empty = document.querySelector("#doctor-application-empty");
const messageBox = document.querySelector("#doctor-application-message");
const photoList = document.querySelector("#doctor-photo-list");
const photoCount = document.querySelector("#doctor-photo-count");
const photoLoading = document.querySelector("#doctor-photo-loading");
const photoEmpty = document.querySelector("#doctor-photo-empty");
const photoMessageBox = document.querySelector("#doctor-photo-message");
const moreApplicationsButton = document.querySelector("#doctor-application-more");
const morePhotosButton = document.querySelector("#doctor-photo-more");
const doctorPricingList = document.querySelector("#doctor-pricing-list");
const doctorPricingCount = document.querySelector("#doctor-pricing-count");
const doctorPricingLoading = document.querySelector("#doctor-pricing-loading");
const doctorPricingEmpty = document.querySelector("#doctor-pricing-empty");
const doctorPricingMessage = document.querySelector("#doctor-pricing-message");
const doctorPricingReloadButton = document.querySelector("#doctor-pricing-reload");
const doctorPricingMoreButton = document.querySelector("#doctor-pricing-more");
let pendingApplications = [];
let pendingPhotos = [];
let verifiedDoctors = [];
let applicationsNextCursor = null;
let photosNextCursor = null;
let doctorPricingNextCursor = null;
let requestSequence = 0;
let doctorPricingSequence = 0;
let requestBusy = false;
let doctorPricingBusy = false;

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function showMessage(message, isError = false) {
  messageBox.textContent = message || "";
  messageBox.hidden = !message;
  messageBox.classList.toggle("message--error", isError);
}

function showPhotoMessage(message, isError = false) {
  photoMessageBox.textContent = message || "";
  photoMessageBox.hidden = !message;
  photoMessageBox.classList.toggle("message--error", isError);
}

function showDoctorPricingMessage(message, isError = false) {
  doctorPricingMessage.textContent = message || "";
  doctorPricingMessage.hidden = !message;
  doctorPricingMessage.classList.toggle("message--error", isError);
}

function safePhotoUrl(value) {
  if (typeof value !== "string") return "";
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === "storage.googleapis.com" ? url.href : "";
  } catch {
    return "";
  }
}

function formatDate(value) {
  if (!value) return "Date de dépôt indisponible";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Date de dépôt indisponible" : new Intl.DateTimeFormat("fr-HT", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function formatMoney(value) {
  return Number.isSafeInteger(value) ? `${new Intl.NumberFormat("fr-HT").format(value)} HTG` : "Tarif non précisé";
}

function renderDoctorPricingCard(doctor) {
  const card = element("article", "record-card nursing-review-card");
  const heading = element("div", "record-card__head");
  const identity = element("div");
  identity.append(
    element("h3", "", doctor.name || "Médecin vérifié"),
    element("p", "record-card__meta", doctor.specialty || "Spécialité non précisée"),
    element("p", "record-card__meta", `Tarif actuel : ${formatMoney(doctor.indicativeFee)}`),
    element("p", "record-card__meta", doctor.publiclyListed === true ? "Profil visible dans le répertoire public." : "Profil non publié dans le répertoire public."),
  );
  heading.append(identity);
  card.append(heading);

  const feeLabel = element("label", "", "Nouveau tarif pour les rendez-vous (HTG)");
  const fee = document.createElement("input");
  fee.type = "number";
  fee.min = "1";
  fee.max = "10000000";
  fee.step = "1";
  fee.inputMode = "numeric";
  fee.value = Number.isSafeInteger(doctor.indicativeFee) ? String(doctor.indicativeFee) : "";
  fee.setAttribute("aria-label", `Nouveau tarif de consultation pour ${doctor.name || "le médecin"}, en HTG`);
  feeLabel.append(fee);

  const confirmLabel = element("label", "confirm-row", "Je confirme ce tarif pour les nouveaux rendez-vous.");
  const confirm = document.createElement("input");
  confirm.type = "checkbox";
  confirmLabel.prepend(confirm);

  const actions = element("div", "form-actions");
  const save = document.createElement("button");
  save.type = "button";
  save.className = "button button--primary";
  save.textContent = "Enregistrer le tarif";
  save.addEventListener("click", () => { void saveDoctorPricing(doctor, fee, confirm, save); });
  actions.append(save);
  card.append(feeLabel, confirmLabel, actions);
  return card;
}

function renderDoctorPricing() {
  doctorPricingCount.textContent = String(verifiedDoctors.length);
  doctorPricingList.replaceChildren(...verifiedDoctors.map(renderDoctorPricingCard));
  doctorPricingEmpty.hidden = verifiedDoctors.length > 0 || Boolean(doctorPricingNextCursor);
  doctorPricingEmpty.textContent = doctorPricingNextCursor
    ? "Aucun médecin vérifié sur cette page; chargez la suite."
    : "Aucun médecin vérifié à afficher.";
  doctorPricingMoreButton.hidden = !doctorPricingNextCursor;
}

async function loadDoctorPricing(user, { append = false } = {}) {
  if (doctorPricingBusy) return;
  doctorPricingBusy = true;
  const sequence = ++doctorPricingSequence;
  doctorPricingLoading.hidden = false;
  doctorPricingEmpty.hidden = true;
  doctorPricingReloadButton.disabled = true;
  doctorPricingMoreButton.disabled = true;
  try {
    const result = await requestNexaAdminFunction(user, "nexaAdminDoctorPricing", "GET", undefined,
      append && doctorPricingNextCursor ? { cursor: doctorPricingNextCursor } : undefined);
    if (sequence !== doctorPricingSequence || auth.currentUser?.uid !== user.uid) return;
    const page = Array.isArray(result.doctors) ? result.doctors : [];
    verifiedDoctors = append ? [...verifiedDoctors, ...page] : page;
    doctorPricingNextCursor = result.hasMore === true && typeof result.nextCursor === "string" && result.nextCursor
      ? result.nextCursor
      : null;
    renderDoctorPricing();
  } catch (error) {
    if (sequence !== doctorPricingSequence) return;
    if (!append) {
      verifiedDoctors = [];
      doctorPricingNextCursor = null;
      renderDoctorPricing();
    }
    showDoctorPricingMessage(error instanceof NexaAdminError ? error.message : "Les tarifs médecins ne sont pas accessibles.", true);
  } finally {
    if (sequence === doctorPricingSequence) {
      doctorPricingBusy = false;
      doctorPricingLoading.hidden = true;
      doctorPricingReloadButton.disabled = false;
      doctorPricingMoreButton.disabled = false;
    }
  }
}

async function saveDoctorPricing(doctor, fee, confirm, button) {
  showDoctorPricingMessage("");
  const nextFee = Number(fee.value);
  if (!confirm.checked) {
    showDoctorPricingMessage("Confirmez le tarif avant de l’enregistrer.", true);
    confirm.focus();
    return;
  }
  if (!Number.isSafeInteger(nextFee) || nextFee < 1 || nextFee > 10_000_000) {
    showDoctorPricingMessage("Saisissez un tarif entier entre 1 et 10 000 000 HTG.", true);
    fee.focus();
    return;
  }
  const user = auth.currentUser;
  if (!user) return;
  button.disabled = true;
  try {
    const result = await requestNexaAdminFunction(user, "nexaAdminDoctorPricing", "POST", {
      uid: doctor.uid,
      expectedIndicativeFee: Number.isSafeInteger(doctor.indicativeFee) ? doctor.indicativeFee : null,
      indicativeFee: nextFee,
      confirmed: true,
    });
    await loadDoctorPricing(user);
    showDoctorPricingMessage(result.changed === false
      ? "Ce tarif est déjà enregistré."
      : "Tarif mis à jour. Le médecin a été informé; les nouveaux rendez-vous utiliseront ce montant.");
  } catch (error) {
    showDoctorPricingMessage(error instanceof NexaAdminError ? error.message : "La mise à jour du tarif n’a pas abouti.", true);
    if (error instanceof NexaAdminError && error.status === 409) await loadDoctorPricing(user);
  } finally {
    button.disabled = false;
  }
}

function renderApplication(application) {
  const card = element("article", "record-card nursing-review-card");
  const heading = element("div", "record-card__head");
  const identity = element("div");
  identity.append(
    element("h3", "", application.name || "Candidature médecin"),
    element("p", "record-card__meta", `${application.specialty || "Spécialité non précisée"} · soumise le ${formatDate(application.submittedAt)}`),
    element("p", "record-card__meta", `${application.email || "E-mail indisponible"} · ${application.phone || "Téléphone indisponible"}`),
    element("p", "record-card__meta", `${application.commune || "Commune inconnue"}, ${application.department || "Département inconnu"}`),
    element("p", "record-card__meta", `Tarif proposé : ${formatMoney(application.indicativeFee)}`),
  );
  if (application.publicBio) identity.append(element("p", "record-card__meta", `Présentation : ${application.publicBio}`));
  identity.append(element("small", "record-card__meta", `UID du compte : ${application.uid}`));
  heading.append(identity);
  card.append(heading);

  const feeLabel = element("label", "", "Tarif approuvé pour une consultation (HTG)");
  const fee = document.createElement("input");
  fee.type = "number";
  fee.min = "1";
  fee.max = "10000000";
  fee.step = "1";
  fee.inputMode = "numeric";
  fee.value = Number.isSafeInteger(application.indicativeFee) ? String(application.indicativeFee) : "";
  fee.setAttribute("aria-label", `Tarif approuvé pour ${application.name || "le médecin"}, en HTG`);
  feeLabel.append(fee);

  const confirmLabel = element("label", "confirm-row", "Je confirme avoir vérifié l’identité et les qualifications médicales auprès des sources requises.");
  const confirm = document.createElement("input");
  confirm.type = "checkbox";
  confirmLabel.prepend(confirm);

  const noteLabel = element("label", "", "Note de revue (obligatoire pour un refus)");
  const note = document.createElement("textarea");
  note.maxLength = 500;
  note.rows = 2;
  noteLabel.append(note);

  const actions = element("div", "form-actions");
  const approve = document.createElement("button");
  approve.type = "button";
  approve.className = "button button--primary";
  approve.textContent = "Approuver l’affiliation";
  approve.addEventListener("click", () => { void reviewApplication(application, "approved", fee, confirm, note, approve, reject); });
  const reject = document.createElement("button");
  reject.type = "button";
  reject.className = "button button--danger";
  reject.textContent = "Refuser avec motif";
  reject.addEventListener("click", () => { void reviewApplication(application, "rejected", fee, confirm, note, approve, reject); });
  actions.append(approve, reject);
  card.append(feeLabel, confirmLabel, noteLabel, actions);
  return card;
}

function renderApplications() {
  count.textContent = String(pendingApplications.length);
  list.replaceChildren(...pendingApplications.map(renderApplication));
  empty.hidden = pendingApplications.length > 0;
  moreApplicationsButton.hidden = !applicationsNextCursor;
}

function renderPhotos() {
  photoCount.textContent = String(pendingPhotos.length);
  photoEmpty.textContent = pendingPhotos.length ? "" : photosNextCursor ? "Aucune photo conforme sur cette page; chargez la suite." : "Aucune photo de profil médecin à examiner.";
  photoEmpty.hidden = pendingPhotos.length > 0 || Boolean(photosNextCursor);
  morePhotosButton.hidden = !photosNextCursor;
  photoList.replaceChildren(...pendingPhotos.map((photo) => {
    const card = element("article", "record-card nursing-review-card");
    const heading = element("div", "record-card__head");
    const identity = element("div");
    const photoUrl = safePhotoUrl(photo.photoUrl);
    if (photoUrl) {
      const image = document.createElement("img");
      image.className = "nursing-profile-photo";
      image.src = photoUrl;
      image.alt = `Photo de profil de ${photo.name || "médecin"}`;
      image.loading = "lazy";
      image.referrerPolicy = "no-referrer";
      identity.append(image);
    } else {
      identity.append(element("p", "record-card__warning", "Photo inaccessible ou verdict du scanner non vérifiable."));
    }
    identity.append(
      element("h3", "", photo.name || "Profil médecin"),
      element("p", "record-card__meta", photo.specialty || "Spécialité non précisée"),
      element("p", "record-card__meta", photo.photoConsent === true ? "Consentement à l’affichage public confirmé." : "Consentement manquant."),
    );
    heading.append(identity);
    card.append(heading);

    const confirmLabel = element("label", "confirm-row", "J’ai vérifié la photo et le consentement avant publication.");
    const confirm = document.createElement("input");
    confirm.type = "checkbox";
    confirmLabel.prepend(confirm);

    const noteLabel = element("label", "", "Motif communiqué au médecin (obligatoire pour un refus)");
    const note = document.createElement("textarea");
    note.maxLength = 500;
    note.rows = 2;
    noteLabel.append(note);

    const actions = element("div", "form-actions");
    const approve = document.createElement("button");
    approve.type = "button";
    approve.className = "button button--primary";
    approve.textContent = "Approuver la photo et publier";
    approve.disabled = !photoUrl || photo.photoConsent !== true;
    approve.addEventListener("click", () => { void reviewDoctorPhoto(photo, "photo-approved", note, confirm, approve, reject); });
    const reject = document.createElement("button");
    reject.type = "button";
    reject.className = "button button--danger";
    reject.textContent = "Refuser la photo";
    reject.addEventListener("click", () => { void reviewDoctorPhoto(photo, "photo-rejected", note, confirm, approve, reject); });
    actions.append(approve, reject);
    card.append(confirmLabel, noteLabel, actions);
    return card;
  }));
}

async function loadApplications(user, { appendApplications = false, appendPhotos = false } = {}) {
  if (requestBusy) return;
  requestBusy = true;
  const sequence = ++requestSequence;
  const isInitial = !appendApplications && !appendPhotos;
  const query = {
    ...(appendApplications && applicationsNextCursor ? { applicationsCursor: applicationsNextCursor } : {}),
    ...(appendPhotos && photosNextCursor ? { photosCursor: photosNextCursor } : {}),
  };
  loading.hidden = false;
  empty.hidden = true;
  photoLoading.hidden = false;
  moreApplicationsButton.disabled = true;
  morePhotosButton.disabled = true;
  try {
    const result = await requestNexaAdminFunction(user, "nexaAdminDoctorApplications", "GET", undefined, Object.keys(query).length ? query : undefined);
    if (sequence !== requestSequence || auth.currentUser?.uid !== user.uid) return;
    const applicationPage = Array.isArray(result.applications) ? result.applications : [];
    const photoPage = Array.isArray(result.pendingPhotos) ? result.pendingPhotos : [];
    if (isInitial || appendApplications) {
      pendingApplications = appendApplications ? [...pendingApplications, ...applicationPage] : applicationPage;
      applicationsNextCursor = typeof result.applicationsNextCursor === "string" && result.applicationsNextCursor ? result.applicationsNextCursor : null;
    }
    if (isInitial || appendPhotos) {
      pendingPhotos = appendPhotos ? [...pendingPhotos, ...photoPage] : photoPage;
      photosNextCursor = typeof result.photosNextCursor === "string" && result.photosNextCursor ? result.photosNextCursor : null;
    }
    renderApplications();
    renderPhotos();
    loading.hidden = true;
  } catch (error) {
    if (sequence !== requestSequence) return;
    if (isInitial) {
      pendingApplications = [];
      pendingPhotos = [];
      applicationsNextCursor = null;
      photosNextCursor = null;
      renderApplications();
      renderPhotos();
    }
    showPhotoMessage(error instanceof NexaAdminError ? error.message : "Les photos de profils médecins ne sont pas accessibles.", true);
    showMessage(error instanceof NexaAdminError ? error.message : "Les candidatures médecin ne sont pas accessibles.", true);
  } finally {
    if (sequence === requestSequence) requestBusy = false;
    if (sequence === requestSequence && auth.currentUser?.uid === user.uid) {
      loading.hidden = true;
      photoLoading.hidden = true;
      moreApplicationsButton.disabled = false;
      morePhotosButton.disabled = false;
    }
  }
}

async function reviewDoctorPhoto(photo, decision, note, confirm, approveButton, rejectButton) {
  showPhotoMessage("");
  if (decision === "photo-approved" && !confirm.checked) {
    showPhotoMessage("Confirmez la revue de la photo et du consentement.", true);
    return;
  }
  if (decision === "photo-rejected" && !note.value.trim()) {
    showPhotoMessage("Ajoutez le motif communiqué au médecin.", true);
    note.focus();
    return;
  }
  const user = auth.currentUser;
  if (!user) return;
  approveButton.disabled = true;
  rejectButton.disabled = true;
  try {
    await requestNexaAdminFunction(user, "nexaAdminDoctorApplications", "POST", {
      uid: photo.uid,
      decision,
      ...(decision === "photo-approved" ? { reviewConfirmed: true } : { reviewNote: note.value.trim() }),
    });
    pendingPhotos = pendingPhotos.filter((item) => item.uid !== photo.uid);
    renderPhotos();
    showPhotoMessage(decision === "photo-approved"
      ? "Photo approuvée; le profil médecin est maintenant visible au public."
      : "Photo refusée; le motif a été transmis au médecin.");
  } catch (error) {
    showPhotoMessage(error instanceof NexaAdminError ? error.message : "La revue de la photo n’a pas abouti.", true);
    approveButton.disabled = !safePhotoUrl(photo.photoUrl) || photo.photoConsent !== true;
    rejectButton.disabled = false;
  }
}

async function reviewApplication(application, decision, fee, confirm, note, approveButton, rejectButton) {
  showMessage("");
  if (decision === "approved" && !confirm.checked) {
    showMessage("Confirmez la vérification de l’identité et des qualifications avant l’approbation.", true);
    return;
  }
  if (decision === "approved" && (!Number.isSafeInteger(Number(fee.value)) || Number(fee.value) < 1 || Number(fee.value) > 10_000_000)) {
    showMessage("Saisissez un tarif approuvé entier entre 1 et 10 000 000 HTG.", true);
    fee.focus();
    return;
  }
  if (decision === "rejected" && !note.value.trim()) {
    showMessage("Ajoutez le motif communiqué au candidat.", true);
    note.focus();
    return;
  }
  const user = auth.currentUser;
  if (!user) return;
  approveButton.disabled = true;
  rejectButton.disabled = true;
  try {
    await requestNexaAdminFunction(user, "nexaAdminDoctorApplications", "POST", {
      uid: application.uid,
      decision,
      ...(decision === "approved" ? { credentialsVerified: true, indicativeFee: Number(fee.value) } : {}),
      reviewNote: note.value.trim(),
    });
    pendingApplications = pendingApplications.filter((item) => item.uid !== application.uid);
    renderApplications();
    showMessage(decision === "approved"
      ? "Affiliation médecin approuvée. Connectez-vous à l’espace médecin pour déposer une photo; le profil sera publié après sa revue NEXA."
      : "Candidature médecin refusée et motif consigné.");
  } catch (error) {
    showMessage(error instanceof NexaAdminError ? error.message : "La décision de revue n’a pas abouti.", true);
    approveButton.disabled = false;
    rejectButton.disabled = false;
  }
}

export function loadDoctorAdmin(user) {
  if (user) {
    photoLoading.hidden = false;
    void loadApplications(user);
    void loadDoctorPricing(user);
  }
}

export function clearDoctorAdmin() {
  requestSequence += 1;
  doctorPricingSequence += 1;
  pendingApplications = [];
  pendingPhotos = [];
  verifiedDoctors = [];
  applicationsNextCursor = null;
  photosNextCursor = null;
  doctorPricingNextCursor = null;
  requestBusy = false;
  doctorPricingBusy = false;
  list.replaceChildren();
  photoList.replaceChildren();
  doctorPricingList.replaceChildren();
  count.textContent = "0";
  photoCount.textContent = "0";
  doctorPricingCount.textContent = "0";
  loading.hidden = true;
  photoLoading.hidden = true;
  doctorPricingLoading.hidden = true;
  empty.hidden = false;
  photoEmpty.hidden = false;
  doctorPricingEmpty.hidden = false;
  doctorPricingEmpty.textContent = "Aucun médecin vérifié à afficher.";
  moreApplicationsButton.hidden = true;
  morePhotosButton.hidden = true;
  doctorPricingMoreButton.hidden = true;
  moreApplicationsButton.disabled = false;
  morePhotosButton.disabled = false;
  doctorPricingReloadButton.disabled = false;
  doctorPricingMoreButton.disabled = false;
  showMessage("");
  showPhotoMessage("");
  showDoctorPricingMessage("");
}

moreApplicationsButton.addEventListener("click", () => {
  const user = auth.currentUser;
  if (user) void loadApplications(user, { appendApplications: true });
});

morePhotosButton.addEventListener("click", () => {
  const user = auth.currentUser;
  if (user) void loadApplications(user, { appendPhotos: true });
});

doctorPricingReloadButton.addEventListener("click", () => {
  const user = auth.currentUser;
  if (user) void loadDoctorPricing(user);
});

doctorPricingMoreButton.addEventListener("click", () => {
  const user = auth.currentUser;
  if (user) void loadDoctorPricing(user, { append: true });
});
