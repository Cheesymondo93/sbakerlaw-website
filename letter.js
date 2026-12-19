/* =========================================================
   Standard Letter Writer: rows of details (from the Camera Text
   Capture, pasted from Excel or typed) are matched to the gaps
   in a built-in letter or the user's own Word template, checked
   on screen and downloaded as Word files. Nothing leaves the tab.
   ========================================================= */
(function () {
  "use strict";
  var T = window.SBL_TYPES, L = window.SBL_LETTER, LETTERS = window.SBL_LETTERS;
  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function norm(s) { return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(); }

  var HANDOFF_KEY = "sbl-letter-handoff", FIRM_KEY = "sbl-letter-firm", WORDING_KEY = "sbl-letter-wording";
  function load(store, key) { try { return JSON.parse(store.getItem(key)); } catch (e) { return null; } }
  function save(store, key, v) { try { store.setItem(key, JSON.stringify(v)); } catch (e) { /* private mode */ } }

  /* ---------- state ---------- */
  var src = "type";                         // capture | type | paste
  var capture = null;                       // { from, columns, rows, on }
  var pasted = { columns: [], rows: [] };
  var typed = {};                           // name -> value, for "type"
  var letterId = LETTERS[0].id;
  var own = null;                           // { name, tpl } for the user's template
  var tpl = null;                           // the opened template in use
  var mapping = {};                         // placeholder (lower case) -> choice
  var current = 0;
  var wording = load(localStorage, WORDING_KEY) || {};

  // rows arriving from the Camera Text Capture are read once and cleared
  (function () {
    var h = load(sessionStorage, HANDOFF_KEY);
    try { sessionStorage.removeItem(HANDOFF_KEY); } catch (e) { /* ignore */ }
    if (h && Array.isArray(h.columns) && Array.isArray(h.rows) && h.rows.length) {
      capture = {
        from: String(h.from || "the capture"),
        columns: h.columns.map(function (c) { return { name: String(c.name || ""), kind: T.KINDS[c.kind] ? c.kind : "text" }; }),
        rows: h.rows.map(function (r) { return (Array.isArray(r) ? r : []).map(function (v) { return String(v == null ? "" : v); }); })
      };
      capture.on = capture.rows.map(function () { return true; });
      src = "capture";
    }
  })();

  /* ---------- the data, whichever way it came ---------- */
  function data() {
    if (src === "capture") {
      return { columns: capture.columns, rows: capture.rows.filter(function (r, i) { return capture.on[i]; }) };
    }
    if (src === "paste") return pasted;
    var cols = typedColumns();
    return { columns: cols, rows: [cols.map(function (c) { return typed[c.name.toLowerCase()] || ""; })] };
  }

  // the gaps the letter needs that are not worked out from something else
  var DERIVED = /^(today|todays date|date today|salutation|dear|sign off|signoff|yours|our ref|our reference)$/;
  function typedColumns() {
    var out = [], seen = {};
    (tpl ? tpl.placeholders : []).forEach(function (p) {
      var n = norm(p.name);
      if (DERIVED.test(n)) return;
      var base = p.name.replace(/\s+(on one line|one line|postcode|first line|surname|surnames|first names?|title)$/i, "").trim();
      if (/^(surname|first name|first names|forename|forenames|title|postcode)$/i.test(base)) base = /postcode/i.test(base) ? "Address" : "Name";
      var k = base.toLowerCase();
      if (seen[k]) return;
      seen[k] = 1;
      out.push({ name: base, kind: T.guessKind(base) });
    });
    // who the letter is to first, references last
    var rank = function (c) { return c.kind === "name" || /^firm$/i.test(c.name) ? 0 : c.kind === "reference" ? 2 : 1; };
    return out.map(function (c, i) { return { c: c, i: i }; }).sort(function (a, b) { return rank(a.c) - rank(b.c) || a.i - b.i; }).map(function (x) { return x.c; });
  }

  /* ---------- 1. who the letters are to ---------- */
  function renderSource() {
    $("lw-handoff").hidden = src !== "capture";
    $("lw-own-data").hidden = src === "capture";
    if (src === "capture") {
      var on = capture.on.filter(Boolean).length;
      $("lw-handoff-text").textContent = capture.rows.length + " row" + (capture.rows.length === 1 ? "" : "s") + " from the " + capture.from + (on !== capture.rows.length ? ", " + on + " ticked" : "") + ". Each ticked row becomes a letter.";
      var thead = $("lw-thead"), tb = $("lw-tbody");
      thead.textContent = ""; tb.textContent = "";
      var tr = el("tr"); var th0 = el("th", "lw-c-on"); th0.appendChild(el("span", "sr-only", "Write a letter")); tr.appendChild(th0);
      capture.columns.forEach(function (c) { tr.appendChild(el("th", null, c.name)); });
      thead.appendChild(tr);
      capture.rows.forEach(function (r, i) {
        var row = el("tr"), td = el("td", "lw-c-on"), cb = el("input");
        cb.type = "checkbox"; cb.checked = capture.on[i]; cb.setAttribute("aria-label", "Write a letter for row " + (i + 1));
        cb.addEventListener("change", function () { capture.on[i] = cb.checked; current = 0; renderSource(); refresh(); });
        td.appendChild(cb); row.appendChild(td);
        capture.columns.forEach(function (c, ci) { row.appendChild(el("td", null, (r[ci] || "").split("\n").join(", "))); });
        tb.appendChild(row);
      });
      return;
    }
    $("lw-type").hidden = src !== "type";
    $("lw-paste").hidden = src !== "paste";
    if (src === "type") renderTyped();
  }
  function renderTyped() {
    var box = $("lw-type-fields"), cols = typedColumns();
    var focused = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.col : null;
    box.textContent = "";
    if (!cols.length) { box.appendChild(el("p", "lw-hint", "This letter has no gaps to fill.")); return; }
    cols.forEach(function (c) {
      var k = c.name.toLowerCase(), multi = T.KINDS[c.kind].multi;
      var lab = el("label", "f-field" + (multi ? " lw-type__wide" : ""));
      lab.appendChild(el("span", "f-label", c.name));
      var input = multi ? el("textarea", "lw-in") : el("input", "lw-in");
      if (multi) input.rows = 4; else input.type = "text";
      input.value = typed[k] || ""; input.dataset.col = k;
      input.addEventListener("input", function () { typed[k] = input.value; refreshSoon(); });
      input.addEventListener("change", function () { input.value = T.KINDS[c.kind].tidy(input.value); typed[k] = input.value; refresh(); });
      lab.appendChild(input);
      box.appendChild(lab);
      if (focused === k) input.focus();
    });
  }
  Array.prototype.forEach.call(document.querySelectorAll('input[name="lw-src"]'), function (r) {
    r.addEventListener("change", function () { if (r.checked) { src = r.value; current = 0; renderSource(); autoMapAll(); refresh(); } });
  });
  $("lw-drop-rows").addEventListener("click", function () {
    capture = null; src = document.querySelector('input[name="lw-src"]:checked').value; current = 0;
    renderSource(); autoMapAll(); refresh();
  });

  // tab-separated text from Excel, with quoted cells that hold line breaks
  function parseTsv(text) {
    var rows = [], row = [], cell = "", q = false, i = 0;
    text = String(text || "").replace(/\r\n?/g, "\n");
    for (; i < text.length; i++) {
      var ch = text[i];
      if (q) {
        if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
        else if (ch === '"') q = false;
        else cell += ch;
      } else if (ch === '"' && cell === "") q = true;
      else if (ch === "\t") { row.push(cell); cell = ""; }
      else if (ch === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
      else cell += ch;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(function (r) { return r.some(function (c) { return c.trim(); }); });
  }
  $("lw-paste-text").addEventListener("input", function () {
    var g = parseTsv(this.value);
    if (!g.length) { pasted = { columns: [], rows: [] }; $("lw-paste-note").textContent = ""; refreshSoon(); return; }
    var heads = g[0].map(function (h, i) { return T.clean(h) || "Column " + (i + 1); });
    var body = g.slice(1);
    pasted = {
      columns: heads.map(function (h, i) {
        var kind = T.guessKind(h);
        if (kind === "text" && body.length && body.every(function (r) { return !r[i] || T.findPostcode(r[i]) && /,|\n/.test(r[i]); })) kind = "address";
        return { name: h, kind: kind };
      }),
      rows: body.map(function (r) {
        return heads.map(function (h, i) {
          var v = r[i] || "";
          var k = T.guessKind(h);
          return k === "address" ? T.tidyAddress(v) : v.trim();
        });
      })
    };
    $("lw-paste-note").textContent = body.length ? body.length + " row" + (body.length === 1 ? "" : "s") + " with the headings " + heads.join(", ") + "." : "Only a heading row was found. Paste the headings and at least one row.";
    current = 0;
    autoMapAll(); refreshSoon();
  });

  /* ---------- 2. the letter ---------- */
  var sel = $("lw-letter");
  LETTERS.forEach(function (l) { var o = el("option", null, l.title); o.value = l.id; sel.appendChild(o); });
  var ownOpt = el("option", null, "My own Word template\u2026"); ownOpt.value = "own"; sel.appendChild(ownOpt);
  function letterDef() {
    var base = LETTERS.filter(function (l) { return l.id === letterId; })[0] || LETTERS[0];
    var w = wording[base.id] || {};
    return { id: base.id, title: base.title, to: base.to, heading: w.heading != null ? w.heading : base.heading, body: w.body != null ? w.body : base.body, changed: !!wording[base.id] };
  }
  function showLetter() {
    var isOwn = letterId === "own";
    $("lw-builtin").hidden = isOwn;
    $("lw-own").hidden = !isOwn;
    $("lw-firm-sec").hidden = isOwn;
    if (!isOwn) {
      var d = letterDef();
      $("lw-heading").value = d.heading;
      $("lw-body").value = d.body;
      $("lw-reset").hidden = !d.changed;
    }
  }
  sel.addEventListener("change", function () {
    letterId = sel.value; current = 0;
    showLetter();
    if (letterId === "own") { tpl = own ? own.tpl : null; autoMapAll(); renderSource(); refresh(); }
    else rebuild(true);
  });
  function wordingChanged() {
    var base = LETTERS.filter(function (l) { return l.id === letterId; })[0];
    var h = $("lw-heading").value, b = $("lw-body").value;
    if (h === base.heading && b === base.body) delete wording[base.id];
    else wording[base.id] = { heading: h, body: b };
    save(localStorage, WORDING_KEY, wording);
    $("lw-reset").hidden = !wording[base.id];
    rebuildSoon();
  }
  $("lw-heading").addEventListener("input", wordingChanged);
  $("lw-body").addEventListener("input", wordingChanged);
  $("lw-reset").addEventListener("click", function () {
    delete wording[letterId]; save(localStorage, WORDING_KEY, wording);
    showLetter(); rebuild(true);
  });
  $("lw-get-template").addEventListener("click", function () {
    var d = letterDef();
    L.builtIn(d, firm()).then(function (bytes) { download(new Blob([bytes], { type: L.MIME }), slug(d.title) + "-template.docx"); });
  });

  // the user's own template
  function openOwn(file) {
    if (!file) return;
    if (!/\.docx$/i.test(file.name)) { $("lw-own-msg").textContent = "Choose a Word .docx file. An older .doc file needs saving as .docx in Word first."; return; }
    $("lw-own-msg").textContent = "Opening " + file.name + "\u2026";
    file.arrayBuffer().then(L.open).then(function (t) {
      own = { name: file.name, tpl: t };
      tpl = t; current = 0;
      var n = t.placeholders.length;
      $("lw-own-msg").textContent = file.name + ": " + (n ? n + " placeholder" + (n === 1 ? "" : "s") + " found." : "no placeholders found. Write gaps as {Name}, \u00abName\u00bb or [Name], or use merge fields.");
      autoMapAll(); renderSource(); refresh();
    }).catch(function () { $("lw-own-msg").textContent = "That file could not be opened as a Word document."; });
  }
  $("lw-file").addEventListener("change", function () { openOwn(this.files[0]); this.value = ""; });
  var drop = $("lw-drop");
  ["dragenter", "dragover"].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add("is-over"); }); });
  ["dragleave", "drop"].forEach(function (ev) { drop.addEventListener(ev, function () { drop.classList.remove("is-over"); }); });
  drop.addEventListener("drop", function (e) { e.preventDefault(); openOwn(e.dataTransfer.files[0]); });
  window.addEventListener("dragover", function (e) { e.preventDefault(); });
  window.addEventListener("drop", function (e) { e.preventDefault(); });

  /* ---------- 3. firm ---------- */
  var FIRM_FIELDS = ["name", "address", "phone", "email", "signatory", "role", "prefix", "font", "footer"];
  function firm() {
    var f = {};
    FIRM_FIELDS.forEach(function (k) { f[k] = $("lw-f-" + k).value.trim(); });
    return f;
  }
  (function () {
    var saved = load(localStorage, FIRM_KEY);
    if (saved) FIRM_FIELDS.forEach(function (k) { if (saved[k] != null) $("lw-f-" + k).value = saved[k]; });
    $("lw-f-forget").hidden = !saved;
  })();
  FIRM_FIELDS.forEach(function (k) { $("lw-f-" + k).addEventListener(k === "font" ? "change" : "input", function () { $("lw-f-note").textContent = ""; rebuildSoon(); }); });
  $("lw-f-save").addEventListener("click", function () {
    save(localStorage, FIRM_KEY, firm()); $("lw-f-forget").hidden = false; $("lw-f-note").textContent = "Saved.";
  });
  $("lw-f-forget").addEventListener("click", function () {
    try { localStorage.removeItem(FIRM_KEY); } catch (e) { /* ignore */ }
    this.hidden = true; $("lw-f-note").textContent = "The saved details have been removed from this browser.";
  });

  /* ---------- 4. matching gaps to columns ---------- */
  function nameCols(cols) { return cols.map(function (c, i) { return c.kind === "name" ? i : -1; }).filter(function (i) { return i >= 0; }); }
  function firstOf(cols, kind) { for (var i = 0; i < cols.length; i++) if (cols[i].kind === kind) return i; return -1; }
  function byName(cols, n) { for (var i = 0; i < cols.length; i++) if (norm(cols[i].name) === n) return i; return -1; }

  function autoMap(ph, cols) {
    var n = norm(ph.name), i;
    if ((i = byName(cols, n)) >= 0) return { how: "col", col: i };
    if (/^(today|todays date|date today|date of letter|letter date)$/.test(n)) return { how: "today" };
    if (/^(sign off|signoff|yours|closing)$/.test(n)) return { how: "signoff" };
    var mOne = /^(.+?) (on one line|one line)$/.exec(n);
    if (mOne) {
      if ((i = byName(cols, mOne[1])) >= 0) return { how: "oneline", col: i };
      if (mOne[1] === "property" && (i = firstOf(cols, "address")) >= 0) return { how: "oneline", col: i };
    }
    var nameI = nameCols(cols)[0];
    if (/^(salutation|dear)$/.test(n)) return nameI != null ? { how: "salutation", col: nameI } : { how: "fixed", text: "Dear Sir or Madam" };
    if (/^(surname|surnames|last name|family name)$/.test(n) && nameI != null) return { how: "surname", col: nameI };
    if (/^(first names?|forenames?|given names?)$/.test(n) && nameI != null) return { how: "first", col: nameI };
    if (/^(our ref|our reference)$/.test(n)) return { how: "ourref" };
    if (/postcode/.test(n)) {
      if ((i = firstOf(cols, "postcode")) >= 0) return { how: "col", col: i };
      if ((i = firstOf(cols, "address")) >= 0) return { how: "postcode", col: i };
    }
    var kind = T.guessKind(ph.name);
    if (kind === "date") {
      // "Date" alone takes the first date column, or today; "Date of birth"
      // only takes a date column whose heading it shares
      if (n === "date") return (i = firstOf(cols, "date")) >= 0 ? { how: "col", col: i } : { how: "today" };
      for (i = 0; i < cols.length; i++) if (cols[i].kind === "date" && norm(cols[i].name) !== "date" && (n.indexOf(norm(cols[i].name)) >= 0 || norm(cols[i].name).indexOf(n) >= 0)) return { how: "col", col: i };
      return { how: "blank" };
    }
    if (kind !== "text" && (i = firstOf(cols, kind)) >= 0) return { how: "col", col: i };
    if (/^(client|clients|addressee|recipient|full name|client name)$/.test(n) && nameI != null) return { how: "col", col: nameI };
    return { how: ph.style === "[]" ? "leave" : "blank" };
  }
  function autoMapAll() {
    var cols = data().columns, keep = mapping;
    mapping = {};
    (tpl ? tpl.placeholders : []).forEach(function (p) {
      var k = p.name.toLowerCase(), old = keep[k];
      // a choice the user made stands while its column is still there
      if (old && old.user && (old.col == null || old.col < cols.length)) mapping[k] = old;
      else mapping[k] = autoMap(p, cols);
    });
  }

  function choices(cols) {
    var out = [];
    cols.forEach(function (c, i) {
      out.push({ v: "col:" + i, t: c.name });
      if (c.kind === "name") {
        out.push({ v: "salutation:" + i, t: "Salutation from " + c.name });
        out.push({ v: "surname:" + i, t: "Surname from " + c.name });
        out.push({ v: "first:" + i, t: "First names from " + c.name });
      }
      if (c.kind === "address") {
        out.push({ v: "oneline:" + i, t: c.name + " on one line" });
        out.push({ v: "postcode:" + i, t: "Postcode from " + c.name });
      }
    });
    out.push({ v: "today", t: "Today\u2019s date" });
    out.push({ v: "signoff", t: "Yours sincerely or faithfully, to match" });
    out.push({ v: "ourref", t: "Our reference (start + surname)" });
    out.push({ v: "fixed", t: "The same for every letter\u2026" });
    out.push({ v: "blank", t: "Leave blank" });
    out.push({ v: "leave", t: "Leave the placeholder as it is" });
    return out;
  }
  function choiceKey(m) { return m.col != null ? m.how + ":" + m.col : m.how; }

  function renderMap() {
    var box = $("lw-map"); box.textContent = "";
    var cols = data().columns, list = tpl ? tpl.placeholders : [];
    $("lw-map-sec").hidden = !list.length;
    if (!list.length) return;
    var opts = choices(cols), unmatched = 0;
    list.forEach(function (p) {
      var k = p.name.toLowerCase(), m = mapping[k] || { how: "blank" };
      if (m.how === "blank" || m.how === "leave") unmatched++;
      var row = el("div", "lw-maprow" + (m.how === "blank" || m.how === "leave" ? " is-loose" : ""));
      var lab = el("label", "lw-maprow__ph", (p.style === "field" ? "\u00ab" + p.name + "\u00bb" : p.style === "[]" ? "[" + p.name + "]" : "{" + p.name + "}"));
      var id = "lw-m-" + norm(p.name).replace(/ /g, "-");
      lab.htmlFor = id;
      var s = el("select", "lw-in lw-maprow__sel"); s.id = id;
      opts.forEach(function (o) { var e = el("option", null, o.t); e.value = o.v; s.appendChild(e); });
      s.value = choiceKey(m);
      var fixed = el("input", "lw-in lw-maprow__fixed"); fixed.type = "text"; fixed.value = m.text || "";
      fixed.setAttribute("aria-label", "Text for " + p.name + " in every letter");
      fixed.hidden = m.how !== "fixed";
      s.addEventListener("change", function () {
        var parts = s.value.split(":");
        mapping[k] = { how: parts[0], col: parts[1] != null ? +parts[1] : undefined, text: fixed.value, user: true };
        fixed.hidden = parts[0] !== "fixed";
        if (!fixed.hidden) fixed.focus();
        row.classList.toggle("is-loose", parts[0] === "blank" || parts[0] === "leave");
        refresh(true);
      });
      fixed.addEventListener("input", function () { mapping[k].text = fixed.value; mapping[k].user = true; refreshSoon(true); });
      row.appendChild(lab); row.appendChild(s); row.appendChild(fixed);
      box.appendChild(row);
    });
    $("lw-map-sum").textContent = list.length + " gap" + (list.length === 1 ? "" : "s") + " in the letter" +
      (unmatched ? ", " + unmatched + " not matched to anything yet." : ", all matched. Change any that are wrong.");
  }
  $("lw-short-dates").addEventListener("change", function () { refresh(true); });

  /* ---------- filling ---------- */
  function valueFn(row, cols) {
    var short = $("lw-short-dates").checked, f = firm();
    function colVal(i) {
      var c = cols[i]; if (!c) return "";
      return T.forLetter(c.kind, row[i] || "", { shortDates: short });
    }
    function sal() {
      var m = mapping.salutation || mapping.dear;
      if (m) { var v = resolve(m); if (v) return v; }
      var ni = nameCols(cols)[0];
      return ni != null && row[ni] ? T.salutation(row[ni]) : "Dear Sir or Madam";
    }
    function resolve(m) {
      switch (m.how) {
        case "col": return colVal(m.col);
        case "oneline": return String(row[m.col] || "").split("\n").map(T.clean).filter(Boolean).join(", ");
        case "postcode": return T.addressPostcode(row[m.col] || "");
        case "salutation": return row[m.col] ? T.salutation(row[m.col]) : "";
        case "surname": return T.parseName(row[m.col] || "").people.map(function (p) { return p.surname; }).filter(function (s, i, a) { return s && a.indexOf(s) === i; }).join(" and ");
        case "first": return T.parseName(row[m.col] || "").people.map(function (p) { return p.first; }).filter(Boolean).join(" and ");
        case "today": var t = T.today(); return short ? T.shortDate(t) : T.longDate(t);
        case "signoff": return /^dear (sir|madam|sirs)\b/i.test(sal()) ? "Yours faithfully" : "Yours sincerely";
        case "ourref":
          var oi = byName(cols, "our ref");
          if (oi >= 0 && row[oi]) return row[oi];
          var ni = nameCols(cols)[0], sn = ni != null ? T.parseName(row[ni] || "").people[0] : null;
          return f.prefix ? f.prefix + (sn && sn.surname ? sn.surname : "") : "";
        case "fixed": return m.text || "";
        case "leave": return null;
        default: return "";
      }
    }
    return function (name) {
      var m = mapping[String(name).toLowerCase()];
      if (!m) return null;
      return resolve(m);
    };
  }
  function letterValues() {
    var d = data();
    return d.rows.map(function (r) { return valueFn(r, d.columns); });
  }

  /* ---------- 5. preview and download ---------- */
  function refresh(keepMap) {
    if (!keepMap) renderMap(); else renderMapSummaryOnly();
    var d = data(), page = $("lw-page"), n = d.rows.length;
    if (current >= n) current = Math.max(0, n - 1);
    $("lw-count").textContent = n ? "Letter " + (current + 1) + " of " + n : "No letters";
    $("lw-prev").disabled = current <= 0; $("lw-next").disabled = current >= n - 1;
    $("lw-dl-all").textContent = n > 1 ? "Download all " + n + " letters" : "Download the letter";
    $("lw-dl-one").hidden = n < 2;
    page.textContent = "";
    var warn = $("lw-warn"); warn.textContent = "";
    if (!tpl) {
      page.appendChild(el("p", "lw-pv-empty", letterId === "own" ? "Open your Word template to see the letter here." : "Getting the letter ready\u2026"));
      $("lw-dl-all").disabled = $("lw-dl-one").disabled = true;
      return;
    }
    $("lw-dl-all").disabled = $("lw-dl-one").disabled = !n;
    if (!n) { page.appendChild(el("p", "lw-pv-empty", src === "paste" ? "Paste some rows to see the letters." : "Tick a row to see its letter.")); return; }
    var fn = letterValues()[current], row = d.rows[current], gaps = [];
    tpl.placeholders.forEach(function (p) {
      var v = fn(p.name), m = mapping[p.name.toLowerCase()] || {};
      if (v === "" && m.how !== "blank") gaps.push(p.name + " is empty");
      if (v == null) gaps.push(p.name + " is left as a placeholder");
    });
    gaps.forEach(function (g) { warn.appendChild(el("li", null, g + " in this letter.")); });
    page.appendChild(L.preview(tpl, fn));
    $("lw-pv-note").textContent = letterId === "own" ? "A plain preview of the text. The Word file keeps your template\u2019s layout, fonts, headers and footers." : "A preview of the text. The Word file is laid out on A4 with your letterhead.";
    void row;
  }
  function renderMapSummaryOnly() {
    var list = tpl ? tpl.placeholders : [], loose = 0;
    list.forEach(function (p) { var m = mapping[p.name.toLowerCase()] || {}; if (m.how === "blank" || m.how === "leave") loose++; });
    if (list.length) $("lw-map-sum").textContent = list.length + " gap" + (list.length === 1 ? "" : "s") + " in the letter" + (loose ? ", " + loose + " not matched to anything yet." : ", all matched. Change any that are wrong.");
  }
  var refreshTimer = null;
  function refreshSoon(keepMap) { clearTimeout(refreshTimer); refreshTimer = setTimeout(function () { refresh(keepMap); }, 200); }

  // the built-in letter is made as a Word template and opened, so that the
  // preview and the download come from the same file
  var buildSeq = 0, rebuildTimer = null;
  function rebuild(remap) {
    if (letterId === "own") return;
    var seq = ++buildSeq, d = letterDef();
    L.builtIn(d, firm()).then(L.open).then(function (t) {
      if (seq !== buildSeq) return;
      var before = tpl ? tpl.placeholders.map(function (p) { return p.name; }).join("|") : "";
      tpl = t;
      var after = t.placeholders.map(function (p) { return p.name; }).join("|");
      if (remap || before !== after) { autoMapAll(); if (src === "type") renderTyped(); refresh(); }
      else refresh(true);
    });
  }
  function rebuildSoon() { clearTimeout(rebuildTimer); rebuildTimer = setTimeout(function () { rebuild(false); }, 300); }

  $("lw-prev").addEventListener("click", function () { if (current > 0) { current--; refresh(true); } });
  $("lw-next").addEventListener("click", function () { current++; refresh(true); });

  function slug(s) { return String(s || "letter").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "letter"; }
  function download(blob, name) {
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
    var t = $("toast"); if (t) { t.textContent = "Downloaded " + name; t.classList.add("is-visible"); setTimeout(function () { t.classList.remove("is-visible"); }, 2400); }
  }
  function baseName() { return letterId === "own" && own ? own.name.replace(/\.docx$/i, "") : slug(letterDef().title); }
  function surnameOf(row, cols) {
    var ni = nameCols(cols)[0], p = ni != null ? T.parseName(row[ni] || "").people[0] : null;
    return p && p.surname ? slug(p.surname) : "";
  }
  $("lw-dl-all").addEventListener("click", function () {
    if (!tpl) return;
    var d = data(), vals = letterValues();
    if (!vals.length) return;
    var name = baseName() + (vals.length > 1 ? "-" + vals.length + "-letters" : (surnameOf(d.rows[0], d.columns) ? "-" + surnameOf(d.rows[0], d.columns) : "")) + ".docx";
    L.merge(tpl, vals).then(function (b) { download(b, name); }).catch(function () { $("lw-pv-note").textContent = "The Word file could not be made. Nothing was downloaded."; });
  });
  $("lw-dl-one").addEventListener("click", function () {
    if (!tpl) return;
    var d = data(), vals = letterValues();
    if (!vals[current]) return;
    var sn = surnameOf(d.rows[current], d.columns);
    L.merge(tpl, [vals[current]]).then(function (b) { download(b, baseName() + "-" + (sn || "letter-" + (current + 1)) + ".docx"); })
      .catch(function () { $("lw-pv-note").textContent = "The Word file could not be made. Nothing was downloaded."; });
  });

  /* ---------- start ---------- */
  showLetter();
  renderSource();
  if (src === "capture") {
    // pick a letter that suits the columns: a firm column suggests the other side's solicitors
    if (capture.columns.some(function (c) { return norm(c.name) === "firm"; })) {
      letterId = "contract-pack"; sel.value = letterId; showLetter();
    }
  }
  rebuild(true);
})();
