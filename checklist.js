/* =========================================================
   Adaptive file checklist
   Runs entirely in the browser. Progress is kept in localStorage
   on this device only; nothing is sent to a server.
   ========================================================= */
(function () {
  "use strict";
  var D = window.CHECKLIST_DATA;
  if (!D) return;

  var KEY = "sbl-checklist-v1";
  var form = document.getElementById("cl-form");
  var fileSel = document.getElementById("cl-file");
  var typesBox = document.getElementById("cl-types");
  var qBox = document.getElementById("cl-q");
  var dBox = document.getElementById("cl-dates");
  var stagesBox = document.getElementById("cl-stages");
  var keyBox = document.getElementById("cl-keydates");
  var otherEl = document.getElementById("cl-other");
  var view = document.getElementById("cl-view");
  var printout = document.getElementById("cl-printout");
  var sessionEl = document.getElementById("cl-session");
  var saveMsg = document.getElementById("cl-save-msg");
  var toastEl = document.getElementById("toast"), toastTimer;

  /* ---------- helpers ---------- */
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function toast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg; toastEl.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove("is-visible"); }, 2200);
  }
  /* stable id from the item text, so progress survives reordering */
  function hash(s) {
    var h = 5381;
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  }

  /* ---------- dates (all in UTC to avoid clock-change drift) ---------- */
  var holidays = {};
  D.bankHolidays.forEach(function (d) { holidays[d] = true; });
  function parse(iso) {
    if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
    var p = iso.split("-");
    var d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
    return isNaN(d) ? null : d;
  }
  function iso(d) { return d.toISOString().slice(0, 10); }
  function isWorking(d) { var w = d.getUTCDay(); return w !== 0 && w !== 6 && !holidays[iso(d)]; }
  function addDays(d, n) { var r = new Date(d); r.setUTCDate(r.getUTCDate() + n); return r; }
  function addWorking(d, n) {
    var r = new Date(d), step = n < 0 ? -1 : 1, left = Math.abs(n);
    while (left > 0) { r = addDays(r, step); if (isWorking(r)) left--; }
    return r;
  }
  function addMonths(d, n) {
    var y = d.getUTCFullYear(), m = d.getUTCMonth() + n, day = d.getUTCDate();
    var last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return new Date(Date.UTC(y, m, Math.min(day, last)));
  }
  var DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function fmt(d) { return DAYS[d.getUTCDay()] + " " + d.getUTCDate() + " " + MONTHS[d.getUTCMonth()] + " " + d.getUTCFullYear(); }
  function fmtShort(isoStr) { var d = parse(isoStr); return d ? d.getUTCDate() + " " + MONTHS[d.getUTCMonth()] + " " + d.getUTCFullYear() : ""; }
  function today() { var n = new Date(); return new Date(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate())); }
  function relative(d) {
    var n = Math.round((d - today()) / 864e5);
    if (n === 0) return "today";
    if (n === 1) return "tomorrow";
    if (n === -1) return "yesterday";
    return n > 0 ? "in " + n + " days" : Math.abs(n) + " days ago";
  }

  /* ---------- storage ---------- */
  var store = { v: 1, current: null, files: {} }, canSave = true;
  try {
    var raw = window.localStorage.getItem(KEY);
    if (raw) { var parsed = JSON.parse(raw); if (parsed && parsed.files) store = parsed; }
  } catch (e) { canSave = false; }

  var saveTimer;
  function save() {
    var f = file();
    f.updated = new Date().toISOString();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      if (!canSave) return;
      try {
        window.localStorage.setItem(KEY, JSON.stringify(store));
        var t = new Date();
        saveMsg.textContent = "Saved in this browser at " + String(t.getHours()).padStart(2, "0") + ":" + String(t.getMinutes()).padStart(2, "0") + ". Nothing is sent anywhere.";
      } catch (e) {
        canSave = false; showNoSave();
      }
    }, 250);
  }
  function showNoSave() {
    saveMsg.textContent = "This browser is not allowing local storage, so progress will be lost when you leave. Nothing is sent anywhere.";
  }
  function newFile() {
    var id = "f" + Date.now().toString(36);
    store.files[id] = { id: id, ref: "", prop: "", type: "purchase", mode: "strip", ans: {}, dates: {}, items: {}, other: "", notes: [], created: new Date().toISOString() };
    store.current = id;
    return store.files[id];
  }
  function file() {
    if (!store.current || !store.files[store.current]) {
      var ids = Object.keys(store.files);
      if (ids.length) store.current = ids[0]; else newFile();
    }
    return store.files[store.current];
  }

  /* ---------- conditions ---------- */
  function test(cond, ans) {
    if (!cond) return true;
    return cond.split("|").some(function (any) {
      return any.split("&").every(function (tok) {
        var neg = tok.charAt(0) === "!";
        if (neg) tok = tok.slice(1);
        var eq = tok.split("="), v = eq.length > 1 ? ans[eq[0]] === eq[1] : !!ans[tok];
        return neg ? !v : v;
      });
    });
  }
  function answers(f) {
    var a = {}, t = D.types[f.type];
    t.questions.forEach(function (q) {
      a[q.k] = q.opts ? (f.ans[f.type + "." + q.k] || q.opts[0][0]) : !!f.ans[f.type + "." + q.k];
    });
    return a;
  }
  function dateFieldsFor(f, a) {
    return D.types[f.type].dates.map(function (spec) {
      var i = spec.indexOf("|");
      return i < 0 ? { k: spec } : { k: spec.slice(0, i), cond: spec.slice(i + 1) };
    }).filter(function (x) { return test(x.cond, a); }).map(function (x) { return x.k; });
  }

  /* ---------- deadlines ---------- */
  function deadlines(f, a) {
    var t = f.type, d = {}, out = {}, warn = [], shown = dateFieldsFor(f, a);
    shown.forEach(function (k) { d[k] = parse(f.dates[k]); });
    var comp = d.completion;
    function put(key, label, date, note) { if (date) out[key] = { label: label, date: date, note: note || "" }; }

    if (d.instruction) put("instruction", "Instruction", d.instruction);
    if (d.exchange) put("exchange", "Exchange", d.exchange);
    if (comp) {
      put("completion", "Completion", comp);
      if (!isWorking(comp)) warn.push("Completion falls on a weekend or bank holiday. Banks and HM Land Registry will not be working.");
    }
    if (d.exchange && comp && comp < d.exchange) warn.push("Completion is before exchange. Check the dates.");
    if (d.offer) {
      put("offer", "Mortgage offer expires", d.offer);
      if (comp && comp > d.offer) warn.push("Completion is after the mortgage offer expires. Ask the lender for an extension.");
    }
    if (d.searches) {
      var age = addMonths(d.searches, 6);
      put("searches", "Searches six months old", age, "Many lenders will not accept older searches.");
      if (comp && comp > age) warn.push("Searches will be over six months old at completion. Check the lender's requirements.");
    }
    if (d.os1) {
      var os = addWorking(d.os1, 30);
      put("os1Expiry", "Official search priority ends", os, "30 working days. Lodge the AP1 before this date.");
      if (comp && comp > os) warn.push("Completion is after the official search priority ends. Order a fresh search.");
    }
    if (d.k16) {
      var lc = addWorking(d.k16, 15);
      put("k16Expiry", "Land charges search protection ends", lc, "15 working days from the certificate.");
      if (comp && comp > lc) warn.push("Completion is after the land charges search protection ends. Order a fresh search.");
    }
    if (comp) {
      var cot = (t === "purchase" && a.mort) || t === "remortgage" || (t === "toe" && a.newmort);
      if (cot) put("cotDue", "Certificate of title (guide)", addWorking(comp, -5), "Five working days before completion. Check the lender's notice period.");
      if (t === "purchase" || ((t === "toe" || t === "lease") && a.sdlt)) put("sdltDue", "SDLT return and payment due", addDays(comp, 14), "14 days after the effective date, usually completion.");
      if (a.lease && (t === "purchase" || t === "remortgage" || t === "toe")) put("noticeDue", "Notice to landlord (guide)", addMonths(comp, 1), "Often one month. Check the lease.");
      if (a.unreg && (t === "purchase" || t === "remortgage" || t === "toe")) put("firstReg", "First registration due", addMonths(comp, 2), "Two months from completion.");
    }
    if (t === "lease" && a.route === "statutory") {
      if (d.s42) {
        put("s42", "Notice served", d.s42);
        put("counterMin", "Earliest counter-notice date allowed", addMonths(d.s42, 2), "The notice must give the landlord at least two months.");
        if (d.counter && d.counter < addMonths(d.s42, 2)) warn.push("The counter-notice date is less than two months after service.");
      }
      if (d.counter) {
        put("counter", "Counter-notice given", d.counter);
        var from = addMonths(d.counter, 2), to = addMonths(d.counter, 6);
        out.tribunal = { label: "Tribunal application window", date: from, end: to, note: "From two to six months after the counter-notice." };
      }
    }
    return { dates: out, warn: warn };
  }

  /* ---------- the visible list for a file ---------- */
  function build(f, a) {
    var out = [], t = D.types[f.type];
    t.stages.forEach(function (s) {
      var items = s.items.filter(function (it) { return test(it.if, a); }).map(function (it) {
        return { id: f.type + "." + hash(it.t), item: it, stage: s };
      });
      if (items.length) out.push({ stage: s, items: items });
    });
    return out;
  }
  function st(f, x) { return f.items[x.id] || {}; }
  function clear(f, x) { var s = st(f, x); return !!(s.d || s.na); }

  /* Short wording for the narrow strip: the main clause only. */
  function short(t) {
    var s = t.split("; ")[0].replace(/ \([^)]*\)/g, "");
    s = s.replace(/, such as .*$/, "").replace(/, for example .*$/, "");
    if (s.length > 64 && s.indexOf(": ") > 0) s = s.slice(0, s.indexOf(": "));
    return s;
  }
  function lc(s) { return s.charAt(0).toLowerCase() + s.slice(1); }

  /* ---------- what leads to what ---------- */
  function keyed(list) {
    var m = {};
    list.forEach(function (g) { g.items.forEach(function (x) { if (x.item.k) m[x.item.k] = x; }); });
    return m;
  }
  function unmet(f, x, keys) {
    return (x.item.w || []).map(function (k) { return keys[k]; }).filter(function (y) { return y && !clear(f, y); });
  }
  function isReceipt(t) { return /\b(received|returned|chased)\b/i.test(t) && !/\b(called|confirmed with)\b/i.test(t); }

  function nextSteps(f, list) {
    var keys = keyed(list), open = [], seen = {};
    var cur = -1;
    list.forEach(function (g, i) { if (cur < 0 && g.items.some(function (x) { return !clear(f, x); })) cur = i; });
    if (cur < 0) return { done: true, milestone: null, now: [], waiting: [], blocked: [] };
    function consider(x) {
      if (seen[x.id] || clear(f, x)) return;
      seen[x.id] = 1; open.push(x);
    }
    list[cur].items.forEach(consider);
    /* later items whose own prerequisites are all in */
    list.slice(cur + 1, cur + 3).forEach(function (g) {
      g.items.forEach(function (x) { if (x.item.w && !unmet(f, x, keys).length) consider(x); });
    });
    var res = { done: false, now: [], waiting: [], blocked: [], milestone: null };
    ["exchange", "sent", "funds", "ap1"].some(function (k) {
      var m = keys[k];
      if (!m || clear(f, m)) return false;
      res.milestone = { x: m, on: unmet(f, m, keys) };
      return true;
    });
    open.forEach(function (x) {
      if (res.milestone && x === res.milestone.x) return;
      var u = unmet(f, x, keys);
      if (u.length) res.blocked.push({ x: x, on: u });
      else if (isReceipt(x.item.t)) res.waiting.push(x);
      else res.now.push(x);
    });
    return res;
  }

  /* ---------- form rendering ---------- */
  function fillTypes() {
    typesBox.innerHTML = D.order.map(function (k) {
      return '<label><input type="radio" name="type" value="' + k + '"><span>' + esc(D.types[k].label) + "</span></label>";
    }).join("");
  }
  function fillFiles() {
    var ids = Object.keys(store.files).sort(function (x, y) { return (store.files[y].updated || "").localeCompare(store.files[x].updated || ""); });
    fileSel.innerHTML = ids.map(function (id) {
      var f = store.files[id];
      var name = (f.ref || "Untitled file") + " · " + D.types[f.type].label;
      return '<option value="' + id + '"' + (id === store.current ? " selected" : "") + ">" + esc(name) + "</option>";
    }).join("");
  }
  function renderQuestions(f, a) {
    var t = D.types[f.type];
    qBox.innerHTML = t.questions.map(function (q) {
      var name = "q-" + q.k;
      if (q.opts) {
        return '<div class="f-field"><span class="f-label" id="' + name + '-l">' + esc(q.t) + '</span><div class="seg" role="radiogroup" aria-labelledby="' + name + '-l">' +
          q.opts.map(function (o) {
            return '<label><input type="radio" name="' + name + '" data-q="' + q.k + '" value="' + o[0] + '"' + (a[q.k] === o[0] ? " checked" : "") + "><span>" + esc(o[1]) + "</span></label>";
          }).join("") + "</div></div>";
      }
      return '<label class="f-check"><input type="checkbox" data-q="' + q.k + '"' + (a[q.k] ? " checked" : "") + "><span>" + esc(q.t) + "</span></label>" +
        (q.hint ? '<p class="f-hint cl-qhint">' + esc(q.hint) + "</p>" : "");
    }).join("");
  }
  function renderDateInputs(f, a) {
    dBox.innerHTML = dateFieldsFor(f, a).map(function (k) {
      var def = D.dateFields[k];
      return '<label class="f-field"><span class="f-label">' + esc(def.label) + '</span><input class="f-text f-date" type="date" data-date="' + k + '" value="' + esc(f.dates[k] || "") + '">' +
        (def.hint ? '<span class="cl-dhint">' + esc(def.hint) + "</span>" : "") + "</label>";
    }).join("");
  }

  /* ---------- checklist rendering ---------- */
  var visible = [];

  function chip(key, dl) {
    var x = dl.dates[key];
    if (!x) return "";
    var past = x.date < today() && !x.end;
    var txt = x.end ? fmt(x.date) + " to " + fmt(x.end) : fmt(x.date);
    return '<span class="cl-chip' + (past ? " is-past" : "") + '">' + esc(txt) + "</span>";
  }

  function renderStages(f, a, dl) {
    visible = build(f, a);
    var h = "";
    visible.forEach(function (g, si) {
      h += '<section class="cl-stage"><div class="cl-stage__head"><h3>' + esc(g.stage.title) + '</h3><span class="cl-stage__count"></span></div><ul class="cl-list">';
      g.items.forEach(function (x) {
        var s = st(f, x), it = x.item;
        h += '<li class="cl-item' + (s.d ? " is-done" : "") + (s.na ? " is-na" : "") + '" data-id="' + x.id + '">' +
          '<label class="cl-tick"><input type="checkbox"' + (s.d ? " checked" : "") + (s.na ? " disabled" : "") + '><span class="cl-box" aria-hidden="true"></span>' +
          '<span class="cl-text">' + esc(it.t) + (it.h ? '<span class="cl-hint">' + esc(it.h) + "</span>" : "") + "</span></label>" +
          '<div class="cl-side">' + (it.d ? chip(it.d, dl) : "") +
          '<span class="cl-when">' + (s.d ? "Done " + esc(fmtShort(s.d)) : s.na ? "Not needed" : "") + "</span>" +
          '<button type="button" class="cl-act" data-act="note" aria-expanded="' + (s.n ? "true" : "false") + '">Note</button>' +
          '<button type="button" class="cl-act" data-act="na" aria-pressed="' + (s.na ? "true" : "false") + '">Not needed</button></div>' +
          '<div class="cl-note"' + (s.n ? "" : " hidden") + '><textarea rows="2" aria-label="Note for this item">' + esc(s.n || "") + "</textarea></div></li>";
      });
      h += "</ul></section>";
    });
    stagesBox.innerHTML = h;
    counts(f);
  }

  var KEY_ORDER = ["instruction", "s42", "counterMin", "counter", "tribunal", "searches", "offer", "exchange", "cotDue", "completion", "k16Expiry", "os1Expiry", "sdltDue", "noticeDue", "firstReg"];
  function sortedKeys(dl) {
    return KEY_ORDER.filter(function (k) { return dl.dates[k]; }).sort(function (x, y) {
      return (dl.dates[x].date - dl.dates[y].date) || (KEY_ORDER.indexOf(x) - KEY_ORDER.indexOf(y));
    });
  }
  function renderKeyDates(dl) {
    var rows = sortedKeys(dl).map(function (k) {
      var x = dl.dates[k];
      var when = x.end ? fmt(x.date) + " to " + fmt(x.end) : fmt(x.date);
      var rel = x.end ? (today() > x.end ? "closed" : today() >= x.date ? "open now" : "opens " + relative(x.date)) : relative(x.date);
      var past = x.end ? today() > x.end : x.date < today();
      return '<tr><th scope="row">' + esc(x.label) + (x.note ? '<span class="q-note">' + esc(x.note) + "</span>" : "") + "</th><td>" + esc(when) + '<span class="cl-rel' + (past ? " is-past" : "") + '">' + esc(rel) + "</span></td></tr>";
    });
    var h = '<section class="cl-key" aria-labelledby="cl-key-h"><h3 id="cl-key-h">Key dates</h3>';
    if (!rows.length) h += '<p class="cl-empty">No dates entered yet. Use Change on "Key dates" above to add them.</p>';
    else h += '<table class="q-table cl-key__table"><tbody>' + rows.join("") + "</tbody></table>";
    dl.warn.forEach(function (w) { h += '<p class="q-flag">' + esc(w) + "</p>"; });
    keyBox.innerHTML = h + "</section>";
  }

  function counts(f) {
    var done = 0, total = 0;
    visible.forEach(function (g, i) {
      var sd = 0, sn = 0;
      g.items.forEach(function (x) {
        var s = st(f, x);
        if (s.na) return;
        sn++; if (s.d) sd++;
      });
      done += sd; total += sn;
      var el = stagesBox.querySelectorAll(".cl-stage__count")[i];
      if (el) { el.textContent = sd + " of " + sn; el.classList.toggle("is-complete", sn > 0 && sd === sn); }
    });
    document.getElementById("cl-count").textContent = done + " of " + total + " items done" + (total && done === total ? ". File complete." : ".");
  }

  function summary(f, a) {
    var t = D.types[f.type], bits = [];
    t.questions.forEach(function (q) {
      if (q.opts) { q.opts.forEach(function (o) { if (a[q.k] === o[0]) bits.push(o[1].toLowerCase() + " route"); }); }
      else if (a[q.k]) bits.push(lc(q.t));
    });
    var rest = bits.length ? bits.join("; ") + "." : "no extra factors selected.";
    return t.label + (f.prop ? ", " + f.prop : "") + ". " + rest.charAt(0).toUpperCase() + rest.slice(1);
  }

  /* ---------- working note panel ---------- */
  function exchanged(f, list) {
    var keys = keyed(list);
    return keys.exchange ? clear(f, keys.exchange) : !!f.dates.exchange && parse(f.dates.exchange) <= today();
  }
  function line(x) { return esc(short(x.item.s || x.item.t)); }

  function nextHtml(f, list) {
    var n = nextSteps(f, list), h = "";
    if (n.done) return '<p>Every item is done or marked not needed.</p>';
    if (n.milestone) {
      var m = n.milestone;
      h += '<p class="wn-mile">Next milestone: <strong>' + line(m.x) + "</strong>" + (m.on.length ? ". Outstanding first: " + m.on.map(function (y) { return lc(short(y.item.s || y.item.t)); }).join("; ") + "." : ". Nothing outstanding, so it can be done now.") + "</p>";
    }
    if (n.now.length) h += '<h4>Do next</h4><ul class="wn-list">' + n.now.map(function (x) { return "<li>" + line(x) + "</li>"; }).join("") + "</ul>";
    if (n.waiting.length) h += '<h4>Waiting for, or to chase</h4><ul class="wn-list">' + n.waiting.map(function (x) { return "<li>" + line(x) + "</li>"; }).join("") + "</ul>";
    if (n.blocked.length) h += '<h4>Cannot be done yet</h4><ul class="wn-list">' + n.blocked.map(function (b) {
      return "<li>" + line(b.x) + '<span class="wn-on">Needs: ' + b.on.map(function (y) { return lc(short(y.item.s || y.item.t)); }).join("; ") + "</span></li>";
    }).join("") + "</ul>";
    return h;
  }
  function renderNotePanel(f, list) {
    var panel = document.getElementById("cl-wn");
    panel.hidden = f.mode !== "note";
    if (panel.hidden) return;
    document.getElementById("cl-next").innerHTML = '<div class="wn-next">' + nextHtml(f, list) + "</div>";
    var notes = f.notes || [];
    document.getElementById("cl-history").innerHTML = notes.length ? '<h4>Notes printed for this file</h4><ul class="wn-hist">' + notes.slice().reverse().map(function (n, i) {
      var d = new Date(n.at);
      return '<li><span>' + esc(d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) + " " + d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })) +
        "</span><span>" + esc((n.text || "No file notes").slice(0, 70)) + '</span><button type="button" class="linkbtn" data-reprint="' + (notes.length - 1 - i) + '">Reprint</button></li>';
    }).join("") + "</ul>" : "";
  }

  function renderPrintBar(f, list) {
    var a = answers(f), hint = document.getElementById("cl-print-hint");
    var stripBtn = document.getElementById("cl-print-strip"), noteBtn = document.getElementById("cl-print-note");
    noteBtn.hidden = f.mode !== "note";
    if (f.mode === "note") {
      var ex = exchanged(f, list);
      stripBtn.textContent = "Print the completion strip";
      hint.textContent = ex ? "Exchange has happened, so the completion strip can go on the file: exchange to completion on the front, post-completion on the back."
        : "The completion strip is for after exchange. Until then, print a working note each time you work on the file.";
    } else {
      stripBtn.textContent = "Print the strip";
      hint.textContent = "Prints on A4 as two strips with a cut line. Print double-sided, flipping on the long edge.";
    }
    /* linked sale and purchase on one sheet */
    var row = document.getElementById("cl-pair-row"), sel = document.getElementById("cl-pair");
    var want = (f.type === "purchase" || f.type === "sale") && a.linked ? (f.type === "purchase" ? "sale" : "purchase") : null;
    row.hidden = !want;
    if (want) {
      var opts = Object.keys(store.files).filter(function (id) { return store.files[id].type === want; });
      sel.innerHTML = '<option value="">Not on this sheet</option>' + opts.map(function (id) {
        var o = store.files[id];
        return '<option value="' + id + '"' + (f.pair === id ? " selected" : "") + ">" + esc((o.ref || "Untitled file") + " · " + D.types[o.type].label) + "</option>";
      }).join("");
      if (!opts.length) sel.innerHTML = '<option value="">No ' + want + " file saved yet</option>";
    }
  }

  var stepper = null;
  function render() {
    var f = file(), a = answers(f), dl = deadlines(f, a);
    fillFiles();
    form.elements.ref.value = f.ref || "";
    form.elements.prop.value = f.prop || "";
    form.querySelectorAll("input[name=type]").forEach(function (r) { r.checked = r.value === f.type; });
    form.querySelectorAll("input[name=mode]").forEach(function (r) { r.checked = r.value === (f.mode || "strip"); });
    renderQuestions(f, a);
    renderDateInputs(f, a);
    refreshOutput(f, a, dl);
    otherEl.value = f.other || "";
    sessionEl.value = f.draft || "";
    if (stepper) { if (f.ready) stepper.finish(); else stepper.restart(); }
  }
  function refreshOutput(f, a, dl) {
    a = a || answers(f); dl = dl || deadlines(f, a);
    document.getElementById("cl-title").textContent = f.ref || "Untitled file";
    document.getElementById("cl-summary").textContent = summary(f, a);
    renderKeyDates(dl);
    renderStages(f, a, dl);
    renderNotePanel(f, visible);
    renderPrintBar(f, visible);
  }

  /* ---------- events: set-up questions ---------- */
  form.addEventListener("submit", function (e) { e.preventDefault(); });
  form.addEventListener("input", function (e) {
    var f = file(), el = e.target;
    if (el.name === "ref" || el.name === "prop") {
      f[el.name] = el.value.trim();
      save();
      document.getElementById("cl-title").textContent = f.ref || "Untitled file";
      document.getElementById("cl-summary").textContent = summary(f, answers(f));
    }
  });
  form.addEventListener("change", function (e) {
    var f = file(), el = e.target;
    if (el.name === "ref" || el.name === "prop") { fillFiles(); return; }
    if (el.name === "type") {
      f.type = el.value; save();
      var a0 = answers(f);
      renderQuestions(f, a0); renderDateInputs(f, a0); refreshOutput(f, a0); fillFiles();
      return;
    }
    if (el.name === "mode") { f.mode = el.value; save(); refreshOutput(f); return; }
    if (el.hasAttribute("data-q")) {
      f.ans[f.type + "." + el.getAttribute("data-q")] = el.type === "radio" ? el.value : el.checked;
      save();
      var a = answers(f);
      renderDateInputs(f, a);
      refreshOutput(f, a);
      return;
    }
    if (el.hasAttribute("data-date")) {
      var k = el.getAttribute("data-date");
      if (el.value) f.dates[k] = el.value; else delete f.dates[k];
      save();
      refreshOutput(f);
    }
  });

  /* ---------- events: files ---------- */
  fileSel.addEventListener("change", function () { store.current = fileSel.value; save(); render(); });
  document.getElementById("cl-new").addEventListener("click", function () {
    newFile(); save(); render();
    form.elements.ref.focus();
    toast("New file started");
  });
  document.getElementById("cl-del").addEventListener("click", function () {
    var f = file();
    if (!window.confirm("Delete " + (f.ref ? "file " + f.ref : "this file") + " and all its ticks and notes from this browser?")) return;
    delete store.files[f.id];
    store.current = null;
    file(); save(); render();
    toast("File deleted");
  });
  document.getElementById("cl-clear").addEventListener("click", function () {
    if (!window.confirm("Remove every saved checklist, note and date from this browser? This cannot be undone.")) return;
    clearTimeout(saveTimer);
    try { window.localStorage.removeItem(KEY); } catch (e) { /* nothing stored */ }
    store = { v: 1, current: null, files: {} };
    newFile(); render();
    saveMsg.textContent = "All saved data cleared from this browser.";
    toast("All saved data cleared");
    window.scrollTo(0, 0);
  });
  document.getElementById("cl-pair").addEventListener("change", function (e) {
    var f = file(); f.pair = e.target.value || null; save();
  });

  /* ---------- events: checklist ---------- */
  function itemState(li) {
    var f = file(), id = li.getAttribute("data-id");
    return f.items[id] || (f.items[id] = {});
  }
  function tidy(li) {
    var f = file(), id = li.getAttribute("data-id"), s = f.items[id];
    if (s && !s.d && !s.na && !s.n) delete f.items[id];
  }
  function paintItem(li, s) {
    li.classList.toggle("is-done", !!s.d);
    li.classList.toggle("is-na", !!s.na);
    li.querySelector(".cl-when").textContent = s.d ? "Done " + fmtShort(s.d) : s.na ? "Not needed" : "";
    li.querySelector("input[type=checkbox]").disabled = !!s.na;
    li.querySelector("[data-act=na]").setAttribute("aria-pressed", s.na ? "true" : "false");
  }
  function afterTick() {
    var f = file();
    save(); counts(f); renderNotePanel(f, visible); renderPrintBar(f, visible);
  }
  stagesBox.addEventListener("change", function (e) {
    if (e.target.type !== "checkbox") return;
    var li = e.target.closest(".cl-item"), s = itemState(li);
    if (e.target.checked) s.d = iso(today()); else delete s.d;
    paintItem(li, s); tidy(li); afterTick();
  });
  stagesBox.addEventListener("click", function (e) {
    var b = e.target.closest(".cl-act");
    if (!b) return;
    var li = b.closest(".cl-item");
    if (b.getAttribute("data-act") === "note") {
      var box = li.querySelector(".cl-note"), open = box.hidden;
      box.hidden = !open;
      b.setAttribute("aria-expanded", open ? "true" : "false");
      if (open) box.querySelector("textarea").focus();
      return;
    }
    var s = itemState(li);
    if (s.na) delete s.na; else { s.na = true; delete s.d; li.querySelector("input[type=checkbox]").checked = false; }
    paintItem(li, s); tidy(li); afterTick();
  });
  stagesBox.addEventListener("input", function (e) {
    if (e.target.tagName !== "TEXTAREA") return;
    var li = e.target.closest(".cl-item"), s = itemState(li);
    s.n = e.target.value;
    if (!s.n) delete s.n;
    tidy(li); save();
  });
  otherEl.addEventListener("input", function () { file().other = otherEl.value; save(); });
  sessionEl.addEventListener("input", function () { file().draft = sessionEl.value; save(); });

  /* =========================================================
     Printing. Everything is built in the page and printed by
     the browser; nothing is uploaded.
     ========================================================= */
  function ddmm(isoStr) { var d = parse(isoStr); return d ? String(d.getUTCDate()).padStart(2, "0") + "/" + String(d.getUTCMonth() + 1).padStart(2, "0") + "/" + String(d.getUTCFullYear()).slice(2) : ""; }
  function dateOrBlank(dl, k) { return dl.dates[k] ? ddmm(iso(dl.dates[k].date)) : ""; }

  function stripHead(f, dl, side, phase) {
    var t = D.types[f.type];
    var h = '<div class="sh"><div class="sh__ref">' + esc(f.ref || "File ref") + '</div><div class="sh__prop">' + esc(f.prop || "") + "</div>" +
      '<div class="sh__type">' + esc(t.label) + (side === "back" ? " · reverse" : "") + "</div>";
    var fields = phase === "pre"
      ? [["Instructed", "instruction"], ["Exchange", "exchange"], ["Completion", "completion"]]
      : phase === "ex"
        ? [["Exchanged", "exchange"], ["Completion", "completion"], ["OS1 ends", "os1Expiry"], ["K16 ends", "k16Expiry"]]
        : [["Completed", "completion"], ["SDLT due", "sdltDue"], ["OS1 ends", "os1Expiry"]];
    if (phase === "ex" && f.type !== "purchase") fields = fields.filter(function (x) { return x[1] !== "os1Expiry" && x[1] !== "k16Expiry" || dl.dates[x[1]]; });
    if (phase === "post" && f.type === "sale") fields = [["Completed", "completion"]];
    h += '<dl class="sh__dates">' + fields.map(function (x) {
      return "<div><dt>" + x[0] + "</dt><dd>" + (dateOrBlank(dl, x[1]) || "&nbsp;") + "</dd></div>";
    }).join("") + "</dl></div>";
    return h;
  }
  function itemRow(f, x) {
    var s = st(f, x);
    return '<div class="si"><span class="si__box">' + (s.d ? "&#10003;" : "") + '</span><span class="si__t">' + esc(short(x.item.s || x.item.t)) + '</span><span class="si__d">' + (s.d ? ddmm(s.d) : "") + "</span></div>";
  }

  /* Blocks for one file: { html, phase, head } in print order. */
  function blocksFor(f, phases) {
    var a = answers(f), dl = deadlines(f, a), list = build(f, a), out = [];
    phases.forEach(function (ph, pi) {
      var first = true;
      list.forEach(function (g) {
        if ((g.stage.p || "pre") !== ph) return;
        var items = g.items.filter(function (x) { return !st(f, x).na; });
        if (!items.length) return;
        items.forEach(function (x, i) {
          out.push({ html: (i === 0 ? '<h5 class="sg">' + esc(g.stage.title) + "</h5>" : "") + itemRow(f, x), phase: ph, brk: first && pi > 0 });
          first = false;
        });
      });
      if (ph === "ex" && (f.type === "purchase" || f.type === "sale")) {
        out.push({ html: '<div class="sx">Notice to complete served <span></span> expires <span></span></div>', phase: ph });
      }
      if (ph === "post" && D.types[f.type].keep) {
        out.push({ html: '<div class="sx">Keep file until <span></span> (' + D.types[f.type].keep + " years)</div>", phase: ph });
      }
    });
    return { blocks: out, dl: dl };
  }

  function emptyPanel(el, f, dl, side, phase) {
    el.innerHTML = (f ? stripHead(f, dl, side, phase) : "") + '<div class="sb"></div><div class="sl"><h5 class="sg">' + (f ? "Notes" : "File notes") + "</h5>" + new Array(60).join('<i></i>') + "</div>";
    return el.querySelector(".sb");
  }
  function overflows(el) { return el.scrollHeight > el.clientHeight + 1; }

  /* Pour blocks into the given panels in order; false if they do not fit. */
  function pour(job, panels) {
    var pi = 0, body = null, phaseOf = {};
    function openPanel(i, ph) {
      var side = job.sides[i];
      body = emptyPanel(panels[i], job.f, job.dl, side, ph);
      phaseOf[i] = ph;
    }
    if (!job.blocks.length) { openPanel(0, job.firstPhase); return true; }
    openPanel(0, job.blocks[0].phase);
    var count = 0;
    for (var b = 0; b < job.blocks.length; b++) {
      var blk = job.blocks[b];
      if (blk.brk && count > 0) {
        if (++pi >= panels.length) return false;
        openPanel(pi, blk.phase); count = 0;
      }
      var wrap = document.createElement("div");
      wrap.className = "sbk";
      wrap.innerHTML = blk.html;
      body.appendChild(wrap);
      if (overflows(panels[pi])) {
        body.removeChild(wrap);
        if (++pi >= panels.length) return false;
        openPanel(pi, blk.phase); count = 0;
        body.appendChild(wrap);
        if (overflows(panels[pi])) return false;
      }
      count++;
    }
    for (var r = pi + 1; r < panels.length; r++) emptyPanel(panels[r], job.f, job.dl, job.sides[r], phaseOf[pi]);
    return true;
  }

  function sheetHtml() {
    return '<div class="sheet"><div class="strip" data-slot="0"></div><div class="strip strip--cut" data-slot="1"></div></div>' +
      '<div class="sheet"><div class="strip" data-slot="3"></div><div class="strip strip--cut" data-slot="2"></div></div>';
  }

  function buildStrip() {
    var f = file();
    var phases = f.mode === "note" ? ["ex", "post"] : ["pre", "ex", "post"];
    var files = [f];
    var pair = f.pair && store.files[f.pair];
    if (pair && answers(f).linked) {
      /* sale on the left, purchase on the right */
      files = f.type === "sale" ? [f, pair] : [pair, f];
    }
    printout.className = "cl-printout is-strip";
    printout.innerHTML = sheetHtml();
    var slot = function (n) { return printout.querySelector('[data-slot="' + n + '"]'); };
    var jobs = files.map(function (ff) {
      var r = blocksFor(ff, phases);
      return { f: ff, blocks: r.blocks, dl: r.dl, firstPhase: phases[0] };
    });
    var sizes = [8.5, 8, 7.5, 7, 6.5, 6];
    function tryFit(job, nums, sides) {
      job.sides = sides;
      var panels = nums.map(slot);
      for (var i = 0; i < sizes.length; i++) {
        panels.forEach(function (p) { p.style.fontSize = sizes[i] + "pt"; });
        if (pour(job, panels)) return true;
      }
      return false;
    }
    if (jobs.length === 2) {
      tryFit(jobs[0], [0, 2], ["front", "back"]);
      tryFit(jobs[1], [1, 3], ["front", "back"]);
    } else {
      var j = jobs[0];
      /* one strip, front and back, if it reads comfortably; otherwise carry on to the second strip */
      j.sides = ["front", "back"];
      var ok = false, panels = [slot(0), slot(2)];
      for (var i = 0; i < 3 && !ok; i++) {
        panels.forEach(function (p) { p.style.fontSize = sizes[i] + "pt"; });
        ok = pour(j, panels);
      }
      if (ok) {
        [slot(1), slot(3)].forEach(function (p, k) { p.style.fontSize = "8pt"; emptyPanel(p, null, null, k ? "back" : "front"); });
      } else {
        tryFit(j, [0, 2, 1, 3], ["front", "back", "front", "back"]);
      }
    }
  }

  function noteHtml(f, text, when, prevAt) {
    var a = answers(f), dl = deadlines(f, a), list = build(f, a);
    var d = new Date(when);
    var stamp = d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) + ", " + d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
    var h = '<article class="wn-page"><header class="wn-head"><div><p class="wn-kicker">Working note</p><h1>' + esc(f.ref || "Untitled file") + "</h1><p>" + esc(summary(f, a)) + "</p></div>" +
      '<div class="wn-when"><b>' + esc(stamp) + "</b>" + (prevAt ? "Previous note: " + esc(new Date(prevAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })) : "First note on this file") + "</div></header>";
    var keys = sortedKeys(dl);
    if (keys.length) h += '<p class="wn-dates">' + keys.map(function (k) { var x = dl.dates[k]; return "<span>" + esc(x.label) + " <b>" + esc(x.end ? fmtShort(iso(x.date)) + " to " + fmtShort(iso(x.end)) : fmtShort(iso(x.date))) + "</b></span>"; }).join("") + "</p>";
    dl.warn.forEach(function (w) { h += '<p class="wn-warn">' + esc(w) + "</p>"; });
    /* on file */
    var onFile = [];
    list.forEach(function (g) {
      var done = g.items.filter(function (x) { return st(f, x).d; });
      if (done.length) onFile.push("<div><h5>" + esc(g.stage.title) + "</h5><ul>" + done.map(function (x) { return "<li>" + esc(short(x.item.s || x.item.t)) + " <i>" + esc(ddmm(st(f, x).d)) + "</i></li>"; }).join("") + "</ul></div>");
    });
    h += '<h2>On file</h2>' + (onFile.length ? '<div class="wn-onfile">' + onFile.join("") + "</div>" : "<p>Nothing recorded yet.</p>");
    h += "<h2>To do next</h2>" + nextHtml(f, list);
    h += "<h2>File notes</h2>";
    if (text) h += '<p class="wn-text">' + esc(text) + "</p>";
    if (f.other) h += '<p class="wn-text"><b>Other issues:</b> ' + esc(f.other) + "</p>";
    h += '<div class="wn-lines">' + new Array(9).join("<i></i>") + "</div></article>";
    return h;
  }

  function printNow(cls) {
    document.body.classList.add(cls);
    var done = function () { document.body.classList.remove(cls); window.removeEventListener("afterprint", done); };
    window.addEventListener("afterprint", done);
    window.print();
    setTimeout(done, 1500);
  }

  document.getElementById("cl-print-strip").addEventListener("click", function () {
    buildStrip();
    printNow("printing-strip");
  });
  document.getElementById("cl-print-note").addEventListener("click", function () {
    var f = file(), now = new Date().toISOString(), notes = f.notes || (f.notes = []);
    var prev = notes.length ? notes[notes.length - 1].at : null;
    var html = noteHtml(f, sessionEl.value.trim(), now, prev);
    notes.push({ at: now, text: sessionEl.value.trim(), html: html });
    if (notes.length > 60) notes.shift();
    f.draft = ""; sessionEl.value = "";
    save();
    renderNotePanel(f, visible);
    printout.className = "cl-printout is-note";
    printout.innerHTML = html;
    printNow("printing-note");
  });
  document.getElementById("cl-history").addEventListener("click", function (e) {
    var b = e.target.closest("[data-reprint]");
    if (!b) return;
    var n = (file().notes || [])[+b.getAttribute("data-reprint")];
    if (!n) return;
    printout.className = "cl-printout is-note";
    printout.innerHTML = n.html;
    printNow("printing-note");
  });

  /* ---------- CSV export ---------- */
  function cell(v) {
    v = String(v == null ? "" : v);
    if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; /* stop spreadsheet formula injection */
    return '"' + v.replace(/"/g, '""') + '"';
  }
  document.getElementById("cl-csv").addEventListener("click", function () {
    var f = file(), a = answers(f), dl = deadlines(f, a), rows = [];
    rows.push(["File reference", f.ref], ["Property", f.prop], ["Matter", summary(f, a)], ["Exported", fmt(today())], []);
    rows.push(["Key date", "Date", "Note"]);
    Object.keys(dl.dates).forEach(function (k) {
      var x = dl.dates[k];
      rows.push([x.label, x.end ? iso(x.date) + " to " + iso(x.end) : iso(x.date), x.note]);
    });
    dl.warn.forEach(function (w) { rows.push(["Warning", "", w]); });
    rows.push([], ["Stage", "Item", "Status", "Done on", "Key date", "Note"]);
    visible.forEach(function (g) {
      g.items.forEach(function (x) {
        var s = st(f, x), kd = x.item.d && dl.dates[x.item.d];
        rows.push([g.stage.title, x.item.t, s.d ? "Done" : s.na ? "Not needed" : "Open", s.d || "", kd ? iso(kd.date) : "", s.n || ""]);
      });
    });
    if (f.other) rows.push([], ["Other issues", f.other]);
    var csv = "﻿" + rows.map(function (r) { return r.map(cell).join(","); }).join("\r\n");
    var url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    var link = document.createElement("a");
    link.href = url;
    link.download = "checklist-" + ((f.ref || "file").replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "") || "file") + ".csv";
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    toast("CSV downloaded");
  });

  /* ---------- start ---------- */
  fillTypes();
  if (!canSave) showNoSave();
  /* files saved before the step-by-step set-up count as set up */
  Object.keys(store.files).forEach(function (id) { var x = store.files[id]; if (x.ready === undefined && x.ref) x.ready = true; });
  file();
  render();
  if (window.Steps) {
    stepper = window.Steps(form, {
      results: view,
      finish: "Open the file",
      onComplete: function () { var f = file(); if (!f.ready) { f.ready = true; save(); } fillFiles(); },
      summary: function (step) {
        if (step.getAttribute("data-label") !== "File") return null;
        var f = file();
        return (f.ref || "Untitled file") + (f.prop ? ", " + f.prop : "");
      }
    });
    if (file().ready) stepper.finish();
  }

  /* exposed for testing in the console only; nothing leaves the page */
  window.FILE_CHECKLIST = {
    addWorking: function (s, n) { return iso(addWorking(parse(s), n)); }, test: test,
    next: function () { var f = file(); return nextSteps(f, build(f, answers(f))); },
    buildStrip: buildStrip, noteHtml: function () { var f = file(); return noteHtml(f, "", new Date().toISOString(), null); }
  };
})();
