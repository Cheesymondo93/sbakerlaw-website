/* =========================================================
   S Baker Law: homepage behaviour (vanilla JS, no dependencies)
   ========================================================= */
(function () {
  "use strict";

  /* ---------------- CONFIG ----------------
     focal : where the photo's subject sits (0-1 across, 0-1 down)
     steam : optional. x,y = centre of the coffee surface (0-1 of the photo),
             r = half-width of the cup opening as a fraction of photo width.
     Add more photos by adding lines. Missing files are skipped.            */
  var CONFIG = {
    backgrounds: [
      { src: "assets/bg/mustache-mug.jpg", focal: [0.7186, 0.521], steam: { x: 0.7186, y: 0.521, r: 0.052 } }
      // { src: "assets/bg/bow-tie.jpg" },
      // { src: "assets/bg/fountain-pen.jpg" },
      // { src: "assets/bg/desk-setup.jpg" }
    ],
    slideInterval: 10000,
    changelogUrl: "changelog.json",
    fallbackAlert: { tag: "Notice", text: "HMLR continues migrating council LLC1 searches. Check each authority before ordering.", link: "#tools" }
  };

  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  var isPage = document.body.classList.contains("page-bg");

  /* ---------- toast + clipboard ---------- */
  var toastEl = document.getElementById("toast"), toastTimer;
  function toast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg; toastEl.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove("is-visible"); }, 2200);
  }
  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
    return new Promise(function (resolve, reject) {
      var ta = document.createElement("textarea");
      ta.value = text; ta.setAttribute("readonly", ""); ta.style.cssText = "position:fixed;opacity:0";
      document.body.appendChild(ta); ta.select();
      try { document.execCommand("copy") ? resolve() : reject(); } catch (e) { reject(e); }
      document.body.removeChild(ta);
    });
  }
  document.querySelectorAll("[data-copy]").forEach(function (btn) {
    var original = btn.textContent;
    btn.addEventListener("click", function () {
      var v = btn.getAttribute("data-copy");
      copyText(v).then(function () {
        btn.classList.add("is-copied"); btn.textContent = "Copied";
        toast("Copied " + v);
        setTimeout(function () { btn.classList.remove("is-copied"); btn.textContent = original; }, 2000);
      }).catch(function () { toast("Couldn't copy. Please select the address manually."); });
    });
  });

  /* ---------- header, mobile nav, reference dropdown ---------- */
  var header = document.querySelector(".site-header");
  function onScroll() { if (header) header.classList.toggle("is-scrolled", window.scrollY > 8); }
  window.addEventListener("scroll", onScroll, { passive: true }); onScroll();

  var navToggle = document.querySelector(".nav-toggle"), nav = document.getElementById("site-nav");
  var dropBtn = document.querySelector(".nav__drop-btn");
  function closeNav() { if (nav) { nav.classList.remove("is-open"); navToggle && navToggle.setAttribute("aria-expanded", "false"); } }
  function closeDrop() { dropBtn && dropBtn.setAttribute("aria-expanded", "false"); }
  if (navToggle && nav) navToggle.addEventListener("click", function () {
    var o = nav.classList.toggle("is-open"); navToggle.setAttribute("aria-expanded", String(o));
  });
  if (dropBtn) dropBtn.addEventListener("click", function (e) {
    e.stopPropagation();
    dropBtn.setAttribute("aria-expanded", String(dropBtn.getAttribute("aria-expanded") !== "true"));
  });
  document.addEventListener("click", function (e) { if (!e.target.closest(".nav__drop")) closeDrop(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") { closeDrop(); closeNav(); } });

  document.querySelectorAll("a[data-scroll]").forEach(function (a) {
    a.addEventListener("click", function (e) {
      var t = document.querySelector(a.getAttribute("href")); if (!t) return;
      e.preventDefault(); closeNav();
      t.scrollIntoView({ behavior: reduceMotion.matches ? "auto" : "smooth", block: "start" });
    });
  });

  /* ---------- menu hint line ---------- */
  var hint = document.getElementById("menu-hint");
  if (hint) {
    var base = hint.textContent, swapTimer;
    var setHint = function (txt) {
      if (hint.textContent === txt) return;
      hint.classList.add("is-swap"); clearTimeout(swapTimer);
      swapTimer = setTimeout(function () { hint.textContent = txt; hint.classList.remove("is-swap"); }, 130);
    };
    document.querySelectorAll(".menu__list a").forEach(function (a) {
      var on = function () { setHint(a.getAttribute("data-hint") || base); };
      a.addEventListener("mouseenter", on); a.addEventListener("focus", on);
    });
    var list = document.querySelector(".menu__list");
    if (list) list.addEventListener("mouseleave", function () { setHint(base); });
  }

  /* ---------- entrance reveal ---------- */
  if (!reduceMotion.matches) {
    var els = document.querySelectorAll(".alert, .menu__list li, .menu__hint, .page > *");
    if ("IntersectionObserver" in window) {
      var io = new IntersectionObserver(function (en) {
        en.forEach(function (x) { if (x.isIntersecting) { x.target.classList.add("is-in"); io.unobserve(x.target); } });
      });
      els.forEach(function (el, i) { el.classList.add("reveal"); el.style.transitionDelay = Math.min(i, 12) * 60 + "ms"; io.observe(el); });
    }
  }

  /* =========================================================
     Background slideshow + steam
     ========================================================= */
  var layers = document.querySelectorAll(".bg__slide");
  var canvas = document.getElementById("steam");
  var controls = document.querySelector(".bg-controls");
  var pauseBtn = document.getElementById("bg-pause"), nextBtn = document.getElementById("bg-next");
  var slides = [], current = null, front = 0, index = -1, busy = false, timer = null, userPaused = false;
  var layerSlide = [null, null];

  function load(def) {
    return new Promise(function (resolve) {
      var img = new Image();
      img.onload = function () {
        def.w = img.naturalWidth; def.h = img.naturalHeight;
        (img.decode ? img.decode() : Promise.resolve()).then(function () { resolve(def); }, function () { resolve(def); });
      };
      img.onerror = function () { resolve(null); };
      img.src = def.src;
    });
  }

  /* Where does the photo land on screen under `cover`, with its subject
     placed at a chosen spot? Returns scale + offsets in CSS px. */
  function geometry(s) {
    var vw = window.innerWidth, vh = window.innerHeight;
    var focal = s.focal || [0.7, 0.5];
    var wide = vw > 860;
    var tx = wide ? 0.72 : 0.62, ty = wide ? 0.5 : 0.78;
    if (s.steam && wide) ty = 0.52;
    var sc = Math.max(vw / s.w, vh / s.h), iw = s.w * sc, ih = s.h * sc;
    function pos(t, f, view, size) {
      var d = view - size; if (Math.abs(d) < 1) return 0;
      var o = t * view - f * size;            // desired offset
      return Math.min(0, Math.max(d, o));       // clamp so photo still covers
    }
    return { sc: sc, iw: iw, ih: ih, ox: pos(tx, focal[0], vw, iw), oy: pos(ty, focal[1], vh, ih) };
  }
  function place(layer, s) {
    var g = geometry(s);
    layers[layer].style.backgroundSize = g.iw + "px " + g.ih + "px";
    layers[layer].style.backgroundPosition = g.ox + "px " + g.oy + "px";
    layerSlide[layer] = s;
  }

  function show(i) {
    if (busy || !slides.length) return Promise.resolve();
    busy = true;
    var s = slides[i], back = 1 - front;
    layers[back].style.backgroundImage = 'url("' + s.src + '")';
    place(back, s);
    void layers[back].offsetWidth;
    layers[back].classList.add("is-active");
    layers[front].classList.remove("is-active");
    front = back; index = i; current = s;
    steam.setSlide(s);
    busy = false;
    return Promise.resolve();
  }
  function next() { return show((index + 1) % slides.length); }
  function canAuto() { return !userPaused && !reduceMotion.matches && !document.hidden && slides.length > 1; }
  function schedule() {
    clearInterval(timer); timer = null;
    if (canAuto()) timer = setInterval(next, CONFIG.slideInterval);
    if (pauseBtn) {
      pauseBtn.setAttribute("aria-pressed", String(!timer));
      pauseBtn.setAttribute("aria-label", timer ? "Pause background photos" : "Play background photos");
    }
  }

  /* ---------- steam ---------- */
  var steam = (function () {
    var ctx = canvas && canvas.getContext ? canvas.getContext("2d") : null;
    var sprites = [], parts = [], src = null, g = null;
    var running = false, last = 0, spawnAcc = 0, dpr = 1;

    function makeSprites() {
      for (var k = 0; k < 5; k++) {
        var c = document.createElement("canvas"); c.width = c.height = 128;
        var x = c.getContext("2d");
        // a soft wisp: a handful of overlapping blurred puffs
        for (var n = 0; n < 7; n++) {
          var px = 64 + (Math.random() - .5) * 52, py = 64 + (Math.random() - .5) * 52, r = 26 + Math.random() * 30;
          var gr = x.createRadialGradient(px, py, 0, px, py, r);
          gr.addColorStop(0, "rgba(236,230,218,.55)"); gr.addColorStop(.5, "rgba(236,230,218,.18)"); gr.addColorStop(1, "rgba(236,230,218,0)");
          x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
        }
        sprites.push(c);
      }
    }

    function resize() {
      if (!ctx) return;
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(window.innerWidth * dpr);
      canvas.height = Math.round(window.innerHeight * dpr);
      if (src) g = geometry(src);
    }

    function spawn(age) {
      var u = src.steam;
      parts.push({
        // spawn across the coffee surface (units: photo pixels)
        x: (Math.random() * 2 - 1) * u.r * src.w * 0.75,
        y: (Math.random() - .5) * u.r * src.w * 0.12,
        life: 9 + Math.random() * 5,
        age: age || 0,
        rise: 34 + Math.random() * 22,           // photo px / second
        size0: 70 + Math.random() * 40, size1: 230 + Math.random() * 120,
        amp: 18 + Math.random() * 32, freq: .35 + Math.random() * .35, ph: Math.random() * 6.283,
        drift: 4 + Math.random() * 10,
        peak: .11 + Math.random() * .08,
        rot: Math.random() * 6.283, spin: (Math.random() - .5) * .12,
        sp: sprites[(Math.random() * sprites.length) | 0]
      });
    }

    function step(dt) {
      for (var i = parts.length - 1; i >= 0; i--) {
        var p = parts[i]; p.age += dt; p.rot += p.spin * dt;
        if (p.age >= p.life) parts.splice(i, 1);
      }
      spawnAcc += dt * 3.4;
      while (spawnAcc >= 1) { spawnAcc -= 1; spawn(0); }
    }

    function draw() {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (!src || !src.steam) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      var u = src.steam, sc = g.sc;
      var bx = g.ox + u.x * src.w * sc, by = g.oy + u.y * src.h * sc;
      for (var i = 0; i < parts.length; i++) {
        var p = parts[i], t = p.age / p.life;
        var a = p.peak * Math.min(1, t / .18) * Math.pow(1 - t, 1.4);   // fade in, long fade out
        if (a < .002) continue;
        var size = (p.size0 + (p.size1 - p.size0) * Math.sqrt(t)) * sc;
        var sway = Math.sin(p.age * p.freq + p.ph) * p.amp * (.4 + t * 1.2);
        var x = bx + (p.x + sway + p.drift * p.age) * sc;
        var y = by + (p.y - p.rise * p.age) * sc;
        ctx.globalAlpha = a;
        ctx.save(); ctx.translate(x, y); ctx.rotate(p.rot);
        ctx.drawImage(p.sp, -size / 2, -size / 2, size, size);
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    }

    function frame(now) {
      if (!running) return;
      var dt = Math.min(.05, (now - last) / 1000); last = now;
      step(dt); draw();
      requestAnimationFrame(frame);
    }
    function start() { if (running || !ctx) return; running = true; last = performance.now(); requestAnimationFrame(frame); }
    function stop() { running = false; }

    function setSlide(s) {
      if (!ctx) return;
      if (s.steam) {
        src = s; g = geometry(s);
        if (!parts.length) { for (var t = 0; t < 13; t += .3) { spawn(t); } }   // pre-warm so steam is already rising
        canvas.classList.add("is-on");
        if (reduceMotion.matches) { draw(); stop(); } else start();
      } else {
        canvas.classList.remove("is-on");
        setTimeout(function () { if (current === s || !current || !current.steam) { stop(); parts.length = 0; } }, 2600);
      }
    }

    if (ctx) { makeSprites(); resize(); }
    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) stop(); else if (current && current.steam && !reduceMotion.matches) start();
    });
    if (reduceMotion.addEventListener) reduceMotion.addEventListener("change", function () {
      if (reduceMotion.matches) stop(); else if (current && current.steam) start();
    });
    return { setSlide: setSlide, resize: resize };
  })();

  window.addEventListener("resize", function () {
    layerSlide.forEach(function (s, i) { if (s) place(i, s); });
  });

  if (layers.length >= 2) {
    if (pauseBtn) pauseBtn.addEventListener("click", function () {
      if (timer) userPaused = true; else { userPaused = false; if (reduceMotion.matches) toast("Autoplay is off because reduced motion is enabled"); }
      schedule();
    });
    if (nextBtn) nextBtn.addEventListener("click", function () { next(); schedule(); });
    document.addEventListener("visibilitychange", schedule);

    var defs = isPage ? CONFIG.backgrounds.slice(0, 1) : CONFIG.backgrounds;
    Promise.all(defs.map(function (d) { return load(Object.assign({}, d)); })).then(function (res) {
      slides = res.filter(Boolean);
      if (!slides.length) { if (controls) controls.classList.add("is-hidden"); return; }
      if (slides.length < 2 && controls) controls.classList.add("is-hidden");
      show(0); schedule();
    });
  }

  /* ---------- live alert ---------- */
  var pill = document.getElementById("alert-pill");
  if (pill) {
    var tagEl = document.getElementById("alert-tag"), textEl = document.getElementById("alert-text");
    var render = function (e) {
      tagEl.textContent = e.tag || "Update"; textEl.textContent = e.text || "";
      pill.setAttribute("href", e.link || "#tools");
    };
    var ctrl = "AbortController" in window ? new AbortController() : null;
    var to = setTimeout(function () { ctrl && ctrl.abort(); }, 4000);
    fetch(CONFIG.changelogUrl, { cache: "no-cache", signal: ctrl ? ctrl.signal : undefined })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (d) {
        var list = Array.isArray(d) ? d : (d.entries || []), today = new Date().toISOString().slice(0, 10);
        var live = list.filter(function (e) { return e && e.text && (!e.expires || e.expires >= today); })
                       .sort(function (a, b) { return (b.date || "").localeCompare(a.date || ""); });
        render(live[0] || CONFIG.fallbackAlert);
      })
      .catch(function () { render(CONFIG.fallbackAlert); })
      .then(function () { clearTimeout(to); });
  }

  var y = document.getElementById("year"); if (y) y.textContent = new Date().getFullYear();
})();
