/* =========================================================
   Scanned Form to Table: the page
   PDF pages drawn with the site's own pdf.js, text read with a
   self-hosted Tesseract worker. Nothing leaves the tab.
   ========================================================= */
(function () {
  "use strict";
  var P = window.SBL_SCAN;
  var $ = function (id) { return document.getElementById(id); };
  if (!P) return;

  var KEY = "sbl-scan-settings";
  var SCALE = 3;          // pdf points to pixels: about 216 dpi, which suits the text reader
  var MIN_CONF = 45;      // words read with less confidence than this are left out (see readCanvas)
  var VIEW_W = 1400;      // width of the copy of each page kept for viewing and the field pop-up

  /* ---------- settings (only these are saved) ---------- */
  var set = load();
  function load() {
    var d = { layout: "matter", ppf: 1, custom: "", types: P.DEFAULT_TYPES.join("\n"), from: P.DEFAULT_FROM.join("\n"), heads: false, pop: true };
    try { var s = JSON.parse(localStorage.getItem(KEY) || "{}"); for (var k in d) if (k in s) d[k] = s[k]; } catch (e) { /* private mode */ }
    return d;
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(set)); } catch (e) { /* ignore */ } }
  function listOf(s) { return String(s || "").split(/\r?\n/).map(function (x) { return x.trim(); }).filter(Boolean); }
  function lists() { return { types: listOf(set.types), from: listOf(set.from) }; }
  function layout() {
    return set.layout === "custom" ? P.customLayout(listOf(set.custom)) : P.MATTER;
  }

  /* ---------- state: in memory only ---------- */
  var forms = [];   // { id, pages: [{ img, label }], text, lines, values: {key: {v, how}}, edited: {} }
  var cols = layout().columns;
  var current = -1, lastCell = {};
  var busy = false, stopAsked = false, uid = 0;

  /* ---------- step 1: the layout ---------- */
  var selLayout = $("st-layout"), selPpf = $("st-ppf");
  selLayout.value = set.layout; selPpf.value = String(set.ppf);
  $("st-custom-cols").value = set.custom;
  $("st-types").value = set.types; $("st-from").value = set.from;
  $("st-heads").checked = !!set.heads;
  $("st-pop-on").checked = set.pop !== false;
  $("st-pop-on").addEventListener("change", function () { set.pop = this.checked; save(); if (!this.checked) hidePop(); });

  function showCols() {
    var c = layout().columns;
    $("st-custom").hidden = set.layout !== "custom";
    var el = $("st-cols"); el.textContent = "";
    if (!c.length) { el.textContent = "Add at least one column heading below."; return; }
    c.forEach(function (col) {
      var s = document.createElement("span");
      s.className = "st-col" + (col.kind === "blank" ? " is-blank" : "");
      s.textContent = col.head || "blank";
      el.appendChild(s);
    });
  }
  function fillLists() {
    var l = lists();
    [["st-dl-types", l.types], ["st-dl-from", l.from]].forEach(function (p) {
      var dl = $(p[0]); dl.textContent = "";
      p[1].forEach(function (v) { var o = document.createElement("option"); o.value = v; dl.appendChild(o); });
    });
  }
  // A change of layout re-reads the forms already opened, keeping anything typed into a column that survives
  function relayout() {
    cols = layout().columns;
    forms.forEach(function (f) { reread(f); });
    showCols(); drawTable();
  }
  selLayout.addEventListener("change", function () { set.layout = selLayout.value; save(); relayout(); if (set.layout === "custom") $("st-custom-cols").focus(); });
  selPpf.addEventListener("change", function () {
    set.ppf = +selPpf.value; save();
    if (forms.length) regroup();
  });
  var t1;
  $("st-custom-cols").addEventListener("input", function () {
    set.custom = this.value; save();
    clearTimeout(t1); t1 = setTimeout(relayout, 350);
  });
  ["st-types", "st-from"].forEach(function (id) {
    $(id).addEventListener("input", function () {
      set[id === "st-types" ? "types" : "from"] = this.value; save(); fillLists();
      clearTimeout(t1); t1 = setTimeout(relayout, 350);
    });
  });
  $("st-lists-btn").addEventListener("click", function () {
    var open = $("st-lists").hidden;
    $("st-lists").hidden = !open; this.setAttribute("aria-expanded", String(open));
  });
  $("st-lists-reset").addEventListener("click", function () {
    set.types = P.DEFAULT_TYPES.join("\n"); set.from = P.DEFAULT_FROM.join("\n"); save();
    $("st-types").value = set.types; $("st-from").value = set.from; fillLists(); relayout();
  });
  $("st-heads").addEventListener("change", function () { set.heads = this.checked; save(); });
  showCols(); fillLists();

  /* ---------- reading forms into rows ---------- */
  function reread(f) {
    f.loc = P.locate(f.boxLines || [], { columns: cols });
    var vals = f.text != null ? P.readForm(f.text, { columns: cols }, lists()) : {};
    var keep = f.values || {};
    f.values = {}; f.orig = {}; f.src = f.src || {};
    cols.forEach(function (c) {
      f.orig[c.key] = vals[c.key] || { v: "", how: "" };
      f.values[c.key] = (f.edited && f.edited[c.key] && keep[c.key]) ? keep[c.key] : (vals[c.key] || { v: "", how: "" });
    });
  }
  function makeForm(pages) {
    var f = { id: ++uid, pages: pages, edited: {} };
    f.text = pages.map(function (p) { return p.text; }).join("\n");
    f.lines = f.text.split("\n").map(function (l) { return l.trim(); }).filter(Boolean);
    f.boxLines = [];
    pages.forEach(function (p, pi) { (p.boxes || []).forEach(function (b) { f.boxLines.push({ text: b.text, page: pi, x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1 }); }); });
    reread(f);
    return f;
  }
  // all pages read so far, in order, kept so a change of "pages to each form" can regroup them
  var pagesRead = [];
  function regroup() {
    var n = set.ppf || 1, out = [], old = forms;
    for (var i = 0; i < pagesRead.length; i += n) {
      var group = pagesRead.slice(i, i + n);
      // a row already made from exactly these pages is kept, with anything typed into it
      var same = old.filter(function (o) { return o.pages.length === group.length && o.pages.every(function (p, j) { return p === group[j]; }); })[0];
      out.push(same || makeForm(group));
    }
    var was = forms[current];
    forms = out.concat(old.filter(function (f) { return !f.pages.length; })); // keep rows added by hand
    current = forms.indexOf(was);
    // keep the cursor where it was if someone is typing while later pages are read
    var a = document.activeElement, at = null;
    if (a && a.classList && a.classList.contains("st-in")) at = { f: forms[+a.closest("tr").dataset.i], key: a.dataset.key, s: a.selectionStart, e: a.selectionEnd };
    drawTable(); showView();
    if (at && forms.indexOf(at.f) > -1) {
      var inp = tbody.querySelector('tr[data-i="' + forms.indexOf(at.f) + '"] input[data-key="' + at.key + '"]');
      if (inp) { inp.focus({ preventScroll: true }); try { inp.setSelectionRange(at.s, at.e); } catch (e) { /* ignore */ } }
    }
  }

  /* ---------- the table ---------- */
  var thead = $("st-thead"), tbody = $("st-rows");
  // Handwritten pages: if a field's printed label could not be read on one page,
  // use where it was on another page of the same batch, as the forms share a layout.
  function borrowPlaces() {
    cols.forEach(function (c) {
      var src = null;
      forms.some(function (f) { var l = f.loc && f.loc[c.key]; if (l && !l.from) { src = { l: l, f: f }; return true; } return false; });
      forms.forEach(function (f) {
        if (!f.loc) f.loc = {};
        var l = f.loc[c.key];
        if (l && !l.from) return;
        if (src && src.f.pages.length === f.pages.length) f.loc[c.key] = { page: src.l.page, x0: src.l.x0, y0: src.l.y0, x1: src.l.x1, y1: src.l.y1, fy0: src.l.fy0, fy1: src.l.fy1, label: src.l.label, from: pageLabel(src.f) };
        else delete f.loc[c.key];
      });
    });
  }
  function drawTable() {
    borrowPlaces();
    $("st-out").hidden = !forms.length;
    thead.textContent = "";
    var tr = document.createElement("tr");
    var th0 = document.createElement("th"); th0.scope = "col"; th0.className = "st-c-pg"; th0.textContent = "Page"; tr.appendChild(th0);
    cols.forEach(function (c) {
      var th = document.createElement("th"); th.scope = "col";
      th.textContent = c.head || "(blank)";
      if (c.kind === "blank") th.className = "is-blank";
      if (/^ini/.test(c.key) || c.key === "from") th.classList.add("st-c-narrow");
      if (c.key === "re") th.classList.add("st-c-wide");
      tr.appendChild(th);
    });
    var thx = document.createElement("th"); thx.className = "st-c-del"; thx.innerHTML = '<span class="sr-only">Remove</span>'; tr.appendChild(thx);
    thead.appendChild(tr);

    tbody.textContent = "";
    forms.forEach(function (f, i) { tbody.appendChild(rowFor(f, i)); });
    var n = forms.length, blanks = 0;
    forms.forEach(function (f) { cols.forEach(function (c) { var v = f.values[c.key]; if (c.kind !== "blank" && !v.v && v.how !== "none") blanks++; }); });
    $("st-count").textContent = n ? n + " row" + (n === 1 ? "" : "s") + (blanks ? " · " + blanks + " cell" + (blanks === 1 ? "" : "s") + " to fill" : "") : "";
  }
  function pageLabel(f) {
    if (!f.pages.length) return "by hand";
    var a = f.pages[0].label, b = f.pages[f.pages.length - 1].label;
    return a === b ? a : a + "–" + b.replace(/^.*?(\d+)$/, "$1");
  }
  function rowFor(f, i) {
    var tr = document.createElement("tr");
    tr.dataset.i = i;
    if (i === current) tr.className = "is-current";
    var td0 = document.createElement("td"); td0.className = "st-c-pg";
    var b = document.createElement("button"); b.type = "button"; b.className = "st-pg"; b.textContent = pageLabel(f);
    b.setAttribute("aria-label", "Show the page for row " + (i + 1));
    b.addEventListener("click", function () { pick(i, true); });
    td0.appendChild(b); tr.appendChild(td0);

    cols.forEach(function (c) {
      var td = document.createElement("td");
      var cell = f.values[c.key];
      var inp = document.createElement("input");
      inp.type = "text"; inp.className = "st-in"; inp.value = cell.v; inp.spellcheck = false; inp.autocomplete = "off";
      inp.dataset.key = c.key;
      inp.setAttribute("aria-label", (c.head || "Blank column") + ", row " + (i + 1));
      if (c.kind === "pick") inp.setAttribute("list", c.list === "from" ? "st-dl-from" : "st-dl-types");
      if (c.kind === "blank") td.classList.add("is-blank");
      else if (f.edited[c.key] && f.orig && cell.v !== (f.orig[c.key] || {}).v) td.classList.add("is-fixed");
      else if (!cell.v && cell.how !== "none") td.classList.add("is-miss");
      else if (cell.how === "guess") td.classList.add("is-guess");
      inp.addEventListener("focus", function () { lastCell[f.id] = c.key; pick(i, false); showPop(f, c, inp); });
      inp.addEventListener("blur", function () { setTimeout(function () { var a = document.activeElement; if (!a || !a.classList.contains("st-in")) hidePop(); }, 0); });
      inp.addEventListener("input", function () {
        f.values[c.key] = { v: inp.value, how: "hand" }; f.edited[c.key] = true; f.src[c.key] = "typed";
        td.classList.remove("is-miss", "is-guess");
        td.classList.toggle("is-fixed", inp.value !== ((f.orig && f.orig[c.key]) || {}).v);
        if (!$("st-report").hidden && $("st-report").open) buildReport();
        if (c.kind !== "blank" && !inp.value.trim()) td.classList.add("is-miss");
      });
      inp.addEventListener("keydown", function (e) {
        if (e.key !== "ArrowDown" && e.key !== "ArrowUp" && e.key !== "Enter") return;
        if ((e.key === "ArrowDown" || e.key === "ArrowUp") && inp.list && inp.value === "") return; // let the suggestion list open
        var to = i + (e.key === "ArrowUp" ? -1 : 1);
        var row = tbody.querySelector('tr[data-i="' + to + '"]');
        if (!row) return;
        e.preventDefault();
        row.querySelector('input[data-key="' + c.key + '"]').focus();
      });
      td.appendChild(inp); tr.appendChild(td);
    });

    var tdx = document.createElement("td"); tdx.className = "st-c-del";
    var x = document.createElement("button"); x.type = "button"; x.className = "st-del"; x.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>';
    x.setAttribute("aria-label", "Remove row " + (i + 1));
    x.addEventListener("click", function () {
      forms.splice(i, 1);
      if (current === i) current = -1; else if (current > i) current--;
      drawTable(); showView();
      if (!forms.length) msg("The table is empty.");
    });
    tdx.appendChild(x); tr.appendChild(tdx);
    return tr;
  }
  function pick(i, scroll) {
    if (current !== i) {
      current = i;
      [].forEach.call(tbody.rows, function (r) { r.classList.toggle("is-current", +r.dataset.i === i); });
      showView();
    }
    if (scroll && !$("st-view").hidden) $("st-view").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "nearest" });
  }

  /* ---------- the page viewer ---------- */
  function showView() {
    var f = forms[current], view = $("st-view");
    if (!f || !f.pages.length) { view.hidden = true; return; }
    view.hidden = false;
    var img = $("st-page-img"), pg = f.pages[0];
    img.src = pg.img; img.alt = "Scanned " + pg.label;
    var pages = f.pages.length > 1 ? " (first of " + f.pages.length + " pages)" : "";
    $("st-page-cap").textContent = "Row " + (current + 1) + ": " + pg.label + pages + (pg.how ? " · " + pg.how : "");
    var ol = $("st-lines"); ol.textContent = "";
    if (!f.lines.length) { var li = document.createElement("li"); li.className = "st-lines__none"; li.textContent = "No text could be read from this page."; ol.appendChild(li); return; }
    f.lines.forEach(function (l, n) {
      var li = document.createElement("li"), b = document.createElement("button");
      b.type = "button"; b.textContent = l;
      b.addEventListener("click", function () {
        var key = lastCell[f.id] || (cols.filter(function (c) { return c.kind !== "blank"; })[0] || {}).key;
        if (!key) return;
        var inp = tbody.querySelector('tr[data-i="' + current + '"] input[data-key="' + key + '"]');
        if (!inp) return;
        // take what follows a label, if the line has one
        var v = l.replace(/^[^:]{1,40}:\s*/, "");
        inp.value = v; inp.dispatchEvent(new Event("input")); inp.focus();
        f.src[key] = "line " + (n + 1);
        if ($("st-report").open) buildReport();
      });
      li.appendChild(b); ol.appendChild(li);
    });
  }

  /* ---------- copying ---------- */
  $("st-copy").addEventListener("click", function () {
    if (!forms.length) return;
    var heads = cols.map(function (c) { return c.head; });
    var rows = forms.map(function (f) { return cols.map(function (c) { return f.values[c.key].v; }); });
    var tsv = P.toTSV(heads, rows, set.heads), html = P.toHTML(heads, rows, set.heads);
    var done = function () {
      var b = $("st-copy"); b.textContent = "Copied";
      setTimeout(function () { b.textContent = "Copy table for Excel"; }, 1800);
      msg(rows.length + " row" + (rows.length === 1 ? "" : "s") + " copied. Click the first cell in Excel and paste.");
    };
    var fallback = function () {
      var ta = document.createElement("textarea"); ta.value = tsv; ta.setAttribute("readonly", ""); ta.style.cssText = "position:fixed;opacity:0";
      document.body.appendChild(ta); ta.select();
      var ok = false; try { ok = document.execCommand("copy"); } catch (e) { /* ignore */ }
      document.body.removeChild(ta);
      if (ok) done(); else msg("The table could not be copied. Your browser may have blocked the clipboard.");
    };
    if (navigator.clipboard && window.ClipboardItem && window.isSecureContext) {
      navigator.clipboard.write([new ClipboardItem({
        "text/plain": new Blob([tsv], { type: "text/plain" }),
        "text/html": new Blob([html], { type: "text/html" })
      })]).then(done, function () { navigator.clipboard.writeText(tsv).then(done, fallback); });
    } else if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(tsv).then(done, fallback);
    } else fallback();
  });
  $("st-add").addEventListener("click", function () {
    var f = { id: ++uid, pages: [], text: null, lines: [], edited: {}, values: {}, orig: {}, src: {} };
    cols.forEach(function (c) { f.values[c.key] = { v: "", how: "" }; f.orig[c.key] = { v: "", how: "" }; });
    forms.push(f); drawTable();
    var row = tbody.querySelector('tr[data-i="' + (forms.length - 1) + '"] input');
    if (row) row.focus();
  });
  $("st-clear").addEventListener("click", function () {
    hidePop();
    forms = []; pagesRead = []; current = -1; lastCell = {};
    drawTable(); showView(); $("st-report-text").value = ""; $("st-report").open = false;
    msg("The table and the pages have been cleared from this tab.");
    $("st-file").focus();
  });

  /* ---------- pop-up of where a field is on the page ---------- */
  var pop = $("st-pop"), popCanvas = $("st-pop-canvas"), popCap = $("st-pop-cap"), popFor = null;
  function pageImage(pg) {
    if (!pg._im) { pg._im = new Image(); pg._im.src = pg.img; }
    return pg._im;
  }
  function hidePop() { pop.hidden = true; popFor = null; }
  function placePop() {
    if (pop.hidden || !popFor) return;
    var r = popFor.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight;
    var top = r.top - h - 8;
    if (top < 8) top = r.bottom + 8;   // no room above: show it underneath instead
    var left = Math.min(Math.max(8, r.left), window.innerWidth - w - 8);
    pop.style.top = Math.round(top) + "px"; pop.style.left = Math.round(left) + "px";
  }
  function showPop(f, c, inp) {
    if (set.pop === false || c.kind === "blank" || !f.pages.length) { hidePop(); return; }
    var l = f.loc && f.loc[c.key];
    popFor = inp; pop.hidden = false;
    var head = c.head || "This field";
    if (!l) {
      popCanvas.hidden = true;
      popCap.textContent = head + ": its label could not be found on this page. Click the page button to see the whole page.";
      placePop(); return;
    }
    var pg = f.pages[l.page] || f.pages[0];
    popCap.textContent = head + " · " + pg.label + (l.from ? " · position taken from " + l.from + ", as this page's label could not be read" : "");
    var im = pageImage(pg);
    var draw = function () {
      if (popFor !== inp) return;
      var W = im.naturalWidth, H = im.naturalHeight;
      var sx = l.x0 * W, sy = l.y0 * H, sw = (l.x1 - l.x0) * W, sh = (l.y1 - l.y0) * H;
      var dispW = Math.min(820, window.innerWidth - 40), k = dispW / sw;
      // as tall as fits above or below the cell, up to 340px
      var r = inp.getBoundingClientRect(), room = Math.max(r.top, window.innerHeight - r.bottom) - 60;
      var maxH = Math.max(140, Math.min(340, room));
      var fy0 = (l.fy0 != null ? l.fy0 : l.y0) * H, fy1 = (l.fy1 != null ? l.fy1 : l.y1) * H;
      if (sh * k > maxH) {
        // too tall: keep the field's own line in the middle
        var nh = maxH / k, mid = (fy0 + fy1) / 2;
        sy = Math.max(0, Math.min(H - nh, mid - nh / 2)); sh = nh;
      }
      var dpr = window.devicePixelRatio || 1;
      popCanvas.width = Math.round(dispW * dpr); popCanvas.height = Math.round(sh * k * dpr);
      popCanvas.style.width = dispW + "px"; popCanvas.style.height = Math.round(sh * k) + "px";
      var ctx = popCanvas.getContext("2d");
      ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, popCanvas.width, popCanvas.height);
      ctx.drawImage(im, sx, sy, sw, sh, 0, 0, popCanvas.width, popCanvas.height);
      // a light band behind the field's own line, so it stands out from what is around it
      var s2 = k * dpr, pad = (fy1 - fy0) * 0.35;
      ctx.fillStyle = "rgba(201,164,92,.16)"; ctx.fillRect(0, (fy0 - pad - sy) * s2, popCanvas.width, (fy1 - fy0 + pad * 2) * s2);
      ctx.strokeStyle = "rgba(160,120,40,.75)"; ctx.lineWidth = Math.max(1, dpr);
      ctx.strokeRect(0.5, (fy0 - pad - sy) * s2, popCanvas.width - 1, (fy1 - fy0 + pad * 2) * s2);
      popCanvas.hidden = false;
      placePop();
    };
    if (im.complete && im.naturalWidth) draw(); else { popCanvas.hidden = true; im.onload = draw; placePop(); }
  }
  window.addEventListener("scroll", placePop, { passive: true });
  window.addEventListener("resize", placePop);
  $("st-table").closest(".st-table-wrap").addEventListener("scroll", placePop, { passive: true });

  /* ---------- anonymised report ---------- */
  function buildReport() {
    var withPages = forms.filter(function (f) { return f.pages.length; });
    $("st-report-text").value = P.report({
      layout: layout(), lists: lists(), ppf: set.ppf,
      forms: withPages.map(function (f) {
        return { label: pageLabel(f), how: f.pages[0].how, lines: f.lines, orig: f.orig, now: f.values, src: f.src };
      })
    });
  }
  $("st-report").addEventListener("toggle", function () { if (this.open) buildReport(); });
  $("st-report-copy").addEventListener("click", function () {
    buildReport();
    var b = this, t = $("st-report-text").value;
    var done = function () { b.textContent = "Copied"; setTimeout(function () { b.textContent = "Copy the report"; }, 1800); msg("Report copied. Read it through before sending."); };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(t).then(done, function () { $("st-report-text").select(); });
    else { $("st-report-text").select(); try { if (document.execCommand("copy")) done(); } catch (e) { /* ignore */ } }
  });

  /* ---------- status ---------- */
  function msg(t) { $("st-msg").textContent = t || ""; }
  function progress(on, done, total, text) {
    $("st-progress").hidden = !on;
    $("st-drop").classList.toggle("is-busy", on);
    if (!on) return;
    $("st-bar").style.width = (total ? Math.round(done / total * 100) : 0) + "%";
    $("st-progress-text").textContent = text;
  }
  $("st-stop").addEventListener("click", function () { stopAsked = true; $("st-progress-text").textContent = "Stopping after this page…"; });

  /* ---------- libraries, all served by this site ---------- */
  function script(src, test) {
    if (test()) return Promise.resolve();
    return new Promise(function (res, rej) {
      var s = document.createElement("script"); s.src = src;
      s.onload = function () { test() ? res() : rej(new Error(src)); };
      s.onerror = function () { rej(new Error(src)); };
      document.head.appendChild(s);
    });
  }
  function pdfjs() {
    return script("assets/js/pdf.min.js", function () { return !!window.pdfjsLib; }).then(function () {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = "assets/js/pdf.worker.min.js";
      return window.pdfjsLib;
    });
  }
  var ocrWorker = null;
  function ocr() {
    if (ocrWorker) return ocrWorker;
    var abs = function (p) { return new URL(p, location.href).href; };
    ocrWorker = script("assets/js/ocr/tesseract.min.js", function () { return !!window.Tesseract; }).then(function () {
      return window.Tesseract.createWorker("eng", 1, {
        workerPath: abs("assets/js/ocr/worker.min.js"),
        corePath: abs("assets/js/ocr/core/"),
        langPath: abs("assets/js/ocr/lang"),
        workerBlobURL: false,
        cacheMethod: "none",     // nothing written to the browser's storage
        logger: function (m) { if (onOcr) onOcr(m); }
      });
    }).then(function (w) {
      return w.setParameters({ tessedit_pageseg_mode: "4", preserve_interword_spaces: "1" }).then(function () { return w; });
    });
    ocrWorker.catch(function () { ocrWorker = null; });
    return ocrWorker;
  }
  var onOcr = null;

  /* ---------- reading the files ---------- */
  function lineText(content, W, H) {
    // group pdf text items into lines by their height on the page
    var rows = [];
    content.items.forEach(function (it) {
      if (!("str" in it) || !it.str.trim()) return;
      var y = it.transform[5], x = it.transform[4];
      var r = rows.filter(function (r) { return Math.abs(r.y - y) < 3; })[0];
      if (!r) { r = { y: y, items: [] }; rows.push(r); }
      r.items.push({ x: x, s: it.str, w: it.width || 0, h: Math.abs(it.transform[3]) || 10 });
    });
    rows.sort(function (a, b) { return b.y - a.y; });
    var boxes = [];
    var text = rows.map(function (r) {
      r.items.sort(function (a, b) { return a.x - b.x; });
      var s = "", end = null;
      r.items.forEach(function (it) {
        if (end !== null) s += (it.x - end > 12) ? "   " : (/\s$/.test(s) || /^\s/.test(it.s) ? "" : " ");
        s += it.s; end = it.x + it.w;
      });
      var h = Math.max.apply(null, r.items.map(function (it) { return it.h; }));
      boxes.push({ text: s, x0: r.items[0].x / W, x1: end / W, y0: 1 - (r.y + h) / H, y1: 1 - (r.y - h * 0.25) / H });
      return s;
    }).join("\n");
    return { text: text, boxes: boxes };
  }
  function ocrBoxes(blocks, canvas) {
    var out = [], W = canvas.width, H = canvas.height;
    (blocks || []).forEach(function (b) { (b.paragraphs || []).forEach(function (p) { (p.lines || []).forEach(function (l) {
      var t = String(l.text || "").trim();
      if (t) out.push({ text: t, x0: l.bbox.x0 / W, y0: l.bbox.y0 / H, x1: l.bbox.x1 / W, y1: l.bbox.y1 / H, words: (l.words || []).map(function (w) { return { t: w.text, c: Math.round(w.confidence) }; }) });
    }); }); });
    return out;
  }
  function thumb(canvas) {
    var k = Math.min(1, VIEW_W / canvas.width), c = document.createElement("canvas");
    c.width = Math.round(canvas.width * k); c.height = Math.round(canvas.height * k);
    c.getContext("2d").drawImage(canvas, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.82);
  }
  function readCanvas(canvas, label, done, total) {
    return ocr().then(function (w) {
      onOcr = function (m) {
        if (m.status === "recognizing text") progress(true, done + m.progress, total, "Reading " + label + " of " + total + "…");
        else if (/loading|initializ/.test(m.status) && done === 0) progress(true, 0, total, "Getting the text reader ready (first time only on this visit)…");
      };
      return w.recognize(canvas, {}, { text: true, blocks: true });
    }).then(function (r) {
      onOcr = null;
      var conf = Math.round(r.data.confidence || 0);
      var boxes = ocrBoxes(r.data.blocks, canvas), dropped = 0;
      // Words the reader is unsure of (usually handwriting it cannot read) are left out,
      // so the cell is left empty to fill in rather than filled with nonsense.
      var text = boxes.map(function (b) {
        var keep = b.words.filter(function (w) { if (w.c >= MIN_CONF) return true; dropped++; return false; });
        b.text = keep.map(function (w) { return w.t; }).join(" ");
        return b.text;
      }).join("\n");
      if (!boxes.length) text = r.data.text || "";
      return { text: text, boxes: boxes, how: "read from the image" + (conf ? ", " + conf + "% confidence" : "") + (dropped ? ", " + dropped + " unclear word" + (dropped === 1 ? "" : "s") + " left out" : "") };
    });
  }

  function addPages(newPages) {
    newPages.forEach(function (p) { pagesRead.push(p); });
    regroup();
  }

  function readPdf(file, startIdx, total, prefix) {
    return file.arrayBuffer().then(function (buf) {
      return pdfjs().then(function (lib) { return lib.getDocument({ data: new Uint8Array(buf), isEvalSupported: false }).promise; });
    }).then(function (pdf) {
      var n = pdf.numPages, i = 0;
      total.n += n - 1;
      function next() {
        if (i >= n || stopAsked) { pdf.destroy(); return Promise.resolve(); }
        var num = ++i, label = prefix + "page " + num, done = startIdx.n;
        progress(true, done, total.n, "Opening " + label + "…");
        return pdf.getPage(num).then(function (page) {
          return page.getTextContent().then(function (tc) {
            var vp = page.getViewport({ scale: SCALE });
            var canvas = document.createElement("canvas");
            canvas.width = Math.floor(vp.width); canvas.height = Math.floor(vp.height);
            var ctx = canvas.getContext("2d");
            ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
            return page.render({ canvasContext: ctx, viewport: vp }).promise.then(function () {
              var v1 = page.getViewport({ scale: 1 }), lt = lineText(tc, v1.width, v1.height);
              var img = thumb(canvas);
              if (lt.text.replace(/\s/g, "").length > 25) return { text: lt.text, boxes: lt.boxes, how: "text taken from the PDF", img: img };
              return readCanvas(canvas, label, done, total.n).then(function (r) { r.img = img; return r; });
            }).then(function (r) {
              page.cleanup(); canvas.width = canvas.height = 0;
              startIdx.n++;
              addPages([{ label: label, text: r.text, boxes: r.boxes, how: r.how, img: r.img }]);
            });
          });
        }).then(next);
      }
      return next();
    });
  }
  function readImage(file, startIdx, total, prefix) {
    return new Promise(function (res, rej) {
      var fr = new FileReader();
      fr.onload = function () { res(fr.result); }; fr.onerror = rej;
      fr.readAsDataURL(file);
    }).then(function (url) {
      return new Promise(function (res, rej) { var im = new Image(); im.onload = function () { res(im); }; im.onerror = rej; im.src = url; });
    }).then(function (im) {
      var canvas = document.createElement("canvas");
      canvas.width = im.naturalWidth; canvas.height = im.naturalHeight;
      var ctx = canvas.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.drawImage(im, 0, 0);
      var label = prefix.replace(/,\s*$/, "") || "image";
      return readCanvas(canvas, label, startIdx.n, total.n).then(function (r) {
        startIdx.n++;
        addPages([{ label: label, text: r.text, boxes: r.boxes, how: r.how, img: thumb(canvas) }]);
        canvas.width = canvas.height = 0;
      });
    });
  }

  function readFiles(list) {
    if (busy) return;
    var files = [].slice.call(list || []).filter(function (f) { return /\.(pdf|jpe?g|png)$/i.test(f.name) || /^(application\/pdf|image\/(jpeg|png))$/.test(f.type); });
    if (!files.length) { msg("Choose a scanned PDF, or JPEG or PNG images of the pages."); return; }
    busy = true; stopAsked = false; msg("");
    var startIdx = { n: 0 }, total = { n: files.length }, k = 0;
    var many = files.length > 1;
    progress(true, 0, total.n, "Opening the scan…");
    function next() {
      if (k >= files.length || stopAsked) return Promise.resolve();
      var f = files[k++], isPdf = /\.pdf$/i.test(f.name) || f.type === "application/pdf";
      var prefix = many ? f.name + (isPdf ? ", " : "") : (isPdf ? "" : f.name);
      return (isPdf ? readPdf(f, startIdx, total, prefix) : readImage(f, startIdx, total, prefix)).then(next);
    }
    var before = pagesRead.length;
    next().then(function () {
      var n = pagesRead.length - before;
      msg((stopAsked ? "Stopped. " : "") + n + " page" + (n === 1 ? "" : "s") + " read into the table below. Check each row against its page before copying.");
      if (forms.length && current < 0) pick(0, false);
    }).catch(function (e) {
      var lib = e && /assets\//.test(e.message);
      msg(lib ? "Part of the page's text reader could not be loaded. Please refresh and try again."
              : "That file could not be read. If it is password protected, save an unprotected copy first.");
    }).then(function () {
      busy = false; progress(false);
      if (!$("st-out").hidden) $("st-out").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    });
  }

  $("st-file").addEventListener("change", function () { var f = this.files; readFiles(f); this.value = ""; });

  // drag and drop
  var drop = $("st-drop");
  var hasFiles = function (e) { return e.dataTransfer && [].indexOf.call(e.dataTransfer.types || [], "Files") > -1; };
  ["dragenter", "dragover"].forEach(function (ev) {
    drop.addEventListener(ev, function (e) { if (!hasFiles(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = "copy"; drop.classList.add("is-over"); });
  });
  drop.addEventListener("dragleave", function (e) { if (!drop.contains(e.relatedTarget)) drop.classList.remove("is-over"); });
  drop.addEventListener("drop", function (e) {
    drop.classList.remove("is-over");
    if (!hasFiles(e)) return;
    e.preventDefault();
    if (e.dataTransfer.files.length) readFiles(e.dataTransfer.files);
    else msg("Your browser passed a link to the file, not the file itself. Drag it from the folder it is saved in, or use “Choose the scan”.");
  });
  ["dragover", "drop"].forEach(function (ev) {
    window.addEventListener(ev, function (e) {
      if (e.defaultPrevented || !hasFiles(e)) return;
      e.preventDefault();
      if (ev === "drop") msg("Drop the scan on the box marked “Drop the scanned PDF here”.");
    });
  });

  /* hook for automated tests */
  window.__ST = { forms: function () { return forms; }, cols: function () { return cols; } };
})();
