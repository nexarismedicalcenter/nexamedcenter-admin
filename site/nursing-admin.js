import { auth, requestNexaAdminFunction, NexaAdminError } from "./firebase-client.js";

const PERIODS = [
  { id: "DAY", label: "AM" },
  { id: "NIGHT", label: "PM" },
  { id: "WEEKEND", label: "Week-end" },
];
const WEEKDAYS = [
  { id: 1, label: "Lundi" }, { id: 2, label: "Mardi" }, { id: 3, label: "Mercredi" },
  { id: 4, label: "Jeudi" }, { id: 5, label: "Vendredi" }, { id: 6, label: "Samedi" }, { id: 0, label: "Dimanche" },
];
const QUALIFICATIONS = {
  general_nursing: "Infirmier·ère généraliste", intensive_care: "Soins intensifs", geriatrics: "Gériatrie",
  pediatrics: "Pédiatrie", palliative_care: "Soins palliatifs", community_health: "Santé communautaire",
  anesthesia: "Anesthésie", instrumentation: "Instrumentation",
};
const SERVICES = {
  vital_signs: "Prise des signes vitaux", medication_administration: "Administration de médicaments et perfusions",
  wound_care: "Soins de plaies et escarres", sample_collection: "Prélèvements médicaux", postoperative_care: "Soins postopératoires",
  chronic_care: "Suivi des maladies chroniques", elderly_assistance: "Assistance aux personnes âgées",
  hygiene_comfort: "Soins d’hygiène et de confort", medical_devices: "Gestion de dispositifs médicaux",
  therapeutic_education: "Éducation thérapeutique", palliative_care: "Accompagnement en soins palliatifs",
};
const DEFAULT_RULES = {
  DAY: { daysOfWeek: [1, 2, 3, 4, 5], startTime: "08:00", endTime: "16:00", endDayOffset: 0 },
  NIGHT: { daysOfWeek: [1, 2, 3, 4, 5], startTime: "16:00", endTime: "08:00", endDayOffset: 1 },
  WEEKEND: { daysOfWeek: [6], startTime: "08:00", endTime: "08:00", endDayOffset: 2 },
};

const rulesContainer = document.querySelector("#nursing-period-rules");
const zoneContainer = document.querySelector("#nursing-zone-list");
const profileContainer = document.querySelector("#nursing-profile-list");
const applicationContainer = document.querySelector("#nursing-application-list");
const settingsMessage = document.querySelector("#nursing-settings-message");
const settingsLoading = document.querySelector("#nursing-settings-loading");
const reviewLoading = document.querySelector("#nursing-review-loading");
const reviewEmpty = document.querySelector("#nursing-review-empty");
const profileMoreButton = document.querySelector("#nursing-profile-more");
const profileCount = document.querySelector("#nursing-profile-count");
const applicationCount = document.querySelector("#nursing-application-count");
const applicationLoading = document.querySelector("#nursing-application-loading");
const applicationEmpty = document.querySelector("#nursing-application-empty");
const applicationMessage = document.querySelector("#nursing-application-message");
const applicationMoreButton = document.querySelector("#nursing-application-more");
const visitReviewList = document.querySelector("#nursing-visit-review-list");
const visitReviewCount = document.querySelector("#nursing-visit-review-count");
const visitReviewLoading = document.querySelector("#nursing-visit-review-loading");
const visitReviewEmpty = document.querySelector("#nursing-visit-review-empty");
const visitReviewMessage = document.querySelector("#nursing-visit-review-message");
const visitReviewReloadButton = document.querySelector("#nursing-visit-review-reload");
const visitReviewMoreButton = document.querySelector("#nursing-visit-review-more");
const addZoneButton = document.querySelector("#add-nursing-zone");
const saveSettingsButton = document.querySelector("#save-nursing-settings");
const bookingModeSelect = document.querySelector("#nursing-booking-mode");

let zones = [];
let periodRules = structuredClone(DEFAULT_RULES);
let bookingMode = "";
let pendingProfiles = [];
let profileNextCursor = null;
let profileLoadBusy = false;
let pendingApplications = [];
let applicationNextCursor = null;
let applicationLoadBusy = false;
let applicationLoadSequence = 0;
let pendingVisitReviews = [];
let visitReviewNextCursor = null;
let visitReviewLoadBusy = false;
let visitReviewLoadSequence = 0;
let settingsLoaded = false;
let saveBusy = false;
let profileLoadSequence = 0;

function makeElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function message(text, isError = false) {
  settingsMessage.textContent = text || "";
  settingsMessage.hidden = !text;
  settingsMessage.classList.toggle("message--error", isError);
}

function displayError(error) {
  return error instanceof NexaAdminError ? error.message : "Les paramètres infirmiers NEXA ne sont pas accessibles.";
}

function formatMoney(value) {
  return value === null || value === undefined ? "À configurer" : `${new Intl.NumberFormat("fr-HT").format(value)} HTG`;
}

function scheduleDescription(rule) {
  if (!rule) return "Règle indisponible";
  const days = WEEKDAYS.filter((day) => rule.daysOfWeek.includes(day.id)).map((day) => day.label).join(", ") || "Aucun jour";
  const endDay = rule.endDayOffset === 0 ? "même jour" : rule.endDayOffset === 1 ? "lendemain" : `+${rule.endDayOffset} jours`;
  return `${days} · ${rule.startTime}–${rule.endTime} (${endDay})`;
}

function periodName(id) {
  return PERIODS.find((period) => period.id === id)?.label || id;
}

function securePhotoUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.href : "";
  } catch {
    return "";
  }
}

function renderPeriodRules() {
  rulesContainer.replaceChildren();
  for (const period of PERIODS) {
    const rule = periodRules[period.id];
    const fieldset = makeElement("fieldset", "nursing-period-rule");
    fieldset.append(makeElement("legend", "", period.label));
    const summary = makeElement("p", "record-card__meta", scheduleDescription(rule));
    fieldset.append(summary);

    const timeFields = makeElement("div", "nursing-period-time-fields");
    for (const [property, labelText] of [["startTime", "Début"], ["endTime", "Fin"]]) {
      const label = makeElement("label", "", labelText);
      const input = document.createElement("input");
      input.type = "time";
      input.value = rule[property];
      input.addEventListener("change", () => {
        periodRules[period.id][property] = input.value;
        summary.textContent = scheduleDescription(periodRules[period.id]);
      });
      label.append(input);
      timeFields.append(label);
    }
    const endDayLabel = makeElement("label", "", "Jour de fin");
    const endDay = document.createElement("select");
    for (const [value, text] of [[0, "Même jour"], [1, "Lendemain"], [2, "Deux jours plus tard"]]) {
      const option = document.createElement("option");
      option.value = String(value);
      option.textContent = text;
      endDay.append(option);
    }
    endDay.value = String(rule.endDayOffset);
    endDay.addEventListener("change", () => {
      periodRules[period.id].endDayOffset = Number(endDay.value);
      summary.textContent = scheduleDescription(periodRules[period.id]);
    });
    endDayLabel.append(endDay);
    timeFields.append(endDayLabel);
    fieldset.append(timeFields);

    const daySet = makeElement("fieldset", "nursing-period-days");
    daySet.append(makeElement("legend", "", "Jours de début"));
    const dayList = makeElement("div", "nursing-day-list");
    for (const day of WEEKDAYS) {
      const label = makeElement("label", "", day.label);
      const input = document.createElement("input");
      input.type = "checkbox";
      input.checked = rule.daysOfWeek.includes(day.id);
      input.setAttribute("aria-label", `${period.label} · ${day.label}`);
      input.addEventListener("change", () => {
        const current = periodRules[period.id].daysOfWeek;
        periodRules[period.id].daysOfWeek = input.checked
          ? [...current, day.id].sort((left, right) => left - right)
          : current.filter((value) => value !== day.id);
        summary.textContent = scheduleDescription(periodRules[period.id]);
      });
      label.prepend(input);
      dayList.append(label);
    }
    daySet.append(dayList);
    fieldset.append(daySet);
    rulesContainer.append(fieldset);
  }
}

function updateZone(index, property, value) {
  zones[index] = { ...zones[index], [property]: value };
}

function updateZoneTariff(index, period, value) {
  const amount = value === "" ? null : Number(value);
  zones[index] = { ...zones[index], tariffs: { ...zones[index].tariffs, [period]: amount } };
}

function renderZones() {
  zoneContainer.replaceChildren();
  if (!zones.length) zoneContainer.append(makeElement("p", "empty-state", "Aucune zone configurée. Ajoutez les communes où les soins infirmiers seront proposés."));
  zones.forEach((zone, index) => {
    const card = makeElement("article", "nursing-zone-card");
    const heading = makeElement("div", "nursing-zone-heading");
    heading.append(makeElement("strong", "", `${zone.commune || "Nouvelle commune"}${zone.department ? ` · ${zone.department}` : ""}`));
    const activeLabel = makeElement("label", "confirm-row", "Zone active");
    const active = document.createElement("input");
    active.type = "checkbox";
    active.checked = zone.active;
    active.addEventListener("change", () => updateZone(index, "active", active.checked));
    activeLabel.prepend(active);
    heading.append(activeLabel);
    card.append(heading);

    const fields = makeElement("div", "nursing-zone-fields");
    for (const [property, labelText] of [["department", "Département"], ["commune", "Commune"]]) {
      const label = makeElement("label", "", labelText);
      const input = document.createElement("input");
      input.maxLength = 80;
      input.required = true;
      input.value = zone[property];
      input.addEventListener("input", () => {
        updateZone(index, property, input.value);
        heading.querySelector("strong").textContent = `${zones[index].commune || "Nouvelle commune"}${zones[index].department ? ` · ${zones[index].department}` : ""}`;
      });
      label.append(input);
      fields.append(label);
    }
    for (const period of PERIODS) {
      const label = makeElement("label", "", `${period.label} · tarif total (HTG)`);
      const input = document.createElement("input");
      input.type = "number";
      input.min = "0";
      input.max = "10000000";
      input.step = "1";
      input.value = zone.tariffs[period.id] ?? "";
      input.addEventListener("input", () => updateZoneTariff(index, period.id, input.value));
      label.append(input);
      fields.append(label);
    }
    card.append(fields);
    zoneContainer.append(card);
  });
}

function renderProfile(profile) {
  const card = makeElement("article", "record-card nursing-review-card");
  const heading = makeElement("div", "record-card__head");
  const identity = makeElement("div", "");
  const photoUrl = securePhotoUrl(profile.photoUrl);
  if (photoUrl) {
    const photo = document.createElement("img");
    photo.className = "nursing-profile-photo";
    photo.src = photoUrl;
    photo.alt = `Photo de ${profile.name || "profil infirmier"}`;
    photo.loading = "lazy";
    photo.referrerPolicy = "no-referrer";
    identity.append(photo);
  } else {
    identity.append(makeElement("p", "record-card__warning", "Photo consentie introuvable ou impossible à vérifier; le profil ne peut pas être publié."));
  }
  identity.append(makeElement("h3", "", profile.name || "Profil infirmier"));
  identity.append(makeElement("p", "record-card__meta", `Qualifications : ${(profile.qualifications || []).map((id) => QUALIFICATIONS[id] || id).join(" · ") || "à vérifier"}`));
  const serviceProfile = profile.serviceProfile;
  if (!serviceProfile) {
    identity.append(makeElement("p", "record-card__warning", "Le profil de service est incomplet ou invalide; il ne peut pas être approuvé."));
  } else {
    const experience = Math.max(0, new Date().getFullYear() - serviceProfile.experienceStartYear);
    identity.append(makeElement("p", "record-card__meta", `${experience} an${experience === 1 ? "" : "s"} d’expérience · début déclaré en ${serviceProfile.experienceStartYear}`));
    identity.append(makeElement("p", "record-card__meta", `Services : ${serviceProfile.serviceIds.map((id) => SERVICES[id] || id).join(" · ")}`));
    const zoneLines = serviceProfile.zoneIds.map((zoneId) => {
      const zone = zones.find((item) => item.id === zoneId);
      if (!zone) return `${zoneId} · zone à configurer`;
      const tariffs = serviceProfile.weeklyAvailability.flatMap((week) => week.periods).filter((value, index, list) => list.indexOf(value) === index)
        .map((period) => `${periodName(period)} ${formatMoney(zone.tariffs[period])}`).join(", ");
      return `${zone.commune}, ${zone.department} (${tariffs})`;
    });
    identity.append(makeElement("p", "record-card__meta", `Zones et tarifs : ${zoneLines.join("; ") || "aucune"}`));
    const weeks = serviceProfile.weeklyAvailability.map((week) => `${week.weekStart} · ${week.periods.map((period) => `${periodName(period)} (${scheduleDescription(periodRules[period])})`).join(", ")}`);
    identity.append(makeElement("p", "record-card__meta", `Disponibilités : ${weeks.join("; ")}`));
  }
  identity.append(makeElement("small", "record-card__meta", `UID professionnel : ${profile.uid}`));
  heading.append(identity);
  card.append(heading);

  const scopeLabel = makeElement("label", "confirm-row", "Je confirme avoir vérifié les soins proposés au regard des qualifications attestées.");
  const scopeCheckbox = document.createElement("input");
  scopeCheckbox.type = "checkbox";
  scopeLabel.prepend(scopeCheckbox);
  const reasonLabel = makeElement("label", "", "Motif de refus (obligatoire en cas de refus)");
  const reason = document.createElement("textarea");
  reason.maxLength = 500;
  reason.rows = 2;
  reasonLabel.append(reason);

  const actions = makeElement("div", "form-actions");
  const approve = document.createElement("button");
  approve.type = "button";
  approve.className = "button button--primary";
  approve.textContent = "Approuver le profil";
  approve.disabled = !serviceProfile || !photoUrl || profile.photoConsent !== true;
  approve.addEventListener("click", () => { void reviewProfile(profile, "approve", scopeCheckbox, reason, approve, reject); });
  const reject = document.createElement("button");
  reject.type = "button";
  reject.className = "button button--danger";
  reject.textContent = "Refuser avec motif";
  reject.addEventListener("click", () => { void reviewProfile(profile, "reject", scopeCheckbox, reason, approve, reject); });
  actions.append(approve, reject);
  card.append(scopeLabel, reasonLabel, actions);
  return card;
}

function renderProfiles() {
  profileCount.textContent = String(pendingProfiles.length);
  profileContainer.replaceChildren(...pendingProfiles.map(renderProfile));
  reviewEmpty.hidden = pendingProfiles.length > 0;
  profileMoreButton.hidden = !profileNextCursor;
}

async function loadMoreNursingProfiles(user) {
  if (!user || profileLoadBusy || !profileNextCursor) return;
  profileLoadBusy = true;
  const sequence = ++profileLoadSequence;
  const cursor = profileNextCursor;
  reviewLoading.hidden = false;
  profileMoreButton.disabled = true;
  try {
    const result = await requestNexaAdminFunction(user, "nexaAdminNursingServiceSettings", "GET", undefined, { cursor });
    if (sequence !== profileLoadSequence || auth.currentUser?.uid !== user.uid) return;
    const page = Array.isArray(result.pendingProfiles) ? result.pendingProfiles : [];
    pendingProfiles = [...pendingProfiles, ...page];
    profileNextCursor = typeof result.pendingProfilesNextCursor === "string" && result.pendingProfilesNextCursor
      ? result.pendingProfilesNextCursor
      : null;
    renderProfiles();
  } catch (error) {
    if (sequence === profileLoadSequence && auth.currentUser?.uid === user.uid) message(displayError(error), true);
  } finally {
    if (sequence === profileLoadSequence) profileLoadBusy = false;
    if (sequence === profileLoadSequence && auth.currentUser?.uid === user.uid) {
      reviewLoading.hidden = true;
      profileMoreButton.disabled = false;
    }
  }
}

function formatApplicationDate(value) {
  if (!value) return "Date de dépôt indisponible";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Date de dépôt indisponible" : new Intl.DateTimeFormat("fr-HT", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function renderNursingApplication(application) {
  const card = makeElement("article", "record-card nursing-review-card");
  const heading = makeElement("div", "record-card__head");
  const identity = makeElement("div", "");
  identity.append(makeElement("h3", "", application.name || "Candidature infirmière"));
  identity.append(makeElement("p", "record-card__meta", `Soumise le ${formatApplicationDate(application.submittedAt)}`));
  identity.append(makeElement("p", "record-card__meta", `${application.email || "E-mail indisponible"} · ${application.phone || "Téléphone indisponible"}`));
  identity.append(makeElement("p", "record-card__meta", `${application.commune || "Commune inconnue"}, ${application.department || "Département inconnu"}`));
  identity.append(makeElement("p", "record-card__meta", `Qualifications déclarées : ${(application.qualifications || []).map((id) => QUALIFICATIONS[id] || id).join(" · ") || "aucune"}`));
  if (application.publicBio) identity.append(makeElement("p", "record-card__meta", `Présentation : ${application.publicBio}`));
  identity.append(makeElement("small", "record-card__meta", `UID du compte : ${application.uid}`));
  heading.append(identity);
  card.append(heading);

  const confirmLabel = makeElement("label", "confirm-row", "J’ai vérifié l’identité et les qualifications infirmières auprès des sources requises.");
  const confirm = document.createElement("input");
  confirm.type = "checkbox";
  confirmLabel.prepend(confirm);
  const noteLabel = makeElement("label", "", "Note de revue (obligatoire pour un refus)");
  const note = document.createElement("textarea");
  note.maxLength = 500;
  note.rows = 2;
  noteLabel.append(note);
  const actions = makeElement("div", "form-actions");
  const approve = document.createElement("button");
  approve.type = "button";
  approve.className = "button button--primary";
  approve.textContent = "Approuver l’affiliation";
  approve.addEventListener("click", () => { void reviewNursingApplication(application, "approved", confirm, note, approve, reject); });
  const reject = document.createElement("button");
  reject.type = "button";
  reject.className = "button button--danger";
  reject.textContent = "Refuser avec motif";
  reject.addEventListener("click", () => { void reviewNursingApplication(application, "rejected", confirm, note, approve, reject); });
  actions.append(approve, reject);
  card.append(confirmLabel, noteLabel, actions);
  return card;
}

function renderNursingApplications() {
  applicationCount.textContent = String(pendingApplications.length);
  applicationContainer.replaceChildren(...pendingApplications.map(renderNursingApplication));
  applicationEmpty.hidden = pendingApplications.length > 0;
  applicationMoreButton.hidden = !applicationNextCursor;
}

async function loadNursingApplications(user, { append = false } = {}) {
  if (!user || applicationLoadBusy) return;
  applicationLoadBusy = true;
  const sequence = ++applicationLoadSequence;
  const cursor = append ? applicationNextCursor : null;
  applicationLoading.hidden = false;
  applicationMoreButton.disabled = true;
  if (!append) {
    applicationNextCursor = null;
    pendingApplications = [];
    renderNursingApplications();
  }
  try {
    const result = await requestNexaAdminFunction(user, "nexaAdminNursingApplications", "GET", undefined, cursor ? { cursor } : undefined);
    if (sequence !== applicationLoadSequence || auth.currentUser?.uid !== user.uid) return;
    const page = Array.isArray(result.applications) ? result.applications : [];
    pendingApplications = append ? [...pendingApplications, ...page] : page;
    applicationNextCursor = typeof result.nextCursor === "string" && result.nextCursor ? result.nextCursor : null;
    renderNursingApplications();
    applicationMessage.hidden = true;
  } catch (error) {
    if (sequence === applicationLoadSequence && auth.currentUser?.uid === user.uid) {
      if (!append) {
        pendingApplications = [];
        applicationNextCursor = null;
        renderNursingApplications();
      }
      applicationMessage.textContent = displayError(error);
      applicationMessage.classList.add("message--error");
      applicationMessage.hidden = false;
    }
  } finally {
    if (sequence === applicationLoadSequence) applicationLoadBusy = false;
    if (sequence === applicationLoadSequence && auth.currentUser?.uid === user.uid) {
      applicationLoading.hidden = true;
      applicationMoreButton.disabled = false;
    }
  }
}

async function reviewNursingApplication(application, decision, confirm, note, approveButton, rejectButton) {
  message("");
  applicationMessage.textContent = "";
  applicationMessage.hidden = true;
  if (decision === "approved" && !confirm.checked) {
    message("Confirmez la vérification de l’identité et des qualifications avant l’approbation.", true);
    return;
  }
  if (decision === "rejected" && !note.value.trim()) {
    message("Ajoutez le motif communiqué au candidat.", true);
    note.focus();
    return;
  }
  const user = auth.currentUser;
  if (!user) return;
  approveButton.disabled = true;
  rejectButton.disabled = true;
  try {
    await requestNexaAdminFunction(user, "nexaAdminNursingApplications", "POST", {
      uid: application.uid,
      decision,
      credentialsVerified: decision === "approved" ? true : undefined,
      reviewNote: note.value.trim(),
    });
    pendingApplications = pendingApplications.filter((item) => item.uid !== application.uid);
    renderNursingApplications();
    message(decision === "approved"
      ? "Affiliation approuvée. Le profil infirmier peut maintenant être complété; il reste non publié."
      : "Candidature infirmière refusée et motif consigné.");
  } catch (error) {
    message(displayError(error), true);
    approveButton.disabled = false;
    rejectButton.disabled = false;
  }
}

async function reviewProfile(profile, decision, scopeCheckbox, reason, approveButton, rejectButton) {
  message("");
  if (decision === "approve" && !scopeCheckbox.checked) {
    message("Confirmez la vérification des soins au regard des qualifications avant l’approbation.", true);
    return;
  }
  if (decision === "reject" && !reason.value.trim()) {
    message("Ajoutez un motif de refus qui pourra être transmis au professionnel.", true);
    reason.focus();
    return;
  }
  const user = auth.currentUser;
  if (!user) return;
  approveButton.disabled = true;
  rejectButton.disabled = true;
  try {
    await requestNexaAdminFunction(user, "nexaAdminNursingServiceSettings", "POST", {
      action: "review-profile",
      uid: profile.uid,
      decision,
      ...(decision === "approve" ? { scopeVerified: true } : { reason: reason.value.trim() }),
    });
    pendingProfiles = pendingProfiles.filter((item) => item.uid !== profile.uid);
    renderProfiles();
    message(decision === "approve"
      ? "Profil infirmier vérifié et publié dans le répertoire NEXA - Care."
      : "Profil infirmier refusé; le motif a été consigné.");
  } catch (error) {
    message(displayError(error), true);
    approveButton.disabled = !profile.serviceProfile;
    rejectButton.disabled = false;
  }
}

function visitReviewDate(value) {
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? new Intl.DateTimeFormat("fr-HT", { timeZone: "America/Port-au-Prince", dateStyle: "medium", timeStyle: "short" }).format(date) + " · heure d’Haïti"
    : "Horaire non disponible";
}

function visitReviewRatings(ratings) {
  const labels = [
    ["quality", "Qualité"], ["professionalism", "Professionnalisme"], ["punctuality", "Ponctualité"],
    ["courtesyRespect", "Courtoisie et respect"], ["satisfaction", "Satisfaction"],
  ];
  return labels.map(([key, label]) => `${label} : ${Number.isInteger(ratings?.[key]) ? ratings[key] + "/5" : "non indiqué"}`).join(" · ");
}

function renderNursingVisitReviews() {
  visitReviewCount.textContent = String(pendingVisitReviews.length) + (visitReviewNextCursor ? "+" : "");
  visitReviewCount.setAttribute("aria-label", visitReviewNextCursor
    ? `Au moins ${pendingVisitReviews.length} prestations infirmières à vérifier`
    : `${pendingVisitReviews.length} prestation${pendingVisitReviews.length === 1 ? "" : "s"} infirmière${pendingVisitReviews.length === 1 ? "" : "s"} à vérifier`);
  visitReviewList.replaceChildren(...pendingVisitReviews.map((visit) => {
    const card = makeElement("article", "record-card nursing-visit-review-card");
    card.append(
      makeElement("h3", "", `${visit.orderNumber || "Période infirmière"} · ${visit.patientNumber || "Patient NEXA"}`),
      makeElement("p", "", `${visit.patientName || "Patient NEXA"} · ${visit.providerName || "Infirmier·ère NEXA"}`),
      makeElement("p", "", `${visit.periodLabel || "Période"} · semaine du ${visit.weekStart || "à confirmer"} · ${visitReviewDate(visit.scheduledAt)}`),
      makeElement("p", "", `Soins déclarés : ${(Array.isArray(visit.serviceLabels) ? visit.serviceLabels : []).join(" · ") || "non indiqués"}`),
      makeElement("p", "", `Présence : ${visit.providerPresent ? "oui" : "non"} · identité correspondante : ${visit.identityMatched ? "oui" : "non"} · réalisation : ${visit.serviceCompletion || "non indiquée"}`),
    );
    if (visit.providerPresent) card.append(makeElement("p", "", visitReviewRatings(visit.ratings)));
    card.append(makeElement("p", "nursing-visit-review-card__amount", `Prix total de la période : ${formatMoney(visit.amount)} · frais conservés par NEXARIS : ${formatMoney(visit.transactionFee)}.`));

    const form = document.createElement("form");
    form.className = "nursing-visit-review-card__form";
    const decision = document.createElement("select");
    decision.required = true;
    decision.append(new Option("Choisir une décision", ""));
    const allowCode = new Option("Autoriser la clôture par code", "ALLOW_CODE_CLOSURE");
    allowCode.disabled = !visit.providerPresent;
    decision.append(allowCode, new Option("Approuver le remboursement Wallet du prix total de la période", "REFUND_WALLET"));
    const decisionLabel = document.createElement("label");
    decisionLabel.append(document.createTextNode("Décision NEXA "), decision);

    const reason = document.createElement("select");
    reason.required = true;
    reason.append(
      new Option("Choisir le motif de revue", ""),
      new Option("Écart d’identité", "IDENTITY_MISMATCH"),
      new Option("Prestation partielle", "SERVICE_PARTIAL"),
      new Option("Prestation non réalisée", "SERVICE_NOT_COMPLETED"),
      new Option("Présence contestée", "PRESENCE_DISPUTED"),
      new Option("Autre motif de revue", "OTHER"),
    );
    const reasonLabel = document.createElement("label");
    reasonLabel.append(document.createTextNode("Motif structuré "), reason);

    const noExternal = document.createElement("input");
    noExternal.type = "checkbox";
    const confirmLabel = document.createElement("label");
    confirmLabel.className = "nursing-visit-review-card__confirm";
    confirmLabel.append(noExternal, document.createTextNode("Je confirme qu’aucun remboursement externe n’a déjà été effectué."));
    confirmLabel.hidden = true;
    const decisionNote = makeElement("p", "section-note", "Le remboursement approuvé porte sur le prix total de la période; les frais de transaction restent acquis à NEXARIS.");
    decisionNote.hidden = true;
    decision.addEventListener("change", () => {
      const refund = decision.value === "REFUND_WALLET";
      confirmLabel.hidden = !refund;
      decisionNote.hidden = !refund;
    });
    const status = makeElement("p", "nursing-visit-review-card__message", "");
    status.setAttribute("role", "status");
    const submit = document.createElement("button");
    submit.type = "submit";
    submit.className = "button button--primary";
    submit.textContent = "Enregistrer la décision";
    form.append(decisionLabel, reasonLabel, confirmLabel, decisionNote, submit, status);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const user = auth.currentUser;
      if (!user) return;
      if (decision.value === "REFUND_WALLET" && !noExternal.checked) {
        status.textContent = "Confirmez qu’aucun remboursement externe n’a déjà été effectué.";
        return;
      }
      submit.disabled = true;
      status.textContent = "Enregistrement de la décision…";
      try {
        await requestNexaAdminFunction(user, "nexaNursingAdminVisitReview", "POST", {
          visitId: visit.visitId, decision: decision.value, reason: reason.value,
          confirmNoExternalRefund: decision.value === "REFUND_WALLET" && noExternal.checked,
        });
        pendingVisitReviews = pendingVisitReviews.filter((item) => item.visitId !== visit.visitId);
        renderNursingVisitReviews();
        if (decision.value === "REFUND_WALLET") {
          try {
            const refund = await requestNexaAdminFunction(user, "nexaAdminWalletRefunds", "POST", {
              resourceType: "nursing-order",
              resourceId: visit.orderId,
              confirmNoExternalRefund: true,
            });
            visitReviewMessage.textContent = `Le prix total de la période (${formatMoney(refund.amount)}) a été crédité au Wallet. Les frais de transaction restent acquis à NEXARIS.`;
          } catch {
            visitReviewMessage.textContent = "La décision NEXA est enregistrée. Le crédit Wallet est en attente dans la file des remboursements à traiter du dashboard; aucun remboursement externe n’a été lancé.";
          }
        } else {
          visitReviewMessage.textContent = "La clôture par code est autorisée; le patient reçoit le code dans son espace et par e-mail vérifié.";
        }
        visitReviewMessage.hidden = false;
      } catch (error) {
        status.textContent = error instanceof NexaAdminError ? error.message : "La décision n’a pas pu être enregistrée.";
        submit.disabled = false;
      }
    });
    card.append(form);
    return card;
  }));
  visitReviewEmpty.hidden = pendingVisitReviews.length > 0;
  visitReviewMoreButton.hidden = !visitReviewNextCursor;
  visitReviewMoreButton.textContent = "Afficher les prestations suivantes";
}

async function loadNursingVisitReviews(user, { append = false } = {}) {
  if (!user || visitReviewLoadBusy || (append && !visitReviewNextCursor)) return;
  visitReviewLoadBusy = true;
  const sequence = ++visitReviewLoadSequence;
  const cursor = append ? visitReviewNextCursor : null;
  if (!append) {
    visitReviewNextCursor = null;
    pendingVisitReviews = [];
    renderNursingVisitReviews();
  }
  visitReviewLoading.textContent = append ? "Chargement des prestations suivantes…" : "Chargement des prestations à vérifier…";
  visitReviewLoading.hidden = false;
  visitReviewReloadButton.disabled = true;
  visitReviewMoreButton.disabled = true;
  if (!append) {
    visitReviewMessage.textContent = "";
    visitReviewMessage.hidden = true;
  }
  try {
    const result = await requestNexaAdminFunction(user, "nexaNursingAdminVisitReview", "GET", undefined, cursor ? { cursor } : undefined);
    if (sequence !== visitReviewLoadSequence || auth.currentUser?.uid !== user.uid) return;
    const page = Array.isArray(result.visits) ? result.visits : [];
    pendingVisitReviews = append ? [...pendingVisitReviews, ...page] : page;
    visitReviewNextCursor = typeof result.nextCursor === "string" && result.nextCursor ? result.nextCursor : null;
    renderNursingVisitReviews();
    visitReviewMessage.textContent = "";
    visitReviewMessage.hidden = true;
  } catch (error) {
    if (sequence === visitReviewLoadSequence && auth.currentUser?.uid === user.uid) {
      visitReviewMessage.textContent = displayError(error);
      visitReviewMessage.hidden = false;
      if (!append) {
        pendingVisitReviews = [];
        visitReviewNextCursor = null;
        renderNursingVisitReviews();
      } else if (visitReviewNextCursor) {
        visitReviewMoreButton.hidden = false;
        visitReviewMoreButton.textContent = "Réessayer de charger les prestations";
      }
    }
  } finally {
    if (sequence === visitReviewLoadSequence) {
      visitReviewLoadBusy = false;
      if (auth.currentUser?.uid === user.uid) {
        visitReviewLoading.hidden = true;
        visitReviewReloadButton.disabled = false;
        visitReviewMoreButton.disabled = false;
      }
    }
  }
}

async function saveSettings() {
  message("");
  const user = auth.currentUser;
  if (!user || !settingsLoaded || saveBusy) return;
  if (!bookingModeSelect.value) {
    message("Choisissez comment les visites seront organisées avant d’enregistrer les règles.", true);
    bookingModeSelect.focus();
    return;
  }
  bookingMode = bookingModeSelect.value;
  saveBusy = true;
  saveSettingsButton.disabled = true;
  addZoneButton.disabled = true;
  saveSettingsButton.textContent = "Enregistrement…";
  try {
    const result = await requestNexaAdminFunction(user, "nexaAdminNursingServiceSettings", "POST", {
      action: "save-settings",
      zones,
      periodRules,
      bookingMode,
    });
    zones = result.zones;
    periodRules = result.periodRules;
    bookingMode = result.bookingMode;
    renderPeriodRules();
    renderZones();
    message("Les règles horaires, modalités de visites, zones et tarifs sont enregistrés. Les tarifs vides restent indisponibles.");
  } catch (error) {
    message(displayError(error), true);
  } finally {
    saveBusy = false;
    saveSettingsButton.disabled = !settingsLoaded;
    addZoneButton.disabled = !settingsLoaded;
    saveSettingsButton.textContent = "Enregistrer périodes, modalités, zones et tarifs";
  }
}

addZoneButton.addEventListener("click", () => {
  zones = [...zones, {
    id: crypto.randomUUID(),
    department: "",
    commune: "",
    active: true,
    tariffs: { DAY: null, NIGHT: null, WEEKEND: null },
  }];
  renderZones();
  zoneContainer.lastElementChild?.querySelectorAll("input")[1]?.focus();
});

saveSettingsButton.addEventListener("click", () => { void saveSettings(); });
bookingModeSelect.addEventListener("change", () => { bookingMode = bookingModeSelect.value; });

export async function loadNursingAdmin(user) {
  settingsLoaded = false;
  settingsLoading.hidden = false;
  reviewLoading.hidden = false;
  saveSettingsButton.disabled = true;
  addZoneButton.disabled = true;
  message("");
  void loadNursingVisitReviews(user);
  try {
    const result = await requestNexaAdminFunction(user, "nexaAdminNursingServiceSettings");
    if (auth.currentUser?.uid !== user.uid) return;
    zones = Array.isArray(result.zones) ? result.zones : [];
    periodRules = result.periodRules && typeof result.periodRules === "object" ? result.periodRules : structuredClone(DEFAULT_RULES);
    bookingMode = ["ONE_VISIT", "MULTIPLE_VISITS", "COORDINATE_AFTER_BOOKING"].includes(result.bookingMode) ? result.bookingMode : "";
    bookingModeSelect.value = bookingMode;
    pendingProfiles = Array.isArray(result.pendingProfiles) ? result.pendingProfiles : [];
    profileNextCursor = typeof result.pendingProfilesNextCursor === "string" && result.pendingProfilesNextCursor
      ? result.pendingProfilesNextCursor
      : null;
    settingsLoaded = true;
    renderPeriodRules();
    renderZones();
    renderProfiles();
    await loadNursingApplications(user);
  } catch (error) {
    if (auth.currentUser?.uid === user.uid) message(displayError(error), true);
  } finally {
    if (auth.currentUser?.uid === user.uid) {
      settingsLoading.hidden = true;
      reviewLoading.hidden = true;
      applicationLoading.hidden = true;
      saveSettingsButton.disabled = !settingsLoaded;
      addZoneButton.disabled = !settingsLoaded;
    }
  }
}

export function clearNursingAdmin() {
  settingsLoaded = false;
  profileLoadSequence += 1;
  applicationLoadSequence += 1;
  visitReviewLoadSequence += 1;
  zones = [];
  periodRules = structuredClone(DEFAULT_RULES);
  bookingMode = "";
  bookingModeSelect.value = "";
  pendingProfiles = [];
  profileNextCursor = null;
  profileLoadBusy = false;
  pendingApplications = [];
  applicationNextCursor = null;
  applicationLoadBusy = false;
  pendingVisitReviews = [];
  visitReviewNextCursor = null;
  visitReviewLoadBusy = false;
  rulesContainer.replaceChildren();
  zoneContainer.replaceChildren();
  profileContainer.replaceChildren();
  applicationContainer.replaceChildren();
  visitReviewList.replaceChildren();
  profileCount.textContent = "0";
  applicationCount.textContent = "0";
  visitReviewCount.textContent = "0";
  reviewEmpty.hidden = true;
  applicationEmpty.hidden = true;
  visitReviewEmpty.hidden = true;
  settingsLoading.hidden = true;
  reviewLoading.hidden = true;
  profileMoreButton.hidden = true;
  profileMoreButton.disabled = false;
  applicationLoading.hidden = true;
  applicationMoreButton.hidden = true;
  applicationMoreButton.disabled = false;
  visitReviewLoading.hidden = true;
  visitReviewReloadButton.disabled = false;
  visitReviewMoreButton.hidden = true;
  visitReviewMoreButton.disabled = false;
  visitReviewCount.setAttribute("aria-label", "0 prestation infirmière à vérifier");
  applicationMessage.textContent = "";
  applicationMessage.hidden = true;
  applicationMessage.classList.remove("message--error");
  visitReviewMessage.textContent = "";
  visitReviewMessage.hidden = true;
  saveSettingsButton.disabled = true;
  addZoneButton.disabled = true;
  message("");
}

profileMoreButton.addEventListener("click", () => {
  const user = auth.currentUser;
  if (user) void loadMoreNursingProfiles(user);
});

applicationMoreButton.addEventListener("click", () => {
  const user = auth.currentUser;
  if (user) void loadNursingApplications(user, { append: true });
});

visitReviewReloadButton.addEventListener("click", () => {
  const user = auth.currentUser;
  if (user) void loadNursingVisitReviews(user);
});

visitReviewMoreButton.addEventListener("click", () => {
  const user = auth.currentUser;
  if (user) void loadNursingVisitReviews(user, { append: true });
});
