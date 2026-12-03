/* =========================================================
   Example enquiries builder
   Reads a pasted title register and the answers given, then
   drafts example enquiries. Everything happens in this tab:
   nothing is uploaded, sent or saved, even to local storage.
   ========================================================= */
(function () {
  "use strict";

  var D = window.ENQ_DATA;
  var form = document.getElementById("enq-form");
  if (!D || !form) return;

  var regBox = document.getElementById("enq-register");
  var found = document.getElementById("enq-found");
  var doc = document.getElementById("enq-doc");
  var out = document.getElementById("enq-out");

  var findings = [];      /* from the register */
  var skipped = {};       /* register findings the user unticked */
  var dropped = {};       /* enquiries unticked in the draft */
  var edited = {};        /* enquiry wording changed in the draft */
  var own = [];           /* enquiries typed in by the user */
  var reg = null;         /* last parse result */

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function tenure() { var r = form.querySelector("input[name=tenure]:checked"); return r ? r.value : "free"; }
  function isLease() { return tenure() !== "free"; }

  /* =========================================================
     Title register: split into registers and numbered entries
     ========================================================= */
  var SECTION = /(?:^|\n)[ \t]*([ABC])[ \t]*[:.\-–][ \t]*(Property|Proprietorship|Charges)[ \t]+Register/gi;

  function splitEntries(letter, body) {
    var lines = body.split("\n"), entries = [], pre = [], cur = null, last = 0;
    lines.forEach(function (line) {
      var m = /^\s*(\d{1,3})(?:\s+|\s*$)(.*)$/.exec(line);
      var n = m ? parseInt(m[1], 10) : 0;
      if (m && (cur ? n === last + 1 : n < 200)) {
        cur = { sec: letter, n: n, text: m[2] };
        entries.push(cur);
        last = n;
      } else if (cur) {
        cur.text += " " + line.trim();
      } else if (line.trim()) {
        pre.push(line.trim());
      }
    });
    entries.forEach(function (e) { e.text = e.text.replace(/\s+/g, " ").trim(); });
    if (!entries.length && pre.length) entries.push({ sec: letter, n: 0, text: pre.join(" "), whole: true });
    return { entries: entries, pre: pre.join(" ") };
  }

  function parse(text) {
    text = String(text || "").replace(/\r\n?/g, "\n").replace(/[ \t]/g, " ");
    var res = { titleNo: "", cls: "", owners: 0, entries: [], pre: "" };
    if (!text.trim()) return res;
    var t = /Title\s+number\s*:?\s*([A-Z]{0,3}\s?\d{1,8})\b/i.exec(text);
    if (t) res.titleNo = t[1].replace(/\s/g, "").toUpperCase();

    var marks = [], m;
    SECTION.lastIndex = 0;
    while ((m = SECTION.exec(text))) marks.push({ letter: m[1].toUpperCase(), at: m.index, end: SECTION.lastIndex });
    if (!marks.length) {
      var s = splitEntries("", text);
      res.entries = s.entries; res.pre = s.pre;
    } else {
      marks.forEach(function (mk, i) {
        var body = text.slice(mk.end, i + 1 < marks.length ? marks[i + 1].at : text.length);
        var s = splitEntries(mk.letter, body);
        res.entries = res.entries.concat(s.entries);
        res.pre += " " + s.pre;
      });
    }
    var all = res.pre + " " + res.entries.map(function (e) { return e.text; }).join(" ");
    var c = /title\s+(absolute|possessory|good\s+leasehold|qualified)/i.exec(all);
    if (c) res.cls = c[1].toLowerCase().replace(/\s+/, " ");
    res.entries.forEach(function (e) {
      var p = /^(?:\([^)]*\)\s*)?PROPRIETORS?\s*:\s*(.+)$/i.exec(e.text);
      if (p && e.sec !== "C") res.owners += p[1].split(/\s+of\s+/i)[0].split(/\s+and\s+|,\s*(?=[A-Z]{2,})/).filter(Boolean).length;
    });
    return res;
  }

  function refOf(e) {
    if (e.whole) return e.sec ? e.sec + " register" : "the pasted entry";
    return e.sec ? e.sec + e.n : "entry " + e.n;
  }
  function entryWord(e) { return e.whole ? "The pasted entry" : "Entry " + refOf(e); }

  /* years left on a lease, from "125 years from 1 January 1990" */
  function leaseLeft(text) {
    var m = /(\d{2,4})\s+years\s+(?:from|commencing\s+on|starting\s+on)\s+(?:and\s+including\s+)?(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]+)\s+(\d{4})/i.exec(text);
    if (!m) return null;
    var start = new Date(m[2] + " " + m[3] + " " + m[4]);
    if (isNaN(start)) return null;
    var end = new Date(start); end.setFullYear(end.getFullYear() + parseInt(m[1], 10));
    var left = (end - new Date()) / (365.25 * 864e5);
    return { term: m[1], from: m[2] + " " + m[3] + " " + m[4], left: Math.max(0, Math.floor(left)) };
  }

  /* each entry is checked against familiar register wording */
  function classify(r) {
    var list = [], prevCharge = false;
    function add(e, kind, label, text, info) {
      list.push({ id: "r-" + refOf(e) + "-" + kind, ref: refOf(e), label: label, text: text, info: !!info, excerpt: e.text.replace(/^\([^)]*\)\s*/, "") });
    }
    r.entries.forEach(function (e) {
      var x = e.text, W = entryWord(e), hit = false;
      if (/^(?:\([^)]*\)\s*)?(?:PROPRIETORS?|BENEFICIARY)\s*:/i.test(x)) return; /* names attached to the entry above */
      if (/^unless\s+otherwise\s+mentioned\s+the\s+title\s+includes/i.test(x)) { list.push({ quiet: true }); return; } /* standard leasehold wording */
      if (/price\s+(?:stated\s+to\s+have\s+been\s+)?paid/i.test(x) && x.length < 220) return;
      var noCopy = /(?:neither|not|nor)\b[^.]{0,120}\b(?:produced|supplied|furnished)|no\s+(?:certified\s+)?copy|copy[^.]{0,60}not\s+(?:been\s+)?(?:held|filed|retained|available)/i.test(x);

      if (/restriction/i.test(x) || (e.sec === "B" && /no\s+disposition/i.test(x))) {
        hit = true;
        if (/no\s+disposition\s+by\s+a\s+sole\s+proprietor/i.test(x)) {
          add(e, "forma", "Restriction (Form A)", W + " is a Form A restriction. Please confirm how it will be complied with on completion, for example by a second trustee joining in the transfer to receive the purchase money" + (r.owners === 1 ? ", given that only one proprietor is registered." : "."));
        } else if (/charge\s+dated|proprietor\s+for\s+the\s+time\s+being\s+of\s+the\s+charge/i.test(x)) {
          add(e, "lender", "Restriction (lender's consent)", W + " requires the consent of a chargee. Please confirm the charge it refers to will be redeemed on completion and the restriction removed with it, or that the chargee's consent will be supplied.");
        } else if (/certificate|consent|deed\s+of\s+covenant/i.test(x)) {
          add(e, "cert", "Restriction (certificate or consent)", W + " requires a certificate or consent before a transfer can be registered. Please confirm who gives it, the fee and the likely timescale, and that the seller will supply it on completion.");
        } else {
          add(e, "restr", "Restriction", W + " is a restriction. Please explain how it will be complied with or removed on completion.");
        }
      }
      if (/\bcaution\b|\binhibition\b/i.test(x)) {
        hit = true;
        add(e, "caution", "Caution or inhibition", W + " is a caution or inhibition. Please explain it and confirm it will be removed before completion.");
      }
      if (/bankrupt|pending\s+action|creditors?['’]?\s+notice|writ\s+or\s+order/i.test(x)) {
        hit = true;
        add(e, "insolv", "Pending action or bankruptcy entry", W + " appears to protect a claim or bankruptcy proceedings against an owner. Please explain it and confirm how it will be cancelled before exchange.");
      }
      if (/home\s+rights|matrimonial\s+homes|family\s+law\s+act/i.test(x)) {
        hit = true;
        add(e, "home", "Home rights notice", W + " protects home rights. Please confirm the person who has them will sign the contract to release them and that the notice will be cancelled before completion.");
      } else if (/unilateral\s+notice|agreed\s+notice|\bnotice\s+of\s+(?:an?\s+)?(?:option|estate\s+contract|equitable)/i.test(x)) {
        hit = true;
        add(e, "notice", "Notice", "Please explain the interest protected by " + W.charAt(0).toLowerCase() + W.slice(1) + " and confirm it will be removed before completion, with evidence of removal or the application needed to cancel it.");
      }
      if (e.sec !== "B" && (/registered\s+charge/i.test(x) || /\bcharge\s+dated\b[^.]*\bto\s+secure/i.test(x)) && !/restriction/i.test(x)) {
        hit = true;
        add(e, "charge", "Registered charge", "Please confirm the charge at " + W.charAt(0).toLowerCase() + W.slice(1) + " will be redeemed on completion, and that you will give the usual undertaking to discharge it and send evidence of discharge.");
      }
      if (/covenant/i.test(x) && !/benefit\s+of[^.]*covenant/i.test(x) && !(e.sec === "B" && /indemnity/i.test(x))) {
        hit = true;
        add(e, "cov", noCopy ? "Covenants, deed not produced" : "Covenants",
          noCopy ? W + " refers to covenants in a deed that was not produced on first registration. Please confirm whether a copy is now held. If not, please confirm the seller will provide indemnity insurance against the unknown covenants at their own cost."
                 : "Please confirm the seller is not aware of any breach of the covenants in " + W.charAt(0).toLowerCase() + W.slice(1) + ", and that any consent they require for works to the property was obtained.");
      } else if (noCopy) {
        hit = true;
        add(e, "nocopy", "Deed not produced", W + " refers to a deed that was not produced to HM Land Registry. Please confirm whether a copy is held and, if not, whether the seller will provide indemnity insurance.");
      }
      if (e.sec === "B" && /indemnity/i.test(x) && /covenant/i.test(x)) {
        hit = true;
        add(e, "indem", "Indemnity covenant", "The transfer to the buyer will need to repeat the indemnity covenant at " + refOf(e) + ".", true);
      }
      if (/rentcharge|rent\s*charge/i.test(x)) {
        hit = true;
        add(e, "rent", "Rentcharge", W + " refers to a rentcharge. Please confirm whether it is still paid, to whom and how much, supply recent receipts, and confirm whether it will be redeemed before completion.");
      }
      if (/chancel/i.test(x)) {
        hit = true;
        add(e, "chancel", "Chancel repair", W + " refers to chancel repair liability. Please give details and confirm whether the seller will provide indemnity insurance.");
      }
      if (/mines\s+and\s+minerals|minerals[^.]{0,40}except/i.test(x)) {
        hit = true;
        add(e, "min", "Mines and minerals excepted", W + " shows the mines and minerals are excepted from the title. Please confirm whether the seller knows of any mining, mineral working or notice of entry affecting the property.");
      }
      if (/(?:benefit\s+of|together\s+with)[^.]*\b(?:right|easement|way)/i.test(x) || /rights?\s+granted/i.test(x)) {
        hit = true;
        add(e, "benefit", "Rights benefiting the property", W + " gives the property the benefit of rights over other land. Please confirm they have been used without dispute, and whether the seller pays towards the upkeep of the land they are used over.");
      }
      if (/(?:excepted\s+and\s+reserved|reserv(?:ed|ing|ation))/i.test(x) && !/mines\s+and\s+minerals/i.test(x) || /subject\s+to[^.]*\b(?:rights?|easements?)\b/i.test(x)) {
        hit = true;
        add(e, "reserved", "Rights over the property", W + " refers to rights over the property for the benefit of others. Please confirm whether anyone uses them, and give details of any maintenance arrangement or dispute.");
      }
      var ll = leaseLeft(x);
      if (ll || /short\s+particulars/i.test(x) || (/\blease\b|\bunderlease\b/i.test(x) && /dated/i.test(x) && !/unless\s+otherwise\s+mentioned/i.test(x))) {
        if (e.sec === "A" || /short\s+particulars/i.test(x) || ll) {
          hit = true;
          if (ll) {
            var tight = ll.left < 90;
            add(e, "term", "Lease term", "The lease runs for " + ll.term + " years from " + ll.from + ", leaving about " + ll.left + " years." + (tight ? " That is short enough to affect some lenders and the cost of an extension." : ""), true);
            if (tight) add(e, "short", "Short lease", "The lease has about " + ll.left + " years left. Please confirm whether the seller has served, or will serve before completion, a notice claiming a lease extension, and whether the benefit of the notice will be assigned to the buyer.");
          } else if (e.sec === "C" && !isLease()) {
            add(e, "leasepart", "Lease affecting the property", "Please supply a copy of the lease referred to in " + W.charAt(0).toLowerCase() + W.slice(1) + ", and confirm any rent received and any obligations it places on the owner.");
          }
        }
      }
      if (!hit) list.push({ quiet: true });
    });
    if (r.cls && r.cls !== "absolute") {
      list.unshift({ id: "r-class", ref: "B", label: "Title " + r.cls, text: "The title is registered with " + r.cls + " title. Please explain why absolute title has not been granted and confirm whether the seller will provide title indemnity insurance.", excerpt: "" });
    }
    return list;
  }

  function readRegister() {
    reg = parse(regBox.value);
    var all = classify(reg);
    findings = all.filter(function (f) { return !f.quiet; });
    var quiet = all.length - findings.length;
    found.innerHTML = "";
    if (!regBox.value.trim()) return;

    var head = el("p", "enq-found__head");
    var bits = [];
    if (reg.titleNo) bits.push("Title " + reg.titleNo);
    if (reg.cls) bits.push(reg.cls.charAt(0).toUpperCase() + reg.cls.slice(1) + " title");
    bits.push(reg.entries.length + (reg.entries.length === 1 ? " entry read" : " entries read"));
    if (quiet) bits.push(quiet + " with nothing to ask");
    head.textContent = bits.join(" · ");
    found.appendChild(head);

    if (!findings.length) {
      found.appendChild(el("p", "enq-found__none", reg.entries.length ? "Nothing in these entries needs an enquiry from the patterns this page knows. Check the full register yourself." : "No numbered entries were found. Try pasting the register with its entry numbers."));
      return;
    }
    var ul = el("ul", "enq-found__list");
    findings.forEach(function (f) {
      var li = el("li", f.info ? "is-info" : "");
      var top = el("div", "enq-found__top");
      if (f.info) {
        top.appendChild(el("span", "enq-tag", "Note"));
      } else {
        var cb = el("input");
        cb.type = "checkbox"; cb.checked = !skipped[f.id];
        cb.setAttribute("aria-label", "Ask about " + f.ref + ", " + f.label);
        cb.className = "enq-found__cb";
        cb.addEventListener("change", function () { skipped[f.id] = !cb.checked; });
        top.appendChild(cb);
      }
      top.appendChild(el("span", "enq-ref", f.ref));
      top.appendChild(el("span", "enq-found__label", f.label));
      li.appendChild(top);
      if (f.info) li.appendChild(el("p", "enq-found__text", f.text));
      else if (f.excerpt) li.appendChild(el("p", "enq-found__text", f.excerpt.length > 150 ? f.excerpt.slice(0, 147) + "…" : f.excerpt));
      ul.appendChild(li);
    });
    found.appendChild(ul);
  }

  var readTimer;
  regBox.addEventListener("input", function () { clearTimeout(readTimer); readTimer = setTimeout(readRegister, 250); });
  document.getElementById("enq-sample").addEventListener("click", function () {
    regBox.value = D.sample; skipped = {}; readRegister(); regBox.focus();
  });
  document.getElementById("enq-clear").addEventListener("click", function () {
    regBox.value = ""; skipped = {}; readRegister(); regBox.focus();
    form.dispatchEvent(new Event("input"));
  });

  /* =========================================================
     Show leasehold-only questions
     ========================================================= */
  function applyShow() {
    var t = tenure();
    form.querySelectorAll("[data-show]").forEach(function (n) {
      var rule = n.getAttribute("data-show");
      var on = rule === "lease" ? t !== "free" : rule === "sof" ? t === "sof" : rule === "lease-only" ? t === "lease" : true;
      n.hidden = !on;
    });
  }
  form.addEventListener("change", applyShow);
  applyShow();

  /* =========================================================
     The draft
     ========================================================= */
  function collect() {
    var by = {};
    D.groups.forEach(function (g) { by[g[0]] = []; });
    findings.forEach(function (f) {
      if (!f.info && !skipped[f.id]) by.title.push({ id: f.id, text: f.text, ref: f.ref });
    });
    form.querySelectorAll("input[name=q]:checked").forEach(function (i) {
      var it = D.items[i.value];
      if (!it || !visibleInput(i)) return;
      if (i.value === "l_short" && findings.some(function (f) { return /-short$/.test(f.id) && !skipped[f.id]; })) return;
      by[it[0]].push({ id: i.value, text: it[1] });
    });
    own.forEach(function (o) { by.own.push(o); });
    return by;
  }
  function visibleInput(i) {
    for (var n = i; n && n !== form; n = n.parentElement) if (n.hidden) return false;
    return true;
  }

  function today() { return new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }); }
  function headVals() {
    return {
      prop: form.elements.h_prop.value.trim(),
      our: form.elements.h_our.value.trim(),
      their: form.elements.h_their.value.trim()
    };
  }

  function render() {
    var by = collect(), h = headVals();
    doc.innerHTML = "";
    var head = el("div", "enq-head");
    head.appendChild(el("p", "enq-head__title", "Additional enquiries before contract"));
    var dl = el("dl", "enq-head__meta");
    function row(k, v) { if (!v) return; dl.appendChild(el("dt", "", k)); dl.appendChild(el("dd", "", v)); }
    row("Property", h.prop);
    row("Title number", reg && reg.titleNo);
    row("Our reference", h.our);
    row("Your reference", h.their);
    row("Date", today());
    head.appendChild(dl);
    head.appendChild(el("p", "enq-head__lead", "Raised on behalf of the buyer. Please reply to each enquiry, confirming where a reply comes from the seller's own knowledge."));
    doc.appendChild(head);

    var any = false, gl = el("ol", "enq-groups");
    D.groups.forEach(function (g) {
      var items = by[g[0]];
      if (!items.length) return;
      any = true;
      var gli = el("li", "enq-g");
      gli.appendChild(el("h3", "enq-g__h", g[1]));
      var ol = el("ol", "enq-items");
      items.forEach(function (it) {
        var li = el("li", "enq-i");
        li.setAttribute("data-id", it.id);
        if (dropped[it.id]) li.classList.add("is-off");
        var cb = el("input", "enq-i__keep");
        cb.type = "checkbox"; cb.checked = !dropped[it.id];
        cb.setAttribute("aria-label", "Include this enquiry");
        cb.addEventListener("change", function () { dropped[it.id] = !cb.checked; li.classList.toggle("is-off", !cb.checked); number(); });
        var n = el("span", "enq-i__n");
        var p = el("p", "enq-i__t", edited[it.id] != null ? edited[it.id] : it.text);
        p.contentEditable = "true";
        p.spellcheck = true;
        p.setAttribute("role", "textbox");
        p.setAttribute("aria-label", "Enquiry wording");
        p.addEventListener("input", function () { edited[it.id] = p.textContent; });
        p.addEventListener("paste", function (e) {
          e.preventDefault();
          var t = (e.clipboardData || window.clipboardData).getData("text");
          document.execCommand("insertText", false, t);
        });
        li.appendChild(cb); li.appendChild(n); li.appendChild(p);
        if (it.ref) li.appendChild(el("span", "enq-i__src", "From register entry " + it.ref));
        ol.appendChild(li);
      });
      gli.appendChild(ol);
      gl.appendChild(gli);
    });
    if (any) doc.appendChild(gl);
    else doc.appendChild(el("p", "enq-empty", "Nothing ticked yet, so there is nothing to ask. Change an answer above, or add your own enquiry below."));
    number();
  }

  /* numbers follow the kept enquiries only, 1.1, 1.2, 2.1… */
  function number() {
    var gi = 0;
    doc.querySelectorAll(".enq-g").forEach(function (g) {
      var kept = g.querySelectorAll(".enq-i:not(.is-off)");
      var h = g.querySelector(".enq-g__h");
      g.classList.toggle("is-off", !kept.length);
      if (kept.length) gi++;
      h.setAttribute("data-n", kept.length ? gi : "");
      var ii = 0;
      g.querySelectorAll(".enq-i").forEach(function (li) {
        li.querySelector(".enq-i__n").textContent = li.classList.contains("is-off") ? "" : gi + "." + (++ii);
      });
    });
  }

  function asText() {
    var h = headVals(), lines = ["ADDITIONAL ENQUIRIES BEFORE CONTRACT", ""];
    if (h.prop) lines.push("Property: " + h.prop);
    if (reg && reg.titleNo) lines.push("Title number: " + reg.titleNo);
    if (h.our) lines.push("Our reference: " + h.our);
    if (h.their) lines.push("Your reference: " + h.their);
    lines.push("Date: " + today(), "", doc.querySelector(".enq-head__lead").textContent);
    doc.querySelectorAll(".enq-g:not(.is-off)").forEach(function (g) {
      lines.push("", g.querySelector(".enq-g__h").getAttribute("data-n") + " " + g.querySelector(".enq-g__h").textContent.toUpperCase());
      g.querySelectorAll(".enq-i:not(.is-off)").forEach(function (li) {
        lines.push("", li.querySelector(".enq-i__n").textContent + " " + li.querySelector(".enq-i__t").textContent.replace(/\s+/g, " ").trim());
      });
    });
    return lines.join("\n");
  }

  function toast(msg) {
    var t = document.getElementById("toast");
    if (!t) return;
    t.textContent = msg; t.classList.add("is-visible");
    clearTimeout(toast.timer);
    toast.timer = setTimeout(function () { t.classList.remove("is-visible"); }, 2200);
  }

  document.getElementById("enq-copy").addEventListener("click", function () {
    var text = asText();
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast("Enquiries copied"); }, function () { toast("Couldn't copy. Please select the text and copy it."); });
    } else toast("Couldn't copy in this browser. Please select the text and copy it.");
  });
  document.getElementById("enq-print").addEventListener("click", function () { window.print(); });

  var ownBox = document.getElementById("enq-own-text");
  document.getElementById("enq-own-add").addEventListener("click", function () {
    var v = ownBox.value.replace(/\s+/g, " ").trim();
    if (!v) { ownBox.focus(); return; }
    own.push({ id: "own-" + Date.now(), text: v });
    ownBox.value = "";
    render();
  });

  /* =========================================================
     Steps
     ========================================================= */
  function checkedSummary(step) {
    var names = [];
    step.querySelectorAll("input[type=checkbox]:checked").forEach(function (i) {
      if (visibleInput(i)) names.push(i.parentNode.querySelector("span").textContent.trim());
    });
    if (!names.length) return null;
    return names.length > 3 ? names.slice(0, 2).join(" · ") + " and " + (names.length - 2) + " more" : names.join(" · ");
  }

  var steps = window.Steps ? window.Steps(form, {
    results: out,
    finish: "Draft the enquiries",
    summary: function (step) {
      if (step.contains(regBox)) {
        if (!regBox.value.trim()) return "Not pasted";
        var asks = findings.filter(function (f) { return !f.info && !skipped[f.id]; }).length;
        return (reg && reg.titleNo ? reg.titleNo + " · " : "") + (reg ? reg.entries.length : 0) + " entries read · " + asks + (asks === 1 ? " enquiry" : " enquiries");
      }
      if (step.querySelector("input[name=q]")) return checkedSummary(step);
      return null;
    },
    onComplete: render
  }) : null;

  form.addEventListener("change", function () { if (steps && steps.isComplete()) render(); });
  form.addEventListener("input", function (e) { if (steps && steps.isComplete() && e.target.name && e.target.name.indexOf("h_") === 0) render(); });
  form.addEventListener("submit", function (e) { e.preventDefault(); });

  /* exposed for testing in the console only; nothing leaves the page */
  window.ENQ_TOOL = { parse: parse, classify: classify };
})();
