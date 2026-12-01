/**
 * sbakerlaw.co.uk — S Baker Law Homepage Controller
 * 1. Cross-fading personal photo background engine
 * 2. Live regulatory & council fee alert loader (from changelog.json)
 * 3. One-click email copy & mobile navigation toggle
 */

(function () {
  "use strict";

  /* ------------------------------------------------------------------------
     1. PERSONAL BACKGROUND SLIDES CONFIGURATION
        Save your burgundy bow tie photo as assets/bg/burgundy-bowtie.jpg.
        Add more objects to BG_SLIDES as you capture new workspace photos—
        the slideshow controls in the footer will appear automatically.
     ------------------------------------------------------------------------ */
  const BG_SLIDES = [
    {
      desktop: "assets/bg/burgundy-bowtie.jpg",
      mobile: "assets/bg/burgundy-bowtie.jpg",
      sizeDesktop: "contain",
      sizeTablet: "contain",
      sizeMobile: "135%",
      focalDesktop: "88% 50%",
      focalTablet: "94% 50%",
      focalMobile: "50% 24%"
    }
    /* Example for adding your second photo later:
    ,{
      desktop: "assets/bg/desk-coffee.jpg",
      mobile: "assets/bg/desk-coffee.jpg",
      sizeDesktop: "cover",
      sizeTablet: "cover",
      sizeMobile: "cover",
      focalDesktop: "78% 45%",
      focalMobile: "60% 28%"
    }
    */
  ];

  const SLIDE_INTERVAL_MS = 10000;
  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const isMobileQuery = window.matchMedia("(max-width: 767px)");

  const layerA = document.getElementById("bgLayerA");
  const layerB = document.getElementById("bgLayerB");
  const controlsWrap = document.getElementById("bgControls");
  const counterEl = document.getElementById("bgCounter");
  const toggleBtn = document.getElementById("bgToggleBtn");
  const nextBtn = document.getElementById("bgNextBtn");

  let currentIndex = 0;
  let activeLayer = layerA;
  let inactiveLayer = layerB;
  let isPaused = prefersReducedMotion;
  let timerId = null;

  function getSlideSrc(slide) {
    return isMobileQuery.matches && slide.mobile ? slide.mobile : slide.desktop;
  }

  function applySlideToLayer(layer, slide, onReady) {
    const src = getSlideSrc(slide);
    layer.style.setProperty("--size-desktop", slide.sizeDesktop || "cover");
    layer.style.setProperty("--size-tablet", slide.sizeTablet || slide.sizeDesktop || "cover");
    layer.style.setProperty("--size-mobile", slide.sizeMobile || "cover");
    layer.style.setProperty("--focal-desktop", slide.focalDesktop || "82% 50%");
    layer.style.setProperty("--focal-tablet", slide.focalTablet || "86% 50%");
    layer.style.setProperty("--focal-mobile", slide.focalMobile || "50% 24%");

    const img = new Image();
    img.onload = () => {
      layer.style.backgroundImage = `url("${src}")`;
      if (onReady) onReady();
    };
    img.onerror = () => {
      layer.style.backgroundImage = "none";
      if (onReady) onReady();
    };
    img.src = src;
  }

  function updateCounter() {
    if (!counterEl) return;
    const current = String(currentIndex + 1).padStart(2, "0");
    const total = String(BG_SLIDES.length).padStart(2, "0");
    counterEl.textContent = `Photo ${current} / ${total}`;
  }

  function showSlide(nextIndex) {
    if (!layerA || !layerB || BG_SLIDES.length === 0) return;
    currentIndex = (nextIndex + BG_SLIDES.length) % BG_SLIDES.length;
    const slide = BG_SLIDES[currentIndex];

    applySlideToLayer(inactiveLayer, slide, () => {
      inactiveLayer.classList.add("is-active");
      activeLayer.classList.remove("is-active");

      const temp = activeLayer;
      activeLayer = inactiveLayer;
      inactiveLayer = temp;
      updateCounter();
    });
  }

  function startSlideshow() {
    stopSlideshow();
    if (isPaused || BG_SLIDES.length <= 1) return;
    timerId = window.setInterval(() => {
      showSlide(currentIndex + 1);
    }, SLIDE_INTERVAL_MS);
  }

  function stopSlideshow() {
    if (timerId !== null) {
      window.clearInterval(timerId);
      timerId = null;
    }
  }

  if (layerA && BG_SLIDES.length > 0) {
    applySlideToLayer(layerA, BG_SLIDES[0], () => {
      layerA.classList.add("is-active");
      updateCounter();
    });

    if (BG_SLIDES.length > 1 && controlsWrap) {
      controlsWrap.hidden = false;

      if (toggleBtn) {
        toggleBtn.textContent = isPaused ? "Play" : "Pause";
        toggleBtn.addEventListener("click", () => {
          isPaused = !isPaused;
          toggleBtn.textContent = isPaused ? "Play" : "Pause";
          toggleBtn.setAttribute("aria-label", isPaused ? "Play background slideshow" : "Pause background slideshow");
          if (isPaused) {
            stopSlideshow();
          } else {
            startSlideshow();
          }
        });
      }

      if (nextBtn) {
        nextBtn.addEventListener("click", () => {
          showSlide(currentIndex + 1);
          if (!isPaused) startSlideshow();
        });
      }

      startSlideshow();
    }

    isMobileQuery.addEventListener("change", () => {
      applySlideToLayer(activeLayer, BG_SLIDES[currentIndex]);
    });
  }

  /* ------------------------------------------------------------------------
     2. LIVE REGULATORY & COUNCIL FEE ALERT LOADER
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
     3. ONE-CLICK EMAIL COPY & MOBILE NAVIGATION DRAWER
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
