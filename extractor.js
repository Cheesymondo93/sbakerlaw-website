/* =========================================================
   S Baker Law | Title Register Extractor: the page
   Reads the pasted text or a chosen PDF in this tab, shows each
   detail with its own copy button, and builds the anonymised
   report. Nothing is sent or stored.
   ========================================================= */
(function () {
  "use strict";

  var X = window.SBL_EXTRACT;
  var $ = function (id) { return document.getElementById(id); };
  var form = $("tx-form"), box = $("tx-text"), out = $("tx-out"), msg = $("tx-msg");
  var result = null, source = "", sourceShown = "";

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }

  /* an invented register for the "Try an example" button: no real title, people or property */
  var SAMPLE = [
    "Official copy of register of title",
    "Title number EX654321",
    "Edition date 14.06.2021",
    "– This official copy shows the entries on the register of title on",
    "08 DEC 2026 at 10:15:42.",
    "– This date must be quoted as the \"search from date\" in any official",
    "search application based on this copy.",
    "– The date at the beginning of an entry is the date on which the entry",
    "was made in the register.",
    "– Issued on 08 December 2026.",
    "",
    "A: Property Register",
    "This register describes the land and estate comprised in the title.",
    "EXAMPLESHIRE : NORTH EXAMPLE",
    "1 (14.06.2021) The Leasehold land shown edged with red on the plan of",
    "the above Title filed at the Registry and being Flat 4, Example House,",
    "12 Sample Street, Anytown (AN1 2BC).",
    "2 (14.06.2021) Short particulars of the lease(s) (or under-lease(s))",
    "under which the land is held:",
    "Date : 1 June 2021",
    "Term : 125 years from 1 January 2021",
    "Parties : (1) Example Freeholds Limited",
    "(2) Alice Sample",
    "3 (14.06.2021) The Lease prohibits or restricts alienation.",
    "",
    "B: Proprietorship Register",
    "This register specifies the class of title and identifies the owner. It",
    "contains any entries that affect the right of disposal.",
    "Title absolute",
    "1 (07.09.2024) PROPRIETOR: ROBERT SAMPLE and MARY SAMPLE of Flat 4,",
    "Example House, 12 Sample Street, Anytown AN1 2BC.",
    "2 (07.09.2024) The price stated to have been paid on 23 August 2024 was",
    "£245,000.",
    "3 (07.09.2024) RESTRICTION: No disposition of the registered estate by the",
    "proprietor of the registered estate is to be registered without a written",
    "consent signed by the proprietor for the time being of the Charge dated 23",
    "August 2024 in favour of Example Bank PLC referred to in the Charges",
    "Register.",
    "",
    "C: Charges Register",
    "This register contains any charges and other matters that affect the land.",
    "1 (14.06.2021) The Lease dated 1 June 2021 referred to in the Property",
    "Register contains covenants by the lessee.",
    "2 (07.09.2024) REGISTERED CHARGE dated 23 August 2024.",
    "3 (07.09.2024) Proprietor: EXAMPLE BANK PLC (Co. Regn. No. 00000001) of",
    "1 Example Square, Anytown AN9 9ZZ.",
    "",
    "End of register"
  ].join("\n");

  /* ---------- clipboard ---------- */
  function toast(t) {
    var el = $("toast"); if (!el) return;
    el.textContent = t; el.classList.add("is-visible");
    clearTimeout(toast.t); toast.t = setTimeout(function () { el.classList.remove("is-visible"); }, 2200);
  }
  function copy(text, btn, done) {
    var ok = function () {
      var t = btn.textContent; btn.textContent = "Copied"; btn.classList.add("is-copied");
      toast(done || "Copied");
      setTimeout(function () { btn.textContent = t; btn.classList.remove("is-copied"); }, 2000);
    };
    var fail = function () { toast("Couldn't copy. Please select the text and copy it yourself."); };
    if (navigator.clipboard && window.isSecureContext) { navigator.clipboard.writeText(text).then(ok, fail); return; }
    var ta = document.createElement("textarea");
    ta.value = text; ta.setAttribute("readonly", ""); ta.style.cssText = "position:fixed;opacity:0";
    document.body.appendChild(ta); ta.select();
    try { if (document.execCommand("copy")) ok(); else fail(); } catch (e) { fail(); }
    document.body.removeChild(ta);
  }

  /* ---------- results ---------- */
  var values = {};
  function where(x) {
    if (!x.src) return "";
    return /^[A-C]?\d/.test(x.src) ? "From entr" + (x.src.indexOf(",") > -1 ? "ies " : "y ") + x.src.replace(/, (?=[^,]*$)/, " and ") : "From " + x.src;
  }
  function row(key, label, x, opts) {
    opts = opts || {};
    var state = x.ok ? (x.none ? "is-none" : "") : "is-missing";
    var shown = x.ok ? (x.none ? opts.none || "None" : esc(x.value)) : "Not found";
    if (x.ok && !x.none) values[key] = x.value;
    var note = [where(x), x.note].filter(Boolean).join(". ");
    return '<div class="tx-row ' + state + (opts.main ? " tx-row--main" : "") + '">' +
      "<dt>" + esc(label) + "</dt>" +
      '<dd class="tx-v"><span class="tx-val' + (opts.mono ? " tx-mono" : "") + '">' + shown + "</span>" + (note ? '<span class="tx-src">' + esc(note) + "</span>" : "") + "</dd>" +
      '<dd class="tx-c">' + (x.ok && !x.none ? '<button type="button" class="copy-btn" data-copy-key="' + key + '" aria-label="Copy the ' + esc(label.toLowerCase()) + '">Copy</button>' : "") + "</dd></div>";
  }

  function render(r) {
    values = {};
    var tenure = r.tenure ? r.tenure.charAt(0).toUpperCase() + r.tenure.slice(1) + " title" + (r.cls ? ", title " + r.cls : "") : "Tenure not found";
    var missing = ["titleNo", "ocDate", "ocTime", "proprietor", "address", "lease", "authority"].filter(function (k) { return !r[k].ok; }).length +
      r.charges.filter(function (c) { return !c.wording.ok; }).length + (r.chargeSummary.ok ? 0 : 1);
    $("tx-sum").textContent = tenure + ". " + (missing ? missing + (missing === 1 ? " detail was" : " details were") + " not found; check the register for " + (missing === 1 ? "it" : "them") + "." : "Every detail was found. Check each one against the register before using it.");

    $("tx-list").innerHTML =
      row("titleNo", "Title number", r.titleNo, { mono: true }) +
      row("ocDate", "Official copy date", r.ocDate) +
      row("ocTime", "Official copy time", r.ocTime, { mono: true }) +
      row("proprietor", "Registered proprietor", r.proprietor) +
      row("address", "Property address", r.address) +
      row("lease", "Lease date", r.lease, { none: "None (freehold)" }) +
      row("authority", "Local authority", r.authority);

    var ch = '<h3 class="tx-h3">Charges</h3>';
    if (!r.charges.length) {
      ch += '<dl class="tx-list">' + row("charges", "Registered charges", r.chargeSummary.ok ? { ok: true, none: true, value: "", src: r.chargeSummary.src, note: "No registered charge entries were found." } : r.chargeSummary, { none: "None" }) + "</dl>";
    } else {
      r.charges.forEach(function (c, i) {
        var n = i + 1;
        ch += '<div class="tx-charge"><p class="tx-charge__h">Charge ' + n + (r.charges.length > 1 ? " of " + r.charges.length : "") + " <span>entries " + esc(c.entries.join(", ")) + "</span></p>" +
          '<dl class="tx-list">' +
          row("ch" + n + "w", "For the contract", c.wording, { main: true }) +
          row("ch" + n + "l", "In favour of", c.lender) +
          row("ch" + n + "d", "Dated", c.date) +
          "</dl></div>";
      });
    }
    if (r.otherCharges.length) ch += '<p class="tx-other">' + (r.otherCharges.length === 1 ? "Entry " : "Entries ") + esc(r.otherCharges.join(", ")) + " mention" + (r.otherCharges.length === 1 ? "s" : "") + " a charge but " + (r.otherCharges.length === 1 ? "is" : "are") + " not a registered charge (for example a notice of an equitable charge), so " + (r.otherCharges.length === 1 ? "it is" : "they are") + " not listed above. Check whether " + (r.otherCharges.length === 1 ? "it needs" : "they need") + " dealing with.</p>";
    $("tx-charges").innerHTML = ch;

    $("tx-report-text").value = X.anonymise(r, source);
  }

  out.addEventListener("click", function (e) {
    var b = e.target.closest("[data-copy-key]");
    if (b) { var v = values[b.getAttribute("data-copy-key")]; if (v) copy(v, b, "Copied: " + (v.length > 48 ? v.slice(0, 46) + "…" : v)); }
  });
  $("tx-copy-all").addEventListener("click", function (e) { if (result) copy(X.copyAll(result), e.currentTarget, "All details copied. Anything not found is marked [not found]."); });
  $("tx-report-copy").addEventListener("click", function (e) { copy($("tx-report-text").value, e.currentTarget, "Report copied. Read it through before sending."); });

  /* ---------- reading the input ---------- */
  function read() {
    var text = box.value;
    if (!text.trim()) return "Paste the register, or open its PDF, first.";
    if (!X || !window.SBL_REGISTER) return "The register reader could not be loaded. Please refresh the page.";
    var r = X.extract(text);
    var any = r.titleNo.ok || r.proprietor.ok || r.address.ok || r.meta.hasA || r.meta.hasB || r.meta.hasC;
    if (!any) return "Nothing recognisable was found. Check that the whole official copy was pasted, including the A, B and C registers.";
    result = r;
    return "";
  }

  var steps = window.Steps(form, {
    results: out,
    validate: function () { var err = read(); if (err) out.hidden = true; return err; },
    summary: function () { return (sourceShown || "Pasted text") + (result ? " · " + result.meta.entries + " entries read" : ""); },
    onComplete: function () { if (result) render(result); }
  });
  function go() {
    msg.textContent = "";
    var btn = form.querySelector(".step__next");
    if (form.querySelector(".step").getAttribute("data-state") !== "open") { var c = form.querySelector(".step__change"); if (c) c.click(); }
    setTimeout(function () { (form.querySelector(".step__next") || btn).click(); }, 0);
  }

  box.addEventListener("input", function () { $("tx-clear").hidden = !box.value.trim(); source = "pasted text"; sourceShown = ""; });
  $("tx-clear").addEventListener("click", function () {
    box.value = ""; result = null; source = ""; sourceShown = ""; msg.textContent = ""; $("tx-clear").hidden = true;
    steps.restart(); box.focus();
  });
  $("tx-sample").addEventListener("click", function () {
    box.value = SAMPLE; source = "the example register"; sourceShown = "Example register"; $("tx-clear").hidden = false; go();
  });

  /* ---------- PDFs, read with the PDF reader that ships with this site ---------- */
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
        var n = pdf.numPages; pdf.destroy();
        var text = cs.map(function (c) {
          var s = "", lastY = null;
          c.items.forEach(function (it) {
            if (!("str" in it)) return;
            var y = it.transform ? Math.round(it.transform[5]) : null;
            if (lastY !== null && y !== null && Math.abs(y - lastY) > 2 && !/\n$/.test(s)) s += "\n";
            else if (lastY !== null && s && !/[\s\n]$/.test(s) && it.str && !/^\s/.test(it.str)) s += " ";
            s += it.str; if (it.hasEOL) s += "\n";
            lastY = y;
          });
          return s;
        }).join("\n");
        return { text: text, pages: n };
      });
    });
  }
  function readFile(f) {
    if (!f) return;
    var isText = /\.txt$/i.test(f.name) || f.type === "text/plain", isPdf = /\.pdf$/i.test(f.name) || f.type === "application/pdf";
    if (!isText && !isPdf) { msg.textContent = "Choose the official copy as a PDF (or a .txt file of the register)."; return; }
    msg.textContent = "Reading “" + f.name + "” in this tab…";
    f.arrayBuffer().then(function (buf) {
      return isText ? { text: new TextDecoder().decode(buf), pages: 0 } : pdfText(buf);
    }).then(function (r) {
      if (!r.text.trim()) { msg.textContent = "No text could be read from that file. If it is a scanned image, copy the register text and paste it instead."; return; }
      box.value = r.text; $("tx-clear").hidden = false;
      source = isPdf ? "PDF, " + r.pages + " page" + (r.pages === 1 ? "" : "s") : "text file";
      sourceShown = f.name;
      go();
    }).catch(function () { msg.textContent = "That file could not be read. Try copying the register text from the PDF and pasting it instead."; });
  }
  $("tx-file").addEventListener("change", function () { var f = this.files && this.files[0]; this.value = ""; readFile(f); });

  // Drag and drop. Chrome's downloads list and a PDF open in a tab pass a link, which a page cannot read.
  var drop = $("tx-drop");
  var types = function (e) { return e.dataTransfer ? [].slice.call(e.dataTransfer.types || []) : []; };
  var hasFiles = function (e) { return types(e).indexOf("Files") > -1; };
  var hasLink = function (e) { var t = types(e); return !hasFiles(e) && (t.indexOf("text/uri-list") > -1 || t.indexOf("DownloadURL") > -1); };
  var LINK = "Your browser passed a link to the file, not the file itself (this happens when dragging from the downloads list or a PDF open in a tab). Drag the PDF from your Downloads folder instead, or use “Open the PDF”.";
  ["dragenter", "dragover"].forEach(function (ev) { drop.addEventListener(ev, function (e) { if (!hasFiles(e) && !hasLink(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = "copy"; drop.classList.add("is-over"); }); });
  drop.addEventListener("dragleave", function (e) { if (!drop.contains(e.relatedTarget)) drop.classList.remove("is-over"); });
  drop.addEventListener("drop", function (e) {
    drop.classList.remove("is-over");
    if (hasLink(e)) { e.preventDefault(); msg.textContent = LINK; return; }
    if (!hasFiles(e)) return; // dropped text goes into the box as normal
    e.preventDefault();
    if (e.dataTransfer.files.length) readFile(e.dataTransfer.files[0]); else msg.textContent = LINK;
  });
  // Elsewhere on the page, stop the browser opening a dropped file, which would leave the page.
  ["dragover", "drop"].forEach(function (ev) {
    window.addEventListener(ev, function (e) {
      if (e.defaultPrevented || !(hasFiles(e) || hasLink(e))) return;
      e.preventDefault();
      if (ev === "drop") msg.textContent = "Drop the PDF on the register box.";
    });
  });

  /* hook for automated tests */
  window.__TX = { result: function () { return result; }, values: function () { return values; } };
})();
