/**
 * sbakerlaw.co.uk — S Baker Law Homepage Controller
 * One-click email copy & mobile navigation drawer
 */

(function () {
  "use strict";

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
