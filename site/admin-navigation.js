const dashboardPanel = document.querySelector("#dashboard-panel");
const sidebar = document.querySelector("#admin-navigation");
const mobileToggle = document.querySelector("#admin-mobile-nav-toggle");
const backdrop = document.querySelector("#admin-navigation-backdrop");
const mobileViewport = window.matchMedia("(max-width: 960px)");
const navLinks = [...sidebar.querySelectorAll("[data-admin-nav-link]")];
let mobileMenuOpen = false;
let scrollFrame = 0;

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
  if (authenticated) updateCurrentLink();
}

function setMobileMenu(open) {
  mobileMenuOpen = Boolean(open && !dashboardPanel.hidden && mobileViewport.matches);
  syncNavigationShell();
  if (!mobileMenuOpen && mobileViewport.matches && !dashboardPanel.hidden) mobileToggle.focus({ preventScroll: true });
}

function updateCurrentLink() {
  let currentLink = navLinks[0] || null;
  let currentTop = -Infinity;
  for (const link of navLinks) {
    const target = document.getElementById(decodeURIComponent(link.hash.slice(1)));
    if (!target || target.getClientRects().length === 0) continue;
    const top = target.getBoundingClientRect().top;
    if (top <= 132 && top > currentTop) {
      currentLink = link;
      currentTop = top;
    }
  }
  for (const link of navLinks) {
    if (link === currentLink) {
      link.setAttribute("aria-current", "location");
      link.closest(".admin-sidebar__group")?.setAttribute("open", "");
    } else {
      link.removeAttribute("aria-current");
    }
  }
}

mobileToggle.addEventListener("click", () => setMobileMenu(!mobileMenuOpen));
backdrop.addEventListener("click", () => setMobileMenu(false));
sidebar.addEventListener("click", (event) => {
  if (event.target.closest("[data-admin-nav-link]") && mobileViewport.matches) setMobileMenu(false);
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && mobileMenuOpen) setMobileMenu(false);
});
window.addEventListener("scroll", () => {
  if (scrollFrame) return;
  scrollFrame = window.requestAnimationFrame(() => {
    scrollFrame = 0;
    updateCurrentLink();
  });
}, { passive: true });
mobileViewport.addEventListener("change", syncNavigationShell);
new MutationObserver(syncNavigationShell).observe(dashboardPanel, { attributes: true, attributeFilter: ["hidden"] });
syncNavigationShell();
updateCurrentLink();
