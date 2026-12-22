/* =========================================================
   Cost Sheet Checker: the page
   The scan is opened here, a section marked and read cell by
   cell with cost-read.js. Everything is held in memory only.
   ========================================================= */
(function () {
  "use strict";
  var S = window.SBL_COST, $ = function (id) { return document.getElementById(id); };
  if (!S) return;

  var GOLD = "#a87516", GREEN = "#2f8a4c", MAX_SIDE = 2600, MIN_SIDE = 1500;
  var ROLES = [["num", "Number"], ["A", "A"], ["B", "B (taken away)"], ["C", "C"], ["D", "D (the answer)"], ["add", "Other, added up"], ["skip", "Leave out"]];
  var KINDS = { entry: "Row", skip: "Skip", total: "Totals" };

  /* ---------- state: in memory only ---------- */
  var doc = null;      // { pages, pdf, n }
  var page = null;     // { canvas, gray, w, h }
  var quad = null, corner = -1, drawn = false; // drawn: the user has marked a box
  var sec = null, cells = null, pic = null;
  var roles = [], kinds = [], lineSel = null;
  var data = [];       // data[row][col] = { v, state: "" | "ok" | "typed" }
  var queue = [], at = 0, res = null;
  var learn = null, ready = null, panel = "scan";

  /* ---------- loading what is needed, all from this site ---------- */
  function script(src, test) {
    if (test()) return Promise.resolve();
    return new Promise(function (ok, no) {
      var s = document.createElement("script"); s.src = src;
      s.onload = function () { test() ? ok() : no(new Error(src)); }; s.onerror = function () { no(new Error("assets")); };
      document.head.appendChild(s);
    });
  }
  function reader() {
    if (!ready) {
      ready = script("cost-model.js?v=20261222f", function () { return !!window.SBL_COST_MODEL; }).then(function () {
        S.loadModel(window.SBL_COST_MODEL); learn = S.learner();
      });
      ready.catch(function () { ready = null; });
    }
    return ready;
  }
  function msg(t) { $("cs-msg").textContent = t || ""; }

  /* ---------- the four steps ---------- */
  var stepBtns = [].slice.call(document.querySelectorAll("#cs-steps button"));
  function allow(name, on) { stepBtns.forEach(function (b) { if (b.dataset.go === name) b.disabled = !on; }); }
  function go(name) {
    panel = name; msg(""); hidePop();
    ["scan", "section", "grid", "read"].forEach(function (p) { $("cs-p-" + p).hidden = p !== name; });
    stepBtns.forEach(function (b) { if (b.dataset.go === name) { b.disabled = false; b.setAttribute("aria-current", "step"); } else b.removeAttribute("aria-current"); });
    if (name === "section") drawPage();
    if (name === "grid") drawGrid();
    if (name === "read") showCell(true);
  }
  stepBtns.forEach(function (b) {
    b.addEventListener("click", function () {
      if (b.dataset.go === "read" && panel === "grid") start(); else go(b.dataset.go);
    });
  });

  /* ---------- 1. opening the scan ---------- */
  function openFile(file) {
    if (!file) return;
    if (/\.json$/i.test(file.name)) { openLearning(file); return; }
    var isPdf = /\.pdf$/i.test(file.name) || file.type === "application/pdf";
    if (!isPdf && !/\.(jpe?g|png)$/i.test(file.name) && !/^image\/(jpeg|png)$/.test(file.type)) { msg("Choose a PDF, or a JPEG or PNG image."); return; }
    if (hasWork() && !confirmNew) { confirmNew = true; msg("The sheet below is still open. Choose the scan again to replace it. What has been learned is kept."); return; }
    confirmNew = false; msg("Opening the scan…");
    reader().then(function () { return isPdf ? openPdf(file) : openImage(file); }).then(function () {
      clearSheet(); allow("section", true); go("section");
    }).catch(function (e) {
      msg(e && e.message === "assets" ? "Part of the page could not be loaded. Please refresh and try again."
        : "That file could not be opened. If it is password protected, save an unprotected copy first.");
    });
  }
  var confirmNew = false;
  function hasWork() { return data.some(function (r) { return r.some(function (c) { return c.state; }); }); }

  function openPdf(file) {
    return Promise.all([file.arrayBuffer(), script("assets/js/pdf.min.js", function () { return !!window.pdfjsLib; })]).then(function (r) {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = "assets/js/pdf.worker.min.js";
      return window.pdfjsLib.getDocument({ data: new Uint8Array(r[0]), isEvalSupported: false }).promise;
    }).then(function (pdf) {
      if (doc && doc.pdf) doc.pdf.destroy();
      doc = { pdf: pdf, count: pdf.numPages, n: 1, turn: 0 };
      return showPdfPage();
    });
  }
  function showPdfPage() {
    return doc.pdf.getPage(doc.n).then(function (pg) {
      var one = pg.getViewport({ scale: 1 }), scale = Math.min(4, 4200 / Math.max(one.width, one.height));
      var vp = pg.getViewport({ scale: scale }), c = canvasOf(Math.floor(vp.width), Math.floor(vp.height)), x = c.getContext("2d");
      x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height);
      return pg.render({ canvasContext: x, viewport: vp }).promise.then(function () { pg.cleanup(); setPage(c); });
    });
  }
  function openImage(file) {
    return new Promise(function (ok, no) { var f = new FileReader(); f.onload = function () { ok(f.result); }; f.onerror = no; f.readAsDataURL(file); })
      .then(function (url) { return new Promise(function (ok, no) { var im = new Image(); im.onload = function () { ok(im); }; im.onerror = no; im.src = url; }); })
      .then(function (im) {
        var k = Math.min(1, 4200 / Math.max(im.naturalWidth, im.naturalHeight));
        var c = canvasOf(Math.round(im.naturalWidth * k), Math.round(im.naturalHeight * k)), x = c.getContext("2d");
        x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height);
        if (doc && doc.pdf) doc.pdf.destroy();
        doc = { count: 1, n: 1, turn: 0 }; setPage(c);
      });
  }
  function canvasOf(w, h) { var c = document.createElement("canvas"); c.width = w; c.height = h; return c; }
  function setPage(c) {
    var x = c.getContext("2d");
    page = { canvas: c, w: c.width, h: c.height, gray: S.toGray(x.getImageData(0, 0, c.width, c.height).data, c.width * c.height) };
    quad = box(0, 0, 1, 1); corner = -1; drawn = false;
    $("cs-pages").hidden = doc.count < 2;
    $("cs-page-n").textContent = "Page " + doc.n + " of " + doc.count;
    $("cs-prev").disabled = doc.n <= 1; $("cs-next").disabled = doc.n >= doc.count;
  }
  function box(a, b, c, d) { var w = page.w, h = page.h; return [{ x: a * w, y: b * h }, { x: c * w, y: b * h }, { x: c * w, y: d * h }, { x: a * w, y: d * h }]; }

  $("cs-file").addEventListener("change", function () { openFile(this.files[0]); this.value = ""; });
  var drop = $("cs-drop");
  function hasFiles(e) { return e.dataTransfer && [].indexOf.call(e.dataTransfer.types || [], "Files") > -1; }
  ["dragenter", "dragover"].forEach(function (ev) { drop.addEventListener(ev, function (e) { if (hasFiles(e)) { e.preventDefault(); drop.classList.add("is-over"); } }); });
  drop.addEventListener("dragleave", function (e) { if (!drop.contains(e.relatedTarget)) drop.classList.remove("is-over"); });
  drop.addEventListener("drop", function (e) {
    drop.classList.remove("is-over"); if (!hasFiles(e)) return; e.preventDefault();
    if (e.dataTransfer.files.length) openFile(e.dataTransfer.files[0]);
    else msg("Your browser passed a link to the file, not the file itself. Drag it from the folder it is saved in, or use “Choose the scan”.");
  });
  ["dragover", "drop"].forEach(function (ev) { window.addEventListener(ev, function (e) { if (!e.defaultPrevented && hasFiles(e)) e.preventDefault(); }); });

  /* ---------- drawing helpers ---------- */
  // Sizes a canvas to fit the space it has, sharp on any screen; returns its scale from picture to screen
  function fit(cv, w, h, availW, maxH) {
    var k = Math.min(availW / w, maxH / h), d = window.devicePixelRatio || 1;
    var W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(h * k));
    cv.width = Math.round(W * d); cv.height = Math.round(H * d); cv.style.width = W + "px"; cv.style.height = H + "px";
    var x = cv.getContext("2d"); x.setTransform(d, 0, 0, d, 0, 0); x.imageSmoothingQuality = "high";
    return { x: x, k: k, W: W, H: H };
  }
  function stageH() { return Math.max(320, window.innerHeight - 210); }
  function where(cv, e) { var r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }; }

  /* ---------- 2. marking the section ---------- */
  var pv = $("cs-page");
  function drawPage() {
    if (!page || panel !== "section") return;
    var f = fit(pv, page.w, page.h, $("cs-p-section").clientWidth, stageH()), x = f.x;
    x.drawImage(page.canvas, 0, 0, f.W, f.H);
    if (!drawn) return;
    x.fillStyle = "rgba(20,16,8,.45)"; x.beginPath(); x.rect(0, 0, f.W, f.H);
    quad.forEach(function (p, i) { x[i ? "lineTo" : "moveTo"](p.x * f.k, p.y * f.k); }); x.closePath(); x.fill("evenodd");
    x.strokeStyle = GOLD; x.lineWidth = 2; x.beginPath();
    quad.forEach(function (p, i) { x[i ? "lineTo" : "moveTo"](p.x * f.k, p.y * f.k); }); x.closePath(); x.stroke();
    quad.forEach(function (p, i) {
      x.beginPath(); x.arc(p.x * f.k, p.y * f.k, 7, 0, 7); x.fillStyle = i === corner ? GOLD : "#fff"; x.fill(); x.stroke();
    });
  }
  var dragQ = null;
  pv.addEventListener("pointerdown", function (e) {
    var p = where(pv, e), r = pv.getBoundingClientRect(), near = -1, best = 24;
    if (drawn) quad.forEach(function (c, i) { var d = Math.hypot((c.x / page.w - p.x) * r.width, (c.y / page.h - p.y) * r.height); if (d < best) { best = d; near = i; } });
    pv.setPointerCapture(e.pointerId); corner = near;
    dragQ = near >= 0 ? { c: near } : { from: p }; drawPage();
  });
  pv.addEventListener("pointermove", function (e) {
    if (!dragQ) return;
    var p = where(pv, e); p.x = Math.max(0, Math.min(1, p.x)); p.y = Math.max(0, Math.min(1, p.y));
    if (dragQ.from) {
      var a = dragQ.from; if (Math.abs(p.x - a.x) < 0.015 || Math.abs(p.y - a.y) < 0.01) return;
      quad = box(Math.min(a.x, p.x), Math.min(a.y, p.y), Math.max(a.x, p.x), Math.max(a.y, p.y)); drawn = true;
    } else moveCorner(dragQ.c, p.x * page.w, p.y * page.h);
    drawPage();
  });
  ["pointerup", "pointercancel"].forEach(function (t) { pv.addEventListener(t, function () { dragQ = null; }); });
  function moveCorner(i, x, y) {
    var was = quad[i]; quad[i] = { x: Math.max(0, Math.min(page.w, x)), y: Math.max(0, Math.min(page.h, y)) };
    // the four corners must stay a proper four-sided shape
    for (var k = 0; k < 4; k++) {
      var a = quad[k], b = quad[(k + 1) % 4], c = quad[(k + 2) % 4];
      if ((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x) < 2000) { quad[i] = was; return; }
    }
  }
  pv.addEventListener("keydown", function (e) {
    if (/^[1-4]$/.test(e.key)) { corner = +e.key - 1; drawn = true; drawPage(); return; }
    var d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!d || corner < 0) return;
    e.preventDefault(); var s = page.w / (e.shiftKey ? 40 : 300); moveCorner(corner, quad[corner].x + d[0] * s, quad[corner].y + d[1] * s); drawPage();
  });
  $("cs-whole").addEventListener("click", function () { quad = box(0, 0, 1, 1); corner = -1; drawn = true; drawPage(); });
  $("cs-turn").addEventListener("click", function () {
    var c = canvasOf(page.h, page.w), x = c.getContext("2d"); x.translate(page.h, 0); x.rotate(Math.PI / 2); x.drawImage(page.canvas, 0, 0); setPage(c); drawPage();
  });
  function turnTo(d) { doc.n += d; msg("Opening the page…"); showPdfPage().then(function () { msg(""); drawPage(); }, function () { msg("That page could not be opened."); }); }
  $("cs-prev").addEventListener("click", function () { if (doc.n > 1) turnTo(-1); });
  $("cs-next").addEventListener("click", function () { if (doc.n < doc.count) turnTo(1); });

  $("cs-use").addEventListener("click", function () {
    if (hasWork() && !this.dataset.sure) { this.dataset.sure = "1"; msg("Figures already read from the last section will be cleared. Press again to carry on."); return; }
    delete this.dataset.sure; msg("Finding the rows and columns…");
    setTimeout(function () { // lets the message show first
      var q = quad.slice(), len = function (a, b) { return Math.hypot(a.x - b.x, a.y - b.y); };
      var w = Math.max(len(q[0], q[1]), len(q[3], q[2])), h = Math.max(len(q[0], q[3]), len(q[1], q[2]));
      var k = Math.max(MIN_SIDE / Math.max(w, h), Math.min(1, MAX_SIDE / Math.max(w, h))); k = Math.min(k, 3);
      w = Math.max(60, Math.round(w * k)); h = Math.max(60, Math.round(h * k));
      var g = S.warp(page.gray, page.w, page.h, q, w, h), t = S.slope(S.findInk(g, w, h), w, h);
      if (t) {
        // a slightly crooked scan: turn the box to match the writing and take it again
        var a = Math.atan(t), cx = 0, cy = 0; q.forEach(function (p) { cx += p.x / 4; cy += p.y / 4; });
        q = q.map(function (p) { var X = p.x - cx, Y = p.y - cy; return { x: cx + X * Math.cos(a) - Y * Math.sin(a), y: cy + X * Math.sin(a) + Y * Math.cos(a) }; });
        g = S.warp(page.gray, page.w, page.h, q, w, h);
      }
      sec = S.openSection(g, w, h);
      pic = canvasOf(w, h); var x = pic.getContext("2d"), im = x.createImageData(w, h);
      for (var i = 0; i < w * h; i++) { im.data[4 * i] = im.data[4 * i + 1] = im.data[4 * i + 2] = g[i]; im.data[4 * i + 3] = 255; }
      x.putImageData(im, 0, 0);
      data = []; lineSel = null; $("cs-pence").value = sec.split.some(Boolean) ? "box" : "last2"; guessLayout(); drawTable(); allow("read", false); go("grid");
    }, 30);
  });

  /* ---------- 3. rows and columns ---------- */
  function guessRoles(n) {
    if (n === 4) return ["A", "B", "C", "D"];
    if (n < 4) return ["A", "B", "D"].slice(0, n);
    var r = ["num", "A", "B", "C", "D"]; while (r.length < n) r.push("skip"); return r;
  }
  function guessLayout() {
    roles = guessRoles(sec.xs.length - 1); cells = S.shareInk(sec);
    var C = sec.xs.length - 1;
    kinds = [];
    for (var r = 0; r < sec.ys.length - 1; r++) {
      var row = cells.slice(r * C, r * C + C), used = row.filter(function (b) { return b.some(function (p) { return p.h > sec.fh * 0.4; }); }).length;
      kinds.push(used ? "entry" : "skip");
      // words along the top are headings: the reader finds few real figures in them
      if (r === 0 && used) {
        var good = 0, all = 0;
        row.forEach(function (b) { if (!b.length) return; S.readCell(b, sec, learn.head).reads[0].marks.forEach(function (m) { if (/[\d?]/.test(m.t)) { all++; if (m.t !== "?" && m.p > 0.8) good++; } }); });
        if (all && good / all < 0.5) kinds[0] = "skip";
      }
    }
    // a last row with figures but no number at the start is probably the sheet's own totals
    var last = kinds.lastIndexOf("entry");
    if (roles[0] === "num" && last > 1 && !cells[last * C].some(function (p) { return p.h > sec.fh * 0.5; })) kinds[last] = "total";
  }
  // The rule between the pounds and pence of a column, where they have a box each
  function splitOf(c) { return $("cs-pence").value === "box" && !/^(num|skip)$/.test(roles[c]) ? sec.split[c] : null; }
  function lines(ax) { return ax === "x" ? sec.xs : ax === "s" ? sec.split : sec.ys; }
  var gv = $("cs-grid"), gk = 1;
  function drawGrid() {
    if (!sec || panel !== "grid") return;
    var f = fit(gv, sec.w, sec.h, $("cs-p-grid").clientWidth - $("cs-rowtags").offsetWidth - 8, stageH()), x = f.x; gk = f.k;
    x.drawImage(pic, 0, 0, f.W, f.H);
    kinds.forEach(function (k, r) { if (k === "entry") return; x.fillStyle = k === "total" ? "rgba(201,164,92,.2)" : "rgba(60,55,45,.45)"; x.fillRect(0, sec.ys[r] * gk, f.W, (sec.ys[r + 1] - sec.ys[r]) * gk); });
    roles.forEach(function (k, c) { if (k !== "skip") return; x.fillStyle = "rgba(60,55,45,.45)"; x.fillRect(sec.xs[c] * gk, 0, (sec.xs[c + 1] - sec.xs[c]) * gk, f.H); });
    function line(ax, i) {
      var v = lines(ax)[i] * gk, up = ax !== "y", on = lineSel && lineSel.ax === ax && lineSel.i === i;
      v = Math.max(1, Math.min((up ? f.W : f.H) - 1, v));
      x.strokeStyle = on ? "#c2410c" : ax === "x" ? "rgba(150,98,10,.95)" : ax === "s" ? "#1d6fa5" : "rgba(150,98,10,.6)"; x.lineWidth = on ? 3 : up ? 2 : 1.5; x.setLineDash(ax === "s" ? [7, 5] : []);
      x.beginPath(); if (up) { x.moveTo(v, 0); x.lineTo(v, f.H); } else { x.moveTo(0, v); x.lineTo(f.W, v); } x.stroke();
    }
    sec.ys.forEach(function (_, i) { line("y", i); }); sec.xs.forEach(function (_, i) { line("x", i); });
    roles.forEach(function (_, c) { if (splitOf(c)) line("s", c); }); x.setLineDash([]);
    var tags = $("cs-rowtags"), num = 0, focus = tags.contains(document.activeElement) ? +document.activeElement.dataset.r : -1; tags.textContent = ""; tags.style.height = f.H + "px";
    kinds.forEach(function (k, r) {
      var b = document.createElement("button"); b.type = "button"; b.dataset.kind = k; b.dataset.r = r; if (k === "entry") num++;
      b.textContent = k === "entry" ? "Row " + num : KINDS[k]; b.style.top = (sec.ys[r] + sec.ys[r + 1]) / 2 * gk + "px";
      b.title = "Click to change between a row to check, a row to skip and the sheet's own totals";
      b.addEventListener("click", function () { kinds[r] = { entry: "skip", skip: "total", total: "entry" }[k]; drawGrid(); });
      tags.appendChild(b); if (r === focus) b.focus({ preventScroll: true });
    });
    var box = $("cs-roles");
    if (box.children.length !== roles.length) {
      box.textContent = "";
      roles.forEach(function (_, c) {
        var l = document.createElement("label"), s = document.createElement("span"), se = document.createElement("select");
        s.className = "f-label"; s.textContent = "Column " + (c + 1) + " from the left";
        ROLES.forEach(function (o) { var op = document.createElement("option"); op.value = o[0]; op.textContent = o[1]; se.appendChild(op); });
        se.addEventListener("change", function () {
          // A to D are each one column only, so taking one swaps it with whoever had it
          var had = roles[c]; if (/^[ABCD]$/.test(se.value)) roles.forEach(function (v, i) { if (v === se.value && i !== c) roles[i] = had; });
          roles[c] = se.value; drawGrid();
        });
        l.appendChild(s); l.appendChild(se); box.appendChild(l);
      });
    }
    roles.forEach(function (v, c) { box.children[c].querySelector("select").value = v; });
    $("cs-ncol").value = String(Math.min(12, roles.length));
    $("cs-del-line").disabled = !lineSel;
  }
  function nearLine(e) {
    var p = where(gv, e), r = gv.getBoundingClientRect(), best = 10, hit = null;
    sec.xs.forEach(function (v, i) { var d = Math.abs(v / sec.w - p.x) * r.width; if (d < best) { best = d; hit = { ax: "x", i: i }; } });
    roles.forEach(function (_, i) { var v = splitOf(i), d = v ? Math.abs(v / sec.w - p.x) * r.width : 99; if (d < best) { best = d; hit = { ax: "s", i: i }; } });
    sec.ys.forEach(function (v, i) { var d = Math.abs(v / sec.h - p.y) * r.height; if (d < best - 2) { best = d; hit = { ax: "y", i: i }; } });
    return hit;
  }
  var dragL = false;
  gv.addEventListener("pointerdown", function (e) { lineSel = nearLine(e); dragL = !!lineSel; gv.setPointerCapture(e.pointerId); drawGrid(); });
  gv.addEventListener("pointermove", function (e) {
    if (!dragL) { var h = nearLine(e); gv.style.cursor = h ? (h.ax !== "y" ? "col-resize" : "row-resize") : "default"; return; }
    var p = where(gv, e); shiftLine(lineSel.ax !== "y" ? p.x * sec.w : p.y * sec.h); drawGrid();
  });
  ["pointerup", "pointercancel"].forEach(function (t) { gv.addEventListener(t, function () { dragL = false; }); });
  function shiftLine(v) {
    var ax = lineSel.ax, i = lineSel.i, a = lines(ax), lo, hi;
    if (ax === "s") { lo = sec.xs[i] + 10; hi = sec.xs[i + 1] - 10; }
    else {
      lo = i ? a[i - 1] + 10 : 0; hi = i < a.length - 1 ? a[i + 1] - 10 : (ax === "x" ? sec.w : sec.h);
      if (ax === "x") { if (i && sec.split[i - 1]) lo = sec.split[i - 1] + 10; if (sec.split[i]) hi = sec.split[i] - 10; } // stay clear of the pence lines
    }
    a[i] = Math.round(Math.max(lo, Math.min(hi, v)));
  }
  gv.addEventListener("keydown", function (e) {
    if (!lineSel) return;
    var d = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
    if (d) { e.preventDefault(); shiftLine(lines(lineSel.ax)[lineSel.i] + d * (e.shiftKey ? 20 : 4)); drawGrid(); }
    if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); removeLine(); }
  });
  // A new line goes through the middle of the widest gap between lines, ready to drag
  function addLine(ax) {
    var a = ax === "x" ? sec.xs : sec.ys, k = 0; for (var i = 0; i + 1 < a.length; i++) if (a[i + 1] - a[i] > a[k + 1] - a[k]) k = i;
    a.splice(k + 1, 0, Math.round((a[k] + a[k + 1]) / 2));
    if (ax === "x") { sec.split.splice(k, 1, null, null); if ($("cs-pence").value === "box") S.splitPence(sec); roles = guessRoles(a.length - 1); } else kinds.splice(k, 0, kinds[k]);
    lineSel = { ax: ax, i: k + 1 }; drawGrid(); gv.focus({ preventScroll: true });
  }
  function removeLine() {
    if (lineSel.ax === "s") { sec.split[lineSel.i] = null; lineSel = null; drawGrid(); return; }
    var a = lines(lineSel.ax); if (a.length < 3) { msg("There has to be at least one " + (lineSel.ax === "x" ? "column" : "row") + "."); return; }
    if (lineSel.ax === "x") {
      var L = sec.split[lineSel.i - 1], R = sec.split[lineSel.i];
      if (L === undefined) sec.split.shift(); else if (R === undefined) sec.split.pop(); else sec.split.splice(lineSel.i - 1, 2, R || L);
    }
    a.splice(lineSel.i, 1); if (lineSel.ax === "x") roles = guessRoles(a.length - 1); else kinds.splice(Math.min(lineSel.i, kinds.length - 1), 1);
    lineSel = null; drawGrid();
  }
  $("cs-add-col").addEventListener("click", function () { addLine("x"); });
  $("cs-add-row").addEventListener("click", function () { addLine("y"); });
  $("cs-del-line").addEventListener("click", removeLine);
  $("cs-ncol").addEventListener("change", function () { S.setColumns(sec, +this.value); lineSel = null; guessLayout(); drawGrid(); });
  $("cs-start").addEventListener("click", start);
  $("cs-pence").addEventListener("change", function () {
    lineSel = null;
    if (this.value === "box") { var n = roles.length; S.splitPence(sec); if (sec.xs.length - 1 !== n) guessLayout(); }
    drawGrid();
  });
  $("cs-order").addEventListener("change", function () { if (queue.length) makeQueue(); });

  /* ---------- 4. reading ---------- */
  function start() {
    if (!sec) return;
    if (roles.indexOf("D") < 0 && !roles.some(function (r) { return /^(A|B|C|add)$/.test(r); })) { msg("Say which columns hold the figures first."); return; }
    if (!kinds.some(function (k) { return k !== "skip"; })) { msg("Every row is set to be skipped."); return; }
    cells = S.shareInk(sec);
    // a change of lines means the cells are no longer the same cells, so what was read is put aside
    var stamp = sec.xs.join() + "|" + sec.ys.join();
    if (sec.stamp !== stamp || !data.length) {
      sec.stamp = stamp; data = kinds.map(function () { return roles.map(function () { return { v: "", state: "" }; }); });
    }
    makeQueue(); at = Math.max(0, nextOpen(0)); allow("read", true); go("read"); drawTable();
  }
  function makeQueue() {
    var now = queue[at]; queue = [];
    kinds.forEach(function (k, r) { roles.forEach(function (o, c) { if (k !== "skip" && o !== "skip" && !(k === "total" && o === "num")) queue.push({ r: r, c: c }); }); });
    if ($("cs-order").value === "col") queue.sort(function (a, b) { return a.c - b.c || a.r - b.r; });
    if (now) queue.forEach(function (q, i) { if (q.r === now.r && q.c === now.c) at = i; });
  }
  function cell(q) { return data[q.r][q.c]; }
  function nextOpen(from) {
    for (var n = 0; n < queue.length; n++) { var i = (from + n) % queue.length; if (!cell(queue[i]).state) return i; }
    return -1;
  }
  function rowName(r) { if (kinds[r] === "total") return "Sheet's totals"; var n = 0; for (var i = 0; i <= r; i++) if (kinds[i] === "entry") n++; return "Row " + n; }
  function colName(c) { var o = roles[c]; return o === "num" ? "Number" : o === "add" ? "Column " + (c + 1) : o; }
  // The page's reading of an amount, in the form this sheet uses for pence
  function shape(t, role, split) {
    if (role === "num") return t.replace(/\D/g, "");
    var d = t.replace(/[^\d]/g, ""), p = $("cs-pence").value, neg = /^-/.test(t) ? "-" : "";
    if (p === "box") { if (split) return t; p = "last2"; }
    if (p === "auto" && d.length > 2 && !/\./.test(t) && alwaysPence()) p = "last2";
    if (!d || p === "auto") return t;
    return p === "none" ? neg + d : neg + (("00" + d).slice(0, -2).replace(/^0+(?=\d)/, "") || "0") + "." + ("0" + d).slice(-2);
  }
  // Once several amounts have been confirmed and nearly all have pence, an amount with no point showing is taken to have them too
  function alwaysPence() {
    var n = 0, w = 0;
    data.forEach(function (row) { row.forEach(function (c, i) { if (roles[i] !== "num" && c.state && /\d/.test(c.v)) { n++; if (/\.\d\d$/.test(c.v)) w++; } }); });
    return n > 3 && w >= n * 0.85;
  }
  function readAt(q) {
    var split = splitOf(q.c), r = S.readCell(cells[q.r * roles.length + q.c], sec, learn.head, split), seen = {};
    r.list = r.reads.map(function (x) { return { v: r.crossed || r.dash ? nil(roles[q.c]) : shape(x.text, roles[q.c], split), p: x.p, marks: x.marks, odd: x.odd }; }).filter(function (x) { if (seen[x.v]) return false; return (seen[x.v] = 1); });
    return r;
  }
  function nil(role) { return role === "num" ? "" : $("cs-pence").value === "none" ? "0" : "0.00"; }
  function showCell(focus) {
    var q = queue[at], inp = $("cs-in"); if (!q) return;
    var c = cell(q); res = readAt(q);
    var top = res.list[0], figs = top.marks.filter(function (m) { return /\d/.test(m.t); });
    var weak = figs.filter(function (m) { return m.p < 0.7; }), sure = !top.odd && res.agree > 0.7 && !weak.length;
    $("cs-where").textContent = rowName(q.r) + ", " + (roles[q.c] === "num" ? "number" : "column " + colName(q.c).replace(/^Column /, ""));
    putAmount(c.state ? c.v : top.v, twoBoxes(q)); bad(false);
    $("cs-in-l").textContent = c.state ? "You entered" : "Is this right?";
    $("cs-how").textContent = c.state ? "" : res.blank ? "Nothing seems to be written here. Press Enter to leave it empty."
      : res.crossed ? "Crossed through, taken as nil." : res.dash ? "A dash, taken as nil." : res.noPence && top.v ? "Nothing seems to be in the pence box, so taken as 00." : !top.v ? "This could not be read. Type what it says."
      : top.odd ? "Part of the writing could not be read, marked “?” on the scan." : sure ? "Fairly sure of this one."
      : weak.length ? "Not sure of the " + weak.map(function (m) { return m.t; }).filter(function (v, i, a) { return a.indexOf(v) === i; }).join(" or the ") + "." : "Not sure where one figure ends and the next begins.";
    var alts = $("cs-alts"); alts.textContent = "";
    res.list.slice(c.state ? 0 : 1).filter(function (x) { return x.v && x.v !== amount(); }).slice(0, 4).forEach(function (x) {
      var b = document.createElement("button"); b.type = "button"; b.textContent = x.v; b.title = "Another way of reading it";
      b.addEventListener("click", function () { putAmount(x.v, twoBoxes(q)); inp.focus({ preventScroll: true }); }); alts.appendChild(b);
    });
    $("cs-back").disabled = at === 0;
    var left = queue.filter(function (k) { return !cell(k).state; }).length;
    $("cs-count").textContent = left ? left + " of " + queue.length + " cells still to read" : "Every cell has been read.";
    drawZoom(q, top); drawMap(q); rowSum(q.r); markRow();
    if (focus) { inp.focus({ preventScroll: true }); inp.select(); }
  }
  // Pounds and pence are typed in a box each, laid out as they are on the sheet
  function twoBoxes(q) { return roles[q.c] !== "num" && /^(box|last2)$/.test($("cs-pence").value); }
  function putAmount(v, two) {
    var m = /^([^.]*)\.(\d*)$/.exec(v); $("cs-pair").classList.toggle("is-two", two);
    $("cs-in").value = two && m ? m[1] : v; $("cs-in-p").value = two && m ? m[2] : "";
    $("cs-in").setAttribute("aria-label", two ? "Pounds" : "What it says");
  }
  function amount() {
    var a = $("cs-in").value.trim(), b = $("cs-in-p").value.trim();
    if (!$("cs-pair").classList.contains("is-two") || a.indexOf(".") > -1) return a;
    if (/^[-–—]?$/.test(a) && !b) return "";
    return (a || "0") + "." + (b || "00");
  }
  function bad(on) { $("cs-in").classList.toggle("is-bad", on); $("cs-in-p").classList.toggle("is-bad", on); }
  $("cs-in").addEventListener("keydown", function (e) {
    // a point, or the right arrow at the end, steps across to the pence
    var end = this.selectionStart === this.value.length && this.selectionEnd === this.value.length;
    if ($("cs-pair").classList.contains("is-two") && (e.key === "." || (e.key === "ArrowRight" && end))) { e.preventDefault(); $("cs-in-p").focus({ preventScroll: true }); $("cs-in-p").select(); }
  });
  $("cs-in-p").addEventListener("keydown", function (e) {
    if ((e.key === "Backspace" && !this.value) || (e.key === "ArrowLeft" && this.selectionEnd === 0)) { e.preventDefault(); $("cs-in").focus({ preventScroll: true }); }
  });

  function cellBox(q) { return { x: sec.xs[q.c], y: sec.ys[q.r], w: sec.xs[q.c + 1] - sec.xs[q.c], h: sec.ys[q.r + 1] - sec.ys[q.r] }; }
  // The cell close up, with the figures picked out and what each was taken for
  function closeUp(cv, q, width, height, marks) {
    var b = cellBox(q), pad = sec.fh * 0.75, w = b.w + pad * 2, h = b.h + pad * 1.6;
    var k = Math.min(width / w, height / h), d = window.devicePixelRatio || 1, W = Math.round(width), H = Math.round(Math.min(height, h * k + (marks ? 26 : 0)));
    cv.width = W * d; cv.height = H * d; cv.style.width = W + "px"; cv.style.height = H + "px";
    var x = cv.getContext("2d"); x.scale(d, d); x.imageSmoothingQuality = "high"; x.fillStyle = "#fff"; x.fillRect(0, 0, W, H);
    var ox = W / 2 - (b.x + b.w / 2) * k, oy = H / 2 - (b.y + b.h / 2) * k;
    x.drawImage(pic, ox, oy, sec.w * k, sec.h * k);
    x.fillStyle = "rgba(255,255,255,.62)"; x.beginPath(); x.rect(0, 0, W, H); x.rect(ox + b.x * k, oy + b.y * k, b.w * k, b.h * k); x.fill("evenodd");
    x.strokeStyle = GOLD; x.lineWidth = 2; x.strokeRect(ox + b.x * k, oy + b.y * k, b.w * k, b.h * k);
    var sp = splitOf(q.c); if (sp) { x.strokeStyle = "#1d6fa5"; x.setLineDash([6, 5]); x.beginPath(); x.moveTo(ox + sp * k, oy + b.y * k); x.lineTo(ox + sp * k, oy + (b.y + b.h) * k); x.stroke(); x.setLineDash([]); }
    (marks || []).forEach(function (m) {
      if (!m.t) return;
      var X = ox + m.x0 * k, Y = oy + m.y0 * k, w2 = (m.x1 - m.x0 + 1) * k, h2 = (m.y1 - m.y0 + 1) * k, digit = /\d/.test(m.t), col = digit && m.p >= 0.7 ? GREEN : "#b4460f";
      x.strokeStyle = col; x.lineWidth = 1.5; x.strokeRect(X - 2, Y - 2, w2 + 4, h2 + 4);
      x.font = "600 17px " + getComputedStyle(document.body).getPropertyValue("--mono"); x.textAlign = "center";
      var t = m.t, ty = Math.min(H - 5, Y + h2 + 19); x.lineWidth = 5; x.strokeStyle = "#fff"; x.strokeText(t, X + w2 / 2, ty); x.fillStyle = col; x.fillText(t, X + w2 / 2, ty);
    });
  }
  function drawZoom(q, top) { closeUp($("cs-zoom"), q, $("cs-zoom").parentNode.clientWidth, 230, cell(q).state ? null : top.marks); }
  var mapK = 1;
  function drawMap(q) {
    var cv = $("cs-map"), W = cv.parentNode.clientWidth, maxH = Math.max(180, stageH() - 260), d = window.devicePixelRatio || 1;
    mapK = Math.min(W / sec.w, maxH / sec.h); var w = Math.round(sec.w * mapK), h = Math.round(sec.h * mapK), x;
    cv.style.width = w + "px"; cv.style.height = h + "px"; cv.width = w * d; cv.height = h * d; x = cv.getContext("2d"); x.scale(d, d); x.imageSmoothingQuality = "high";
    x.drawImage(pic, 0, 0, w, h);
    queue.forEach(function (k) { if (cell(k).state) { var b = cellBox(k); x.fillStyle = "rgba(47,138,76,.13)"; x.fillRect(b.x * mapK, b.y * mapK, b.w * mapK, b.h * mapK); } });
    var b = cellBox(q); x.fillStyle = "rgba(201,164,92,.25)"; x.fillRect(b.x * mapK, b.y * mapK, b.w * mapK, b.h * mapK);
    x.strokeStyle = "#b4460f"; x.lineWidth = 2.5; x.strokeRect(b.x * mapK, b.y * mapK, b.w * mapK, b.h * mapK);
  }
  $("cs-map").addEventListener("click", function (e) {
    var p = where(this, e), X = p.x * sec.w, Y = p.y * sec.h;
    queue.some(function (k, i) { var b = cellBox(k); if (X >= b.x && X < b.x + b.w && Y >= b.y && Y < b.y + b.h) { at = i; showCell(true); return true; } return false; });
  });

  function valid(v, role) { return role === "num" ? true : S.toPence(v) !== null; }
  // Stores what a cell says and learns the figures in it
  function settle(q, v, r) {
    var c = cell(q), role = roles[q.c], guess = r.list[0].v, first = !c.state;
    v = v.trim(); var same = role === "num" ? v === guess : v === guess || (v !== "" && guess !== "" && S.toPence(v) === S.toPence(guess));
    if (c.state && c.v === v) return;
    if (c.taught) c.taught.forEach(function (s) { var i = learn.items.indexOf(s); if (i > -1) learn.items.splice(i, 1); }); // corrected: unlearn the first answer
    if (first) c.first = { v: guess, others: r.list.slice(1, 4).map(function (x) { return x.v; }), blank: !!r.blank, crossed: !!r.crossed, dash: !!r.dash };
    c.taught = []; c.v = v; c.state = same ? "ok" : "typed";
    if (/\d/.test(v) && !r.blank && !r.crossed && !r.dash) {
      S.alignTo(r, v, learn.head).forEach(function (g) { learn.add(g.img, g.y); c.taught.push(learn.items[learn.items.length - 1]); });
      var a = v.replace(/\D/g, ""), b = guess.replace(/\D/g, "");
      if (first && a.length === b.length) for (var i = 0; i < a.length; i++) { learn.seen++; if (a[i] === b[i]) learn.right++; else learn.mix[b[i] + ">" + a[i]] = (learn.mix[b[i] + ">" + a[i]] || 0) + 1; }
    }
    learn.fit(); drawLearning();
  }
  $("cs-ask").addEventListener("submit", function (e) {
    e.preventDefault(); var q = queue[at], v = amount(); if (!q) return;
    if ($("cs-pair").classList.contains("is-two") && /^\d$/.test($("cs-in-p").value.trim())) { $("cs-in-p").classList.add("is-bad"); $("cs-how").textContent = "The pence need two figures, such as 05 or 50."; $("cs-in-p").focus({ preventScroll: true }); return; }
    if (!valid(v, roles[q.c])) { bad(true); $("cs-how").textContent = "Type an amount such as 1,250.00, or leave it empty for nil."; return; }
    settle(q, v, res); drawTable();
    var n = nextOpen(at + 1);
    if (n < 0) { msg(verdict() + " The table is below."); showCell(true); return; }
    at = n; showCell(true);
    if (queue[n].r !== q.r) { rowSum(q.r); } // say how the row just finished came out
  });
  ["cs-in", "cs-in-p"].forEach(function (id) { $(id).addEventListener("input", function () { bad(false); }); });
  $("cs-back").addEventListener("click", function () { if (at > 0) { at--; showCell(true); } });

  /* ---------- the sums ---------- */
  function by(r) { var o = {}; roles.forEach(function (k, c) { if (/^[ABCD]$/.test(k)) o[k] = { c: c, cell: data[r][c] }; }); return o; }
  function pence(c) { return S.toPence(c.v) || 0; }
  function checkRow(r) {
    var o = by(r), left = roles.filter(function (k, c) { return k !== "skip" && !(k === "num" && kinds[r] === "total") && !data[r][c].state; }).length;
    if (!o.D || !(o.A || o.B || o.C)) return { left: left, none: true };
    var val = function (k) { return o[k] ? pence(o[k].cell) : 0; }, wait = ["A", "B", "C", "D"].some(function (k) { return o[k] && !o[k].cell.state; });
    var due = val("C") + val("A") - val("B");
    return { left: left, wait: wait, C: val("C"), A: val("A"), B: val("B"), D: val("D"), due: due, out: val("D") - due, o: o };
  }
  // Another reading of one cell's writing that would make the row add up. Offered, never applied.
  function another(k, r) {
    var found = [];
    ["C", "A", "B", "D"].forEach(function (n) {
      if (!k.o[n]) return;
      var need = pence(k.o[n].cell) + (n === "B" ? k.out * -1 : n === "D" ? -k.out : k.out), rd = readAt({ r: r, c: k.o[n].c });
      if (need > 0 && rd.list.some(function (x) { return x.v && S.toPence(x.v) === need; })) found.push({ n: n, c: k.o[n].c, v: need });
    });
    return found;
  }
  function rowSum(r) {
    var el = $("cs-rowsum"), k = checkRow(r); el.textContent = ""; el.className = "cs-rowsum";
    if (k.none || k.wait) return;
    var b = document.createElement("b"), t = document.createElement("span");
    b.textContent = S.money(k.C) + " + " + S.money(k.A) + " − " + S.money(k.B) + " = " + S.money(k.due);
    el.appendChild(document.createTextNode(rowName(r) + ": ")); el.appendChild(b); el.appendChild(document.createElement("br")); el.appendChild(t);
    if (!k.out) { t.className = "is-ok"; t.textContent = "✓ The sheet says the same."; return; }
    t.className = "is-out"; t.textContent = "The sheet says " + S.money(k.D) + ", which is " + S.money(Math.abs(k.out)) + (k.out > 0 ? " too much. " : " too little. ");
    another(k, r).forEach(function (f) {
      var a = document.createElement("button"); a.type = "button"; a.className = "cs-link"; a.textContent = "It would add up if " + f.n + " says " + S.money(f.v) + ". Look again";
      a.addEventListener("click", function () { queue.forEach(function (q, i) { if (q.r === r && q.c === f.c) at = i; }); showCell(true); });
      el.appendChild(a); el.appendChild(document.createElement("br"));
    });
  }
  function verdict() {
    var good = 0, bad = [], left = 0;
    kinds.forEach(function (k, r) { if (k !== "entry") return; var c = checkRow(r); if (c.none) return; if (c.wait) left++; else if (c.out) bad.push(rowName(r).replace("Row ", "")); else good++; });
    var all = good + bad.length + left; if (!all) return "";
    var s = good + " of " + all + " row" + (all === 1 ? "" : "s") + " add" + (good === 1 ? "s" : "") + " up";
    if (bad.length) s += "; row" + (bad.length === 1 ? " " : "s ") + bad.join(", ") + (bad.length === 1 ? " does" : " do") + " not";
    return s + (left ? "; " + left + " still to read." : ".");
  }

  /* ---------- the table ---------- */
  function shown() { return roles.map(function (o, c) { return { o: o, c: c }; }).filter(function (x) { return x.o !== "skip"; }); }
  function columnTotal(c, kind) { var s = 0; kinds.forEach(function (k, r) { if (k === kind) s += pence(data[r][c]); }); return s; }
  function el(tag, text, cls) { var e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; }
  function drawTable() {
    showTrace();
    var on = data.length && sec; $("cs-out").hidden = !on; if (!on) return;
    var cols = shown(), tr = el("tr"), head = $("cs-thead"), body = $("cs-rows");
    head.textContent = ""; tr.appendChild(el("th", "", "cs-l"));
    cols.forEach(function (x) { var h = el("th", colName(x.c)); h.scope = "col"; tr.appendChild(h); });
    var ck = el("th", "C + A − B = D", "cs-chk"); ck.scope = "col"; tr.appendChild(ck); head.appendChild(tr);
    body.textContent = "";
    kinds.forEach(function (k, r) {
      if (k !== "entry") return;
      var t = el("tr"); t.dataset.r = r; var h = el("th", rowName(r), "cs-l"); h.scope = "row"; t.appendChild(h);
      cols.forEach(function (x) {
        var td = el("td"), i = el("input", null, "cs-cell"), c = data[r][x.c], q = { r: r, c: x.c };
        i.type = "text"; i.value = c.v; i.spellcheck = false; i.autocomplete = "off"; i.placeholder = c.state ? "–" : "·"; i.setAttribute("aria-label", rowName(r) + ", " + colName(x.c));
        i.addEventListener("focus", function () { showPop(q, i); });
        i.addEventListener("blur", hidePop);
        i.addEventListener("input", function () { i.classList.toggle("is-bad", !valid(i.value, x.o)); });
        i.addEventListener("change", function () {
          if (!valid(i.value, x.o)) return;
          settle(q, i.value, readAt(q)); sums(); if (panel === "read") showCell(false);
        });
        i.addEventListener("keydown", function (e) {
          var d = { Enter: 1, ArrowDown: 1, ArrowUp: -1 }[e.key]; if (!d) return; e.preventDefault();
          var rows = [].slice.call(body.rows), to = rows[rows.indexOf(t) + d]; if (to) to.querySelectorAll("input")[cols.indexOf(x)].focus({ preventScroll: true }); else i.blur();
        });
        td.appendChild(i); t.appendChild(td);
      });
      t.appendChild(el("td", "", "cs-chk")); body.appendChild(t);
    });
    sums(); markRow();
  }
  function sums() {
    [].forEach.call($("cs-rows").rows, function (t) {
      var k = checkRow(+t.dataset.r), c = t.lastChild; c.className = "cs-chk"; t.classList.remove("is-bad");
      if (k.none) c.textContent = k.left ? k.left + " to read" : "";
      else if (k.wait) c.textContent = "still to read";
      else if (!k.out) { c.textContent = "✓ adds up"; c.classList.add("is-ok"); }
      else { c.textContent = "should be " + S.money(k.due) + ", out by " + S.money(Math.abs(k.out)); c.classList.add("is-out"); t.classList.add("is-bad"); }
    });
    var foot = $("cs-tfoot"), cols = shown(), total = kinds.indexOf("total") > -1; foot.textContent = "";
    var tr = el("tr"), T = {}; tr.appendChild(el("th", "Total", "cs-l"));
    cols.forEach(function (x) { var s = columnTotal(x.c, "entry"); T[x.o] = s; tr.appendChild(el("td", x.o === "num" ? "" : S.money(s))); });
    var c = el("td", "", "cs-chk");
    if ("D" in T && ("A" in T || "B" in T || "C" in T)) {
      var due = (T.C || 0) + (T.A || 0) - (T.B || 0), out = T.D - due, wait = kinds.some(function (k, r) { return k === "entry" && checkRow(r).wait; });
      c.textContent = wait ? "of the figures read so far" : out ? "should be " + S.money(due) + ", out by " + S.money(Math.abs(out)) : "✓ adds up"; if (!wait) c.classList.add(out ? "is-out" : "is-ok");
    }
    tr.appendChild(c); foot.appendChild(tr);
    if (total) {
      var w = el("tr"), bad = [], open = false; w.appendChild(el("th", "Written on the sheet", "cs-l"));
      cols.forEach(function (x) {
        if (x.o === "num") { w.appendChild(el("td", "")); return; }
        var read = kinds.every(function (k, r) { return k !== "total" || data[r][x.c].state; }), done = kinds.every(function (k, r) { return k === "skip" || data[r][x.c].state; });
        var s = columnTotal(x.c, "total"), td = el("td", read ? S.money(s) : "·"); if (!done) open = true;
        else if (s !== T[x.o] && (x.o !== "add" || s !== columnTotal(x.c, "entry"))) { td.className = "is-out"; bad.push(colName(x.c) + " by " + S.money(Math.abs(s - columnTotal(x.c, "entry")))); }
        w.appendChild(td);
      });
      var n = el("td", bad.length ? "out: " + bad.join(", ") : open ? "" : "✓ all the same", "cs-chk " + (bad.length ? "is-out" : "is-ok")); w.appendChild(n); foot.appendChild(w);
    }
    $("cs-verdict").textContent = verdict();
  }
  function markRow() { var q = panel === "read" && queue[at]; [].forEach.call($("cs-rows").rows, function (t) { t.classList.toggle("is-now", !!q && +t.dataset.r === q.r); }); }

  /* the part of the scan a table cell came from, shown beside it */
  var popFor = null;
  function showPop(q, i) { popFor = i; $("cs-pop").hidden = false; closeUp($("cs-pop-c"), q, Math.min(420, window.innerWidth - 40), 130, null); placePop(); }
  function hidePop() { $("cs-pop").hidden = true; popFor = null; }
  function placePop() {
    if (!popFor) return; var p = $("cs-pop"), r = popFor.getBoundingClientRect(), top = r.top - p.offsetHeight - 8; if (top < 8) top = r.bottom + 8;
    p.style.top = top + "px"; p.style.left = Math.max(8, Math.min(window.innerWidth - p.offsetWidth - 8, r.left)) + "px";
  }
  window.addEventListener("scroll", placePop, { passive: true });

  $("cs-copy").addEventListener("click", function () {
    var b = this, cols = shown(), num = function (p) { return (p / 100).toFixed(2); }, rows = [[""].concat(cols.map(function (x) { return colName(x.c); }), "Check")];
    kinds.forEach(function (k, r) {
      if (k !== "entry") return; var c = checkRow(r);
      rows.push([rowName(r)].concat(cols.map(function (x) { var d = data[r][x.c]; return x.o === "num" ? d.v : d.state ? num(pence(d)) : ""; }), c.none ? "" : c.wait ? "to read" : c.out ? "out by " + num(c.out) : "adds up"));
    });
    rows.push(["Total"].concat(cols.map(function (x) { return x.o === "num" ? "" : num(columnTotal(x.c, "entry")); }), ""));
    if (kinds.indexOf("total") > -1) rows.push(["Written on the sheet"].concat(cols.map(function (x) { return x.o === "num" ? "" : num(columnTotal(x.c, "total")); }), ""));
    var text = rows.map(function (r) { return r.map(function (v) { return String(v).replace(/[\t\r\n]+/g, " ").replace(/^(?=[=+@]|-\D)/, "'"); }).join("\t"); }).join("\n");
    var done = function () { b.textContent = "Copied"; setTimeout(function () { b.textContent = "Copy table for Excel"; }, 1800); };
    var old = function () { var t = document.createElement("textarea"); t.value = text; t.style.cssText = "position:fixed;opacity:0"; document.body.appendChild(t); t.select(); var ok = false; try { ok = document.execCommand("copy"); } catch (e) { /* blocked */ } t.remove(); if (ok) done(); else b.textContent = "Could not copy"; };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, old); else old();
  });
  function clearSheet() { sec = cells = pic = res = null; data = []; queue = []; at = 0; roles = []; kinds = []; lineSel = null; $("cs-roles").textContent = ""; allow("grid", false); allow("read", false); $("cs-out").hidden = true; showTrace(); hidePop(); }
  $("cs-clear").addEventListener("click", function () {
    var b = this; if (!b.dataset.sure) { b.dataset.sure = "1"; b.textContent = "Press again to clear"; setTimeout(function () { delete b.dataset.sure; b.textContent = "Clear the sheet"; }, 3500); return; }
    clearSheet(); if (doc && doc.pdf) doc.pdf.destroy(); doc = page = null; allow("section", false); go("scan"); msg("The scan and the table have been cleared. What was learned of the handwriting is kept until you forget it or close the tab.");
  });

  /* ---------- the handwriting file ---------- */
  function drawLearning() {
    var n = learn ? learn.items.length : 0; $("cs-learn").hidden = !n; if (!n) return;
    var mix = Object.keys(learn.mix).sort(function (a, b) { return learn.mix[b] - learn.mix[a]; }).slice(0, 4).map(function (k) { return "a " + k[2] + " taken for a " + k[0] + " (" + learn.mix[k] + ")"; });
    $("cs-learn-sum").textContent = n + " figure" + (n === 1 ? "" : "s") + " learned." + (learn.seen ? " It has guessed " + learn.right + " of " + learn.seen + " figures correctly (" + Math.round(100 * learn.right / learn.seen) + "%)." : "") + (mix.length ? " Most often misread: " + mix.join(", ") + "." : "");
    var box = $("cs-figs"); box.textContent = "";
    for (var d = 0; d < 10; d++) {
      var all = learn.items.filter(function (s) { return s.y === d; }), f = el("div", null, "cs-fig"), cv = canvasOf(28 * 6, 28), x = cv.getContext("2d"), im = x.createImageData(cv.width, 28);
      for (var i = 0; i < im.data.length; i++) im.data[i] = 255;
      all.slice(-6).forEach(function (s, k) { for (var y = 0; y < 28; y++) for (var u = 0; u < 28; u++) { var o = (y * cv.width + k * 28 + u) * 4; im.data[o] = im.data[o + 1] = im.data[o + 2] = 255 - s.img[y * 28 + u] * 0.9; } });
      x.putImageData(im, 0, 0); f.appendChild(el("strong", d)); f.appendChild(document.createTextNode(all.length ? all.length + " learned" : "none yet")); f.appendChild(cv); box.appendChild(f);
    }
  }
  $("cs-learn-save").addEventListener("click", function () {
    saveJson("handwriting", S.saveLearning(learn));
  });
  function saveJson(name, o) {
    var a = document.createElement("a"), d = new Date(), two = function (n) { return ("0" + n).slice(-2); };
    var url = URL.createObjectURL(new Blob([JSON.stringify(o)], { type: "application/json" }));
    a.href = url; a.download = name + "-" + d.getFullYear() + "-" + two(d.getMonth() + 1) + "-" + two(d.getDate()) + ".json"; a.click(); setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }
  // The section as the reader sees it, what it found there and what the user made of it. Only the marked section goes in:
  // not the rest of the page, nor the name of the scan.
  // A browser can hold on to an older copy of the page for a few minutes after an update, so this part may not be there
  function showTrace() { if ($("cs-trace")) $("cs-trace").hidden = !sec; }
  if ($("cs-trace-save")) $("cs-trace-save").addEventListener("click", function () {
    if (!sec) return;
    saveJson("cost-sheet-section", {
      what: "Cost Sheet Checker section file", version: 1, note: "Holds a picture of the marked section and the whole amounts read from it.",
      picture: pic.toDataURL("image/png"), width: sec.w, height: sec.h,
      found: { figureHeight: sec.fh, lean: sec.lean, upright: Array.from(sec.vl), level: Array.from(sec.hl) },
      used: { columns: sec.xs, rows: sec.ys, penceLines: sec.split, pence: $("cs-pence").value, columnKinds: roles, rowKinds: kinds },
      figuresLearned: learn ? learn.items.length : 0,
      cells: data.map(function (row) { return row.map(function (c) { return c.state ? { entered: c.v, guess: c.first } : null; }); })
    });
  });
  $("cs-learn-forget").addEventListener("click", function () {
    var b = this; if (!b.dataset.sure) { b.dataset.sure = "1"; b.textContent = "Press again to forget"; setTimeout(function () { delete b.dataset.sure; b.textContent = "Forget it all"; }, 3500); return; }
    learn = S.learner(); drawLearning(); $("cs-know-state").textContent = "";
  });
  $("cs-learn-file").addEventListener("change", function () {
    var f = this.files[0]; this.value = ""; if (!f) return;
    // a scan chosen with this button is opened as the scan
    if (/\.(pdf|jpe?g|png)$/i.test(f.name)) openFile(f); else openLearning(f);
  });
  function openLearning(f) {
    var st = $("cs-know-state");
    if (f.size > 3e6) { st.textContent = "That is not a handwriting file from this page."; return; }
    Promise.all([f.text(), reader()]).then(function (r) {
      var fresh = S.learner(), n = S.loadLearning(fresh, JSON.parse(r[0])); // loaded whole or not at all
      learn = fresh; st.textContent = n + " figures loaded from " + f.name + "."; drawLearning();
    }).catch(function (e) { st.textContent = e && e.message === "assets" ? "Part of the page could not be loaded. Please refresh and try again." : "That is not a handwriting file from this page."; });
  }

  var rt; window.addEventListener("resize", function () { clearTimeout(rt); rt = setTimeout(function () { if (panel === "section") drawPage(); if (panel === "grid") drawGrid(); if (panel === "read" && queue[at]) { drawZoom(queue[at], res.list[0]); drawMap(queue[at]); } }, 120); });
})();
