/* =========================================================
   S Baker Law | one-question-at-a-time forms
   Turns <fieldset class="step"> blocks inside a form into a
   sequence: one open question, answered ones folded into a
   single summary line with a "Change" link.
   Nothing here stores or sends anything.
   ========================================================= */
(function () {
  "use strict";

  var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function txt(el) { return el ? el.textContent.replace(/\s+/g, " ").trim() : ""; }

  function ukDate(v) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || "");
    if (!m) return v;
    var d = new Date(+m[1], +m[2] - 1, +m[3]);
    return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  }

  function visible(el, root) {
    for (var n = el; n && n !== root; n = n.parentElement) if (n.hidden) return false;
    return true;
  }

  /* Default summary: what a person would read back aloud. */
  function moneyTotal(step) {
    var t = 0;
    step.querySelectorAll(".f-money input").forEach(function (i) {
      if (!visible(i, step) || i.disabled || i.parentNode.querySelector(".f-suffix")) return;
      var n = parseFloat(String(i.value).replace(/[£,\s]/g, ""));
      if (isFinite(n)) t += n;
    });
    return t;
  }

  function summarise(step) {
    var parts = [], seen = {};
    if (step.hasAttribute("data-sum-money")) {
      var t = moneyTotal(step);
      return t ? "£" + t.toLocaleString("en-GB", { maximumFractionDigits: 2 }) + " " + step.getAttribute("data-sum-money") : (step.getAttribute("data-empty") || "£0");
    }
    step.querySelectorAll("input, select, textarea").forEach(function (i) {
      if (!visible(i, step) || i.disabled || i.type === "hidden" || i.closest(".step__bar")) return;
      var lab = i.closest("label");
      var short = i.getAttribute("data-short");
      if (i.type === "radio") {
        if (i.checked && !seen[i.name]) { seen[i.name] = 1; parts.push(short || txt(lab && lab.querySelector("span")) || i.value); }
      } else if (i.type === "checkbox") {
        if (i.checked) parts.push(short || txt(lab && lab.querySelector("span")) || i.value);
      } else {
        var v = i.tagName === "SELECT" ? txt(i.options[i.selectedIndex]) : String(i.value).trim();
        if (i.type === "date") v = ukDate(v);
        if (!v || (i.hasAttribute("data-skip-zero") && /^0$/.test(v))) return;
        var name = short === "-" ? "" : short || txt(lab && lab.querySelector(".f-label")) || i.getAttribute("aria-label") || "";
        if (i.closest(".f-money")) v = "£" + v;
        parts.push(name ? name + " " + v : v);
      }
    });
    return parts.length ? parts.join(" · ") : (step.getAttribute("data-empty") || "None");
  }

  function Steps(form, opts) {
    opts = opts || {};
    var steps = Array.prototype.slice.call(form.querySelectorAll(".step"));
    var done = {}, current = null, complete = false;
    var counter = document.createElement("p");
    counter.className = "steps__count";
    counter.setAttribute("aria-live", "polite");
    form.insertBefore(counter, form.firstChild);

    steps.forEach(function (s, i) {
      s.id = s.id || form.id + "-step-" + i;
      var legend = s.querySelector("legend");
      var body = document.createElement("div");
      body.className = "step__body";
      while (legend.nextSibling) body.appendChild(legend.nextSibling);
      s.appendChild(body);

      var sum = document.createElement("div");
      sum.className = "step__sum";
      sum.innerHTML = '<span class="step__q"></span><span class="step__a"></span><button type="button" class="step__change">Change</button>';
      sum.querySelector(".step__q").textContent = s.getAttribute("data-label") || txt(legend);
      s.insertBefore(sum, legend);

      var bar = document.createElement("div");
      bar.className = "step__bar";
      bar.innerHTML = '<p class="step__err" role="alert" hidden></p><button type="button" class="step__next">Continue</button>';
      body.appendChild(bar);

      sum.querySelector(".step__change").addEventListener("click", function () { open(s, true); });
      bar.querySelector(".step__next").addEventListener("click", function () { next(s); });
      body.addEventListener("keydown", function (e) {
        if (e.key === "Enter" && e.target.tagName === "INPUT" && e.target.type !== "checkbox" && e.target.type !== "radio") { e.preventDefault(); next(s); }
      });
      if (s.hasAttribute("data-auto")) {
        body.addEventListener("click", function (e) {
          var r = e.target.closest("label") && e.target.closest("label").querySelector("input[type=radio]");
          if (r) setTimeout(function () { next(s); }, 160);
        });
      }
    });

    function live() { return steps.filter(function (s) { return !s.hidden; }); }

    function valid(s) {
      var bad = null;
      s.querySelectorAll("input[required], select[required]").forEach(function (i) {
        if (!bad && visible(i, s) && !String(i.value).trim()) bad = i;
      });
      var check = opts.validate && opts.validate(s);
      var err = s.querySelector(".step__err");
      var msg = bad ? (bad.getAttribute("data-required") || "Please answer this before moving on.") : (check || "");
      err.textContent = msg;
      err.hidden = !msg;
      if (bad) bad.focus();
      return !msg;
    }

    function paint() {
      var L = live();
      steps.forEach(function (s) {
        var st = s === current ? "open" : done[s.id] ? "done" : "todo";
        s.setAttribute("data-state", st);
        if (st === "done") s.querySelector(".step__a").textContent = (opts.summary && opts.summary(s)) || summarise(s);
        var nb = s.querySelector(".step__next");
        nb.textContent = complete || L.indexOf(s) === L.length - 1 ? (s.getAttribute("data-finish") || opts.finish || "Show the results") : "Continue";
      });
      var ix = L.indexOf(current);
      if (current) current.insertBefore(counter, current.querySelector("legend"));
      counter.textContent = current ? "Question " + (ix + 1) + " of " + L.length : "";
      counter.hidden = !current;
      form.classList.toggle("is-complete", complete);
    }

    function goTo(el) {
      el.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
    }

    function open(s, scroll) {
      if (current && current !== s && !done[current.id]) { /* leave unanswered step as it was */ }
      current = s;
      paint();
      var f = s.querySelector(".step__body input:not([type=hidden]):not(:disabled), .step__body select, .step__body textarea");
      if (scroll !== false) goTo(s);
      if (f) setTimeout(function () { try { f.focus({ preventScroll: true }); } catch (e) { f.focus(); } }, reduced ? 0 : 320);
    }

    function next(s) {
      if (!valid(s)) return;
      done[s.id] = true;
      var L = live(), after = L.slice(L.indexOf(s) + 1).concat(L.slice(0, L.indexOf(s)));
      var n = null;
      for (var i = 0; i < after.length; i++) if (!done[after[i].id]) { n = after[i]; break; }
      if (n) { open(n); return; }
      current = null;
      var first = !complete;
      complete = true;
      paint();
      if (opts.onComplete) opts.onComplete(first);
      if (opts.results) { opts.results.hidden = false; goTo(opts.results); }
    }

    function refresh() {
      if (current && current.hidden) current = null;
      paint();
    }

    form.addEventListener("input", function () { setTimeout(refresh, 0); });
    form.addEventListener("change", function () { setTimeout(refresh, 0); });

    var api = {
      refresh: refresh,
      /* mark every live step answered, e.g. when reopening a saved file */
      finish: function () { live().forEach(function (s) { done[s.id] = true; }); current = null; complete = true; paint(); if (opts.results) opts.results.hidden = false; },
      restart: function () { done = {}; complete = false; if (opts.results) opts.results.hidden = true; open(live()[0], false); },
      isComplete: function () { return complete; }
    };

    if (opts.results) opts.results.hidden = true;
    setTimeout(function () { if (!current && !complete) { current = live()[0]; paint(); } }, 0);
    return api;
  }

  Steps.moneyTotal = moneyTotal;
  window.Steps = Steps;
})();
