/* =========================================================
   S Baker Law | Client form pre-filler
   Fills the first section of fillable PDFs (TA6, TA7, TA10 or
   any other AcroForm) with the matter and firm details, without
   flattening. Runs entirely in the browser: the page's security
   policy blocks network connections, and nothing is uploaded.
   ========================================================= */
(function () {
  "use strict";

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var lsGet = function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } };
  var lsSet = function (k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } };
  var lsDel = function (k) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } };

  var LS_THEME = "sbl_theme", LS_FIRM = "sbl_prefill_firm", MAX_FILES = 3;

  var ICON = {
    file: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/></svg>',
    warn: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17.5v.01"/></svg>',
    ok: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    down: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/></svg>',
    x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>'
  };

  /* ---------------------------------------------------------
     What can be filled. "src" is the key the Protocol Form Filler
     uses for the same answer, so the TA field names are read from
     forms-data-*.js rather than copied here.
     --------------------------------------------------------- */
  var ITEMS = [
    { k: "address", label: "Property address", src: "c_address" },
    { k: "postcode", label: "Property postcode", src: "c_postcode" },
    { k: "clients", label: "Client name(s)", src: "c_sellers" },
    { k: "purchased", label: "Date of purchase", src: "date_owned" },
    { k: "reference", label: "File reference", src: "c_sol_ref" },
    { k: "firm", label: "Firm name", src: "c_sol_firm" },
    { k: "firmAddress", label: "Firm address", src: "c_sol_address" },
    { k: "firmPostcode", label: "Firm postcode", src: "c_sol_postcode" },
    { k: "contact", label: "Contact name", src: "c_sol_contact" },
    { k: "email", label: "Firm email", src: "c_sol_email" },
    { k: "titleNo", label: "Title number", src: "-" }
  ];

  function knownMaps() {
    var out = {}, FORMS = window.PF_FORMS || {};
    Object.keys(FORMS).forEach(function (id) {
      var m = {};
      (function walk(cs) {
        cs.forEach(function (c) {
          if (c.kind === "group") { walk(c.controls); return; }
          var it = ITEMS.filter(function (i) { return i.src === c.key; })[0];
          if (!it || m[it.k]) return;
          var f = typeof c.field === "string" ? c.field : (c.field && c.field.fieldBy ? c.field.fieldBy[id] : null);
          if (f) m[it.k] = f;
        });
      })((FORMS[id].steps || []).reduce(function (a, s) { return a.concat(s.controls || []); }, []));
      out[id] = m;
    });
    return out;
  }
  var KNOWN = knownMaps();

  /* "What is your role in the sale?" tick boxes, read from the Protocol Form Filler's TA6 data. */
  var ROLE_LABELS = { seller: "Seller(s)", exec: "Executor(s)/Administrator(s)", att: "Attorney(s)", trustee: "Trustee(s)" };
  function roleBoxes() {
    var out = {}, FORMS = window.PF_FORMS || {};
    Object.keys(FORMS).forEach(function (id) {
      (FORMS[id].steps || []).forEach(function (s) { (s.controls || []).forEach(function (c) { if (c.key === "role" && c.options) { out[id] = {}; c.options.forEach(function (o) { if (o.f) out[id][o.v] = o.f; }); } }); });
    });
    return out;
  }
  var ROLE_BOXES = roleBoxes();
  function chosenRoles() { return [].slice.call(document.querySelectorAll('input[name="role"]:checked')).map(function (i) { return i.value; }); }

  /* Same check the Protocol Form Filler uses to recognise a TA form. */
  function detectForm(names) {
    if (names.chk_Role_seller) return "TA6";
    if (names.txt_3_1_Landlord_name) return "TA7";
    if (names.txt_other_items1) return "TA10";
    return null;
  }

  /* Fallback for forms we don't know: match likely field names (and tooltips).
     Order matters: the most specific patterns claim their field first. */
  var NUMBERED = /^(?:txt |num |chk |)\d+(?: \d+)* /; // question-numbered fields belong to later sections
  var GUESS = [
    { k: "firmAddress", inc: /(solicitor|firm|conveyancer|\bsol\b).*address|address.*(solicitor|firm|conveyancer)/ },
    { k: "firmPostcode", inc: /(solicitor|firm|conveyancer|\bsol\b).*post ?code|post ?code.*(solicitor|firm|conveyancer)/ },
    { k: "titleNo", inc: /title ?(number|no\b)/, exc: /edition/ },
    { k: "email", inc: /e ?mail/, exc: /buyer|seller|client|agent|landlord/ },
    { k: "contact", inc: /contact|fee ?earner|handler/, exc: /e ?mail|phone|tel\b|number/ },
    { k: "reference", inc: /\bref\b|reference|\bref /, exc: /uprn|title|council|registry|company/ },
    { k: "firm", inc: /solicitor|firm|conveyancer/, exc: /address|post ?code|e ?mail|ref|contact|tel|phone|\bdx\b/ },
    { k: "address", inc: /address/, exc: /solicitor|firm|\bsol\b|agent|landlord|buyer|correspond|e ?mail|managing|company|forward/ },
    { k: "postcode", inc: /post ?code/, exc: /solicitor|firm|\bsol\b|agent|landlord|managing|company/ },
    { k: "clients", inc: /seller|vendor|client|purchaser|buyer|full ?name/, exc: /solicitor|agent|firm|sign|date|company|auth|landlord|ref|address|post ?code/ },
    { k: "purchased", inc: /date.*(ownership|owned|purchase|acqui|bought|completion)|(purchase|acqui|ownership).*date|year.*(purchase|bought|acqui)|(purchase|bought|acqui).*year/, exc: /decorat|built|install|sign|birth/ }
  ];
  function norm(s) { return String(s || "").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[^A-Za-z0-9]+/g, " ").toLowerCase().trim(); }
  function guessMap(fields, start) {
    var map = Object.assign({}, start), used = {};
    Object.keys(map).forEach(function (k) { if (map[k]) used[map[k]] = true; });
    GUESS.forEach(function (g) {
      if (map[g.k]) return;
      for (var i = 0; i < fields.length; i++) {
        var f = fields[i]; if (used[f.name] || f.readOnly) continue;
        var nm = norm(f.name); if (NUMBERED.test(nm) || /^txt int /.test(nm)) continue; // skip question boxes and hidden case-system fields
        var hay = nm + " " + norm(f.tip);
        if (g.inc.test(hay) && !(g.exc && g.exc.test(hay))) { map[g.k] = f.name; used[f.name] = true; return; }
      }
    });
    return map;
  }

  /* ---------------------------------------------------------
     State. Firm details are kept in localStorage only when the user
     presses Save. Matter details and files live in memory only.
     --------------------------------------------------------- */
  var state = { files: [], seq: 0, refTouched: false };

  function firmFromInputs() {
    var o = {}; ["firm", "firmAddress", "firmPostcode", "contact", "email", "prefix"].forEach(function (k) { var el = $("#fd-" + k); o[k] = el ? el.value.trim() : ""; });
    return o;
  }
  function values() {
    var f = firmFromInputs();
    return {
      address: $("#md-address").value.trim(), postcode: $("#md-postcode").value.trim().toUpperCase(),
      clients: $("#md-clients").value.trim(), purchased: purchaseDate($("#md-date").value), reference: $("#md-ref").value.trim(),
      firm: f.firm, firmAddress: f.firmAddress, firmPostcode: f.firmPostcode.toUpperCase(), contact: f.contact, email: f.email,
      titleNo: $("#md-title").value.trim().toUpperCase().replace(/\s+/g, "")
    };
  }

  /* Purchase date as DD/MM/YYYY (the TA6 format). Accepts 1/6/2015, 01-06-2015 or 01.06.2015.
     Returns "" for anything that isn't a real date up to today. */
  function purchaseDate(v) {
    var m = String(v || "").trim().match(/^(\d{1,2})[\/.\-\s](\d{1,2})[\/.\-\s](\d{4})$/); if (!m) return "";
    var d = +m[1], mo = +m[2], y = +m[3], dt = new Date(y, mo - 1, d);
    if (y < 1900 || dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d || dt > new Date()) return "";
    return (d < 10 ? "0" : "") + d + "/" + (mo < 10 ? "0" : "") + mo + "/" + y;
  }

  /* ---- Firm details ---- */
  function loadFirm() {
    var raw = lsGet(LS_FIRM), o = null;
    try { o = raw ? JSON.parse(raw) : null; } catch (e) { o = null; }
    if (o) Object.keys(o).forEach(function (k) { var el = $("#fd-" + k); if (el && typeof o[k] === "string") el.value = o[k]; });
    firmStatus(o ? "Saved details loaded from this browser." : "Not saved yet. These details stay in this browser only.");
  }
  function firmStatus(t) { var s = $("#fd-status"); if (s) s.textContent = t; }
  function saveFirm() {
    var o = firmFromInputs();
    if (lsSet(LS_FIRM, JSON.stringify(o))) firmStatus("Saved in this browser on this device at " + new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) + ".");
    else firmStatus("This browser would not let the page save (private browsing can block it). The details will still be used until you close the page.");
    updateRef(); renderFiles();
  }
  function forgetFirm() {
    lsDel(LS_FIRM);
    ["firm", "firmAddress", "firmPostcode", "contact", "email", "prefix"].forEach(function (k) { var el = $("#fd-" + k); if (el) el.value = ""; });
    firmStatus("Removed from this browser.");
    updateRef(); renderFiles();
  }

  /* ---- Reference: prefix + lead client's surname, until the user edits it ---- */
  function surname(clients) {
    var first = String(clients || "").split(/\n/)[0].split(/\s+(?:and|&)\s+|,|;/i)[0].trim();
    var words = first.replace(/\s*\((.*?)\)\s*/g, " ").split(/\s+/).filter(Boolean);
    var last = words.length ? words[words.length - 1] : "";
    return last.replace(/[^A-Za-zÀ-ɏ'\-]/g, "");
  }
  function defaultRef() { var p = ($("#fd-prefix").value || "").trim(), s = surname($("#md-clients").value); return s ? p + s : (p || ""); }
  function updateRef() {
    var el = $("#md-ref"), d = defaultRef(), reset = $("#md-ref-reset");
    if (!state.refTouched) el.value = d;
    if (reset) reset.hidden = !state.refTouched || el.value === d;
    var hint = $("#md-ref-hint");
    if (hint) hint.textContent = state.refTouched ? "Edited by you. It will not change when the names change." : (d ? "Filled in from your prefix and the lead client's surname. Type over it to change it." : "Your saved prefix plus the lead client's surname will appear here.");
  }

  /* ---- Reading a chosen PDF ---- */
  function lookup(dict, name) { var P = window.PDFLib; try { return dict.lookup(P.PDFName.of(name)); } catch (e) { return undefined; } }
  function inspect(doc) {
    var P = window.PDFLib, warnings = [], cat = doc.catalog;
    var acro = lookup(cat, "AcroForm");
    var hasXfa = !!(acro && lookup(acro, "XFA"));
    var perms = lookup(cat, "Perms"), certified = !!(perms && lookup(perms, "DocMDP"));
    var extended = !!(perms && lookup(perms, "UR3"));
    var form = doc.getForm(); // pdf-lib drops any XFA layer here; the AcroForm fields remain.
    var fields = [], signed = false, names = {};
    form.getFields().forEach(function (f) {
      var name = f.getName(); names[name] = true;
      if (f instanceof P.PDFSignature) { if (f.acroField.dict.get(P.PDFName.of("V"))) signed = true; return; }
      if (!(f instanceof P.PDFTextField)) return;
      var tip = ""; try { var tu = f.acroField.dict.lookup(P.PDFName.of("TU")); if (tu && tu.decodeText) tip = tu.decodeText(); } catch (e) { /* none */ }
      var cur = ""; try { cur = f.getText() || ""; } catch (e) { /* rich text */ }
      var multi = false; try { multi = f.isMultiline(); } catch (e) { /* ignore */ }
      fields.push({ name: name, tip: tip, multi: multi, maxLen: f.getMaxLength ? f.getMaxLength() : undefined, readOnly: f.isReadOnly(), current: cur });
    });
    if (certified) warnings.push({ t: "certified", m: "This PDF is certified (it has a certifying signature that locks changes). Filling it here saves a new copy, which removes that certification. Use the copy only if the form's issuer accepts that." });
    // Only a signature field that holds a value is a real signature. Law Society forms set
    // SigFlags and carry an empty Signature1 field, which is not signed.
    if (extended) warnings.push({ t: "info", m: "Adobe Reader extensions are switched on in this PDF. They are removed from the filled copy so it opens without a warning; the client can still fill in and save it in Adobe Acrobat Reader." });
    if (signed) warnings.push({ t: "signed", m: "This PDF contains a digital signature. Any change, including filling fields, invalidates it. Fill a blank, unsigned copy instead." });
    if (hasXfa) warnings.push({ t: "xfa", m: fields.length ? "This PDF also contains an XFA (Adobe LiveCycle) form layer, which browsers cannot edit. It is removed from the downloaded copy and the standard fields are filled instead. Check the result in Adobe Acrobat Reader before sending." : "This is an XFA (Adobe LiveCycle) form with no standard fillable fields, so it cannot be filled in a browser. Ask for a standard fillable PDF version of the form." });
    return { fields: fields, names: names, warnings: warnings };
  }

  function addFiles(list) {
    var P = window.PDFLib, msg = $("#files-msg");
    msg.textContent = "";
    if (!P) { msg.textContent = "The PDF library could not be loaded. Please refresh the page and try again."; return; }
    var room = MAX_FILES - state.files.length, chosen = [].slice.call(list || []);
    var pdfs = chosen.filter(function (f) { return /\.pdf$/i.test(f.name) || f.type === "application/pdf"; });
    if (pdfs.length < chosen.length) msg.textContent = "Only PDF files can be filled. ";
    if (room <= 0) { msg.textContent += "You already have " + MAX_FILES + " forms open. Remove one, or clear them, to add another."; return; }
    if (pdfs.length > room) msg.textContent += "Only " + MAX_FILES + " forms can be open at once, so the first " + room + " of your selection " + (room === 1 ? "was" : "were") + " added.";
    pdfs.slice(0, room).forEach(function (file) {
      var item = { id: ++state.seq, name: file.name, status: "reading" };
      state.files.push(item); renderFiles();
      file.arrayBuffer().then(function (buf) {
        item.bytes = buf.slice(0);
        return P.PDFDocument.load(buf, { ignoreEncryption: true, updateMetadata: false });
      }).then(function (doc) {
        if (doc.isEncrypted) { item.status = "error"; item.error = "This PDF is password-protected or has security settings, so it cannot be filled in the browser. Ask for an unsecured copy, or remove the security in Adobe Acrobat first."; renderFiles(); return; }
        var info = inspect(doc);
        item.fields = info.fields; item.warnings = info.warnings;
        item.kind = detectForm(info.names);
        if (!info.fields.length) { item.status = info.warnings.length ? "warn-only" : "error"; if (!info.warnings.length) item.error = "This PDF has no fillable text fields, so there is nothing to fill without flattening it. The PDF Combiner & Editor can add text to it instead."; renderFiles(); return; }
        var have = {}; info.fields.forEach(function (f) { have[f.name] = true; });
        var start = {}, from = {};
        var known = item.kind ? KNOWN[item.kind] || {} : {};
        Object.keys(known).forEach(function (k) { if (have[known[k]]) { start[k] = known[k]; from[k] = "known"; } });
        var map = item.kind ? start : guessMap(info.fields, start); // a recognised TA form uses only its known fields
        Object.keys(map).forEach(function (k) { if (!from[k]) from[k] = "guess"; });
        item.map = map; item.from = from; item.status = "ready";
        item.roles = {}; var rb = item.kind ? ROLE_BOXES[item.kind] || {} : {};
        Object.keys(rb).forEach(function (r) { if (info.names[rb[r]]) item.roles[r] = rb[r]; });
        item.open = !item.kind; // unknown forms open the mapping so it gets checked
        renderFiles();
      }).catch(function () {
        item.status = "error"; item.error = "That PDF could not be opened. It may be damaged or not a PDF.";
        renderFiles();
      });
    });
  }

  /* ---- Rendering the file cards ---- */
  function fieldLabel(f) { var t = f.tip && norm(f.tip) !== norm(f.name) ? " (" + f.tip.slice(0, 60) + (f.tip.length > 60 ? "…" : "") + ")" : ""; return f.name + t; }
  function preview(v) { v = String(v || "").replace(/\s*\n\s*/g, ", "); return v.length > 48 ? v.slice(0, 47) + "…" : v; }
  function mappingRows(item, vals) {
    return ITEMS.map(function (it) {
      var sel = item.map[it.k] || "", from = item.from[it.k];
      var opts = '<option value="">Leave blank</option>' + item.fields.map(function (f) { return '<option value="' + esc(f.name) + '"' + (f.name === sel ? " selected" : "") + ">" + esc(fieldLabel(f)) + "</option>"; }).join("");
      var tag = !sel ? '<span class="pf-tag">not found</span>' : from === "known" ? '<span class="pf-tag pf-tag--ok">known field</span>' : from === "user" ? '<span class="pf-tag pf-tag--ok">your choice</span>' : '<span class="pf-tag pf-tag--guess">best guess</span>';
      var cur = sel ? (item.fields.filter(function (f) { return f.name === sel; })[0] || {}).current : "";
      return "<tr><th scope=\"row\">" + esc(it.label) + "<div class=\"pf-val\">" + (vals[it.k] ? esc(preview(vals[it.k])) : "<em>no value entered</em>") + "</div></th>" +
        '<td><label class="sr-only" for="map-' + item.id + "-" + it.k + '">PDF field for ' + esc(it.label) + "</label>" +
        '<select id="map-' + item.id + "-" + it.k + '" data-file="' + item.id + '" data-key="' + it.k + '">' + opts + "</select>" + tag +
        (cur ? '<div class="pf-cur">Already says “' + esc(preview(cur)) + "”. This will be replaced.</div>" : "") + "</td></tr>";
    }).join("") + roleRow(item);
  }
  function roleRow(item) {
    var roles = chosenRoles(), boxes = item.roles || {};
    var label = roles.length ? roles.map(function (r) { return ROLE_LABELS[r]; }).join(", ") : "none chosen";
    var cell = Object.keys(boxes).length
      ? (roles.length ? "Ticks " + esc(roles.map(function (r) { return boxes[r]; }).filter(Boolean).join(", ")) + " and clears the other role boxes" : "Role boxes are left as they are") + '<span class="pf-tag pf-tag--ok">known field</span>'
      : 'This form has no role boxes<span class="pf-tag">not on this form</span>';
    return '<tr><th scope="row">Role in the sale<div class="pf-val">' + esc(label) + "</div></th><td>" + cell + "</td></tr>";
  }
  function roleCount(item) { return item.roles && Object.keys(item.roles).length && chosenRoles().length ? 1 : 0; }
  function renderFiles() {
    var box = $("#file-list"), vals = values(), clear = $("#files-clear");
    if (clear) clear.hidden = !state.files.length;
    tenureHint();
    $("#files-count").textContent = state.files.length + " of " + MAX_FILES;
    if (!state.files.length) { box.innerHTML = ""; return; }
    box.innerHTML = state.files.map(function (item) {
      var head = '<div class="pf-file__head"><span class="pf-file__ico">' + ICON.file + '</span><div class="pf-file__name"><strong>' + esc(item.name) + "</strong><span>" +
        (item.status === "reading" ? "Opening…" : item.kind ? "Recognised as the Law Society " + item.kind : item.status === "ready" ? "Not a form we recognise. Check the fields below." : "") +
        "</span></div>" + '<button type="button" class="pf-remove" data-act="remove" data-file="' + item.id + '" aria-label="Remove ' + esc(item.name) + '">' + ICON.x + "</button></div>";
      var warn = (item.warnings || []).map(function (w) { return w.t === "info" ? '<p class="pf-warn pf-warn--info">' + ICON.ok + "<span>" + esc(w.m) + "</span></p>" : '<p class="pf-warn">' + ICON.warn + "<span>" + esc(w.m) + "</span></p>"; }).join("");
      if (item.status === "error") return '<article class="pf-file is-error">' + head + '<p class="pf-warn">' + ICON.warn + "<span>" + esc(item.error) + "</span></p></article>";
      if (item.status !== "ready") return '<article class="pf-file">' + head + warn + "</article>";
      var mapped = ITEMS.filter(function (it) { return item.map[it.k] && vals[it.k]; }).length + roleCount(item);
      var body = '<details class="pf-map"' + (item.open ? " open" : "") + ' data-file="' + item.id + '"><summary>Check which field each detail goes into <span class="pf-map__n">' + mapped + " to fill</span></summary>" +
        '<table class="pf-table"><thead><tr><th scope="col">Detail</th><th scope="col">Field in this PDF</th></tr></thead><tbody>' + mappingRows(item, vals) + "</tbody></table></details>";
      var dl = '<div class="pf-dl"><button type="button" class="btn btn--gold" data-act="download" data-file="' + item.id + '"' + (mapped ? "" : " disabled") + ">" + ICON.down + "<span>Download filled " + esc(item.kind || "PDF") + "</span></button>" +
        '<p class="pf-dl__msg" id="dl-msg-' + item.id + '" aria-live="polite">' + (mapped ? "" : "Enter the matter details above, or choose fields below, to fill this form.") + "</p></div>";
      return '<article class="pf-file">' + head + warn + body + dl + "</article>";
    }).join("");
  }

  /* ---- Filling and downloading ---- */
  /* A sensible size: at most 10pt, smaller only when the text would not fit the box.
     (Forms that leave the size on "auto" would otherwise blow short text up to fill the box.) */
  function wrapCount(font, text, s, w) {
    return text.split("\n").reduce(function (n, para) {
      var line = "", c = 1;
      para.split(/\s+/).forEach(function (word) { var t = line ? line + " " + word : word; if (line && font.widthOfTextAtSize(t, s) > w) { c++; line = word; } else line = t; });
      return n + c;
    }, 0);
  }
  function fitSize(font, text, rect, multi) {
    var s = 10, w = rect.width - 4, h = rect.height - 4;
    if (!multi) { while (s > 6 && font.widthOfTextAtSize(text, s) > w) s -= 0.5; return Math.min(s, Math.max(h * 0.75, 6)); }
    while (s > 6 && wrapCount(font, text, s, w) * s * 1.2 > h) s -= 0.5;
    return s;
  }
  function download(id) {
    var item = state.files.filter(function (f) { return f.id === id; })[0]; if (!item) return;
    var P = window.PDFLib, vals = values(), msg = $("#dl-msg-" + id), btn = document.querySelector('[data-act="download"][data-file="' + id + '"]');
    if (btn) btn.disabled = true;
    msg.textContent = "Filling…";
    var notes = [];
    P.PDFDocument.load(item.bytes.slice(0), { ignoreEncryption: true, updateMetadata: false }).then(function (doc) {
      return doc.embedFont(P.StandardFonts.Helvetica).then(function (font) {
        var form = doc.getForm(), done = 0;
        ITEMS.forEach(function (it) {
          var name = item.map[it.k], v = vals[it.k]; if (!name || !v) return;
          var fld; try { fld = form.getTextField(name); } catch (e) { notes.push(it.label + " (field not found)"); return; }
          var multi = false; try { multi = fld.isMultiline(); } catch (e) { /* ignore */ }
          var text = multi ? v.replace(/\r\n?/g, "\n") : v.replace(/\s*\n\s*/g, ", ");
          var meta = item.fields.filter(function (f) { return f.name === name; })[0] || {}, desc = name + " " + (meta.tip || "");
          var yearOnly = (/year/i.test(desc) && !/date/i.test(desc)) || fld.getMaxLength() === 4;
          if (it.k === "purchased" && yearOnly) text = text.slice(-4); // a box that only asks for the year gets the year
          if (it.k === "address" && !item.map.postcode && vals.postcode) text += (multi ? "\n" : ", ") + vals.postcode;
          if (it.k === "firmAddress" && !item.map.firmPostcode && vals.firmPostcode) text += (multi ? "\n" : ", ") + vals.firmPostcode;
          text = text.replace(/[^\x0A\x20-\x7E -ÿ‘’“”–—…€]/g, "");
          var ml = fld.getMaxLength(); if (ml && text.length > ml) { text = text.slice(0, ml); notes.push(it.label + " was cut to " + ml + " characters"); }
          try { fld.disableRichFormatting(); } catch (e) { /* ignore */ }
          fld.acroField.dict.delete(P.PDFName.of("RV")); // drop any old rich-text value so viewers show the plain one
          var w = fld.acroField.getWidgets(), rect = w.length ? w[0].getRectangle() : null;
          if (rect) { try { fld.setFontSize(fitSize(font, text, rect, multi)); } catch (e) { /* keep the form's own size */ } }
          fld.setText(text);
          try { fld.updateAppearances(font); } catch (e) { /* NeedAppearances below still makes viewers draw it */ }
          done++;
        });
        // TA6 "What is your role in the sale?": tick the chosen boxes and clear the others.
        var roles = chosenRoles(), boxes = item.roles || {};
        if (roles.length) Object.keys(boxes).forEach(function (r) {
          var cb; try { cb = form.getCheckBox(boxes[r]); } catch (e) { return; }
          if (roles.indexOf(r) > -1) { if (!cb.isChecked()) cb.check(); done++; } else if (cb.isChecked()) cb.uncheck();
        });
        // Keep every field live: appearances were redrawn above for the fields we filled only.
        // form.updateFieldAppearances() is not used, because it also touches untouched rich-text
        // fields (common on the TA forms) and pdf-lib cannot read those. Nothing is flattened.
        // The filled fields now name the embedded Helvetica in their /DA, so list it in the form's
        // default resources too, or viewers that redraw (NeedAppearances) cannot find the font.
        if (done) {
          var acro = form.acroForm.dict, DR = P.PDFName.of("DR"), FONT = P.PDFName.of("Font");
          var dr = acro.lookup(DR); if (!dr) { dr = doc.context.obj({}); acro.set(DR, dr); }
          var fonts = dr.lookup(FONT); if (!fonts) { fonts = doc.context.obj({}); dr.set(FONT, fonts); }
          fonts.set(P.PDFName.of(font.name), font.ref);
        }
        var perms = doc.catalog.lookup(P.PDFName.of("Perms"));
        if (perms && perms.get(P.PDFName.of("UR3"))) { perms.delete(P.PDFName.of("UR3")); if (!perms.keys().length) doc.catalog.delete(P.PDFName.of("Perms")); }
        form.acroForm.dict.set(P.PDFName.of("NeedAppearances"), P.PDFBool.True);
        return doc.save({ updateFieldAppearances: false }).then(function (bytes) { return { bytes: bytes, done: done }; });
      });
    }).then(function (r) {
      var ref = (vals.reference || "").replace(/[\\/:*?"<>|]+/g, "-").replace(/\s+/g, "_").replace(/^-+|-+$/g, "");
      var base = item.name.replace(/\.pdf$/i, ""), name = base + (ref ? "_" + ref : "_prefilled") + ".pdf";
      var url = URL.createObjectURL(new Blob([r.bytes], { type: "application/pdf" })), a = document.createElement("a");
      a.href = url; a.download = name; document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      msg.textContent = "Downloaded “" + name + "” with " + r.done + " field" + (r.done === 1 ? "" : "s") + " filled. The fields are still editable." + (notes.length ? " Note: " + notes.join("; ") + "." : "");
    }).catch(function (err) {
      msg.textContent = "Sorry, that form could not be filled (" + (err && err.message ? err.message : "error") + "). The original file is unchanged.";
    }).then(function () { if (btn) btn.disabled = false; });
  }

  /* ---- Tenure: suggest the TA7 for a leasehold title ---- */
  function tenureHint() {
    var t = $("#md-tenure").value, box = $("#files-tenure"), kinds = state.files.map(function (f) { return f.kind; });
    var m = "";
    if (t === "leasehold" && kinds.indexOf("TA7") < 0) m = "The title is leasehold, so the client will usually need the TA7 Leasehold Information Form as well.";
    if (t === "freehold" && kinds.indexOf("TA7") > -1) m = "The title is freehold, so the TA7 is not usually needed (unless the property is a long leasehold house or there is a separate lease).";
    box.hidden = !m; box.innerHTML = m ? ICON.ok + "<span>" + esc(m) + "</span>" : "";
  }

  /* ---------------------------------------------------------
     Title register: paste or PDF, read in this tab only, then
     checked and edited by the user before anything is copied.
     --------------------------------------------------------- */
  var REG = window.SBL_REGISTER, reg = null;
  function loadPdfJs() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    return new Promise(function (res, rej) {
      var sc = document.createElement("script"); sc.src = "assets/js/pdf.min.js";
      sc.onload = function () { if (!window.pdfjsLib) { rej(new Error("PDF reader missing")); return; } window.pdfjsLib.GlobalWorkerOptions.workerSrc = "assets/js/pdf.worker.min.js"; res(window.pdfjsLib); };
      sc.onerror = function () { rej(new Error("PDF reader could not load")); };
      document.head.appendChild(sc);
    });
  }
  function pdfText(buf) {
    return loadPdfJs().then(function (lib) {
      return lib.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, disableFontFace: true }).promise;
    }).then(function (pdf) {
      var pages = [];
      for (var i = 1; i <= pdf.numPages; i++) pages.push(pdf.getPage(i).then(function (pg) { return pg.getTextContent(); }));
      return Promise.all(pages).then(function (cs) {
        pdf.destroy();
        return cs.map(function (c) {
          var out = "", lastY = null;
          c.items.forEach(function (it) {
            if (!("str" in it)) return;
            var y = it.transform ? Math.round(it.transform[5]) : null;
            if (lastY !== null && y !== null && Math.abs(y - lastY) > 2 && !/\n$/.test(out)) out += "\n";
            out += it.str; if (it.hasEOL) out += "\n";
            lastY = y;
          });
          return out;
        }).join("\n");
      });
    });
  }
  function regMsg(t) { $("#reg-msg").textContent = t || ""; }
  function readRegister() {
    var text = $("#reg-text").value;
    $("#reg-clear").hidden = !text.trim();
    if (!text.trim()) { reg = null; $("#reg-out").innerHTML = ""; regMsg("Paste the register, or choose its PDF, first."); return; }
    if (!REG) { regMsg("The register reader could not be loaded. Please refresh the page."); return; }
    reg = REG.summary(text);
    var found = reg.address || reg.proprietors.length || reg.titleNo || reg.tenure;
    if (!found) { $("#reg-out").innerHTML = ""; regMsg("Nothing recognisable was found. Check that the whole register was pasted, including the A and B registers."); return; }
    regMsg(""); renderRegister();
  }
  function srcNote(ref, extra) { return '<span class="pf-src">' + (ref ? "From entry " + esc(ref) + (extra ? ". " + esc(extra) : "") : extra ? esc(extra) : "Not found in the register") + "</span>"; }
  function renderRegister() {
    var r = reg, rows = [];
    var lines = function (a) { return String(a || "").split(/\s*,\s*/).filter(Boolean).join("\n"); };
    var row = function (k, label, control, note, has) {
      rows.push('<tr><td><input type="checkbox" id="ru-' + k + '" data-use="' + k + '"' + (has ? " checked" : "") + ' aria-label="Use the ' + esc(label.toLowerCase()) + '"></td><th scope="row"><label for="rv-' + k + '">' + esc(label) + "</label>" + note + "</th><td>" + control + "</td></tr>");
    };
    row("address", "Property address", '<textarea id="rv-address" rows="3">' + esc(lines(r.address)) + "</textarea>", srcNote(r.refs.address), !!r.address);
    row("postcode", "Postcode", '<input type="text" id="rv-postcode" maxlength="8" value="' + esc(r.postcode) + '">', srcNote(r.postcode && r.refs.address), !!r.postcode);
    row("clients", "Client name(s)", '<textarea id="rv-clients" rows="3">' + esc(r.proprietors.join("\n")) + "</textarea>", srcNote(r.refs.proprietors, r.proprietors.length ? "The registered proprietors; check against your ID records." : ""), !!r.proprietors.length);
    var dateNote = r.ownedFromSource === "price paid" ? "The date in the price paid entry." : r.ownedFromSource === "registered" ? "The date the proprietor was registered. Completion is usually a little earlier, so check the completion statement." : "";
    row("date", "Date of purchase", '<input type="text" id="rv-date" maxlength="10" placeholder="DD/MM/YYYY" value="' + esc(r.ownedFrom) + '">', srcNote(r.refs.ownedFrom, dateNote), !!r.ownedFrom);
    row("title", "Title number", '<input type="text" id="rv-title" maxlength="12" value="' + esc(r.titleNo) + '">', srcNote(r.titleNo ? "the header" : "").replace("From entry the header", "From the register header"), !!r.titleNo);
    row("tenure", "Tenure", '<select id="rv-tenure" class="pf-select"><option value="">Not found</option><option value="freehold"' + (r.tenure === "freehold" ? " selected" : "") + '>Freehold</option><option value="leasehold"' + (r.tenure === "leasehold" ? " selected" : "") + ">Leasehold</option></select>", srcNote(r.refs.tenure), !!r.tenure);
    var sum = [r.titleNo && "Title " + r.titleNo, r.tenure && r.tenure.charAt(0).toUpperCase() + r.tenure.slice(1), r.cls && "Title " + r.cls].filter(Boolean).join(" · ");
    var lease = "";
    if (r.lease) {
      var L = r.lease, dl = [["Date", L.date], ["Term", L.term], ["Rent", L.rent], ["Parties", L.parties]].filter(function (x) { return x[1]; }).map(function (x) { return "<dt>" + x[0] + "</dt><dd>" + esc(x[1]) + "</dd>"; }).join("");
      lease = '<div class="pf-lease"><h3>Short particulars of the lease (entry ' + esc(r.refs.lease || "A") + ")</h3><dl>" + dl + "</dl><p>The TA7 has no boxes for these, so they are shown for your checks and are not copied into a form. Check the full lease for the ground rent, service charge and any restrictions on sale.</p></div>";
    }
    $("#reg-out").innerHTML = (sum ? '<p class="pf-reg__sum">' + esc(sum) + "</p>" : "") +
      '<p class="hint">Check and correct these before using them. Only ticked rows are copied into the matter details.</p>' +
      '<table class="pf-table"><thead><tr><th scope="col"><span class="sr-only">Use</span></th><th scope="col">Detail</th><th scope="col">Found in the register</th></tr></thead><tbody>' + rows.join("") + "</tbody></table>" + lease +
      '<div class="pf-actions pf-reg__go"><button type="button" class="btn btn--gold btn--small" id="reg-apply">Use the ticked details</button></div>';
  }
  function applyRegister() {
    var use = function (k) { var c = $("#ru-" + k); return c && c.checked; }, v = function (id) { return $("#" + id).value.trim(); };
    var n = 0;
    if (use("address")) { $("#md-address").value = v("rv-address"); n++; }
    if (use("postcode")) { $("#md-postcode").value = v("rv-postcode").toUpperCase(); n++; }
    if (use("clients")) { $("#md-clients").value = v("rv-clients"); state.refTouched = false; n++; }
    if (use("date")) { $("#md-date").value = v("rv-date"); $("#md-date-hint").textContent = v("rv-date") && !purchaseDate(v("rv-date")) ? "Enter the date as DD/MM/YYYY, for example 14/06/2015. It can't be in the future." : ""; n++; }
    if (use("title")) { $("#md-title").value = v("rv-title").toUpperCase(); n++; }
    if (use("tenure")) { $("#md-tenure").value = v("rv-tenure"); n++; }
    updateRef(); renderFiles();
    regMsg(n ? n + " detail" + (n === 1 ? " was" : "s were") + " copied into This matter. Check them there before downloading." : "Nothing was ticked, so nothing was copied.");
    if (n) $("#matter-h").scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  }

  /* ---- Theme ---- */
  function applyTheme(t) {
    document.documentElement.setAttribute("data-theme", t);
    var m = document.querySelector('meta[name="theme-color"]'); if (m) m.setAttribute("content", t === "light" ? "#f5f2ea" : "#050505");
    var b = $("#theme-toggle"); if (b) { b.setAttribute("aria-pressed", String(t === "light")); b.setAttribute("aria-label", t === "light" ? "Switch to dark mode" : "Switch to light mode"); }
  }
  applyTheme(document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark");
  $("#theme-toggle").addEventListener("click", function () { var t = document.documentElement.getAttribute("data-theme") === "light" ? "dark" : "light"; lsSet(LS_THEME, t); applyTheme(t); });

  /* ---- Wiring ---- */
  $("#fd-save").addEventListener("click", saveFirm);
  $("#fd-forget").addEventListener("click", forgetFirm);
  $("#firm-form").addEventListener("input", function (e) {
    if (e.target.id === "fd-firmPostcode") { var p = e.target.selectionStart; e.target.value = e.target.value.toUpperCase(); try { e.target.setSelectionRange(p, p); } catch (x) { /* ignore */ } }
    updateRef(); renderFiles();
  });
  $("#matter-form").addEventListener("input", function (e) {
    if (e.target.id === "md-ref") state.refTouched = e.target.value !== defaultRef();
    if (e.target.id === "md-postcode" || e.target.id === "md-title") { var p = e.target.selectionStart; e.target.value = e.target.value.toUpperCase(); try { e.target.setSelectionRange(p, p); } catch (x) { /* ignore */ } }
    if (e.target.id === "md-date") { var dv = e.target.value.trim(); $("#md-date-hint").textContent = dv && !purchaseDate(dv) ? "Enter the date as DD/MM/YYYY, for example 14/06/2015. It can't be in the future." : ""; }
    updateRef(); renderFiles();
  });
  $("#md-ref-reset").addEventListener("click", function () { state.refTouched = false; updateRef(); renderFiles(); $("#md-ref").focus(); });
  $("#matter-clear").addEventListener("click", function () {
    ["md-address", "md-postcode", "md-clients", "md-date", "md-ref", "md-title", "md-tenure"].forEach(function (i) { $("#" + i).value = ""; });
    document.querySelectorAll('input[name="role"]').forEach(function (i) { i.checked = i.value === "seller"; });
    $("#md-date-hint").textContent = ""; state.refTouched = false; updateRef(); renderFiles(); $("#md-address").focus();
  });
  [$("#firm-form"), $("#matter-form")].forEach(function (f) { f.addEventListener("submit", function (e) { e.preventDefault(); }); });

  var input = $("#pdf-input"), drop = $("#drop");
  input.addEventListener("change", function () { addFiles(input.files); input.value = ""; });
  ["dragenter", "dragover"].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add("is-over"); }); });
  ["dragleave", "drop"].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove("is-over"); }); });
  drop.addEventListener("drop", function (e) { if (e.dataTransfer) addFiles(e.dataTransfer.files); });
  $("#files-clear").addEventListener("click", function () { state.files = []; $("#files-msg").textContent = ""; renderFiles(); });

  var list = $("#file-list");
  list.addEventListener("click", function (e) {
    var b = e.target.closest("[data-act]"); if (!b) return;
    var id = +b.getAttribute("data-file");
    if (b.getAttribute("data-act") === "remove") { state.files = state.files.filter(function (f) { return f.id !== id; }); $("#files-msg").textContent = ""; renderFiles(); }
    if (b.getAttribute("data-act") === "download") download(id);
  });
  list.addEventListener("change", function (e) {
    var s = e.target; if (s.tagName !== "SELECT") return;
    var item = state.files.filter(function (f) { return f.id === +s.getAttribute("data-file"); })[0]; if (!item) return;
    var k = s.getAttribute("data-key"), v = s.value;
    if (v) Object.keys(item.map).forEach(function (o) { if (o !== k && item.map[o] === v) { item.map[o] = ""; item.from[o] = "user"; } });
    item.map[k] = v; item.from[k] = "user"; item.open = true;
    renderFiles();
    var again = document.getElementById(s.id); if (again) again.focus();
  });
  list.addEventListener("toggle", function (e) {
    var d = e.target; if (!d.classList || !d.classList.contains("pf-map")) return;
    var item = state.files.filter(function (f) { return f.id === +d.getAttribute("data-file"); })[0]; if (item) item.open = d.open;
  }, true);

  $("#reg-read").addEventListener("click", readRegister);
  $("#reg-text").addEventListener("input", function () { $("#reg-clear").hidden = !$("#reg-text").value.trim(); });
  $("#reg-clear").addEventListener("click", function () { $("#reg-text").value = ""; reg = null; $("#reg-out").innerHTML = ""; regMsg(""); $("#reg-clear").hidden = true; $("#reg-text").focus(); });
  $("#reg-out").addEventListener("click", function (e) { if (e.target.closest("#reg-apply")) applyRegister(); });
  function readRegisterFile(f) {
    if (!f) return;
    var isText = /\.txt$/i.test(f.name) || f.type === "text/plain", isPdf = /\.pdf$/i.test(f.name) || f.type === "application/pdf";
    if (!isText && !isPdf) { regMsg("Choose the official copy as a PDF (or a .txt file of the register)."); return; }
    regMsg("Reading “" + f.name + "” in this tab…");
    f.arrayBuffer().then(function (buf) {
      return isText ? new TextDecoder().decode(buf) : pdfText(buf);
    }).then(function (text) {
      if (!text.trim()) { regMsg("No text could be read from that file. If it is a scanned image, paste the register text instead."); return; }
      $("#reg-text").value = text; readRegister();
    }).catch(function () { regMsg("That file could not be read. Try copying the register text from the PDF and pasting it instead."); });
  }
  $("#reg-file").addEventListener("change", function () { var f = this.files && this.files[0]; this.value = ""; readRegisterFile(f); });

  // Drag and drop. A drag can carry the file itself ("Files") or only a link to it ("text/uri-list"):
  // Chrome's downloads bar and a PDF open in a tab give a link, which a web page is not allowed to read.
  var regPanel = $("#reg-panel");
  var types = function (e) { return e.dataTransfer ? [].slice.call(e.dataTransfer.types || []) : []; };
  var hasFiles = function (e) { return types(e).indexOf("Files") > -1; };
  var hasLink = function (e) { var t = types(e); return !hasFiles(e) && (t.indexOf("text/uri-list") > -1 || t.indexOf("DownloadURL") > -1); };
  var LINK_MSG = "Your browser passed a link to the file, not the file itself (this happens when dragging from the browser's downloads list or a PDF open in a tab). Drag the PDF from your Downloads folder instead, or use “Or choose the PDF”.";
  ["dragenter", "dragover"].forEach(function (ev) { regPanel.addEventListener(ev, function (e) { if (!hasFiles(e) && !hasLink(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = "copy"; regPanel.classList.add("is-over"); }); });
  regPanel.addEventListener("dragleave", function (e) { if (!regPanel.contains(e.relatedTarget)) regPanel.classList.remove("is-over"); });
  regPanel.addEventListener("drop", function (e) {
    regPanel.classList.remove("is-over");
    if (hasLink(e)) { e.preventDefault(); regMsg(LINK_MSG); return; }
    if (!hasFiles(e)) return; // plain text still drops into the paste box as normal
    e.preventDefault();
    if (e.dataTransfer.files.length) readRegisterFile(e.dataTransfer.files[0]); else regMsg(LINK_MSG);
  });
  // Anywhere else, stop the browser opening or downloading a dropped file or link, which would leave the page.
  var textTarget = function (e) { var t = e.target; return t && (t.tagName === "TEXTAREA" || (t.tagName === "INPUT" && /^(text|email)$/.test(t.type))); };
  ["dragover", "drop"].forEach(function (ev) {
    window.addEventListener(ev, function (e) {
      if (e.defaultPrevented || !(hasFiles(e) || hasLink(e) || !textTarget(e))) return;
      e.preventDefault();
      if (ev === "drop") $("#files-msg").textContent = hasLink(e) ? LINK_MSG : "Drop forms on the Forms box, or a title register on the Title register box.";
    });
  });

  loadFirm(); updateRef(); renderFiles();

  /* hook for automated tests */
  window.__PFF = { reg: function () { return reg; }, state: state, values: values, guessMap: guessMap, KNOWN: KNOWN, surname: surname, download: download };
})();
