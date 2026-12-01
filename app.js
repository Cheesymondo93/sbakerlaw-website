/**
 * sbakerlaw.co.uk — S Baker Law Homepage Controller
 * 1. Live regulatory & council fee alert loader (from changelog.json)
 * 2. One-click email copy & mobile navigation toggle
 */

(function () {
  "use strict";

  /* ------------------------------------------------------------------------
     1. LIVE REGULATORY & COUNCIL FEE ALERT LOADER
     ------------------------------------------------------------------------ */
  const alertTextEl = document.getElementById("liveAlertText");

  async function loadLatestAlert() {
    if (!alertTextEl) return;
    try {
      const response = await fetch("changelog.json", { cache: "no-cache" });
      if (!response.ok) return;
      const entries = await response.json();
      if (Array.isArray(entries) && entries.length > 0 && entries[0].headline) {
        alertTextEl.textContent = `${entries[0].headline} (${entries[0].date})`;
      }
    } catch (_) {
      // Keep default status text if offline
    }
  }

  loadLatestAlert();

  /* ------------------------------------------------------------------------
     2. ONE-CLICK EMAIL COPY & MOBILE NAVIGATION DRAWER
     ------------------------------------------------------------------------ */
  const copyToast = document.getElementById("copyToast");
  let toastTimeout = null;

  function showToast(message) {
    if (!copyToast) return;
    copyToast.textContent = message;
    copyToast.classList.add("is-visible");
    window.clearTimeout(toastTimeout);
    toastTimeout = window.setTimeout(() => {
      copyToast.classList.remove("is-visible");
    }, 2200);
  }

  document.querySelectorAll(".copy-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const textToCopy = btn.getAttribute("data-copy") || "contact@sbakerlaw.co.uk";
      try {
        await navigator.clipboard.writeText(textToCopy);
        showToast(`Copied ${textToCopy}`);
      } catch (_) {
        showToast(`Email: ${textToCopy}`);
      }
    });
  });

  const navToggle = document.getElementById("navToggle");
  const primaryNav = document.getElementById("primaryNav");

  if (navToggle && primaryNav) {
    navToggle.addEventListener("click", () => {
      const isOpen = navToggle.getAttribute("aria-expanded") === "true";
      navToggle.setAttribute("aria-expanded", String(!isOpen));
      primaryNav.classList.toggle("is-open", !isOpen);
    });

    document.addEventListener("click", (event) => {
      if (!primaryNav.contains(event.target) && !navToggle.contains(event.target)) {
        navToggle.setAttribute("aria-expanded", "false");
        primaryNav.classList.remove("is-open");
      }
    });
  }
})();
