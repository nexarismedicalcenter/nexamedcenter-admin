const dashboardPanel = document.querySelector("#dashboard-panel");
const sidebar = document.querySelector("#admin-navigation");
const mobileToggle = document.querySelector("#admin-mobile-nav-toggle");
const backdrop = document.querySelector("#admin-navigation-backdrop");
const mobileViewport = window.matchMedia("(max-width: 960px)");
const navLinks = [...sidebar.querySelectorAll("[data-admin-nav-link]")];
const navEntries = navLinks.map((link, index) => {
  const target = document.getElementById(decodeURIComponent(link.hash.slice(1)));
  const view = target?.closest(".section-panel");
  if (!target || !view) return null;
  if (!view.id) view.id = `admin-view-${index + 1}`;
  link.setAttribute("aria-controls", view.id);
  return { link, target, view };
}).filter(Boolean);
const moduleViews = [...new Set(navEntries.map((entry) => entry.view))];
let mobileMenuOpen = false;
let activeEntry = null;

function entryForHash() {
  return navEntries.find((entry) => entry.link.hash === window.location.hash) || navEntries[0] || null;
}

function setActiveModule(entry, { updateHistory = false, moveFocus = false, scrollToTop = false } = {}) {
  if (!entry) return;
  for (const view of moduleViews) view.hidden = view !== entry.view;
  activeEntry = entry;

  for (const candidate of navEntries) {
    if (candidate === entry) {
      candidate.link.setAttribute("aria-current", "page");
      candidate.link.closest(".admin-sidebar__group")?.setAttribute("open", "");
    } else {
      candidate.link.removeAttribute("aria-current");
    }
  }

  if (updateHistory && window.location.hash !== entry.link.hash) {
    window.history.pushState({ adminView: entry.link.hash }, "", entry.link.hash);
  }
  if (scrollToTop) window.scrollTo(0, 0);
  if (moveFocus) {
    if (!entry.target.hasAttribute("tabindex")) entry.target.setAttribute("tabindex", "-1");
    entry.target.focus({ preventScroll: true });
  }
}

function syncNavigationShell() {
  const authenticated = !dashboardPanel.hidden;
  const mobile = mobileViewport.matches;
  document.body.classList.toggle("admin-authenticated", authenticated);
  mobileToggle.hidden = !authenticated || !mobile;
  if (!authenticated || !mobile) mobileMenuOpen = false;
  sidebar.classList.toggle("is-open", mobile && mobileMenuOpen);
  sidebar.inert = !authenticated || (mobile && !mobileMenuOpen);
  sidebar.setAttribute("aria-hidden", String(!authenticated || (mobile && !mobileMenuOpen)));
  mobileToggle.setAttribute("aria-expanded", String(mobile && mobileMenuOpen));
  mobileToggle.setAttribute("aria-label", mobileMenuOpen ? "Fermer la navigation" : "Ouvrir la navigation");
  backdrop.hidden = !authenticated || !mobile || !mobileMenuOpen;
  if (authenticated && !activeEntry) setActiveModule(entryForHash());
}

function setMobileMenu(open, { restoreFocus = true } = {}) {
  mobileMenuOpen = Boolean(open && !dashboardPanel.hidden && mobileViewport.matches);
  syncNavigationShell();
  if (!mobileMenuOpen && restoreFocus && mobileViewport.matches && !dashboardPanel.hidden) {
    mobileToggle.focus({ preventScroll: true });
  }
}

function selectModuleFromLocation() {
  setActiveModule(entryForHash(), { scrollToTop: true });
}

mobileToggle.addEventListener("click", () => setMobileMenu(!mobileMenuOpen));
backdrop.addEventListener("click", () => setMobileMenu(false));
sidebar.addEventListener("click", (event) => {
  const link = event.target instanceof Element ? event.target.closest("[data-admin-nav-link]") : null;
  const entry = navEntries.find((candidate) => candidate.link === link);
  if (!entry) return;
  event.preventDefault();
  setActiveModule(entry, { updateHistory: true, moveFocus: true, scrollToTop: true });
  if (mobileViewport.matches) setMobileMenu(false, { restoreFocus: false });
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && mobileMenuOpen) setMobileMenu(false);
});
window.addEventListener("popstate", selectModuleFromLocation);
window.addEventListener("hashchange", selectModuleFromLocation);
mobileViewport.addEventListener("change", syncNavigationShell);
new MutationObserver(syncNavigationShell).observe(dashboardPanel, { attributes: true, attributeFilter: ["hidden"] });

setActiveModule(entryForHash());
syncNavigationShell();
