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
  var typeSel = document.getElementById("cl-type");
  var qBox = document.getElementById("cl-q");
  var dBox = document.getElementById("cl-dates");
  var stagesBox = document.getElementById("cl-stages");
  var keyBox = document.getElementById("cl-keydates");
  var otherEl = document.getElementById("cl-other");
  var otherPrint = document.getElementById("cl-other-print");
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
    store.files[id] = { id: id, ref: "", prop: "", type: "purchase", ans: {}, dates: {}, items: {}, other: "", created: new Date().toISOString() };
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

  /* ---------- form rendering ---------- */
  function fillTypes() {
    typeSel.innerHTML = D.order.map(function (k) { return '<option value="' + k + '">' + esc(D.types[k].label) + "</option>"; }).join("");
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
  var visible = []; /* [{stage, items:[{id, item}]}] for counts and export */

  function chip(key, dl) {
    var x = dl.dates[key];
    if (!x) return "";
    var past = x.date < today() && !x.end;
    var txt = x.end ? fmt(x.date) + " to " + fmt(x.end) : fmt(x.date);
    return '<span class="cl-chip' + (past ? " is-past" : "") + '">' + esc(txt) + "</span>";
  }

  function renderStages(f, a, dl) {
    visible = [];
    var t = D.types[f.type], h = "";
    t.stages.forEach(function (s, si) {
      var items = s.items.filter(function (it) { return test(it.if, a); }).map(function (it) {
        return { id: f.type + "." + hash(it.t), item: it };
      });
      if (!items.length) return;
      visible.push({ stage: s, items: items });
      h += '<section class="cl-card cl-stage" data-stage="' + si + '"><div class="cl-stage__head"><h3><span class="cl-num">' + String(visible.length).padStart(2, "0") + "</span>" + esc(s.title) + '</h3><span class="cl-stage__count"></span></div><ul class="cl-list">';
      items.forEach(function (x) {
        var st = f.items[x.id] || {}, it = x.item;
        h += '<li class="cl-item' + (st.d ? " is-done" : "") + (st.na ? " is-na" : "") + '" data-id="' + x.id + '">' +
          '<label class="cl-tick"><input type="checkbox"' + (st.d ? " checked" : "") + (st.na ? " disabled" : "") + '><span class="cl-box" aria-hidden="true"></span>' +
          '<span class="cl-text">' + esc(it.t) + (it.h ? '<span class="cl-hint">' + esc(it.h) + "</span>" : "") + "</span></label>" +
          '<div class="cl-side">' + (it.d ? chip(it.d, dl) : "") +
          '<span class="cl-when">' + (st.d ? "Done " + esc(fmtShort(st.d)) : st.na ? "Not needed" : "") + "</span>" +
          '<button type="button" class="cl-act" data-act="note" aria-expanded="' + (st.n ? "true" : "false") + '">Note</button>' +
          '<button type="button" class="cl-act" data-act="na" aria-pressed="' + (st.na ? "true" : "false") + '">N/A</button></div>' +
          '<div class="cl-note"' + (st.n ? "" : " hidden") + '><textarea rows="2" aria-label="Note for this item">' + esc(st.n || "") + "</textarea></div>" +
          '<div class="cl-print-text">' + esc(st.n || "") + "</div></li>";
      });
      h += "</ul></section>";
    });
    stagesBox.innerHTML = h;
    counts(f);
  }

  function renderKeyDates(dl) {
    var order = ["instruction", "s42", "counterMin", "counter", "tribunal", "searches", "offer", "exchange", "cotDue", "completion", "k16Expiry", "os1Expiry", "sdltDue", "noticeDue", "firstReg"];
    var keys = order.filter(function (k) { return dl.dates[k]; }).sort(function (x, y) {
      return (dl.dates[x].date - dl.dates[y].date) || (order.indexOf(x) - order.indexOf(y));
    });
    var rows = keys.map(function (k) {
      var x = dl.dates[k];
      var when = x.end ? fmt(x.date) + " to " + fmt(x.end) : fmt(x.date);
      var rel = x.end ? (today() > x.end ? "closed" : today() >= x.date ? "open now" : "opens " + relative(x.date)) : relative(x.date);
      var past = x.end ? today() > x.end : x.date < today();
      return '<tr><th scope="row">' + esc(x.label) + (x.note ? '<span class="q-note">' + esc(x.note) + "</span>" : "") + "</th><td>" + esc(when) + '<span class="cl-rel' + (past ? " is-past" : "") + '">' + esc(rel) + "</span></td></tr>";
    });
    var h = '<section class="cl-card cl-key" aria-labelledby="cl-key-h"><h3 id="cl-key-h">Key dates</h3>';
    if (!rows.length) h += '<p class="cl-empty">Enter dates in the form to see deadlines worked out here.</p>';
    else h += '<table class="q-table cl-key__table"><tbody>' + rows.join("") + "</tbody></table>";
    dl.warn.forEach(function (w) { h += '<p class="q-flag">' + esc(w) + "</p>"; });
    keyBox.innerHTML = h + "</section>";
  }

  function counts(f) {
    var done = 0, total = 0;
    visible.forEach(function (v, i) {
      var sd = 0, sn = 0;
      v.items.forEach(function (x) {
        var st = f.items[x.id] || {};
        if (st.na) return;
        sn++; if (st.d) sd++;
      });
      done += sd; total += sn;
      var el = stagesBox.querySelectorAll(".cl-stage__count")[i];
      if (el) { el.textContent = sd + " of " + sn; el.classList.toggle("is-complete", sn > 0 && sd === sn); }
    });
    document.getElementById("cl-count").textContent = done + " of " + total + " items done" + (total && done === total ? ". File complete." : ".");
    document.getElementById("cl-bar").style.width = total ? (done / total * 100) + "%" : "0";
  }

  function summary(f, a) {
    var t = D.types[f.type], bits = [];
    t.questions.forEach(function (q) {
      if (q.opts) { q.opts.forEach(function (o) { if (a[q.k] === o[0]) bits.push(o[1].toLowerCase() + " route"); }); }
      else if (a[q.k]) bits.push(q.t.charAt(0).toLowerCase() + q.t.slice(1));
    });
    var rest = bits.length ? bits.join("; ") + "." : "no extra factors selected.";
    return t.label + (f.prop ? ", " + f.prop : "") + ". " + rest.charAt(0).toUpperCase() + rest.slice(1);
  }

  function render() {
    var f = file(), a = answers(f), dl = deadlines(f, a);
    fillFiles();
    form.elements.ref.value = f.ref || "";
    form.elements.prop.value = f.prop || "";
    typeSel.value = f.type;
    renderQuestions(f, a);
    renderDateInputs(f, a);
    refreshOutput(f, a, dl);
    otherEl.value = f.other || "";
    otherPrint.textContent = f.other || "";
  }
  function refreshOutput(f, a, dl) {
    a = a || answers(f); dl = dl || deadlines(f, a);
    document.getElementById("cl-title").textContent = f.ref || "Untitled file";
    document.getElementById("cl-summary").textContent = summary(f, a);
    renderKeyDates(dl);
    renderStages(f, a, dl);
  }

  /* ---------- events: form ---------- */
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
    if (el === fileSel) { store.current = el.value; save(); render(); return; }
    if (el.name === "ref" || el.name === "prop") { fillFiles(); return; }
    if (el === typeSel) { f.type = el.value; save(); render(); return; }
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
  });

  /* ---------- events: checklist ---------- */
  function itemState(li) {
    var f = file(), id = li.getAttribute("data-id");
    return f.items[id] || (f.items[id] = {});
  }
  function tidy(li) {
    var f = file(), id = li.getAttribute("data-id"), st = f.items[id];
    if (st && !st.d && !st.na && !st.n) delete f.items[id];
  }
  function paintItem(li, st) {
    li.classList.toggle("is-done", !!st.d);
    li.classList.toggle("is-na", !!st.na);
    li.querySelector(".cl-when").textContent = st.d ? "Done " + fmtShort(st.d) : st.na ? "Not needed" : "";
    li.querySelector("input[type=checkbox]").disabled = !!st.na;
    li.querySelector("[data-act=na]").setAttribute("aria-pressed", st.na ? "true" : "false");
  }
  stagesBox.addEventListener("change", function (e) {
    if (e.target.type !== "checkbox") return;
    var li = e.target.closest(".cl-item"), st = itemState(li);
    if (e.target.checked) st.d = iso(today()); else delete st.d;
    paintItem(li, st); tidy(li); save(); counts(file());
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
    var st = itemState(li);
    if (st.na) delete st.na; else { st.na = true; delete st.d; li.querySelector("input[type=checkbox]").checked = false; }
    paintItem(li, st); tidy(li); save(); counts(file());
  });
  stagesBox.addEventListener("input", function (e) {
    if (e.target.tagName !== "TEXTAREA") return;
    var li = e.target.closest(".cl-item"), st = itemState(li);
    st.n = e.target.value;
    if (!st.n) delete st.n;
    li.querySelector(".cl-print-text").textContent = e.target.value;
    tidy(li); save();
  });
  otherEl.addEventListener("input", function () {
    file().other = otherEl.value;
    otherPrint.textContent = otherEl.value;
    save();
  });

  /* ---------- print and export ---------- */
  document.getElementById("cl-print").addEventListener("click", function () { window.print(); });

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
    visible.forEach(function (v) {
      v.items.forEach(function (x) {
        var st = f.items[x.id] || {}, kd = x.item.d && dl.dates[x.item.d];
        rows.push([v.stage.title, x.item.t, st.d ? "Done" : st.na ? "Not needed" : "Open", st.d || "", kd ? iso(kd.date) : "", st.n || ""]);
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
  file();
  render();

  /* exposed for testing in the console only; nothing leaves the page */
  window.FILE_CHECKLIST = { addWorking: function (s, n) { return iso(addWorking(parse(s), n)); }, test: test };
})();
