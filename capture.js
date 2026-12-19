/* =========================================================
   Camera Text Capture: a photo is read in the browser by the
   self-hosted Tesseract worker, the user taps lines of text into
   their own columns, and the rows can be copied for Excel or
   handed to the Standard Letter Writer. Nothing leaves the tab.
   ========================================================= */
(function () {
  "use strict";
  var T = window.SBL_TYPES, A = window.SBL_ADDR;
  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  var COLS_KEY = "sbl-capture-cols", ROWS_KEY = "sbl-capture-rows", HANDOFF_KEY = "sbl-letter-handoff";
  var PRESETS = {
    client: [["Name", "name"], ["Address", "address"], ["Date of birth", "date"], ["Telephone", "phone"], ["Email", "email"]],
    letter: [["Name", "name"], ["Address", "address"], ["Property", "address"], ["Your ref", "reference"], ["Date", "date"]],
    firm: [["Firm", "text"], ["Address", "address"], ["Their ref", "reference"], ["Our client", "name"], ["Property", "address"]],
    blank: [["Name", "name"]]
  };
  var MAX_SIDE = 2400;

  /* ---------- storage: columns in the browser, rows in this tab only ---------- */
  function load(store, key, fallback) {
    try { var v = JSON.parse(store.getItem(key)); return v == null ? fallback : v; } catch (e) { return fallback; }
  }
  function save(store, key, v) { try { store.setItem(key, JSON.stringify(v)); } catch (e) { /* private mode */ } }

  var cols = load(localStorage, COLS_KEY, null);
  if (!Array.isArray(cols) || !cols.length) cols = PRESETS.letter.map(function (c) { return { name: c[0], kind: c[1] }; });
  cols = cols.filter(function (c) { return c && T.KINDS[c.kind]; }).map(function (c) { return { name: String(c.name || "").slice(0, 40), kind: c.kind }; });
  var rows = load(sessionStorage, ROWS_KEY, []);
  if (!Array.isArray(rows)) rows = [];

  function key(c) { return c.name.trim().toLowerCase() || "column"; }
  function saveCols() { save(localStorage, COLS_KEY, cols); }
  function saveRows() { save(sessionStorage, ROWS_KEY, rows); }

  /* ---------- 1. columns ---------- */
  function renderColSummary() {
    var ol = $("cc-colsum"); ol.textContent = "";
    cols.forEach(function (c) {
      var li = el("li", "cc-colchip");
      li.appendChild(el("span", "cc-colchip__name", c.name || "Untitled"));
      li.appendChild(el("span", "cc-colchip__kind", T.KINDS[c.kind].label));
      ol.appendChild(li);
    });
  }
  function renderColEditor() {
    var ol = $("cc-cols"); ol.textContent = "";
    cols.forEach(function (c, i) {
      var li = el("li", "cc-col");
      var n = el("span", "cc-col__n", String(i + 1));
      var name = el("input", "cc-in cc-col__name"); name.type = "text"; name.value = c.name; name.maxLength = 40;
      name.setAttribute("aria-label", "Heading of column " + (i + 1));
      name.addEventListener("input", function () { c.name = name.value; saveCols(); renderColSummary(); renderFields(); renderTable(); });
      var kind = el("select", "cc-in cc-col__kind"); kind.setAttribute("aria-label", "What column " + (i + 1) + " holds");
      T.ORDER.forEach(function (k) { var o = el("option", null, T.KINDS[k].label); o.value = k; kind.appendChild(o); });
      kind.value = c.kind;
      kind.addEventListener("change", function () { c.kind = kind.value; saveCols(); renderColSummary(); renderFields(); });
      var up = el("button", "cc-icon", "\u2191"); up.type = "button"; up.disabled = i === 0; up.setAttribute("aria-label", "Move " + (c.name || "column") + " up");
      var down = el("button", "cc-icon", "\u2193"); down.type = "button"; down.disabled = i === cols.length - 1; down.setAttribute("aria-label", "Move " + (c.name || "column") + " down");
      var del = el("button", "cc-icon cc-icon--del", "\u00d7"); del.type = "button"; del.disabled = cols.length === 1; del.setAttribute("aria-label", "Remove " + (c.name || "column"));
      up.addEventListener("click", function () { move(i, -1, up); });
      down.addEventListener("click", function () { move(i, 1, down); });
      del.addEventListener("click", function () { cols.splice(i, 1); changed(); var b = ol.querySelectorAll(".cc-col__name")[Math.max(0, i - 1)]; if (b) b.focus(); });
      [n, name, kind, up, down, del].forEach(function (x) { li.appendChild(x); });
      ol.appendChild(li);
    });
  }
  function move(i, d, btn) {
    var j = i + d; if (j < 0 || j >= cols.length) return;
    var t = cols[i]; cols[i] = cols[j]; cols[j] = t;
    changed();
    var items = $("cc-cols").children[j];
    if (items) { var b = items.querySelectorAll(".cc-icon")[d < 0 ? 0 : 1]; (b && !b.disabled ? b : items.querySelector(".cc-col__name")).focus(); }
  }
  function changed() { saveCols(); renderColSummary(); renderColEditor(); renderFields(); renderTable(); }
  $("cc-col-add").addEventListener("click", function () {
    cols.push({ name: "Column " + (cols.length + 1), kind: "text" }); changed();
    var names = $("cc-cols").querySelectorAll(".cc-col__name"); var last = names[names.length - 1]; last.focus(); last.select();
  });
  $("cc-cols-btn").addEventListener("click", function () {
    var open = $("cc-cols-edit").hidden;
    $("cc-cols-edit").hidden = !open;
    this.setAttribute("aria-expanded", String(open));
    this.textContent = open ? "Done" : "Change the columns";
  });
  $("cc-preset").addEventListener("change", function () {
    var p = PRESETS[this.value];
    if (!p) return;
    cols = p.map(function (c) { return { name: c[0], kind: c[1] }; });
    this.value = "";
    changed();
    msg("Columns set. Rows already in the table keep any values whose column heading is the same.");
  });

  /* ---------- 2. the photo ---------- */
  function msg(t) { $("cc-msg").textContent = t || ""; }
  function progress(on, frac, text) {
    $("cc-progress").hidden = !on;
    $("cc-shoot").classList.toggle("is-busy", on);
    if (!on) return;
    $("cc-bar").style.width = Math.round((frac || 0) * 100) + "%";
    $("cc-progress-text").textContent = text;
  }

  function script(src, test) {
    if (test()) return Promise.resolve();
    return new Promise(function (res, rej) {
      var s = document.createElement("script"); s.src = src;
      s.onload = function () { test() ? res() : rej(new Error(src)); };
      s.onerror = function () { rej(new Error(src)); };
      document.head.appendChild(s);
    });
  }
  var ocrWorker = null, onOcr = null;
  function ocr() {
    if (ocrWorker) return ocrWorker;
    var abs = function (p) { return new URL(p, location.href).href; };
    ocrWorker = script("assets/js/ocr/tesseract.min.js", function () { return !!window.Tesseract; }).then(function () {
      return window.Tesseract.createWorker("eng", 1, {
        workerPath: abs("assets/js/ocr/worker.min.js"),
        corePath: abs("assets/js/ocr/core/"),
        langPath: abs("assets/js/ocr/lang"),
        workerBlobURL: false,
        cacheMethod: "none",
        logger: function (m) { if (onOcr) onOcr(m); }
      });
    }).then(function (w) {
      return w.setParameters({ tessedit_pageseg_mode: "3", preserve_interword_spaces: "1" }).then(function () { return w; });
    });
    ocrWorker.catch(function () { ocrWorker = null; });
    return ocrWorker;
  }

  var photo = null;   // canvas holding the photo, upright
  var lines = [];     // { text, x0, y0, x1, y1 (fractions), conf, used: column key }

  function fileChosen(input) {
    var f = input.files && input.files[0];
    input.value = "";
    if (!f) return;
    if (!/^image\//.test(f.type) && !/\.(jpe?g|png|webp|heic|heif)$/i.test(f.name)) { msg("That file is not a photo. Choose a JPEG or PNG image."); return; }
    var p = window.createImageBitmap ? createImageBitmap(f, { imageOrientation: "from-image" }).catch(function () { return imgFallback(f); }) : imgFallback(f);
    p.then(function (bmp) { useImage(bmp, bmp.width, bmp.height); })
      .catch(function () { msg("This photo could not be opened. Photos from an iPhone may need to be saved as JPEG first (Settings, Camera, Formats, Most Compatible)."); });
  }
  function imgFallback(f) {
    return new Promise(function (res, rej) {
      var url = URL.createObjectURL(f), img = new Image();
      img.onload = function () { URL.revokeObjectURL(url); res(img); };
      img.onerror = function () { URL.revokeObjectURL(url); rej(new Error("img")); };
      img.src = url;
    });
  }
  $("cc-cam-file").addEventListener("change", function () { fileChosen(this); });
  $("cc-pick-file").addEventListener("change", function () { fileChosen(this); });

  function useImage(src, w, h) {
    var k = Math.min(1, MAX_SIDE / Math.max(w, h));
    var c = document.createElement("canvas");
    c.width = Math.round(w * k); c.height = Math.round(h * k);
    var g = c.getContext("2d");
    g.drawImage(src, 0, 0, c.width, c.height);
    if (src.close) src.close();
    photo = c;
    readPhoto();
  }

  // grey, with the contrast stretched, which helps with photos taken in poor light
  function forReading(c) {
    var out = document.createElement("canvas"); out.width = c.width; out.height = c.height;
    var g = out.getContext("2d"); g.drawImage(c, 0, 0);
    var img = g.getImageData(0, 0, out.width, out.height), d = img.data, hist = new Uint32Array(256), n = d.length / 4, i;
    for (i = 0; i < d.length; i += 4) { var y = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000 | 0; d[i] = y; hist[y]++; }
    var lo = 0, hi = 255, acc = 0;
    for (i = 0; i < 256; i++) { acc += hist[i]; if (acc > n * 0.01) { lo = i; break; } }
    acc = 0;
    for (i = 255; i >= 0; i--) { acc += hist[i]; if (acc > n * 0.01) { hi = i; break; } }
    var span = Math.max(1, hi - lo);
    for (i = 0; i < d.length; i += 4) { var v = Math.max(0, Math.min(255, (d[i] - lo) * 255 / span)); d[i] = d[i + 1] = d[i + 2] = v; }
    g.putImageData(img, 0, 0);
    return out;
  }

  var reading = false;
  function readPhoto() {
    if (reading) return;
    reading = true;
    msg("");
    progress(true, 0, "Getting the text reader ready…");
    ocr().then(function (w) {
      onOcr = function (m) {
        if (m.status === "recognizing text") progress(true, m.progress, "Reading the photo…");
        else if (/loading|initializ/.test(m.status)) progress(true, 0, "Getting the text reader ready (first time only on this visit)…");
      };
      return w.recognize(forReading(photo), {}, { text: true, blocks: true });
    }).then(function (r) {
      onOcr = null;
      var W = photo.width, H = photo.height;
      lines = [];
      (r.data.blocks || []).forEach(function (b) { (b.paragraphs || []).forEach(function (p) { (p.lines || []).forEach(function (l) {
        var words = (l.words || []).filter(function (w) { return w.confidence >= 30 && /[A-Za-z0-9@£&+]/.test(w.text); });
        var t = T.clean(words.map(function (w) { return w.text; }).join(" "));
        if (!t || t.length < 2 && !/\d/.test(t)) return;
        lines.push({ text: t, x0: l.bbox.x0 / W, y0: l.bbox.y0 / H, x1: l.bbox.x1 / W, y1: l.bbox.y1 / H, conf: Math.round(l.confidence), used: "" });
      }); }); });
      progress(false);
      reading = false;
      showPhoto();
      record = blankRecord();
      editing = -1;
      if (!lines.length) {
        msg("No text was found. Try again closer to the page, in better light, and square on.");
      } else {
        msg(lines.length + " line" + (lines.length === 1 ? "" : "s") + " of text found.");
        autoFill();
      }
      renderFields();
      $("cc-fill-sec").hidden = false;
      $("cc-fill-sec").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    }).catch(function () {
      onOcr = null; reading = false; progress(false);
      msg("The text reader could not be started. Check your connection to this site and try again.");
    });
  }

  $("cc-rotate").addEventListener("click", function () {
    if (!photo || reading) return;
    var c = document.createElement("canvas"); c.width = photo.height; c.height = photo.width;
    var g = c.getContext("2d"); g.translate(c.width, 0); g.rotate(Math.PI / 2); g.drawImage(photo, 0, 0);
    photo = c;
    readPhoto();
  });

  /* live camera, for laptops and for phones that prefer it */
  var stream = null;
  $("cc-live-btn").addEventListener("click", function () {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { msg("This browser cannot use the camera from a web page. Use Take a photo instead."); return; }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false })
      .then(function (s) {
        stream = s;
        var v = $("cc-video"); v.srcObject = s; v.play();
        $("cc-live").hidden = false;
        $("cc-snap").focus();
      }).catch(function (e) {
        msg(e && e.name === "NotAllowedError" ? "Camera access was not allowed. You can allow it in the browser's site settings, or use Take a photo." : "No camera could be opened. Use Take a photo or Choose a photo instead.");
      });
  });
  function stopCamera() {
    if (stream) stream.getTracks().forEach(function (t) { t.stop(); });
    stream = null;
    $("cc-video").srcObject = null;
    $("cc-live").hidden = true;
  }
  $("cc-live-close").addEventListener("click", stopCamera);
  $("cc-snap").addEventListener("click", function () {
    var v = $("cc-video");
    if (!v.videoWidth) return;
    var c = document.createElement("canvas"); c.width = v.videoWidth; c.height = v.videoHeight;
    c.getContext("2d").drawImage(v, 0, 0);
    stopCamera();
    useImage(c, c.width, c.height);
  });
  window.addEventListener("pagehide", stopCamera);

  /* ---------- 3. the photo and its lines ---------- */
  function showPhoto() {
    var cv = $("cc-canvas");
    cv.width = photo.width; cv.height = photo.height;
    cv.getContext("2d").drawImage(photo, 0, 0);
    $("cc-photo-note").textContent = "Sideways? Turn it and it is read again.";
    renderLines();
  }
  function renderLines() {
    var boxes = $("cc-boxes"), list = $("cc-lines");
    boxes.textContent = ""; list.textContent = "";
    lines.forEach(function (l, i) {
      var b = el("button", "cc-box" + (l.used ? " is-used" : ""));
      b.type = "button"; b.tabIndex = -1; b.setAttribute("aria-hidden", "true");
      b.style.left = (l.x0 * 100) + "%"; b.style.top = (l.y0 * 100) + "%";
      b.style.width = ((l.x1 - l.x0) * 100) + "%"; b.style.height = ((l.y1 - l.y0) * 100) + "%";
      b.title = l.text;
      b.addEventListener("click", function () { useLine(i); });
      boxes.appendChild(b);

      var li = el("li"), lb = el("button", "cc-line" + (l.used ? " is-used" : "") + (l.conf < 60 ? " is-unsure" : ""));
      lb.type = "button";
      lb.appendChild(el("span", "cc-line__t", l.text));
      if (l.used) lb.appendChild(el("span", "cc-line__col", l.used));
      lb.addEventListener("click", function () { useLine(i); });
      li.appendChild(lb); list.appendChild(li);
    });
  }

  /* ---------- the row being filled ---------- */
  var record = blankRecord(), active = 0, editing = -1;
  function blankRecord() { return { values: {}, auto: {}, notes: {} }; }

  // "Name: John Smith" -> "John Smith"
  function dropLabel(text, c) {
    var m = /^([A-Za-z][A-Za-z .()\/'-]{0,28}?)\s*[:\-\u2013]\s+(.+)$/.exec(text);
    if (m && !/\d/.test(m[1])) return m[2];
    var h = c.name.trim();
    if (h && text.toLowerCase().indexOf(h.toLowerCase() + " ") === 0) return text.slice(h.length + 1);
    return text;
  }

  function useLine(i) {
    var l = lines[i], c = cols[active];
    if (!c) return;
    var k = key(c), text = dropLabel(l.text, c), cur = record.values[k] || "";
    if (T.KINDS[c.kind].multi) record.values[k] = cur ? cur + "\n" + text : text;
    else if (!cur || record.auto[k]) record.values[k] = text;
    else record.values[k] = cur + " " + text;
    if (!T.KINDS[c.kind].multi) record.values[k] = T.KINDS[c.kind].tidy(record.values[k]);
    delete record.auto[k];
    l.used = c.name;
    renderLines();
    if (c.kind === "address") {
      if (T.findPostcode(text)) { tidyAddressField(active).then(function () { nextEmpty(); }); return; }
      renderFields();
      return;
    }
    nextEmpty();
  }
  function nextEmpty() {
    for (var j = 1; j <= cols.length; j++) {
      var n = (active + j) % cols.length;
      if (!record.values[key(cols[n])]) { active = n; break; }
    }
    renderFields();
  }

  function renderFields() {
    var box = $("cc-fields"); box.textContent = "";
    if (active >= cols.length) active = 0;
    $("cc-rec-title").textContent = editing >= 0 ? "Row " + (editing + 1) : "New row";
    $("cc-save").textContent = editing >= 0 ? "Save the row" : "Add to the table";
    $("cc-save-next").hidden = editing >= 0;
    cols.forEach(function (c, i) {
      var k = key(c), kind = T.KINDS[c.kind];
      var wrap = el("div", "cc-fieldrow" + (i === active ? " is-active" : "") + (record.auto[k] ? " is-auto" : ""));
      var head = el("div", "cc-fieldrow__head");
      var lab = el("label", "cc-fieldrow__label", c.name || "Untitled");
      var id = "cc-f-" + i; lab.htmlFor = id;
      head.appendChild(lab);
      head.appendChild(el("span", "cc-fieldrow__kind", kind.label));
      if (i === active) head.appendChild(el("span", "cc-tag", "Filling"));
      else {
        var pick = el("button", "cc-link cc-fieldrow__pick", "Fill this next"); pick.type = "button";
        pick.addEventListener("click", function () { active = i; renderFields(); });
        head.appendChild(pick);
      }
      wrap.appendChild(head);
      var input = kind.multi ? el("textarea", "cc-in cc-value") : el("input", "cc-in cc-value");
      if (kind.multi) input.rows = 4; else input.type = c.kind === "email" ? "email" : c.kind === "phone" ? "tel" : "text";
      input.id = id; input.value = record.values[k] || ""; input.spellcheck = false;
      input.autocomplete = "off";
      input.addEventListener("focus", function () {
        if (active !== i) { active = i; markActive(); }
      });
      input.addEventListener("input", function () { record.values[k] = input.value; renderNow(); if (record.auto[k]) { delete record.auto[k]; wrap.classList.remove("is-auto"); } note.textContent = ""; });
      input.addEventListener("change", function () {
        if (kind.multi) { input.value = T.KINDS[c.kind].tidy(input.value); record.values[k] = input.value; }
        else { input.value = kind.tidy(input.value); record.values[k] = input.value; }
        explainInto(note, c, input.value, k);
      });
      wrap.appendChild(input);
      var note = el("p", "cc-fieldrow__note");
      explainInto(note, c, record.values[k], k);
      wrap.appendChild(note);
      if (c.kind === "address") wrap.appendChild(addressTools(i, input));
      box.appendChild(wrap);
    });
    renderNow();
  }
  // the bar along the bottom of a phone screen: which column the next tap fills
  function renderNow() {
    var c = cols[active];
    $("cc-now-col").textContent = c ? c.name : "";
    var v = c ? (record.values[key(c)] || "") : "";
    $("cc-now-val").textContent = v ? v.split("\n").join(", ") : "empty";
  }
  $("cc-now-prev").addEventListener("click", function () { active = (active - 1 + cols.length) % cols.length; renderFields(); });
  $("cc-now-next").addEventListener("click", function () { active = (active + 1) % cols.length; renderFields(); });

  function markActive() {
    var rowsEls = $("cc-fields").children;
    for (var j = 0; j < rowsEls.length; j++) rowsEls[j].classList.toggle("is-active", j === active);
    // the Filling tag moves with the focus without redrawing the inputs
    Array.prototype.forEach.call($("cc-fields").querySelectorAll(".cc-tag"), function (t) { t.remove(); });
    Array.prototype.forEach.call($("cc-fields").querySelectorAll(".cc-fieldrow__pick"), function (p) { p.hidden = false; });
    var cur = rowsEls[active];
    if (cur) {
      var pick = cur.querySelector(".cc-fieldrow__pick"); if (pick) pick.hidden = true;
      cur.querySelector(".cc-fieldrow__head").appendChild(el("span", "cc-tag", "Filling"));
    }
    renderNow();
  }
  function explainInto(note, c, v, k) {
    var notes = record.notes[k];
    note.textContent = notes && notes.length ? notes.join(" ") : T.explain(c.kind, v || "");
  }

  /* address: check against the postcode, or find by postcode */
  function addressTools(i, input) {
    var box = el("div", "cc-addr");
    var check = el("button", "cc-link", "Check the address"); check.type = "button";
    check.addEventListener("click", function () { tidyAddressField(i, true); });
    box.appendChild(check);
    var find = el("button", "cc-link", "Find streets by postcode"); find.type = "button";
    var panel = el("div", "cc-addr__find"); panel.hidden = true;
    var pc = el("input", "cc-in cc-addr__pc"); pc.type = "text"; pc.placeholder = "Postcode"; pc.setAttribute("aria-label", "Postcode to look up"); pc.autocapitalize = "characters"; pc.maxLength = 9;
    var go = el("button", "f-btn", "Look up"); go.type = "button";
    var out = el("div", "cc-addr__out"); out.setAttribute("aria-live", "polite");
    find.addEventListener("click", function () {
      panel.hidden = !panel.hidden;
      if (!panel.hidden) { pc.value = T.addressPostcode(input.value); pc.focus(); }
    });
    function lookUp() {
      out.textContent = "Looking up…";
      A.correct(pc.value).then(function (r) {
        out.textContent = "";
        if (!r) { out.appendChild(el("p", "cc-hint", T.formatPostcode(pc.value) ? "That postcode was not found. It may be newer than February 2026, or in Northern Ireland." : "Type a whole postcode, such as SW20 8BB.")); return; }
        if (r.postcode !== T.formatPostcode(pc.value)) out.appendChild(el("p", "cc-hint", "Showing " + r.postcode + ", the nearest real postcode to what was typed."));
        if (!r.streets.length) { out.appendChild(el("p", "cc-hint", r.postcode + " is a real postcode, but no street is recorded beside it.")); return; }
        out.appendChild(el("p", "cc-hint", "Streets beside " + r.postcode + ". Choose one, then type the house number or name in front of it."));
        r.streets.forEach(function (s) {
          var b = el("button", "cc-street"); b.type = "button";
          b.appendChild(el("span", null, s.name));
          b.appendChild(el("span", "cc-street__town", s.town));
          b.addEventListener("click", function () {
            var c = cols[i], k = key(c);
            record.values[k] = s.name + "\n" + (s.town ? s.town + "\n" : "") + r.postcode;
            delete record.auto[k]; record.notes[k] = [];
            active = i; renderFields();
            var f = $("cc-f-" + i); f.focus(); f.setSelectionRange(0, 0);
          });
          out.appendChild(b);
        });
      }).catch(function () { out.textContent = "The street list could not be loaded. Check your connection to this site."; });
    }
    go.addEventListener("click", lookUp);
    pc.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); lookUp(); } });
    panel.appendChild(pc); panel.appendChild(go); panel.appendChild(out);
    box.appendChild(find);
    box.appendChild(panel);
    return box;
  }
  function tidyAddressField(i, loud) {
    var c = cols[i], k = key(c);
    var v = T.tidyAddress(record.values[k] || "");
    record.values[k] = v;
    if (!v) { renderFields(); return Promise.resolve(); }
    return A.checkAddress(v).then(function (r) {
      if (!r) { record.notes[k] = loud ? ["No postcode found in the address, so it could not be checked."] : []; return; }
      record.values[k] = r.address;
      record.notes[k] = r.notes.length ? r.notes : ["Postcode and street checked."];
    }).catch(function () {
      record.notes[k] = ["The street list could not be loaded, so the address was not checked."];
    }).then(renderFields);
  }

  /* fill in what can be found */
  var LABELS = {
    name: ["name", "full name", "client", "client name", "clients", "addressee"],
    date: ["date"],
    address: ["address", "home address", "property", "re"],
    postcode: ["postcode", "post code"],
    phone: ["tel", "telephone", "phone", "mobile", "tel no", "telephone no", "home", "work"],
    email: ["email", "e-mail", "email address"],
    reference: ["ref", "reference", "our ref", "your ref", "my ref"],
    money: ["price", "amount", "sum", "fee"],
    text: []
  };
  function labelHit(text, labels) {
    var low = text.toLowerCase().replace(/\s+/g, " ");
    for (var j = 0; j < labels.length; j++) {
      var lb = labels[j].toLowerCase();
      if (low.indexOf(lb) === 0) {
        var rest = text.slice(lb.length);
        if (/^\s*[:\-\u2013.]/.test(rest) || /^\s+\S/.test(rest) || !rest.trim()) return T.clean(rest.replace(/^\s*[:\-\u2013.]?\s*/, ""));
      }
    }
    return null;
  }
  function autoFill() {
    var taken = {};
    function free(j) { return !taken[j] && !lines[j].used; }
    var ALL_LABELS = [].concat.apply([], Object.keys(LABELS).map(function (x) { return LABELS[x]; }))
      .concat(cols.map(function (c) { return c.name; }).filter(Boolean));
    var colNames = cols.map(function (c) { return c.name.trim().toLowerCase(); });
    function take(c, val, hits) {
      hits.forEach(function (h) { taken[h] = 1; lines[h].used = c.name; });
      record.values[key(c)] = T.KINDS[c.kind].tidy(val);
      record.auto[key(c)] = true;
    }
    // the value after a label: the rest of the line, or the next line(s)
    function byLabel(c, labels) {
      for (var j = 0; j < lines.length; j++) {
        if (!free(j)) continue;
        var after = labelHit(lines[j].text, labels);
        if (after == null) continue;
        if (c.kind === "date" && !T.findDate(after) && c.name.toLowerCase().indexOf("date") < 0) continue;
        var hits = [j], val = "";
        if (c.kind === "address") {
          var parts = after ? [after] : [];
          if (!T.findPostcode(after)) {
            for (var n = j + 1; n < lines.length && parts.length < 6; n++) {
              if (!free(n) || labelHit(lines[n].text, ALL_LABELS) != null) break;
              parts.push(lines[n].text); hits.push(n);
              if (T.findPostcode(lines[n].text)) break;
            }
          }
          val = parts.join("\n");
        } else if (after) val = after;
        else if (lines[j + 1] && free(j + 1)) { val = lines[j + 1].text; hits.push(j + 1); }
        if (val) { take(c, val, hits); return true; }
      }
      return false;
    }
    function byShape(c) {
      for (var q = 0; q < lines.length; q++) {
        if (!free(q)) continue;
        var t = lines[q].text, m, val = "", hits = [q];
        if (c.kind === "date" && (m = T.findDate(t))) val = m.match;
        else if (c.kind === "email" && (m = t.match(T.EMAIL_RE))) val = m[0];
        else if (c.kind === "phone" && (m = t.match(T.PHONE_RE))) val = m[0];
        else if (c.kind === "postcode" && (m = T.findPostcode(t))) val = m.value;
        else if (c.kind === "money" && (m = t.match(T.MONEY_RE))) val = m[0];
        else if (c.kind === "name" && /^(mr|mrs|ms|miss|mx|dr)\.?\s+[a-z]/i.test(t) && !/\d/.test(t)) val = t;
        else if (c.kind === "address" && T.findPostcode(t) && !T.EMAIL_RE.test(t)) {
          // the postcode line and the address lines above it, as on an envelope
          var up = [t];
          for (var b = q - 1; b >= 0 && up.length < 6; b--) {
            if (!free(b) || T.EMAIL_RE.test(lines[b].text) || T.PHONE_RE.test(lines[b].text) || /:/.test(lines[b].text)) break;
            if (/^(mr|mrs|ms|miss|mx|dr)\.?\s/i.test(lines[b].text)) break;
            if (lines[q].y0 - lines[b].y1 > (lines[q].y1 - lines[q].y0) * 3 * (q - b)) break;
            up.unshift(lines[b].text); hits.push(b);
          }
          val = up.join("\n");
        }
        if (val) { take(c, val, hits); return true; }
      }
      return false;
    }
    function empty(c) { return !record.values[key(c)]; }
    // 1. each column's own heading, 2. the usual labels for its kind (unless
    // another column is called that), 3. anything shaped like its kind
    cols.forEach(function (c) { if (empty(c) && c.name.trim()) byLabel(c, [c.name.trim()]); });
    cols.forEach(function (c) {
      if (!empty(c)) return;
      var own = c.name.trim().toLowerCase();
      byLabel(c, (LABELS[c.kind] || []).filter(function (l) { return l === own || colNames.indexOf(l) < 0; }));
    });
    cols.forEach(function (c) { if (empty(c)) byShape(c); });
    // a name on the line just above an address, if the name column is still empty
    cols.forEach(function (c) {
      var k = key(c);
      if (c.kind !== "name" || record.values[k]) return;
      var first = -1;
      for (var j = 0; j < lines.length; j++) if (taken[j] && first < 0) { var col = cols.filter(function (x) { return x.name === lines[j].used; })[0]; if (col && col.kind === "address") first = j; }
      if (first > 0 && free(first - 1) && !/\d/.test(lines[first - 1].text) && lines[first - 1].text.split(" ").length <= 6) {
        record.values[k] = T.tidyName(lines[first - 1].text); record.auto[k] = true; taken[first - 1] = 1; lines[first - 1].used = c.name;
      }
    });
    active = 0;
    for (var a = 0; a < cols.length; a++) if (!record.values[key(cols[a])]) { active = a; break; }
    renderLines();
    var addrJobs = cols.map(function (c, i) { return c.kind === "address" && record.values[key(c)] ? i : -1; }).filter(function (i) { return i >= 0; });
    addrJobs.reduce(function (p, i) {
      return p.then(function () {
        var k = key(cols[i]), wasAuto = record.auto[k];
        return tidyAddressField(i).then(function () { if (wasAuto) { record.auto[k] = true; renderFields(); } });
      });
    }, Promise.resolve());
  }
  $("cc-auto").addEventListener("click", function () {
    if (!lines.length) { msg("Take a photo first."); return; }
    autoFill(); renderFields();
  });

  function recordValues() {
    var out = {};
    cols.forEach(function (c) {
      var k = key(c), v = record.values[k] || "";
      out[k] = T.KINDS[c.kind].multi ? T.KINDS[c.kind].tidy(v) : T.KINDS[c.kind].tidy(v);
    });
    return out;
  }
  function hasAny(v) { return Object.keys(v).some(function (k) { return v[k]; }); }
  function saveRecord(thenPhoto) {
    var v = recordValues();
    if (!hasAny(v)) { msg("The row is empty. Tap some text into it first."); return; }
    if (editing >= 0 && rows[editing]) { rows[editing].values = Object.assign(rows[editing].values, v); msg("Row " + (editing + 1) + " saved."); }
    else { rows.push({ values: v, on: true }); msg("Row " + rows.length + " added." + (thenPhoto ? " Take the next photo." : "")); }
    saveRows();
    record = blankRecord(); editing = -1; active = 0;
    lines.forEach(function (l) { l.used = ""; });
    renderFields(); renderLines(); renderTable();
    if (thenPhoto) {
      lines = []; photo = null; $("cc-fill-sec").hidden = true;
      $("cc-h2").scrollIntoView({ block: "start" });
      // straight to the camera, as the button says
      $("cc-cam-file").click();
    }
  }
  $("cc-save").addEventListener("click", function () { saveRecord(false); });
  $("cc-save-next").addEventListener("click", function () { saveRecord(true); });
  $("cc-discard").addEventListener("click", function () {
    record = blankRecord(); editing = -1; active = 0;
    lines.forEach(function (l) { l.used = ""; });
    renderFields(); renderLines(); msg("Row cleared.");
  });

  /* ---------- 4. the table ---------- */
  function cellText(c, v) { return T.KINDS[c.kind].multi ? String(v || "").split("\n").join(", ") : (v || ""); }
  function renderTable() {
    $("cc-out").hidden = !rows.length;
    var thead = $("cc-thead"), tb = $("cc-rows");
    thead.textContent = ""; tb.textContent = "";
    if (!rows.length) return;
    var tr = el("tr");
    var th0 = el("th", "cc-c-on"); th0.appendChild(el("span", "sr-only", "Use in letters")); tr.appendChild(th0);
    tr.appendChild(el("th", "cc-c-n", "#"));
    cols.forEach(function (c) { tr.appendChild(el("th", c.kind === "address" ? "cc-c-wide" : "", c.name)); });
    var th = el("th", "cc-c-act"); th.appendChild(el("span", "sr-only", "Change")); tr.appendChild(th);
    thead.appendChild(tr);
    rows.forEach(function (r, ri) {
      var row = el("tr", ri === editing ? "is-editing" : "");
      var tdOn = el("td", "cc-c-on"), cb = el("input"); cb.type = "checkbox"; cb.checked = r.on !== false;
      cb.setAttribute("aria-label", "Use row " + (ri + 1) + " in letters");
      cb.addEventListener("change", function () { r.on = cb.checked; saveRows(); count(); });
      tdOn.appendChild(cb); row.appendChild(tdOn);
      row.appendChild(el("td", "cc-c-n", String(ri + 1)));
      cols.forEach(function (c) { row.appendChild(el("td", null, cellText(c, r.values[key(c)]))); });
      var act = el("td", "cc-c-act");
      var ed = el("button", "cc-link", "Edit"); ed.type = "button";
      ed.addEventListener("click", function () {
        editing = ri; record = blankRecord();
        cols.forEach(function (c) { record.values[key(c)] = r.values[key(c)] || ""; });
        active = 0;
        $("cc-fill-sec").hidden = false;
        if (!lines.length) { $("cc-boxes").textContent = ""; $("cc-lines").textContent = ""; }
        renderFields(); renderTable();
        $("cc-h3").scrollIntoView({ block: "start" });
        var f = $("cc-f-0"); if (f) f.focus({ preventScroll: true });
      });
      var del = el("button", "cc-link cc-link--del", "Remove"); del.type = "button";
      del.addEventListener("click", function () {
        rows.splice(ri, 1); if (editing === ri) { editing = -1; record = blankRecord(); renderFields(); } else if (editing > ri) editing--;
        saveRows(); renderTable(); msg("Row removed.");
      });
      act.appendChild(ed); act.appendChild(del);
      row.appendChild(act);
      tb.appendChild(row);
    });
    count();
  }
  function count() {
    var on = rows.filter(function (r) { return r.on !== false; }).length;
    $("cc-count").textContent = rows.length + " row" + (rows.length === 1 ? "" : "s") + (on !== rows.length ? ", " + on + " for letters" : "");
  }
  function grid() {
    var out = [];
    if ($("cc-heads").checked) out.push(cols.map(function (c) { return c.name; }));
    rows.forEach(function (r) { out.push(cols.map(function (c) { return cellText(c, r.values[key(c)]); })); });
    return out;
  }
  function toast(t) {
    var e = $("toast"); if (!e) return;
    e.textContent = t; e.classList.add("is-visible");
    clearTimeout(toast.t); toast.t = setTimeout(function () { e.classList.remove("is-visible"); }, 2400);
  }
  $("cc-copy").addEventListener("click", function () {
    var tsv = grid().map(function (r) { return r.map(function (v) { return String(v).replace(/[\t\r\n]+/g, " "); }).join("\t"); }).join("\r\n");
    navigator.clipboard.writeText(tsv).then(function () { toast("Table copied. Paste it into Excel."); }, function () { msg("The table could not be copied. Your browser may have blocked the clipboard."); });
  });
  $("cc-csv").addEventListener("click", function () {
    var csv = grid().map(function (r) {
      return r.map(function (v) { v = String(v); if (/^[=+\-@]/.test(v)) v = "'" + v; return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(",");
    }).join("\r\n");
    var a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }));
    a.download = "captured-rows.csv";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
    toast("Downloaded captured-rows.csv");
  });
  $("cc-clear").addEventListener("click", function () {
    var b = this;
    if (b.dataset.confirm !== "1") {
      b.dataset.confirm = "1"; b.textContent = "Press again to clear " + rows.length + " row" + (rows.length === 1 ? "" : "s");
      setTimeout(function () { b.dataset.confirm = ""; b.textContent = "Clear the table"; }, 4000);
      return;
    }
    b.dataset.confirm = ""; b.textContent = "Clear the table";
    rows = []; editing = -1; saveRows(); renderTable(); renderFields(); msg("Table cleared.");
  });
  $("cc-letters").addEventListener("click", function () {
    var use = rows.filter(function (r) { return r.on !== false; });
    if (!use.length) { msg("Tick at least one row to write letters from."); return; }
    save(sessionStorage, HANDOFF_KEY, {
      from: "Camera Text Capture",
      columns: cols.map(function (c) { return { name: c.name, kind: c.kind }; }),
      rows: use.map(function (r) { return cols.map(function (c) { return r.values[key(c)] || ""; }); })
    });
    location.href = "letter-writer.html";
  });

  /* ---------- start ---------- */
  renderColSummary(); renderColEditor(); renderFields(); renderTable();
})();
