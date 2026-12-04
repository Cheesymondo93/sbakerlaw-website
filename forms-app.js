/* =========================================================
   S Baker Law | Protocol forms: wizard engine + PDF export
   Runs entirely in the browser. Uses self-hosted pdf-lib.
   ========================================================= */
(function () {
  "use strict";

  var FORMS = window.PF_FORMS, ORDER = ["TA6", "TA7", "TA10"];
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return [].slice.call((r || document).querySelectorAll(s)); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  /* ---------------------------------------------------------
     State. Everything lives in memory only: nothing is stored or sent.
     --------------------------------------------------------- */
  var LS_THEME = "sbl_theme";
  var state = { view: "home", formId: null, stepId: null, common: {}, answers: { TA6: {}, TA7: {}, TA10: {} }, pos: {}, seen: { TA6: {}, TA7: {}, TA10: {} },
    files: {}, orig: { TA6: {}, TA7: {}, TA10: {} }, dirty: {}, prefilled: {}, slotMsg: {} };
  var lsGet = function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } };
  var lsSet = function (k, v) { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } };
  function persist() { /* intentionally empty: answers are never stored */ }

  /* ---------------------------------------------------------
     Answer access + logic
     --------------------------------------------------------- */
  function merged(id) { return Object.assign({}, state.common, state.answers[id]); }
  function setAns(key, val) {
    var bag = key.indexOf("c_") === 0 ? state.common : state.answers[state.formId];
    state.dirty[key] = true;
    if (val === undefined || val === null || val === "" || (Array.isArray(val) && !val.length)) delete bag[key]; else bag[key] = val;
  }
  function fieldOf(f, id) { if (!f) return null; if (typeof f === "string") return f; return f.fieldBy ? (f.fieldBy[id] || null) : null; }
  function ctrlVisible(c, a, id) { return (!c.only || c.only.indexOf(id) > -1) && (!c.show || c.show(a)); }
  function visibleControls(ctrls, a, id, out) {
    out = out || [];
    ctrls.forEach(function (c) {
      if (!ctrlVisible(c, a, id)) return;
      if (c.kind === "group") visibleControls(c.controls, a, id, out); else out.push(c);
    });
    return out;
  }
  function activeSteps(id) { var a = merged(id); return FORMS[id].steps.filter(function (s) { return !s.when || s.when(a); }); }
  function has(v) { return v !== undefined && v !== null && String(v).trim() !== ""; }
  function needed(c) { return !(c.kind === "note" || c.opt); }
  function answered(c, a) {
    switch (c.kind) {
      case "choice": return has(a[c.key]);
      case "multi": return (a[c.key] || []).length > 0;
      case "text": case "area": return has(a[c.key]) || !!a[c.key + "__u"];
      case "items": return c.items.every(function (it) { return it.other || has(a[c.key + "." + it.id]); });
      default: return true;
    }
  }
  function anyAnswered(c, a) {
    if (c.kind === "items") return c.items.some(function (it) { return has(a[c.key + "." + it.id]); });
    if (c.kind === "note") return false;
    return answered(c, a);
  }
  function stepInfo(id, s) {
    var a = merged(id), vc = visibleControls(s.controls, a, id), nd = vc.filter(needed);
    var allDone = nd.every(function (c) { return answered(c, a); });
    var any = vc.some(function (c) { return anyAnswered(c, a); });
    var onlyOptional = nd.length === 0 && vc.some(function (c) { return c.kind !== "note"; });
    var infoOnly = vc.every(function (c) { return c.kind === "note"; });
    var seen = !!state.seen[id][s.id];
    return { done: allDone && (nd.length > 0 || infoOnly || seen || any), attention: nd.length > 0 && !allDone, any: any, onlyOptional: onlyOptional };
  }
  function progressOf(id) {
    var steps = activeSteps(id), done = 0, attn = 0;
    steps.forEach(function (s) { var i = stepInfo(id, s); if (i.done) done++; if (i.attention) attn++; });
    return { total: steps.length, done: done, attention: attn, pct: steps.length ? Math.round(done / steps.length * 100) : 0 };
  }

  /* ---------------------------------------------------------
     Theme
     --------------------------------------------------------- */
  function applyTheme(t) {
    document.documentElement.setAttribute("data-theme", t);
    var m = document.querySelector('meta[name="theme-color"]'); if (m) m.setAttribute("content", t === "light" ? "#f5f2ea" : "#050505");
    var b = $("#theme-toggle"); if (b) { b.setAttribute("aria-pressed", String(t === "light")); b.setAttribute("aria-label", t === "light" ? "Switch to dark mode" : "Switch to light mode"); }
  }
  var savedTheme = lsGet(LS_THEME);
  var theme = savedTheme || (window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark");
  applyTheme(theme);

  /* ---------------------------------------------------------
     Rendering helpers
     --------------------------------------------------------- */
  var app = $("#app");
  var ICON = {
    info: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.5v.01"/></svg>',
    doc: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h7l4 4v14H7zM14 3v4h4"/></svg>',
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    arrow: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
    back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>',
    dl: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 11l5 5 5-5M5 20h14"/></svg>'
  };

  function boundariesFigure() {
    return '<figure class="figure" aria-label="Diagram showing left, right, rear and front boundaries of a plot, viewed from the road">' +
      '<svg viewBox="0 0 320 210" role="img" aria-hidden="true">' +
      '<rect x="60" y="22" width="200" height="140" rx="3" class="f-plot"/>' +
      '<rect x="120" y="58" width="80" height="62" rx="3" class="f-house"/><text x="160" y="94" text-anchor="middle" class="f-t">Property</text>' +
      '<rect x="20" y="176" width="280" height="22" class="f-road"/><text x="160" y="191" text-anchor="middle" class="f-t2">Road</text>' +
      '<text x="160" y="14" text-anchor="middle" class="f-l">(c) Rear</text>' +
      '<text x="160" y="173" text-anchor="middle" class="f-l">(d) Front</text>' +
      '<text x="56" y="96" text-anchor="end" class="f-l">(a) Left</text>' +
      '<text x="264" y="96" text-anchor="start" class="f-l">(b) Right</text>' +
      '</svg><figcaption>Imagine standing in the road, looking at the property.</figcaption></figure>';
  }

  function optBtn(c, o, a) {
    var sel = c.kind === "multi" ? (a[c.key] || []).indexOf(o.v) > -1 : a[c.key] === o.v;
    return '<button type="button" class="opt" data-act="' + (c.kind === "multi" ? "toggle" : "choose") + '" data-key="' + esc(c.key) + '" data-val="' + esc(o.v) + '" aria-pressed="' + sel + '"><span class="opt__tick" aria-hidden="true">' + ICON.check + "</span>" + esc(o.l) + "</button>";
  }

  function renderControl(c, a, id) {
    if (!ctrlVisible(c, a, id)) return "";
    if (c.kind === "group") {
      return '<fieldset class="row-group"><legend>' + esc(c.label) + "</legend>" + c.controls.map(function (x) { return renderControl(x, a, id); }).join("") + "</fieldset>";
    }
    if (c.kind === "note") return '<p class="note-line">' + ICON.info + "<span>" + esc(c.text) + "</span></p>";

    if (c.kind === "choice" || c.kind === "multi") {
      var v = c.variant || "cards", cls = "choice choice--" + v + (c.label && v === "seg" ? " choice--row" : "");
      var head = c.label && v !== "docs" ? '<span class="choice__label" id="lb-' + esc(c.key) + '">' + esc(c.label) + "</span>" : "";
      if (v === "docs") head = '<span class="choice__label choice__label--doc" id="lb-' + esc(c.key) + '">' + ICON.doc + "<span>" + (c.label ? esc(c.label) : "Supporting document") + "</span></span>";
      var hint = c.hint ? '<p class="hint">' + esc(c.hint) + "</p>" : "";
      return '<div class="' + cls + '" role="group" aria-labelledby="lb-' + esc(c.key) + '">' + head + '<div class="choice__opts">' + c.options.map(function (o) { return optBtn(c, o, a); }).join("") + "</div>" + hint + "</div>";
    }

    if (c.kind === "text" || c.kind === "area") {
      var val = a[c.key] || "", unk = !!a[c.key + "__u"];
      var lab = '<label class="field__label" for="f-' + esc(c.key) + '">' + esc(c.label) + (needed(c) ? "" : ' <span class="opt-tag">optional</span>') + "</label>";
      var attrs = ' id="f-' + esc(c.key) + '" data-in="' + esc(c.key) + '"' + (c.ph ? ' placeholder="' + esc(c.ph) + '"' : "") + (c.maxLength ? ' maxlength="' + c.maxLength + '"' : "") + (unk ? " disabled" : "") + (c.upper ? ' autocapitalize="characters" data-upper="1"' : "") + (c.num ? ' inputmode="numeric" data-num="1"' : "");
      var input = c.kind === "area" ? "<textarea" + attrs + ' rows="' + (c.rows || 4) + '">' + esc(val) + "</textarea>" : '<input type="' + (c.type || "text") + '"' + attrs + ' value="' + esc(val) + '" autocomplete="off">';
      var unkBtn = c.unknown ? '<button type="button" class="opt opt--small" data-act="unk" data-key="' + esc(c.key) + '" aria-pressed="' + unk + '"><span class="opt__tick" aria-hidden="true">' + ICON.check + "</span>Not known</button>" : "";
      return '<div class="field">' + lab + '<div class="field__row">' + input + unkBtn + "</div>" + (c.hint ? '<p class="hint">' + esc(c.hint) + "</p>" : "") + "</div>";
    }

    if (c.kind === "items") return renderItems(c, a);
    return "";
  }

  function renderItems(c, a) {
    var shown = Math.max(a[c.key + "#n"] || 1, 1);
    var others = c.items.filter(function (i) { return i.other; });
    others.forEach(function (o, idx) { if (has(a[c.key + "." + o.id]) || has(a[c.key + "." + o.id + ".desc"])) shown = Math.max(shown, idx + 1); });
    var html = '<div class="items">';
    var hasRegular = c.items.some(function (i) { return !i.other; });
    if (hasRegular) {
      html += '<div class="items__tools"><span>Fill the blanks with:</span>' +
        '<button type="button" class="chip" data-act="fill" data-key="' + esc(c.key) + '" data-val="inc">Included</button>' +
        '<button type="button" class="chip" data-act="fill" data-key="' + esc(c.key) + '" data-val="none">None</button></div>';
    }
    var oi = 0;
    c.items.forEach(function (it) {
      if (it.other) { oi++; if (oi > shown) return; }
      var k = c.key + "." + it.id, v = a[k], isEx = v === "exc";
      var choices = [["inc", "Included"], ["exc", "Excluded"]]; if (!it.other) choices.push(["none", "None"]);
      html += '<div class="item' + (it.other ? " item--other" : "") + '" data-item="' + esc(k) + '">';
      if (it.other) {
        html += '<div class="item__desc"><label class="field__label" for="f-' + esc(k) + '-d">' + esc(it.descLabel || "What is it?") + ' <span class="opt-tag">' + esc(it.label) + "</span></label>" +
          '<input type="text" id="f-' + esc(k) + '-d" data-in="' + esc(k) + '.desc" value="' + esc(a[k + ".desc"] || "") + '" autocomplete="off"></div>';
      } else {
        html += '<div class="item__name" id="lb-' + esc(k) + '">' + esc(it.label) + "</div>";
      }
      html += '<div class="item__opts" role="group" aria-labelledby="lb-' + esc(k) + '"' + (it.other ? ' aria-label="' + esc(it.label) + '"' : "") + ">" +
        choices.map(function (ch) { return '<button type="button" class="opt opt--small" data-act="choose" data-key="' + esc(k) + '" data-val="' + ch[0] + '" aria-pressed="' + (v === ch[0]) + '"><span class="opt__tick" aria-hidden="true">' + ICON.check + "</span>" + ch[1] + "</button>"; }).join("") + "</div>";
      if (it.fit && (v === "inc" || v === "exc")) {
        var f = a[k + ".fit"];
        html += '<div class="item__fit" role="group" aria-label="Fitted or free-standing"><span>Is it:</span>' +
          [["fitted", "Fitted"], ["free", "Free-standing"]].map(function (ch) { return '<button type="button" class="chip" data-act="choose" data-key="' + esc(k + ".fit") + '" data-val="' + ch[0] + '" aria-pressed="' + (f === ch[0]) + '">' + ch[1] + "</button>"; }).join("") + "</div>";
      }
      if (isEx) html += '<div class="item__price"><label for="f-' + esc(k) + '-p">Offer it to the buyer for <span class="opt-tag">optional</span></label><span class="money"><i>£</i><input type="text" inputmode="decimal" id="f-' + esc(k) + '-p" data-in="' + esc(k) + '.price" data-money="1" value="' + esc(a[k + ".price"] || "") + '" placeholder="0" autocomplete="off"></span></div>';
      if (v) {
        var hasCom = has(a[k + ".com"]), open = hasCom || a[k + ".comopen"];
        if (open) html += '<div class="item__com"><label for="f-' + esc(k) + '-c">Comment <span class="opt-tag">optional</span></label><input type="text" id="f-' + esc(k) + '-c" data-in="' + esc(k) + '.com" value="' + esc(a[k + ".com"] || "") + '" autocomplete="off"></div>';
        else html += '<button type="button" class="linkbtn" data-act="com" data-key="' + esc(k) + '">+ Add a comment</button>';
      }
      html += "</div>";
    });
    if (shown < others.length) html += '<button type="button" class="btn btn--ghost btn--small" data-act="more" data-key="' + esc(c.key) + '" data-n="' + (shown + 1) + '">+ Add another item</button>';
    return html + "</div>";
  }

  /* ---------------------------------------------------------
     Views
     --------------------------------------------------------- */
  function setView(v) { state.view = v; render(); window.scrollTo(0, 0); var h = $("#view-title"); if (h) h.focus({ preventScroll: true }); }

  function render() {
    document.body.setAttribute("data-view", state.view);
    if (state.view === "home") renderHome();
    else if (state.view === "wizard") renderWizard();
    else if (state.view === "review") renderReview();
  }

  /* ---- Home ---- */
  var NAMES = { TA6: "TA6 Property Information Form", TA7: "TA7 Leasehold Information Form", TA10: "TA10 Fittings and Contents Form" };
  function statusLabel(id) {
    var p = progressOf(id), n = Object.keys(state.answers[id]).length + Object.keys(state.common).length;
    if (!n) return { t: "Loaded. Ready to start", cta: "Start", pct: 0 };
    if (p.attention === 0 && p.pct >= 100) return { t: "Ready to download", cta: "Review & download", pct: 100 };
    return { t: p.pct + "% complete", cta: "Continue", pct: p.pct };
  }
  function renderHome() {
    var any = ORDER.some(function (id) { return state.files[id]; });
    var cards = ORDER.map(function (id) {
      var F = FORMS[id], f = state.files[id], opt = id === "TA7", msg = state.slotMsg[id];
      var head = '<div class="card__top"><span class="card__code">' + F.code + "</span>" + (opt ? '<span class="card__tag">Optional (leasehold only)</span>' : '<span class="card__tag">' + esc(F.who) + "</span>") + "</div>" +
        "<h3>" + esc(F.title) + '</h3><p class="card__ed">Law Society ' + esc(F.edition) + "</p>";
      var body;
      if (!f) {
        body = "<p>" + esc(F.blurb) + '</p><label class="drop" data-drop="' + id + '"><input type="file" accept="application/pdf,.pdf" class="sr-only" data-slot="' + id + '"><span class="drop__ico" aria-hidden="true">' + ICON.dl.replace("M12 4v11M7 11l5 5 5-5", "M12 15V4M7 8l5-5 5 5") + '</span><span class="drop__t">Choose your ' + F.code + " PDF" + (opt ? ' <small>(optional)</small>' : "") + '</span><span class="drop__s">or drop it here</span></label>' +
          (msg ? '<p class="slot-msg slot-msg--err" role="alert">' + esc(msg) + "</p>" : "");
      } else {
        var s = statusLabel(id);
        body = '<p class="slot-file">' + ICON.doc + "<span>" + esc(f.name) + "</span></p>" +
          (f.prefilled ? '<p class="slot-msg">' + ICON.check + " Picked up " + f.prefilled + " detail" + (f.prefilled === 1 ? "" : "s") + " already on the form.</p>" : "") +
          (msg ? '<p class="slot-msg slot-msg--warn" role="status">' + esc(msg) + "</p>" : "") +
          '<div class="card__meta"><span>About ' + esc(F.time) + "</span><span>" + esc(s.t) + '</span></div><div class="bar" aria-hidden="true"><i style="width:' + s.pct + '%"></i></div>' +
          '<div class="card__btns"><button type="button" class="btn btn--gold" data-act="open" data-form="' + id + '">' + esc(s.cta) + " " + ICON.arrow + '</button><button type="button" class="linkbtn" data-act="remove-file" data-form="' + id + '">Choose a different file</button></div>';
      }
      return '<article class="card' + (f ? " card--loaded" : "") + '">' + head + body + "</article>";
    }).join("");
    app.innerHTML =
      '<section class="hero wrap"><p class="eyebrow">Protocol forms</p><h1 id="view-title" tabindex="-1">Complete your property forms <em>in plain English.</em></h1>' +
      '<p class="lede">Choose the form your solicitor sent you. Answer one simple question at a time; anything that doesn’t apply is skipped. At the end you download the same form, completed and ready to sign.</p>' +
      '<div class="callout">' + ICON.info + "<p><strong>Not sure? Say so.</strong> If you don’t know an answer, choose “Not known” rather than guessing. Your solicitor will go through your answers with you before anything is sent to the buyer.</p></div></section>" +
      '<section class="wrap" aria-labelledby="pick-title"><div class="section-head"><h2 id="pick-title">Choose your forms</h2><span class="section-head__rule" aria-hidden="true"></span><span class="section-head__count">' + (any ? "" : "TA7 only if leasehold") + '</span></div><div class="cards">' + cards + "</div></section>" +
      '<section class="wrap how" aria-labelledby="how-title"><div class="section-head"><h2 id="how-title">How it works</h2><span class="section-head__rule" aria-hidden="true"></span></div><ol class="steps3">' +
      "<li><b>01</b><h3>Choose</h3><p>Open the PDF your solicitor sent. Anything they have already filled in (address, names, their details) is picked up so you don’t type it again.</p></li>" +
      "<li><b>02</b><h3>Answer</h3><p>Tick the answer that fits. Each question comes with a short explanation of what it means.</p></li>" +
      "<li><b>03</b><h3>Download</h3><p>Get the same form back with your answers added. Anything already on it is left alone, and the fields stay editable.</p></li></ol></section>" +
      '<section class="wrap guidance" aria-labelledby="guide-title"><div class="section-head"><h2 id="guide-title">About the guidance</h2><span class="section-head__rule" aria-hidden="true"></span></div><div class="guidance__cols">' +
      "<div><p>The explanation beside each question is written for this site in plain English. For the TA6 it closely follows the Law Society’s explanatory notes for sellers and buyers, section by section, but it is not the official text and does not replace it.</p>" +
      "<p>The Law Society’s forms and notes are its copyright. Its terms do not allow them to be copied into another website without written permission, so they are summarised here and linked rather than reproduced.</p></div>" +
      "<div><p>The points the official notes stress most: answer truthfully and as fully as you can, with a reasonable basis for each answer; say “Not known” rather than guess; hand your solicitor the documents you mention; and tell your solicitor straight away if anything changes before the sale completes. The buyer is entitled to rely on your answers.</p>" +
      '<ul class="guidance__links"><li><a href="https://www.lawsociety.org.uk/topics/property/ta6-6th-edition-explanatory-notes" target="_blank" rel="noopener">TA6 (6th edition) explanatory notes</a></li><li><a href="https://www.lawsociety.org.uk/topics/property/transaction-forms" target="_blank" rel="noopener">All Law Society transaction forms</a> (earlier TA6 notes, TA7 and TA10)</li></ul>' +
      '<p class="guidance__small">Guidance only, not legal advice. Your solicitor or conveyancer will check your answers with you.</p></div></div></section>' +
      '<section class="wrap privacy"><div class="privacy__box"><div class="privacy__icon" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg></div><div><h3>Your forms stay on your device</h3><p>“Choosing” a file only opens it inside your web browser. Nothing is uploaded, stored on a server or shared, and your answers disappear when you close or refresh the page, so download your forms before you leave.</p>' +
      '<button type="button" class="linkbtn" data-act="clear-all">Clear everything now</button></div></div></section>';
    $("#view-title").focus({ preventScroll: true });
  }

  /* ---- Reading a chosen PDF ---- */
  function detectForm(form) {
    var has1 = function (n) { try { form.getField(n); return true; } catch (e) { return false; } };
    if (has1("chk_Role_seller")) return "TA6";
    if (has1("txt_3_1_Landlord_name")) return "TA7";
    if (has1("txt_other_items1")) return "TA10";
    return null;
  }
  function fieldText(form, name) {
    try { var f = form.getField(name); if (f.constructor.name !== "PDFTextField") { var t = f.getText && f.getText(); return t == null ? "" : String(t); } return String(f.getText() || ""); } catch (e) { return ""; }
  }
  function isOn(form, name) { try { return form.getCheckBox(name).isChecked(); } catch (e) { return false; } }
  function readText(form, name) {
    var v;
    try { var f = form.getTextField(name); try { v = f.getText(); } catch (e) { v = f.acroField.getValue ? String(f.acroField.getValue().decodeText ? f.acroField.getValue().decodeText() : "") : ""; } } catch (e) { return ""; }
    v = String(v || "").replace(/\r\n?/g, "\n").trim();
    return v;
  }
  function allControls(id) { var out = []; (function walk(cs) { cs.forEach(function (c) { if (c.kind === "group") walk(c.controls); else out.push(c); }); })(FORMS[id].steps.reduce(function (a, s) { return a.concat(s.controls); }, [])); return out; }

  function importFrom(id, pdfForm) {
    var count = 0, common = state.common, ans = state.answers[id], orig = state.orig[id];
    allControls(id).forEach(function (c) {
      if (c.only && c.only.indexOf(id) < 0) return;
      var set = function (key, val) { var bag = key.indexOf("c_") === 0 ? common : ans; if (bag[key] === undefined) { bag[key] = val; count++; } };
      if (c.kind === "text" || c.kind === "area") {
        var f = fieldOf(c.field, id); if (!f) return;
        var v = readText(pdfForm, f); if (!v) return;
        orig[f] = v; set(c.key, c.kind === "text" ? v.replace(/\s*\n\s*/g, " ") : v);
        if (c.key.indexOf("c_") === 0) state.prefilled[c.key] = true;
      } else if (c.kind === "choice" || c.kind === "multi") {
        var on = c.options.filter(function (o) { return o.f && isOn(pdfForm, o.f); }).map(function (o) { return o.v; });
        if (on.length) set(c.key, c.kind === "multi" ? on : on[0]);
      } else if (c.kind === "items") {
        c.items.forEach(function (it) {
          var k = c.key + "." + it.id, st = it.stem, v = null;
          if (isOn(pdfForm, "chk_" + st + "_included")) v = "inc"; else if (isOn(pdfForm, "chk_" + st + "_excluded")) v = "exc"; else if (!it.other && isOn(pdfForm, "chk_" + st + "_none")) v = "none";
          if (v) set(k, v);
          if (it.fit) { if (isOn(pdfForm, "chk_" + st + "_fitted")) set(k + ".fit", "fitted"); else if (isOn(pdfForm, "chk_" + st + "_free_standing")) set(k + ".fit", "free"); }
          if (it.desc) { var d = readText(pdfForm, it.desc); if (d) { orig[it.desc] = d; set(k + ".desc", d); } }
          var cm = readText(pdfForm, "txt_" + st + "_comments"); if (cm) { orig["txt_" + st + "_comments"] = cm; set(k + ".com", cm); }
          var pr = readText(pdfForm, it.price || "num_" + st + "_price"); if (pr) { orig[it.price || "num_" + st + "_price"] = pr; set(k + ".price", pr.replace(/[^\d.]/g, "")); }
        });
      }
    });
    return count;
  }
  function chooseFile(slot, file) {
    var P = window.PDFLib; state.slotMsg[slot] = "";
    if (!file) return;
    if (!P) { state.slotMsg[slot] = "The PDF library could not be loaded. Please refresh the page and try again."; render(); return; }
    var fr = new FileReader();
    fr.onerror = function () { state.slotMsg[slot] = "That file could not be read. Please try again."; render(); };
    fr.onload = function () {
      var bytes = fr.result;
      P.PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false }).then(function (doc) {
        var form = doc.getForm(), kind = detectForm(form);
        if (!kind) { state.slotMsg[slot] = "That doesn’t look like a Law Society TA6, TA7 or TA10 form with fillable fields. Please choose the PDF your solicitor sent."; render(); return; }
        if (kind !== slot) { state.slotMsg[slot] = "That looks like the " + kind + " form, not the " + slot + ". Please choose it in the " + kind + " box instead."; render(); return; }
        state.answers[slot] = {}; state.orig[slot] = {}; state.seen[slot] = {};
        var n = importFrom(slot, form);
        state.files[slot] = { name: file.name, bytes: bytes.slice(0), prefilled: n };
        state.slotMsg[slot] = "";
        render();
      }).catch(function () { state.slotMsg[slot] = "That PDF could not be opened. If it is password-protected or damaged, ask your solicitor to send it again."; render(); });
    };
    fr.readAsArrayBuffer(file);
  }

  /* ---- Wizard ---- */
  function currentStep() { var F = FORMS[state.formId]; return F.steps.filter(function (s) { return s.id === state.stepId; })[0]; }
  function stepIndex() { var act = activeSteps(state.formId); for (var i = 0; i < act.length; i++) if (act[i].id === state.stepId) return { i: i, n: act.length, act: act }; return { i: 0, n: act.length, act: act }; }

  function railHtml() {
    var F = FORMS[state.formId], a = merged(state.formId), act = activeSteps(state.formId), cur = currentStep();
    return F.sections.map(function (sec, si) {
      var ss = act.filter(function (s) { return s.sec === sec.id; });
      if (!ss.length) return "";
      var done = ss.every(function (s) { return stepInfo(state.formId, s).done; });
      var isCur = cur && cur.sec === sec.id;
      return '<li><button type="button" class="rail__item' + (isCur ? " is-current" : "") + (done ? " is-done" : "") + '" data-act="goto" data-step="' + ss[0].id + '"' + (isCur ? ' aria-current="step"' : "") + '><span class="rail__dot" aria-hidden="true">' + (done ? ICON.check : si + 1) + "</span><span>" + esc(sec.title) + "</span></button></li>";
    }).join("");
  }

  function renderWizard() {
    var F = FORMS[state.formId];
    app.innerHTML =
      '<div class="wizard wrap">' +
      '<aside class="rail" aria-label="Sections"><div class="rail__head"><span class="card__code">' + F.code + '</span><span>' + esc(F.title) + '</span></div><ol class="rail__list" id="rail"></ol>' +
      '<button type="button" class="linkbtn" data-act="home"><span class="ico">' + ICON.back + "</span> All forms</button></aside>" +
      '<div class="wizard__main"><div class="topbar"><button type="button" class="linkbtn topbar__home" data-act="home"><span class="ico">' + ICON.back + '</span> All forms</button><div class="topbar__mid"><div class="topbar__text" id="pos-text"></div><div class="bar bar--thin" aria-hidden="true"><i id="pos-bar"></i></div></div>' +
      '<button type="button" class="btn btn--ghost btn--small topbar__sec" data-act="toggle-rail" aria-expanded="false" aria-controls="rail-m">Jump to section</button></div>' +
      '<ol class="rail__list rail__list--m" id="rail-m" hidden></ol>' +
      '<ul class="folded" id="folded" aria-label="Answered in this section"></ul>' +
      '<div id="card" class="stepcard" aria-live="polite"></div></div></div>';
    renderStep(true);
  }

  /* Where the step guidance comes from. Our own wording: the Law Society's
     notes are its copyright, so they are summarised and linked, not copied. */
  function guideLine(F) {
    if (!F.guide) return "";
    var link = '<a href="' + esc(F.guide.url) + '" target="_blank" rel="noopener">' + (F.guide.none ? "Law Society TA forms page" : "Read the official notes") + "</a>";
    return '<p class="plain__src">' + (F.guide.none
      ? "Our own wording. The Law Society has not published notes for the " + esc(F.code) + "; ask your solicitor if anything is unclear. " + link + "."
      : "Our own wording, closely following the Law Society’s " + esc(F.code) + " explanatory notes. " + link + ".") + "</p>";
  }

  function renderStep(focus) {
    var F = FORMS[state.formId], s = currentStep(), a = merged(state.formId), id = state.formId;
    var sec = F.sections.filter(function (x) { return x.id === s.sec; })[0];
    var info = stepInfo(id, s), ix = stepIndex();
    var body = s.controls.map(function (c) { return renderControl(c, a, id); }).join("");
    var isLast = ix.i === ix.n - 1;
    $("#card").innerHTML =
      '<div class="stepcard__eyebrow"><span>' + esc(sec.title) + "</span>" + (s.num ? '<span class="qnum">Question ' + esc(s.num) + "</span>" : "") + "</div>" +
      '<h1 class="q" id="view-title" tabindex="-1">' + esc(s.title) + "</h1>" +
      '<div class="plain">' + ICON.info + '<div><strong>In plain English</strong><p>' + esc(s.plain) + "</p>" + guideLine(F) + "</div></div>" +
      (s.figure === "boundaries" ? boundariesFigure() : "") +
      '<div class="controls" id="controls">' + body + "</div>" +
      '<div class="nav-row"><button type="button" class="btn btn--ghost" data-act="prev">' + ICON.back + ' Back</button>' +
      '<button type="button" class="btn ' + (info.attention ? "btn--ghost" : "btn--gold") + '" data-act="next" id="next-btn">' + nextLabel(info, isLast) + (info.attention ? "" : " " + ICON.arrow) + "</button></div>" +
      (info.attention ? '<p class="skip-note">You can skip this for now and come back later. It will be flagged on the review page.</p>' : '<p class="skip-note" id="skip-note"></p>');
    updateChrome();
    renderFolded();
    if (focus) { var h = $("#view-title"); if (h) h.focus({ preventScroll: true }); window.scrollTo({ top: 0, behavior: "auto" }); }
  }
  /* Earlier questions in this section, folded to one line each. */
  function renderFolded() {
    var box = $("#folded"); if (!box) return;
    var id = state.formId, s = currentStep(), ix = stepIndex();
    var prev = ix.act.slice(0, ix.i).filter(function (x) { return x.sec === s.sec; });
    box.innerHTML = prev.map(function (x) {
      var val = summarise(id, x).map(function (r) { return r.missing ? "Not answered yet" : r.value; }).filter(function (v, i, arr) { return v && arr.indexOf(v) === i; }).join(" · ") || "Not answered yet";
      return '<li><span class="folded__q">' + esc(x.title) + '</span><span class="folded__a">' + esc(val.length > 140 ? val.slice(0, 137) + "…" : val) + '</span><button type="button" class="linkbtn" data-act="goto" data-step="' + x.id + '">Change</button></li>';
    }).join("");
    box.hidden = !prev.length;
  }
  function nextLabel(info, isLast) { return info.attention ? "Skip for now" : (isLast ? "Review answers" : "Next"); }

  function refreshControls() {
    var active = document.activeElement, sig = active && active.getAttribute ? { act: active.getAttribute("data-act"), key: active.getAttribute("data-key"), val: active.getAttribute("data-val"), id: active.id } : null;
    var a = merged(state.formId), s = currentStep();
    var y = window.scrollY;
    $("#controls").innerHTML = s.controls.map(function (c) { return renderControl(c, a, state.formId); }).join("");
    updateNext();
    updateChrome();
    if (sig) {
      var el = sig.id ? document.getElementById(sig.id) : null;
      if (!el && sig.key) el = $('[data-act="' + sig.act + '"][data-key="' + (window.CSS && CSS.escape ? CSS.escape(sig.key) : sig.key) + '"]' + (sig.val != null ? '[data-val="' + sig.val + '"]' : ""));
      if (el) el.focus({ preventScroll: true });
    }
    window.scrollTo(0, y);
  }
  function updateNext() {
    var s = currentStep(), info = stepInfo(state.formId, s), ix = stepIndex(), b = $("#next-btn");
    if (!b) return;
    b.className = "btn " + (info.attention ? "btn--ghost" : "btn--gold");
    b.innerHTML = nextLabel(info, ix.i === ix.n - 1) + (info.attention ? "" : " " + ICON.arrow);
    var n = $(".skip-note"); if (n) n.textContent = info.attention ? "You can skip this for now and come back later. It will be flagged on the review page." : "";
  }
  function updateChrome() {
    var ix = stepIndex(), rail = $("#rail"), railm = $("#rail-m");
    var p = $("#pos-text"); if (p) p.innerHTML = "<strong>Step " + (ix.i + 1) + "</strong> of " + ix.n + " <span>· " + esc(FORMS[state.formId].sections.filter(function (x) { return x.id === currentStep().sec; })[0].title) + "</span>";
    var b = $("#pos-bar"); if (b) b.style.width = Math.round((ix.i + 1) / ix.n * 100) + "%";
    var html = railHtml(); if (rail) rail.innerHTML = html; if (railm) railm.innerHTML = html;
  }

  function goTo(stepId) { state.stepId = stepId; state.pos[state.formId] = stepId; persist(); renderStep(true); }
  function next() {
    var ix = stepIndex(), s = currentStep(); state.seen[state.formId][s.id] = true;
    if (ix.i >= ix.n - 1) { state.view = "review"; state.pos[state.formId] = s.id; persist(); render(); window.scrollTo(0, 0); var h = $("#view-title"); if (h) h.focus({ preventScroll: true }); return; }
    goTo(ix.act[ix.i + 1].id);
  }
  function prev() { var ix = stepIndex(); if (ix.i === 0) { setView("home"); return; } goTo(ix.act[ix.i - 1].id); }

  /* ---- Review ---- */
  function optLabel(c, v) { var o = (c.options || []).filter(function (x) { return x.v === v; })[0]; return o ? o.l : v; }
  function summarise(id, s) {
    var a = merged(id), out = [];
    visibleControls(s.controls, a, id).forEach(function (c) {
      if (c.kind === "note") return;
      var lab = c.label || (c.docLabel) || "", val = "", missing = false;
      if (c.kind === "choice") { if (has(a[c.key])) val = optLabel(c, a[c.key]); else missing = needed(c); }
      else if (c.kind === "multi") { var arr = a[c.key] || []; if (arr.length) val = arr.map(function (v) { return optLabel(c, v); }).join(", "); else missing = needed(c); }
      else if (c.kind === "text" || c.kind === "area") { if (a[c.key + "__u"]) val = "Not known"; else if (has(a[c.key])) val = a[c.key]; else missing = needed(c); }
      else if (c.kind === "items") {
        var inc = 0, exc = [], none = 0, un = 0;
        c.items.forEach(function (it) { var v = a[c.key + "." + it.id], nm = it.other ? (a[c.key + "." + it.id + ".desc"] || it.label) : it.label; if (v === "inc") inc++; else if (v === "none") none++; else if (v === "exc") exc.push(nm + (has(a[c.key + "." + it.id + ".price"]) ? " (offered at £" + a[c.key + "." + it.id + ".price"] + ")" : "")); else if (!it.other) un++; });
        val = inc + " included, " + exc.length + " excluded, " + none + " none" + (un ? ", " + un + " not answered" : "") + (exc.length ? ". Excluded: " + exc.join("; ") : ""); missing = un > 0;
      }
      out.push({ label: lab, value: val, missing: missing });
    });
    return out;
  }
  function docChecklist(id) {
    var a = merged(id), out = [];
    activeSteps(id).forEach(function (s) {
      visibleControls(s.controls, a, id).forEach(function (c) {
        if (c.kind === "choice" && c.doc && has(a[c.key])) {
          var v = a[c.key]; if (v === "attached" || v === "follow") out.push({ num: s.num, label: c.docLabel || c.label || s.title, status: v });
        }
        if (c.kind === "multi" && c.doc) { var arr = a[c.key] || []; ["attached", "follow"].forEach(function (v) { if (arr.indexOf(v) > -1) out.push({ num: s.num, label: s.title, status: v }); }); }
      });
    });
    return out;
  }
  function renderReview() {
    var id = state.formId, F = FORMS[id], p = progressOf(id), act = activeSteps(id), a = merged(id);
    var secs = F.sections.map(function (sec) {
      var ss = act.filter(function (s) { return s.sec === sec.id; }); if (!ss.length) return "";
      return '<section class="rv"><h3>' + esc(sec.title) + "</h3><ul>" + ss.map(function (s) {
        var info = stepInfo(id, s), sm = summarise(id, s);
        return '<li class="rv__item' + (info.attention ? " is-missing" : "") + '"><div class="rv__q"><span class="qnum">' + esc(s.num || "") + "</span><span>" + esc(s.title) + '</span></div><div class="rv__a">' +
          sm.map(function (r) { return '<div class="rv__line' + (r.missing ? " is-missing" : "") + '">' + (r.label ? "<em>" + esc(r.label) + "</em> " : "") + (r.missing ? '<span class="tagwarn">Needs an answer</span>' : "<span>" + esc(r.value) + "</span>"); }).map(function (x) { return x + "</div>"; }).join("") +
          '</div><button type="button" class="linkbtn" data-act="goto" data-step="' + s.id + '" data-from="review">' + (info.attention ? "Answer" : "Edit") + "</button></li>";
      }).join("") + "</ul></section>";
    }).join("");
    var docs = docChecklist(id);
    var docsHtml = docs.length ? '<section class="rv rv--docs"><h3>Documents your solicitor will need</h3><p class="hint">Based on your answers. Please hand over or send everything marked “To follow” as soon as you can; it avoids delays.</p><ul class="doclist">' + docs.map(function (d) { return "<li><span class=\"doclist__tag doclist__tag--" + d.status + '">' + (d.status === "attached" ? "Attached" : "To follow") + "</span><span>" + (d.num ? "<b>" + esc(d.num) + "</b> " : "") + esc(d.label) + "</span></li>"; }).join("") + "</ul></section>" : "";
    var warn = p.attention ? '<div class="callout callout--warn">' + ICON.info + "<p><strong>" + p.attention + " question" + (p.attention === 1 ? " needs" : "s need") + " an answer.</strong> You can still download the form now and complete the rest later, but unanswered questions will be left blank.</p></div>" : '<div class="callout callout--ok">' + ICON.check + "<p><strong>Everything has an answer.</strong> Have a final read through, then download your form.</p></div>";
    app.innerHTML = '<div class="wrap review"><button type="button" class="linkbtn" data-act="back-to-wizard"><span class="ico">' + ICON.back + '</span> Back to the questions</button>' +
      '<p class="eyebrow">' + F.code + " · " + esc(F.title) + '</p><h1 id="view-title" tabindex="-1">Review your answers</h1>' + warn +
      '<div class="dlbox"><div><h2>Download the completed form</h2><p>You’ll get the official ' + F.code + ' PDF with your answers filled in. The form stays editable. Please read it through, then <strong>each seller must sign it</strong> (print and sign, or sign electronically if your solicitor has asked you to).</p><p class="hint" id="dl-msg" role="status"></p></div>' +
      '<button type="button" class="btn btn--gold btn--large" id="dl-btn" data-act="download">' + ICON.dl + " Download " + F.code + " PDF</button></div>" +
      docsHtml + secs + "</div>";
    $("#view-title").focus({ preventScroll: true });
  }

  /* ---------------------------------------------------------
     Events
     --------------------------------------------------------- */
  document.addEventListener("click", function (e) {
    var t = e.target.closest("[data-act]"); if (!t) return;
    var act = t.getAttribute("data-act"), key = t.getAttribute("data-key"), val = t.getAttribute("data-val"), a;
    switch (act) {
      case "open": {
        var id = t.getAttribute("data-form"); state.formId = id;
        var act2 = activeSteps(id), prog = progressOf(id), any = Object.keys(state.answers[id]).length > 0;
        if (any && prog.attention === 0 && prog.pct >= 100) { state.view = "review"; render(); window.scrollTo(0, 0); var rv = $("#view-title"); if (rv) rv.focus({ preventScroll: true }); return; }
        var want = state.pos[id], ok = act2.filter(function (s) { return s.id === want; })[0];
        state.stepId = ok ? ok.id : act2[0].id; setView("wizard"); return;
      }
      case "remove-file": { var rid = t.getAttribute("data-form"); delete state.files[rid]; state.answers[rid] = {}; state.orig[rid] = {}; state.seen[rid] = {}; delete state.pos[rid]; state.slotMsg[rid] = ""; render(); return; }
      case "home": setView("home"); return;
      case "prev": prev(); return;
      case "next": next(); return;
      case "back-to-wizard": state.view = "wizard"; render(); window.scrollTo(0, 0); return;
      case "goto": {
        var step = t.getAttribute("data-step");
        if (state.view !== "wizard") { state.view = "wizard"; state.stepId = step; render(); } else goTo(step);
        $("#rail-m") && ($("#rail-m").hidden = true); var tb = $('[data-act="toggle-rail"]'); tb && tb.setAttribute("aria-expanded", "false");
        window.scrollTo(0, 0); return;
      }
      case "toggle-rail": { var m = $("#rail-m"); var open = m.hidden; m.hidden = !open; t.setAttribute("aria-expanded", String(open)); return; }
      case "choose": a = state.formId && merged(state.formId); setAns(key, a[key] === val ? undefined : val); refreshControls(); return;
      case "toggle": { a = merged(state.formId); var arr = (a[key] || []).slice(), i = arr.indexOf(val); if (i > -1) arr.splice(i, 1); else arr.push(val); setAns(key, arr); refreshControls(); return; }
      case "unk": { a = merged(state.formId); var on = !a[key + "__u"]; setAns(key + "__u", on ? true : undefined); if (on) setAns(key, undefined); refreshControls(); return; }
      case "com": setAns(key + ".comopen", true); refreshControls(); var ci = document.getElementById("f-" + key + "-c"); if (ci) ci.focus(); return;
      case "more": setAns(key + "#n", parseInt(t.getAttribute("data-n"), 10)); refreshControls(); return;
      case "fill": {
        var ctrl = visibleControls(currentStep().controls, merged(state.formId), state.formId).filter(function (c) { return c.key === key; })[0];
        a = merged(state.formId);
        ctrl.items.forEach(function (it) { if (!it.other && !has(a[key + "." + it.id])) setAns(key + "." + it.id, val); });
        refreshControls(); return;
      }
      case "clear-all":
        if (window.confirm("Clear all your answers on all three forms? This can’t be undone.")) { state.common = {}; state.answers = { TA6: {}, TA7: {}, TA10: {} }; state.pos = {}; state.seen = { TA6: {}, TA7: {}, TA10: {} }; state.files = {}; state.orig = { TA6: {}, TA7: {}, TA10: {} }; state.dirty = {}; state.slotMsg = {}; render(); }
        return;
      case "download": downloadPdf(); return;
    }
  });

  document.addEventListener("input", function (e) {
    var t = e.target, key = t.getAttribute && t.getAttribute("data-in");
    if (!key) return;
    var v = t.value;
    if (t.getAttribute("data-num")) { v = v.replace(/\D/g, ""); if (v !== t.value) t.value = v; }
    if (t.getAttribute("data-money")) { v = v.replace(/[^\d.]/g, ""); if (v !== t.value) t.value = v; }
    setAns(key, v); updateNext(); updateChrome();
  });
  document.addEventListener("blur", function (e) { var t = e.target; if (t.getAttribute && t.getAttribute("data-upper")) { t.value = t.value.toUpperCase(); setAns(t.getAttribute("data-in"), t.value); } }, true);
  document.addEventListener("change", function (e) {
    var slot = e.target.getAttribute && e.target.getAttribute("data-slot");
    if (slot) chooseFile(slot, e.target.files && e.target.files[0]);
  });
  document.addEventListener("dragover", function (e) { var d = e.target.closest && e.target.closest("[data-drop]"); if (d) { e.preventDefault(); d.classList.add("is-over"); } });
  document.addEventListener("dragleave", function (e) { var d = e.target.closest && e.target.closest("[data-drop]"); if (d) d.classList.remove("is-over"); });
  document.addEventListener("drop", function (e) { var d = e.target.closest && e.target.closest("[data-drop]"); if (!d) return; e.preventDefault(); d.classList.remove("is-over"); chooseFile(d.getAttribute("data-drop"), e.dataTransfer.files[0]); });
  var tt = $("#theme-toggle");
  if (tt) tt.addEventListener("click", function () { theme = document.documentElement.getAttribute("data-theme") === "light" ? "dark" : "light"; lsSet(LS_THEME, theme); applyTheme(theme); });
  if (window.matchMedia) { var mq = window.matchMedia("(prefers-color-scheme: light)"); var onMq = function (ev) { if (!lsGet(LS_THEME)) applyTheme(ev.matches ? "light" : "dark"); }; if (mq.addEventListener) mq.addEventListener("change", onMq); }
  window.addEventListener("scroll", function () { var h = $(".site-header"); if (h) h.classList.toggle("is-scrolled", window.scrollY > 8); }, { passive: true });

  /* ---------------------------------------------------------
     PDF export
     --------------------------------------------------------- */
  function clean(font, s, multi) {
    s = String(s == null ? "" : s).replace(/\r\n?/g, "\n").replace(/[‘’]/g, "’").replace(/ /g, " ");
    /* Typed line breaks: keep them in multi-line boxes, turn them into commas in single-line ones.
       The standard PDF font cannot encode a line-break character, so it must never reach encodeText. */
    s = s.split("\n").map(function (l) { return l.trim(); }).filter(function (l, i, arr) { return l || (multi && i > 0 && i < arr.length - 1); }).join("\n");
    if (!multi) s = s.replace(/,?\n/g, ", ");
    var out = "";
    for (var i = 0; i < s.length; i++) { var ch = s[i]; if (ch === "\n") { out += ch; continue; } try { font.encodeText(ch); out += ch; } catch (e) { out += ch === "\t" ? " " : "?"; } }
    return out.trim();
  }
  function wrap(font, text, size, maxW) {
    var lines = [];
    text.split("\n").forEach(function (para) {
      var words = para.split(/\s+/).filter(Boolean), cur = "";
      if (!words.length) { lines.push(""); return; }
      words.forEach(function (w) {
        var test = cur ? cur + " " + w : w;
        if (font.widthOfTextAtSize(test, size) <= maxW) { cur = test; return; }
        if (cur) { lines.push(cur); cur = ""; }
        while (font.widthOfTextAtSize(w, size) > maxW) { var k = w.length; while (k > 1 && font.widthOfTextAtSize(w.slice(0, k), size) > maxW) k--; lines.push(w.slice(0, k)); w = w.slice(k); }
        cur = w;
      });
      lines.push(cur);
    });
    return lines;
  }
  function fitText(font, text, rect, multi) {
    var pad = 3, maxW = Math.max(rect.width - 2 * pad, 4), sizes = multi ? [10, 9.5, 9, 8.5, 8, 7.5, 7, 6.5, 6] : [10, 9, 8, 7, 6.5, 6], s, i;
    for (i = 0; i < sizes.length; i++) {
      s = sizes[i];
      if (!multi) { if (font.widthOfTextAtSize(text, s) <= maxW && s * 1.15 <= rect.height) return { size: s, text: text, over: null }; continue; }
      var lines = wrap(font, text, s, maxW), cap = Math.floor((rect.height - 4) / (s * 1.2));
      if (lines.length <= cap) return { size: s, text: lines.join("\n"), over: null };
    }
    s = sizes[sizes.length - 1];
    if (!multi) { var t2 = text; while (t2.length > 1 && font.widthOfTextAtSize(t2 + "…", s) > maxW) t2 = t2.slice(0, -1); return { size: s, text: t2 + "…", over: text }; }
    var ls = wrap(font, text, s, maxW), capm = Math.max(Math.floor((rect.height - 4) / (s * 1.2)), 1);
    var keep = ls.slice(0, Math.max(capm - 1, 0)); keep.push("… continued on the continuation sheet");
    if (capm < 2) keep = ["See continuation sheet"];
    return { size: s, text: keep.join("\n"), over: text };
  }

  function collect(id) {
    var F = FORMS[id], a = merged(id), W = { checks: [], unchecks: [], texts: [] };
    activeSteps(id).forEach(function (s) {
      visibleControls(s.controls, a, id).forEach(function (c) {
        var lbl = (s.num ? s.num + " " : "") + (c.label || c.docLabel || s.title);
        if (c.kind === "choice" || c.kind === "multi") {
          var sel = c.kind === "multi" ? (a[c.key] || []) : [a[c.key]];
          c.options.forEach(function (o) { if (!o.f) return; (sel.indexOf(o.v) > -1 ? W.checks : W.unchecks).push(o.f); });
        } else if (c.kind === "text" || c.kind === "area") {
          var f = fieldOf(c.field, id), v = a[c.key];
          if (c.unknown && typeof c.unknown === "string") (a[c.key + "__u"] ? W.checks : W.unchecks).push(c.unknown);
          if (f && has(v) && !a[c.key + "__u"] && !(state.orig[id][f] && !state.dirty[c.key])) W.texts.push({ f: f, v: v, label: lbl });
        } else if (c.kind === "items") {
          c.items.forEach(function (it) {
            var k = c.key + "." + it.id, v = a[k], st = it.stem;
            [["inc", "included"], ["exc", "excluded"], ["none", "none"]].forEach(function (p) { if (p[0] === "none" && it.other) return; (v === p[0] ? W.checks : W.unchecks).push("chk_" + st + "_" + p[1]); });
            if (it.fit) { [["fitted", "fitted"], ["free", "free_standing"]].forEach(function (p) { (a[k + ".fit"] === p[0] && v ? W.checks : W.unchecks).push("chk_" + st + "_" + p[1]); }); }
            if (it.desc && has(a[k + ".desc"])) W.texts.push({ f: it.desc, v: a[k + ".desc"], label: c.items && s.title + ": " + it.label });
            if (v === "exc" && has(a[k + ".price"])) { var pr = String(a[k + ".price"]).replace(/^\.+/, ""); if (pr) W.texts.push({ f: it.price || "num_" + st + "_price", v: "£" + pr, label: s.title + ": " + (a[k + ".desc"] || it.label) + " price", nocont: true }); }
            if (has(a[k + ".com"])) W.texts.push({ f: "txt_" + st + "_comments", v: a[k + ".com"], label: s.title + ": " + (a[k + ".desc"] || it.label) + " comment" });
          });
        }
      });
    });
    return W;
  }

  function addContinuation(pdfDoc, font, bold, F, a, entries) {
    var PW = 595.28, PH = 841.89, M = 56, size = 10, lh = 14.5, page, y;
    function newPage(first) {
      page = pdfDoc.addPage([PW, PH]); y = PH - M;
      page.drawText("Continuation sheet – " + F.code + " " + F.title, { x: M, y: y, size: 13, font: bold }); y -= 18;
      var addr = clean(font, a.c_address || "", false);
      if (addr) { page.drawText(wrap(font, "Property: " + addr, 9, PW - 2 * M)[0], { x: M, y: y, size: 9, font: font }); y -= 14; }
      page.drawLine({ start: { x: M, y: y }, end: { x: PW - M, y: y }, thickness: 0.5 }); y -= 18;
      if (first) { page.drawText(wrap(font, "These answers were too long for the boxes on the form. They are given in full here and form part of the seller’s answers.", 9, PW - 2 * M).join(" ").slice(0, 400), { x: M, y: y, size: 9, font: font, maxWidth: PW - 2 * M, lineHeight: 12 }); y -= 30; }
    }
    newPage(true);
    entries.forEach(function (en) {
      var head = clean(font, en.label, false), lines = wrap(font, clean(font, en.text, true), size, PW - 2 * M);
      if (y < M + 40) newPage(false);
      page.drawText(wrap(bold, head, 10, PW - 2 * M)[0] || "", { x: M, y: y, size: 10, font: bold }); y -= lh;
      lines.forEach(function (ln) { if (y < M) newPage(false); page.drawText(ln, { x: M, y: y, size: size, font: font }); y -= lh; });
      y -= 10;
    });
  }

  function downloadPdf() {
    var id = state.formId, F = FORMS[id], btn = $("#dl-btn"), msg = $("#dl-msg");
    if (!window.PDFLib) { if (msg) msg.textContent = "The PDF library could not be loaded. Please refresh the page and try again."; return; }
    btn.disabled = true; btn.classList.add("is-busy"); if (msg) msg.textContent = "Preparing your PDF…";
    Promise.resolve(state.files[id].bytes).then(function (buf) {
      var P = window.PDFLib;
      return P.PDFDocument.load(buf, { ignoreEncryption: true }).then(function (pdfDoc) {
        return Promise.all([pdfDoc.embedFont(P.StandardFonts.Helvetica), pdfDoc.embedFont(P.StandardFonts.HelveticaBold)]).then(function (fonts) {
          var font = fonts[0], bold = fonts[1], form = pdfDoc.getForm(), W = collect(id), a = merged(id), cont = [], miss = [];
          var getCb = function (n) { try { return form.getCheckBox(n); } catch (e) { miss.push(n); return null; } };
          form.getFields().forEach(function (f) { if (f instanceof P.PDFTextField) { try { if (f.isRichFormatted()) f.disableRichFormatting(); } catch (e) { /* ignore */ } } });
          var touched = 0;
          W.unchecks.forEach(function (n) { var c = getCb(n); if (c && c.isChecked()) { c.uncheck(); touched++; } });
          W.checks.forEach(function (n) { var c = getCb(n); if (c && !c.isChecked()) { c.check(); try { c.defaultUpdateAppearances(); } catch (e) { /* keep original */ } touched++; } });
          W.texts.forEach(function (t) {
            var fld; try { fld = form.getTextField(t.f); } catch (e) { miss.push(t.f); return; }
            if (readText(form, t.f) === String(t.v).replace(/\r\n?/g, "\n").trim()) return;
            var multi = false; try { multi = fld.isMultiline(); } catch (e) { /* ignore */ }
            var widgets = fld.acroField.getWidgets(), rect = widgets.length ? widgets[0].getRectangle() : { width: 100, height: 14 };
            var txt = clean(font, t.v, multi), ml = fld.getMaxLength(); if (ml && txt.length > ml) { cont.push({ label: t.label, text: txt }); txt = txt.slice(0, ml); }
            var fit = fitText(font, txt, rect, multi);
            if (fit.over && !t.nocont) cont.push({ label: t.label, text: fit.over });
            try { fld.disableRichFormatting(); } catch (e) { /* ignore */ }
            try { fld.setFontSize(fit.size); fld.setText(fit.text); } catch (e) { miss.push(t.f); }
          });
          form.updateFieldAppearances(font);
          // Filled fields now name the embedded Helvetica in /DA: list it in the form's resources so
          // viewers that redraw fields can find it. Drop Adobe Reader extensions (UR3), which any
          // re-save breaks, so Acrobat Reader opens the copy without an "extended features" warning.
          try {
            var acro = form.acroForm.dict, DR = P.PDFName.of("DR"), FONT = P.PDFName.of("Font");
            var dr = acro.lookup(DR); if (!dr) { dr = pdfDoc.context.obj({}); acro.set(DR, dr); }
            var fdict = dr.lookup(FONT); if (!fdict) { fdict = pdfDoc.context.obj({}); dr.set(FONT, fdict); }
            fdict.set(P.PDFName.of(font.name), font.ref);
            var perms = pdfDoc.catalog.lookup(P.PDFName.of("Perms"));
            if (perms && perms.get(P.PDFName.of("UR3"))) { perms.delete(P.PDFName.of("UR3")); if (!perms.keys().length) pdfDoc.catalog.delete(P.PDFName.of("Perms")); }
          } catch (e) { /* keep the file as filled */ }
          if (cont.length) addContinuation(pdfDoc, font, bold, F, a, cont);
          return pdfDoc.save().then(function (bytes) { return { bytes: bytes, cont: cont.length, miss: miss }; });
        });
      });
    }).then(function (r) {
      var pc = (merged(id).c_postcode || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase(), name = (state.files[id].name || F.pdfName + ".pdf").replace(/\.pdf$/i, "") + "_completed.pdf";
      var blob = new Blob([r.bytes], { type: "application/pdf" }), url = URL.createObjectURL(blob), link = document.createElement("a");
      link.href = url; link.download = name; document.body.appendChild(link); link.click(); document.body.removeChild(link); setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      if (msg) msg.textContent = "Downloaded “" + name + "”." + (r.cont ? " " + r.cont + " long answer" + (r.cont === 1 ? " was" : "s were") + " too long for the form’s boxes, so the full text has been added on an extra page at the end." : "") + " Please open it and check it before signing.";
    }).catch(function (err) {
      if (msg) msg.textContent = err && err.message === "cancelled" ? "Download cancelled." : "Sorry, something went wrong creating the PDF. Please try again, or contact your solicitor. (" + (err && err.message ? err.message : "error") + ")";
    }).then(function () { btn.disabled = false; btn.classList.remove("is-busy"); });
  }

  /* expose a tiny hook for automated tests */
  window.__PF = { state: state, merged: merged, activeSteps: activeSteps, collect: collect, render: render, setAns: setAns, progressOf: progressOf, downloadPdf: downloadPdf };

  var y = $("#year"); if (y) y.textContent = new Date().getFullYear();
  render();
})();
