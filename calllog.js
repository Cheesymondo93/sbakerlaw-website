/* =========================================================
   Daily Call Log
   One typed line per call is read into a row of the day's table.
   Everything is kept in this browser's localStorage only:
     sbl-calllog-settings   heading, extensions, options
     sbl-calllog-contacts   people logged before (if switched on)
     sbl-calllog-day-YYYY-MM-DD   that day's calls
   Old days and unused contacts are removed on load.
   ========================================================= */
(function () {
  "use strict";

  var P = window.CallLogParse;
  var $ = function (s) { return document.querySelector(s); };
  var PREFIX = "sbl-calllog-", K_SET = PREFIX + "settings", K_CON = PREFIX + "contacts", K_DAY = PREFIX + "day-";

  var lsGet = function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } };
  var lsSet = function (k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } };
  var lsDel = function (k) { try { localStorage.removeItem(k); } catch (e) { /* nothing stored */ } };
  function readJson(k, fallback) { try { var v = JSON.parse(lsGet(k)); return v == null ? fallback : v; } catch (e) { return fallback; } }

  var DEFAULTS = { title: "Telephone log", team: "", sub: "", exts: [], learn: true, keep: 30, keepC: 90, blank: 0, panel: true };
  var settings = Object.assign({}, DEFAULTS, readJson(K_SET, {}));
  var contacts = readJson(K_CON, []);
  var storageOk = lsSet(PREFIX + "test", "1"); lsDel(PREFIX + "test");

  /* ---------- dates ---------- */
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function keyOf(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function dateOf(key) { var p = key.split("-"); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function todayKey() { return keyOf(new Date()); }
  function nowHM() { var d = new Date(); return pad(d.getHours()) + ":" + pad(d.getMinutes()); }
  var DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  var MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  function plainDate(key) { var d = dateOf(key); return d.getDate() + " " + MONTHS[d.getMonth()] + " " + d.getFullYear(); }
  function longDate(key) { return DAYS[dateOf(key).getDay()] + " " + plainDate(key); }
  function shiftKey(key, n) { var d = dateOf(key); d.setDate(d.getDate() + n); return keyOf(d); }
  function daysAgo(key) { return Math.round((dateOf(todayKey()) - dateOf(key)) / 864e5); }

  /* ---------- storage ---------- */
  function saveSettings() { lsSet(K_SET, JSON.stringify(settings)); }
  function saveContacts() { lsSet(K_CON, JSON.stringify(contacts)); }
  function loadDay(key) { return readJson(K_DAY + key, []); }
  function saveDay() {
    if (calls.length) lsSet(K_DAY + day, JSON.stringify(calls)); else lsDel(K_DAY + day);
  }
  function storedDays() {
    var out = [];
    try { for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k && k.indexOf(K_DAY) === 0) out.push(k.slice(K_DAY.length)); } } catch (e) { /* none */ }
    return out.sort();
  }
  function prune() {
    var keep = +settings.keep || 30;
    storedDays().forEach(function (k) { if (daysAgo(k) >= keep) lsDel(K_DAY + k); });
    var limit = Date.now() - (+settings.keepC || 90) * 864e5, before = contacts.length;
    contacts = contacts.filter(function (c) { return (c.last || 0) >= limit; });
    if (contacts.length !== before) saveContacts();
  }

  /* ---------- state ---------- */
  var day = todayKey(), followToday = true, calls = [], undo = null;
  prune();
  calls = loadDay(day);

  function ctx() { return { exts: settings.exts, contacts: settings.learn ? contacts : [] }; }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function byTime(a, b) { return (a.t || "").localeCompare(b.t || "") || (a.n || 0) - (b.n || 0); }

  function learn(c) {
    if (!settings.learn || !c.name || !(c.ref || c.tel)) return;
    var hit = null, ref = (c.ref || "").toLowerCase(), name = c.name.toLowerCase();
    contacts.forEach(function (x) {
      if (hit) return;
      if (ref && (x.ref || "").toLowerCase() === ref) hit = x;
      else if (!ref && !x.ref && (x.name || "").toLowerCase() === name) hit = x;
    });
    if (!hit) { hit = { ref: c.ref || "", name: "", tel: "" }; contacts.push(hit); }
    hit.name = c.name; if (c.tel) hit.tel = c.tel; if (c.ref) hit.ref = c.ref;
    hit.last = Date.now();
    saveContacts(); renderContacts();
  }

  /* ---------- status line ---------- */
  var statusEl = $("#cl-status"), statusTimer;
  function status(msg, action) {
    clearTimeout(statusTimer);
    statusEl.textContent = msg;
    if (action) {
      var b = document.createElement("button");
      b.type = "button"; b.className = "cl-status__btn"; b.textContent = action.label;
      b.addEventListener("click", function () { action.fn(); statusEl.textContent = ""; });
      statusEl.appendChild(document.createTextNode(" ")); statusEl.appendChild(b);
    }
    statusTimer = setTimeout(function () { statusEl.textContent = ""; }, action ? 9000 : 4500);
  }

  /* ---------- heading ---------- */
  function renderHead() {
    $("#cl-title").textContent = settings.title || DEFAULTS.title;
    $("#cl-team").textContent = settings.team || "";
    $("#cl-team").hidden = !settings.team;
    $("#cl-sub").textContent = settings.sub || "";
    $("#cl-sub").hidden = !settings.sub;
    $("#cl-date-text").textContent = longDate(day);
    $("#cl-date").value = day;
    $("#cl-date").max = todayKey();
    $("#cl-next").disabled = day >= todayKey();
    $("#cl-today").hidden = day === todayKey();
    var n = calls.length;
    $("#cl-count").textContent = n ? n + (n === 1 ? " call" : " calls") : "";
  }

  /* ---------- the table ---------- */
  var FIELDS = [
    { k: "t", label: "Time", cls: "is-mono", w: 5 },
    { k: "ref", label: "Reference", cls: "is-mono" },
    { k: "ext", label: "Extension", cls: "is-mono is-ext" },
    { k: "name", label: "Name", area: true },
    { k: "tel", label: "Telephone", cls: "is-mono", area: true },
    { k: "re", label: "Regarding", area: true },
    { k: "notes", label: "Notes", area: true }
  ];
  var rowsEl = $("#cl-rows");

  function renderRows(flashId) {
    var list = calls.slice().sort(byTime).reverse();
    rowsEl.textContent = "";
    list.forEach(function (c) {
      var tr = document.createElement("tr");
      tr.dataset.id = c.id;
      if (c.id === flashId) tr.className = "is-new";
      FIELDS.forEach(function (f) {
        var td = document.createElement("td"), el = document.createElement(f.area ? "textarea" : "input");
        if (!f.area) el.type = "text"; else el.rows = 1;
        el.className = "cl-cell" + (f.cls ? " " + f.cls : "") + (c.mem && c.mem[f.k] ? " is-mem" : "");
        el.value = c[f.k] || "";
        el.dataset.k = f.k;
        el.setAttribute("aria-label", f.label + ", call at " + (c.t || "no time"));
        el.spellcheck = f.k === "re" || f.k === "notes";
        el.autocomplete = "off";
        if (c.mem && c.mem[f.k]) el.title = "Filled in from your saved contacts";
        if (f.k === "ext" && c.who) el.title = c.who;
        td.appendChild(el); tr.appendChild(td);
      });
      var del = document.createElement("td"), b = document.createElement("button");
      b.type = "button"; b.className = "cl-del"; b.innerHTML = "&times;";
      b.setAttribute("aria-label", "Remove the call at " + (c.t || "no time") + (c.name ? " with " + c.name : ""));
      del.appendChild(b); tr.appendChild(del);
      rowsEl.appendChild(tr);
    });
    $("#cl-empty").hidden = calls.length > 0;
    rowsEl.querySelectorAll("textarea").forEach(grow);
    renderHead();
  }
  function grow(ta) { ta.style.height = "auto"; ta.style.height = ta.scrollHeight + "px"; }
  function callById(id) { for (var i = 0; i < calls.length; i++) if (calls[i].id === id) return calls[i]; return null; }

  var saveTimer;
  rowsEl.addEventListener("input", function (e) {
    var el = e.target, tr = el.closest("tr"), c = tr && callById(tr.dataset.id);
    if (!c || !el.dataset.k) return;
    var k = el.dataset.k;
    c[k] = el.value;
    if (c.mem) delete c.mem[k];
    el.classList.remove("is-mem"); el.removeAttribute("title");
    if (k === "ext") c.extSet = !!el.value;
    if (k === "ref" && !c.extSet) {
      var x = P.extFor(c.ref, settings.exts), extEl = tr.querySelector('[data-k="ext"]');
      c.ext = x ? x.ext : ""; c.who = x ? x.who : "";
      extEl.value = c.ext; extEl.title = c.who || "";
    }
    if (el.tagName === "TEXTAREA") grow(el);
    clearTimeout(saveTimer); saveTimer = setTimeout(saveDay, 250);
  });
  rowsEl.addEventListener("change", function (e) {
    var tr = e.target.closest("tr"), c = tr && callById(tr.dataset.id);
    if (!c) return;
    if (e.target.dataset.k === "tel") {
      var d = c.tel.replace(/\D/g, "");
      var ph = P.takePhone(c.tel);
      if (ph.tel && !ph.rest) { c.tel = ph.tel; e.target.value = ph.tel; }
      else if (/^\d{10,11}$/.test(d) && d.charAt(0) === "0") { c.tel = P.formatUk(d); e.target.value = c.tel; }
    }
    saveDay();
    if (/^(ref|name|tel)$/.test(e.target.dataset.k)) learn(c);
    renderHead();
  });
  rowsEl.addEventListener("click", function (e) {
    var b = e.target.closest(".cl-del"); if (!b) return;
    var id = b.closest("tr").dataset.id, c = callById(id), idx = calls.indexOf(c);
    calls.splice(idx, 1); saveDay(); renderRows();
    undo = { call: c, day: day };
    status("Removed the call at " + (c.t || "no time") + ".", { label: "Undo", fn: function () {
      if (!undo || undo.day !== day) return;
      calls.push(undo.call); undo = null; saveDay(); renderRows(c.id);
    } });
    line.focus();
  });

  // arrow keys move between calls in the same column; Esc goes back to the line
  rowsEl.addEventListener("keydown", function (e) {
    var el = e.target; if (!el.dataset || !el.dataset.k) return;
    if (e.key === "Escape") { e.preventDefault(); line.focus(); return; }
    // Enter moves down a call; only the notes take a new line, with Shift+Enter
    var enter = e.key === "Enter" && !(el.dataset.k === "notes" && e.shiftKey);
    var up = e.key === "ArrowUp", down = e.key === "ArrowDown" || enter;
    if (!up && !down) return;
    if (el.tagName === "TEXTAREA" && !enter) {
      if (up && el.selectionStart > el.value.indexOf("\n") && el.value.indexOf("\n") > -1) return;
      if (down && e.key === "ArrowDown" && el.value.indexOf("\n", el.selectionEnd) > -1) return;
    }
    var tr = el.closest("tr"), next = up ? tr.previousElementSibling : tr.nextElementSibling;
    if (!next) { if (up || enter) { e.preventDefault(); line.focus(); } return; }
    e.preventDefault();
    var t = next.querySelector('[data-k="' + el.dataset.k + '"]');
    t.focus(); if (t.select && el.tagName === "INPUT") t.select();
  });

  /* ---------- the line ---------- */
  var line = $("#cl-line"), readEl = $("#cl-read"), sugEl = $("#cl-suggest"), sugs = [], sugAt = 0;
  var READ = [["ref", "Reference"], ["ext", "Ext."], ["name", "Name"], ["tel", "Telephone"], ["re", "Regarding"], ["notes", "Notes"]];

  function renderRead() {
    var v = line.value.trim();
    readEl.textContent = "";
    readEl.classList.toggle("is-on", !!v);
    if (!v) return;
    var r = P.parse(v, ctx());
    READ.forEach(function (p) {
      var wrap = document.createElement("div"), dt = document.createElement("dt"), dd = document.createElement("dd");
      wrap.className = "cl-read__item" + (r[p[0]] ? "" : " is-empty") + (r.fromMemory[p[0]] ? " is-mem" : "");
      dt.textContent = p[0] === "ext" && r.who ? "Ext. (" + r.who + ")" : p[1];
      dd.textContent = r[p[0]] || "–";
      wrap.appendChild(dt); wrap.appendChild(dd); readEl.appendChild(wrap);
    });
  }

  function currentWord() {
    var pos = line.selectionStart, before = line.value.slice(0, pos), m = before.match(/(\S+)$/);
    if (!m) return null;
    // no suggestions once into the subject or the notes
    if (/(^|\s)(re:?|regarding|about)\s|\/\/|notes?:/i.test(before.slice(0, m.index))) return null;
    return { word: m[1], start: m.index, end: pos };
  }
  function renderSuggest() {
    var cw = currentWord();
    sugs = cw && !/^[+(]|^0\d/.test(cw.word) ? P.suggest(cw.word, ctx(), 6) : [];
    if (sugs.length === 1 && cw && sugs[0].insert.toLowerCase() === cw.word.toLowerCase()) sugs = [];
    sugAt = 0;
    sugEl.textContent = "";
    sugs.forEach(function (s, i) {
      var li = document.createElement("li");
      li.id = "cl-sug-" + i; li.setAttribute("role", "option"); li.className = "cl-suggest__item";
      li.setAttribute("aria-selected", i === sugAt ? "true" : "false");
      var a = document.createElement("span"); a.className = "cl-suggest__ref"; a.textContent = s.ref || "no ref";
      var b = document.createElement("span"); b.className = "cl-suggest__name"; b.textContent = s.name || "";
      var c = document.createElement("span"); c.className = "cl-suggest__meta";
      c.textContent = s.kind === "ext" ? "ext " + s.ext : (s.tel || "");
      li.appendChild(a); li.appendChild(b); li.appendChild(c);
      li.addEventListener("mousedown", function (e) { e.preventDefault(); take(i); });
      sugEl.appendChild(li);
    });
    sugEl.hidden = !sugs.length;
    line.setAttribute("aria-expanded", sugs.length ? "true" : "false");
    if (sugs.length) line.setAttribute("aria-activedescendant", "cl-sug-0"); else line.removeAttribute("aria-activedescendant");
  }
  function moveSug(n) {
    if (!sugs.length) return;
    sugAt = (sugAt + n + sugs.length) % sugs.length;
    sugEl.querySelectorAll("li").forEach(function (li, i) { li.setAttribute("aria-selected", i === sugAt ? "true" : "false"); });
    line.setAttribute("aria-activedescendant", "cl-sug-" + sugAt);
  }
  function take(i) {
    var s = sugs[i], cw = currentWord(); if (!s || !cw) return;
    var ins = s.insert + " ";
    line.value = line.value.slice(0, cw.start) + ins + line.value.slice(cw.end).replace(/^\s+/, "");
    var p = cw.start + ins.length; line.setSelectionRange(p, p);
    sugs = []; sugEl.hidden = true; line.setAttribute("aria-expanded", "false");
    renderRead(); line.focus();
  }

  function addLine() {
    var v = line.value.trim(); if (!v) return;
    if (followToday && day !== todayKey()) { goTo(todayKey()); }
    var r = P.parse(v, ctx());
    var c = { id: uid(), n: Date.now(), t: nowHM(), ref: r.ref, ext: r.ext, who: r.who, name: r.name, tel: r.tel, re: r.re, notes: r.notes, mem: r.fromMemory };
    calls.push(c);
    if (!saveDayChecked()) return;
    learn(c);
    line.value = ""; renderRead(); renderSuggest();
    renderRows(c.id);
    status("Logged at " + c.t + (r.name ? " with " + r.name : "") + ".");
  }
  function saveDayChecked() {
    saveDay();
    if (!storageOk) status("Your browser is not letting this page save, so the log will be lost when the page closes. Download the Word file before you leave.");
    return true;
  }

  line.addEventListener("input", function () { renderRead(); renderSuggest(); });
  line.addEventListener("click", renderSuggest);
  line.addEventListener("blur", function () { setTimeout(function () { sugEl.hidden = true; line.setAttribute("aria-expanded", "false"); }, 120); });
  line.addEventListener("keydown", function (e) {
    var open = !sugEl.hidden && sugs.length;
    if (e.key === "Enter") { e.preventDefault(); addLine(); return; }
    if (open && e.key === "Tab" && !e.shiftKey) { e.preventDefault(); take(sugAt); return; }
    if (open && e.key === "ArrowDown") { e.preventDefault(); moveSug(1); return; }
    if (open && e.key === "ArrowUp") { e.preventDefault(); moveSug(-1); return; }
    if (open && e.key === "Escape") { e.preventDefault(); sugEl.hidden = true; line.setAttribute("aria-expanded", "false"); return; }
    if (!open && e.key === "ArrowDown") {
      var first = rowsEl.querySelector('[data-k="ref"]');
      if (first) { e.preventDefault(); first.focus(); }
    }
  });
  $("#cl-add").addEventListener("click", function () { addLine(); line.focus(); });

  /* ---------- moving between days ---------- */
  function goTo(key) {
    clearTimeout(saveTimer); saveDay();
    day = key; followToday = key === todayKey(); calls = loadDay(day);
    renderRows();
  }
  $("#cl-prev").addEventListener("click", function () { goTo(shiftKey(day, -1)); });
  $("#cl-next").addEventListener("click", function () { if (day < todayKey()) goTo(shiftKey(day, 1)); });
  $("#cl-today").addEventListener("click", function () { goTo(todayKey()); line.focus(); });
  $("#cl-date").addEventListener("change", function (e) { if (e.target.value && e.target.value <= todayKey()) goTo(e.target.value); });

  $("#cl-blank").addEventListener("click", function () {
    var c = { id: uid(), n: Date.now(), t: nowHM(), ref: "", ext: "", name: "", tel: "", re: "", notes: "" };
    calls.push(c); saveDay(); renderRows(c.id);
    var el = rowsEl.querySelector('tr[data-id="' + c.id + '"] [data-k="ref"]'); if (el) el.focus();
  });
  $("#cl-clear-day").addEventListener("click", function () {
    if (!calls.length) { status("There is nothing to clear for this day."); return; }
    var kept = calls.slice(), d = day;
    calls = []; saveDay(); renderRows();
    status("Cleared " + longDate(d) + ".", { label: "Undo", fn: function () { if (day !== d) goTo(d); calls = kept; saveDay(); renderRows(); } });
  });

  /* ---------- Word file ---------- */
  function exportRows() {
    return calls.slice().sort(byTime).map(function (c) {
      return [c.t || "", c.ref || "", c.ext || "", c.name || "", c.tel || "", c.re || "", c.notes || ""];
    });
  }
  $("#cl-docx").addEventListener("click", function () {
    var rows = exportRows(), n = rows.length;
    var bytes = window.DocxLite.build({
      title: settings.title || DEFAULTS.title, team: settings.team, sub: settings.sub,
      dateText: longDate(day), countText: n ? n + (n === 1 ? " call" : " calls") : "",
      footerText: (settings.title || DEFAULTS.title) + ", " + plainDate(day),
      columns: [
        { head: "Time", width: 820, mono: true }, { head: "Reference", width: 1500, mono: true }, { head: "Ext.", width: 760, mono: true },
        { head: "Name", width: 2600 }, { head: "Telephone", width: 2050, mono: true }, { head: "Regarding", width: 3300 }, { head: "Notes" }
      ],
      rows: rows,
      blankRows: n ? +settings.blank || 0 : Math.max(+settings.blank || 0, 15)
    });
    var name = (settings.title || DEFAULTS.title).replace(/[\\\/:*?"<>|]+/g, "").trim() + " " + day + ".docx";
    var url = URL.createObjectURL(new Blob([bytes], { type: window.DocxLite.MIME })), a = document.createElement("a");
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
    status(n ? "Downloaded " + name + "." : "Downloaded " + name + " with empty rows, as no calls are logged for this day.");
  });

  /* ---------- print ---------- */
  function buildPrint() {
    var area = $("#cl-print-area"); area.textContent = "";
    function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
    if (settings.team) area.appendChild(el("p", "cl-print__team", settings.team));
    area.appendChild(el("h2", "cl-print__title", settings.title || DEFAULTS.title));
    if (settings.sub) area.appendChild(el("p", "cl-print__sub", settings.sub));
    area.appendChild(el("p", "cl-print__date", longDate(day) + (calls.length ? "   " + calls.length + (calls.length === 1 ? " call" : " calls") : "")));
    var t = el("table", "cl-print__table"), head = el("tr");
    ["Time", "Reference", "Ext.", "Name", "Telephone", "Regarding", "Notes"].forEach(function (h) { head.appendChild(el("th", null, h)); });
    var th = el("thead"); th.appendChild(head); t.appendChild(th);
    var tb = el("tbody"), rows = exportRows(), blanks = rows.length ? +settings.blank || 0 : Math.max(+settings.blank || 0, 15);
    rows.forEach(function (r) { var tr = el("tr"); r.forEach(function (v) { tr.appendChild(el("td", null, v)); }); tb.appendChild(tr); });
    for (var i = 0; i < blanks; i++) { var tr = el("tr", "is-blank"); for (var j = 0; j < 7; j++) tr.appendChild(el("td", null, "")); tb.appendChild(tr); }
    t.appendChild(tb); area.appendChild(t);
  }
  window.addEventListener("beforeprint", buildPrint);
  $("#cl-print").addEventListener("click", function () { buildPrint(); window.print(); });

  /* ---------- settings panel ---------- */
  var layout = $("#cl-layout"), toggle = $("#cl-set-toggle");
  function showPanel(on) {
    settings.panel = on; layout.classList.toggle("is-closed", !on);
    toggle.setAttribute("aria-expanded", String(on));
    toggle.textContent = on ? "Hide settings" : "Settings";
  }
  toggle.addEventListener("click", function () { showPanel(!settings.panel); saveSettings(); });

  function bindText(id, key) {
    var el = $(id); el.value = settings[key] || "";
    el.addEventListener("input", function () { settings[key] = el.value.trim(); saveSettings(); renderHead(); });
  }
  bindText("#s-title", "title"); bindText("#s-team", "team"); bindText("#s-sub", "sub");

  function bindSelect(id, key, after) {
    var el = $(id); el.value = String(settings[key]);
    if (el.value !== String(settings[key])) el.value = String(DEFAULTS[key]);
    el.addEventListener("change", function () { settings[key] = +el.value; saveSettings(); if (after) after(); });
  }
  bindSelect("#s-blank", "blank");
  bindSelect("#s-keep", "keep", function () { prune(); status("Days older than the period you chose have been deleted."); });
  bindSelect("#s-keep-c", "keepC", function () { prune(); renderContacts(); });

  var learnEl = $("#s-learn");
  learnEl.checked = !!settings.learn;
  learnEl.addEventListener("change", function () {
    settings.learn = learnEl.checked; saveSettings();
    if (!settings.learn && contacts.length) {
      var kept = contacts.slice();
      contacts = []; saveContacts(); renderContacts();
      status("Saved contacts deleted, and no more will be kept.", { label: "Undo", fn: function () { settings.learn = true; learnEl.checked = true; contacts = kept; saveSettings(); saveContacts(); renderContacts(); } });
    }
    renderContacts(); renderRead();
  });

  // extensions
  var extList = $("#s-exts");
  function renderExts() {
    extList.textContent = "";
    settings.exts.forEach(function (x, i) {
      var li = document.createElement("li"); li.className = "cl-ext";
      [["ref", "Reference", "SB"], ["ext", "Extension", "214"], ["who", "Who", "Sam"]].forEach(function (f) {
        var inp = document.createElement("input");
        inp.className = "cl-in" + (f[0] !== "who" ? " is-mono" : ""); inp.value = x[f[0]] || ""; inp.placeholder = f[2];
        inp.setAttribute("aria-label", f[1] + (i ? " " + (i + 1) : "")); inp.dataset.i = i; inp.dataset.f = f[0];
        inp.autocomplete = "off"; inp.spellcheck = false;
        li.appendChild(inp);
      });
      var b = document.createElement("button"); b.type = "button"; b.className = "cl-del"; b.innerHTML = "&times;";
      b.dataset.i = i; b.setAttribute("aria-label", "Remove the extension for " + (x.ref || "this row"));
      li.appendChild(b); extList.appendChild(li);
    });
  }
  extList.addEventListener("input", function (e) {
    var i = e.target.dataset.i; if (i == null) return;
    settings.exts[i][e.target.dataset.f] = e.target.value.trim(); saveSettings(); renderRead();
  });
  extList.addEventListener("click", function (e) {
    var b = e.target.closest(".cl-del"); if (!b) return;
    settings.exts.splice(+b.dataset.i, 1); saveSettings(); renderExts(); renderRead();
  });
  $("#s-ext-add").addEventListener("click", function () {
    settings.exts.push({ ref: "", ext: "", who: "" }); saveSettings(); renderExts();
    var ins = extList.querySelectorAll("li:last-child input"); if (ins[0]) ins[0].focus();
  });

  // saved contacts
  var conList = $("#s-contacts");
  function renderContacts() {
    var n = contacts.length;
    $("#s-contacts-sum").textContent = !settings.learn ? "Switched off. Nobody you log is remembered."
      : n ? n + (n === 1 ? " person is" : " people are") + " saved. Remove anyone who should not be." : "Nobody saved yet. People appear here once you log them with a reference or number.";
    conList.textContent = "";
    contacts.slice().sort(function (a, b) { return (a.name || "").localeCompare(b.name || ""); }).forEach(function (c) {
      var li = document.createElement("li"); li.className = "cl-contact";
      var t = document.createElement("span"); t.className = "cl-contact__txt";
      var nm = document.createElement("strong"); nm.textContent = c.name;
      var meta = document.createElement("span"); meta.textContent = [c.ref, c.tel].filter(Boolean).join("  ·  ");
      t.appendChild(nm); t.appendChild(meta);
      var b = document.createElement("button"); b.type = "button"; b.className = "cl-del"; b.innerHTML = "&times;";
      b.setAttribute("aria-label", "Forget " + c.name);
      b.addEventListener("click", function () { contacts.splice(contacts.indexOf(c), 1); saveContacts(); renderContacts(); renderRead(); });
      li.appendChild(t); li.appendChild(b); conList.appendChild(li);
    });
  }

  // settings file
  $("#s-export").addEventListener("click", function () {
    var data = { kind: "sbl-call-log-settings", version: 1, saved: new Date().toISOString(),
      settings: { title: settings.title, team: settings.team, sub: settings.sub, exts: settings.exts, learn: settings.learn, keep: settings.keep, keepC: settings.keepC, blank: settings.blank },
      contacts: contacts };
    var url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" })), a = document.createElement("a");
    a.href = url; a.download = "call-log-settings.json"; document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
    status("Saved call-log-settings.json. It holds names and numbers, so keep it somewhere safe.");
  });
  $("#s-import").addEventListener("change", function (e) {
    var f = e.target.files[0]; e.target.value = ""; if (!f) return;
    var rd = new FileReader();
    rd.onload = function () {
      try {
        var d = JSON.parse(rd.result);
        if (!d || d.kind !== "sbl-call-log-settings") throw new Error("kind");
        var s = d.settings || {};
        ["title", "team", "sub"].forEach(function (k) { if (typeof s[k] === "string") settings[k] = s[k].slice(0, 120); });
        if (Array.isArray(s.exts)) settings.exts = s.exts.filter(function (x) { return x && typeof x === "object"; }).map(function (x) { return { ref: String(x.ref || ""), ext: String(x.ext || ""), who: String(x.who || "") }; });
        ["keep", "keepC", "blank"].forEach(function (k) { if (typeof s[k] === "number") settings[k] = s[k]; });
        if (typeof s.learn === "boolean") settings.learn = s.learn;
        if (Array.isArray(d.contacts) && settings.learn) {
          var now = Date.now();
          d.contacts.forEach(function (c) {
            if (!c || !c.name) return;
            learn({ ref: String(c.ref || ""), name: String(c.name), tel: String(c.tel || "") });
            contacts[contacts.length - 1].last = Math.min(+c.last || now, now) || now;
          });
        }
        saveSettings(); saveContacts(); fillSettings(); renderRows(); renderRead();
        status("Settings loaded from " + f.name + ".");
      } catch (err) { status("That file isn't a call log settings file."); }
    };
    rd.readAsText(f);
  });
  $("#s-wipe").addEventListener("click", function () {
    var b = $("#s-wipe");
    if (!b.classList.contains("is-armed")) {
      b.classList.add("is-armed"); b.textContent = "Press again to delete every log, setting and contact";
      setTimeout(function () { b.classList.remove("is-armed"); b.textContent = "Delete everything"; }, 5000);
      return;
    }
    storedDays().forEach(function (k) { lsDel(K_DAY + k); });
    lsDel(K_SET); lsDel(K_CON);
    settings = Object.assign({}, DEFAULTS, { exts: [] }); contacts = []; calls = []; day = todayKey(); followToday = true;
    b.classList.remove("is-armed"); b.textContent = "Delete everything";
    fillSettings(); renderRows(); renderRead();
    status("Everything this page kept in your browser has been deleted.");
  });

  function fillSettings() {
    $("#s-title").value = settings.title || ""; $("#s-team").value = settings.team || ""; $("#s-sub").value = settings.sub || "";
    $("#s-blank").value = String(settings.blank); $("#s-keep").value = String(settings.keep); $("#s-keep-c").value = String(settings.keepC);
    learnEl.checked = !!settings.learn;
    showPanel(settings.panel !== false);
    renderExts(); renderContacts(); renderHead();
  }

  // keep other tabs of this page in step
  window.addEventListener("storage", function (e) {
    if (!e.key || e.key.indexOf(PREFIX) !== 0) return;
    if (e.key === K_DAY + day) { calls = loadDay(day); renderRows(); }
    if (e.key === K_CON) { contacts = readJson(K_CON, []); renderContacts(); }
    if (e.key === K_SET) { settings = Object.assign({}, DEFAULTS, readJson(K_SET, {})); fillSettings(); }
  });

  if (!storageOk) status("Your browser is blocking storage for this page, so nothing will be kept after you close it.");
  if (window.matchMedia("(max-width: 1100px)").matches && !lsGet(K_SET)) settings.panel = false;
  fillSettings(); renderRows();
  line.focus();
})();
