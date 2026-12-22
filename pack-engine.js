/* =========================================================
   Contract pack engine: fills Word (.docx) templates from the
   details in a title register, in the browser. Reads the plain
   bracketed instructions people type into their own precedents,
   such as [CLIENT 1 NAME IN CAPS LOCK] or [IF REGISTERED CHARGE,
   "Yes"], and leaves every other word and all formatting alone.
   Anything without a value stays in the document, highlighted.
   Needs zip-lite.js, register-parse.js and register-extract.js.
   Exposes window.SBL_PACK. No network, nothing stored.
   ========================================================= */
(function () {
  "use strict";
  var Z = window.SBL_ZIP;
  var W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  var MC = "http://schemas.openxmlformats.org/markup-compatibility/2006";
  var XML_NS = "http://www.w3.org/XML/1998/namespace";
  var MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  var PART = /^word\/(document|header\d*|footer\d*)\.xml$/;
  var MONTHS = "January|February|March|April|May|June|July|August|September|October|November|December";
  var TYPED_DATE = "\\d{1,2}(?:st|nd|rd|th)?\\s+(?:" + MONTHS + ")\\s+\\d{4}";

  var LABELS = {
    clients: "Sellers' names", all: "“All” or “both”", surname: "Sellers' surname", sellerAddr: "Sellers' address",
    propAddr: "Property address", regAddr: "Address as on the register", firstLine: "First line of the address",
    titleNo: "Title number", ocTime: "Time of the official copy", ocDate: "Date of the official copy", lease: "Lease date",
    price: "Purchase price", ref: "File reference", sol: "Buyer's solicitor", today: "Date of the documents",
    lender: "Lender", chargeDate: "Date of the charge", charge: "Registered charge wording"
  };

  /* =========================================================
     Values from the register
     ========================================================= */
  function squash(s) { return String(s || "").replace(/\s+/g, " ").trim(); }
  function same(a, b) { var k = function (s) { return String(s || "").toLowerCase().replace(/[^a-z0-9]/g, ""); }; return k(a) === k(b); }
  var COMPANY = /\b(limited|ltd|plc|llp|company|association|society|council|trust(?:ees)?|cic)\b/i;

  function surnameOf(names) {
    var out = [];
    names.forEach(function (n) {
      n = window.SBL_REGISTER.nameCase(squash(n).replace(/\s*\([^)]*\)/g, ""));
      var s = COMPANY.test(n) ? n : n.split(" ").pop();
      if (s && !out.some(function (o) { return same(o, s); })) out.push(s);
    });
    return join(out);
  }
  function join(list) {
    return list.length < 2 ? list.join("") : list.slice(0, -1).join(", ") + " and " + list[list.length - 1];
  }
  function firstLine(addr) {
    var bits = String(addr || "").split(/\s*,\s*/).filter(Boolean);
    if (!bits.length) return "";
    // "Flat 4" or a bare house number is not a line on its own, so the next part goes with it
    var part = /^(?:(?:flat|apartment|apt|unit|maisonette|room|studio|plot)\b.*|\d+[A-Za-z]?|(?:ground|first|second|third|top|upper|lower|basement|garden)\b.*(?:flat|floor|maisonette))$/i.test(bits[0]);
    return bits.slice(0, part ? 2 : 1).join(", ");
  }
  function bracketless(s) { return squash(s).replace(/,?\s*\(\s*([A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2})\s*\)/i, " $1"); }

  /* Each value comes back with where it was read, or an explanation of why it is blank */
  function fromRegister(text) {
    var r = window.SBL_EXTRACT.extract(text), P = r._private, sum = P.sum;
    var out = { register: r, notes: {}, v: {} }, v = out.v, n = out.notes;
    var entry = function (x) { return !x.src ? "" : /^[A-C]?\d/.test(x.src) ? "Entry " + x.src : "From " + x.src; };
    var put = function (key, value, note) { v[key] = value || ""; n[key] = note || ""; };

    put("titleNo", r.titleNo.value, r.titleNo.ok ? entry(r.titleNo) : r.titleNo.note);
    put("ocTime", r.ocTime.value, r.ocTime.ok ? entry(r.ocTime) : r.ocTime.note);
    put("ocDate", r.ocDate.value, r.ocDate.ok ? entry(r.ocDate) : r.ocDate.note);
    put("lease", r.lease.value, r.lease.ok ? [entry(r.lease), r.lease.note].filter(Boolean).join(". ") : r.lease.note);

    // the property: once as printed, with the postcode in brackets, and once as an ordinary address
    var plain = r.address.value, printed = plain;
    if (sum.address) {
      var e = P.entries.filter(function (x) { return (x.sec || "") + (x.n || "") === sum.refs.address; })[0];
      var at = e ? e.text.indexOf(sum.address) : -1;
      if (at > -1) {
        var tail = /^[\s,]*\(?\s*[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\s*\)?/i.exec(e.text.slice(at + sum.address.length));
        printed = sum.address + (tail ? tail[0].replace(/\s+$/, "") : "");
      }
    }
    put("propAddr", plain, r.address.ok ? entry(r.address) : r.address.note);
    put("regAddr", r.address.ok ? printed : "", r.address.ok ? entry(r.address) + ", as printed" : r.address.note);
    put("firstLine", firstLine(sum.address), r.address.ok ? "From the property address" : r.address.note);

    // the sellers, and the address the register gives for them
    v.clients = (sum.proprietors || []).slice();
    n.clients = v.clients.length ? entry(r.proprietor) : r.proprietor.note;
    put("surname", surnameOf(v.clients), v.clients.length ? "From the names above" : r.proprietor.note);
    var raw = P.proprietors[0] || "", of = raw.search(/\s+of\s+/), own = of < 0 ? "" : raw.slice(of).replace(/^\s+of\s+/, "");
    var more = /\s+and\s+(?=(?:of|at)\s|[A-Z][A-Z'’\-]+\s+[A-Z(]|[\w.+\-]+@)/.exec(own);
    if (more) own = own.slice(0, more.index);
    own = bracketless(own.replace(/[.,\s]+$/, ""));
    if (own && same(own, plain)) put("sellerAddr", plain, entry(r.proprietor) + ", the same as the property");
    else if (own) { put("sellerAddr", own, entry(r.proprietor)); out.sellerElsewhere = !!plain; }
    else put("sellerAddr", "", "The register gives no address for the proprietors.");
    out.moreAddresses = !!more || P.proprietors.length > 1;

    v.charge = r.charges.length ? "yes" : r.chargeSummary.ok ? "no" : "";
    n.charge = r.charges.length ? "Entr" + (r.charges.length > 1 ? "ies " : "y ") + r.charges.map(function (c) { return c.at; }).join(", ") : r.chargeSummary.ok ? "No registered charge entries in the C register" : r.chargeSummary.note;
    v.charges = r.charges.map(function (c) {
      return { lender: c.lender.value, date: c.date.value, note: [c.lender.ok ? "" : c.lender.note, c.date.ok ? "" : c.date.note].filter(Boolean).join(" ") };
    });
    out.otherCharges = r.otherCharges;
    return out;
  }

  /* "245000", "£245,000" or "245,000.5" to "245,000.00". Blank if it is not an amount. */
  function money(s) {
    s = String(s || "").replace(/[£,\s]/g, "");
    if (!/^\d+(\.\d{1,2})?$/.test(s) || !+s) return "";
    var b = s.split(".");
    return b[0].replace(/^0+(?=\d)/, "").replace(/\B(?=(\d{3})+$)/g, ",") + "." + ((b[1] || "") + "00").slice(0, 2);
  }
  /* "8th December 2026" as "08 DEC 26" or "08 DEC 2026" where the template's own example is written that way */
  function shortDate(s, eg) {
    var d = window.SBL_REGISTER.toDate(s), m = /(\d{1,2}) [A-Z]{3} (\d{4}|\d{2})\b/.exec(eg);
    if (!d || !m) return s;
    var p = d.split("/");
    return (m[1].length === 2 ? p[0] : String(+p[0])) + " " + MONTHS.split("|")[+p[1] - 1].slice(0, 3).toUpperCase() + " " + (m[2].length === 2 ? p[2].slice(2) : p[2]);
  }

  /* =========================================================
     Paragraphs as text, and the instructions found in them
     ========================================================= */
  function wEl(doc, name) { return doc.createElementNS(W, "w:" + name); }
  function segsOf(p) {
    var segs = [], text = "";
    (function walk(node) {
      for (var c = node.firstChild; c; c = c.nextSibling) {
        if (c.nodeType !== 1) continue;
        if (c.namespaceURI === W) {
          var ln = c.localName;
          if (ln === "p" || ln === "del" || ln === "instrText" || ln === "delText" || ln === "pPr" || ln === "rPr") continue;
          if (ln === "t") { segs.push({ node: c, start: text.length, end: text.length + c.textContent.length }); text += c.textContent; continue; }
          if (ln === "tab" || ln === "br" || ln === "cr") { text += ln === "tab" ? "\t" : "\n"; continue; }
        }
        walk(c);
      }
    })(p);
    return { text: text, segs: segs };
  }
  function inFallback(p) {
    for (var n = p.parentNode; n && n.nodeType === 1; n = n.parentNode) if (n.namespaceURI === MC && n.localName === "Fallback") return true;
    return false;
  }

  /* outermost [ … ], allowing brackets inside. One that is never closed runs to the end of the paragraph. */
  function brackets(text) {
    var out = [], depth = 0, from = -1;
    for (var i = 0; i < text.length; i++) {
      if (text[i] === "[") { if (!depth++) from = i; }
      else if (text[i] === "]" && depth && !--depth) { out.push({ start: from, end: i + 1, inner: text.slice(from + 1, i) }); }
    }
    if (depth) {
      var end = text.replace(/\s+$/, "").length;
      out.push({ start: from, end: end, inner: text.slice(from + 1, end), open: true });
    }
    return out;
  }

  /* what a bracket is asking for */
  function classify(inner) {
    var s = squash(inner).toUpperCase().replace(/[‘’]/g, "'"), m;
    if (/^IF\b/.test(s)) return /CHAR?GE|MORTGAGE/.test(s) ? { key: "charge", not: /^IF (?:THERE (?:IS|ARE) )?(?:NO|NOT)\b/.test(s) } : null;
    if (/^(?:ALL|BOTH)\b\s*(?:\/.*|["“”]*)$/.test(s)) return { key: "all", word: /^BOTH/.test(s) ? "both" : "all" };
    if (/SURNAME/.test(s)) return { key: "surname", caps: /CAPS|CAPITALS|UPPER ?CASE/.test(s) };
    if ((m = /^(?:CLIENT|SELLER|PROPRIETOR|OWNER|VENDOR)(?:'?S'?)?\s*(\d)?\s*(?:FULL )?NAMES?\b/.exec(s))) return { key: "clients", n: +m[1] || 0, caps: /CAPS|CAPITALS|UPPER ?CASE/.test(s) };
    if (/TITLE (?:NUMBER|NO\b)/.test(s)) return { key: "titleNo" };
    if (/LENDER|MORTGAGEE/.test(s)) return { key: "lender", caps: /CAPS|CAPITALS/.test(s) };
    if (/CHARGE\b.*\bDATE|DATE OF (?:THE )?(?:REGISTERED )?CHARGE/.test(s)) return { key: "chargeDate" };
    if (/LEASE\b.*\bDATE|DATE OF (?:THE )?LEASE/.test(s)) return { key: "lease" };
    if (/(?:REGISTER|OFFICIAL COPY|OFFICE COPY)\b.*\bTIME|TIME OF (?:THE )?(?:REGISTER|OFFICIAL)/.test(s)) return { key: "ocTime" };
    if (/(?:REGISTER|OFFICIAL COPY|OFFICE COPY)\b.*\bDATE|DATE OF (?:THE )?(?:REGISTER|OFFICIAL)/.test(s)) return { key: "ocDate", eg: s };
    if (/FIRST LINE/.test(s)) return { key: "firstLine" };
    if (/ADDRESS/.test(s)) return /REGISTER/.test(s) ? { key: "regAddr" } : /^(?:CLIENT|SELLER|PROPRIETOR|OWNER|VENDOR)/.test(s) ? { key: "sellerAddr" } : /E-?MAIL|BUYER|SOL/.test(s) ? null : { key: "propAddr" };
    if (/PRICE/.test(s) && !/CONTENTS|CHATTELS/.test(s)) return { key: "price" };
    if (/^(?:CURRENT |TODAY'?S? ?)(?:DATE)?/.test(s)) return { key: "today" };
    if (/^(?:BUYER'?S'? )?SOL(?:ICITOR)?'?S?'? NAME/.test(s)) return { key: "sol" };
    if (/^(?:OUR |FILE |CASE )?REF(?:ERENCE)?\b/.test(s)) return { key: "ref", prefix: "" };
    return null;
  }

  /* Every instruction in one paragraph, left to right. ctx.beforeDear: still above "Dear …" in a letter. */
  function find(text, ctx) {
    var toks = [], other = [], m, re;
    var add = function (start, end, c) { toks.push(Object.assign({ start: start, end: end, src: text.slice(start, end) }, c)); };
    brackets(text).forEach(function (b) {
      var c = classify(b.inner);
      if (!c) { other.push(text.slice(b.start, b.end)); return; }
      var start = b.start, end = b.end;
      if (c.key === "charge") {
        var q = b.inner.search(/["“”]/);
        c.yes = q < 0 ? "" : b.inner.slice(q + 1).replace(/["“”]?\s*$/, "");
        // the wording it stands in for, such as "Not applicable [IF REGISTERED CHARGE, …]"
        var d = /\b(?:Not applicable|N\/A|None|Nil|Yes|No|Confirmed)[ \u00a0]*$/i.exec(text.slice(0, start));
        c.other = d ? squash(d[0]) : "";
        if (d) start = d.index;
      }
      if (c.key === "today" || c.key === "lease" || c.key === "ocDate") {
        var old = new RegExp(TYPED_DATE + "\\s*$", "i").exec(text.slice(0, start));
        if (old) start = old.index;
      }
      add(start, end, c);
    });
    var clear = function (a, z) { return !toks.some(function (t) { return a < t.end && z > t.start; }); };
    re = /\b([A-Z]{1,5}\/)\?{2,}/g;
    while ((m = re.exec(text))) if (clear(m.index, re.lastIndex)) add(m.index, re.lastIndex, { key: "ref", prefix: m[1] });
    if ((m = /^(\s*)([A-Z]{1,5}\/)\s*$/.exec(text))) add(m[1].length, m[1].length + m[2].length, { key: "ref", prefix: m[2] });
    re = /\bSOL(?:ICITOR)?(?:['’]?S)? NAME\b/g;
    while ((m = re.exec(text))) if (clear(m.index, re.lastIndex)) add(m.index, re.lastIndex, { key: "sol" });
    if (ctx && ctx.beforeDear && (m = new RegExp("(^|[\\t\\n]|date\\s*:\\s*)(" + TYPED_DATE + ")\\s*$", "i").exec(text)) && clear(m.index + m[1].length, text.length)) {
      add(m.index + m[1].length, m.index + m[1].length + m[2].length, { key: "today", typed: true });
    }
    toks.sort(function (a, b) { return a.start - b.start; });

    // "[CLIENT 1 …] and [CLIENT 2 …]" is one list, however many sellers there turn out to be
    var out = [];
    toks.forEach(function (t) {
      var last = out[out.length - 1];
      if (last && last.key === "clients" && t.key === "clients" && /^\s*(?:,|and|&|,\s*and)?\s*$/i.test(text.slice(last.end, t.start))) {
        last.end = t.end; last.src = text.slice(last.start, last.end); last.caps = last.caps || t.caps;
      } else out.push(t);
    });
    // an address beside the sellers' names is theirs
    if (out.some(function (t) { return t.key === "clients"; })) out.forEach(function (t) { if (t.key === "propAddr") t.key = "sellerAddr"; });
    return { toks: out, other: other };
  }

  /* =========================================================
     The wording for one instruction: pieces of text, and whether
     anything in it is still missing
     ========================================================= */
  function render(t, v) {
    var gap = function () { return { pieces: [{ t: t.src, hl: true }], missing: [t.key] }; };
    var say = function (s) { return s ? { pieces: [{ t: s }], missing: [] } : gap(); };
    var list = (v.clients || []).map(squash).filter(Boolean);
    switch (t.key) {
      case "clients": return say(join(list.map(function (n) { return t.caps ? n.toUpperCase() : n; })));
      case "all": return !list.length ? gap() : { pieces: list.length > 1 ? [{ t: t.word }] : [], missing: [] };
      case "surname": return say(t.caps ? squash(v.surname).toUpperCase() : squash(v.surname));
      case "price": return say(money(v.price));
      case "ocDate": return say(v.ocDate ? shortDate(v.ocDate, t.eg || "") : "");
      case "ref":
        var ref = squash(v.ref);
        if (ref && t.prefix && ref.toUpperCase().indexOf(t.prefix) === 0) ref = ref.slice(t.prefix.length).trim();
        return say(ref && t.prefix + ref);
      case "lender": case "chargeDate":
        if (v.charge === "no") return say("Not applicable");
        return say(v.charge !== "yes" ? "" : join((v.charges || []).map(function (c) { return squash(t.key === "lender" ? c.lender : c.date); })));
      case "charge":
        if (!v.charge) return gap();
        if ((v.charge === "yes") === !!t.not) return { pieces: t.other ? [{ t: t.other }] : [], missing: [] };
        return conditional(t, v);
      default: return say(squash(v[t.key]));
    }
  }
  function conditional(t, v) {
    var inner = brackets(t.yes).map(function (b) { return { b: b, c: classify(b.inner) }; }).filter(function (x) { return x.c; });
    var perCharge = inner.some(function (x) { return x.c.key === "lender" || x.c.key === "chargeDate"; });
    var pieces = [], missing = [];
    (perCharge ? (v.charges && v.charges.length ? v.charges : [{}]) : [null]).forEach(function (ch, i) {
      var at = 0;
      if (i) pieces.push({ t: "; " });
      inner.forEach(function (x) {
        pieces.push({ t: t.yes.slice(at, x.b.start) });
        var one = ch ? Object.assign({}, v, { charges: [ch] }) : v;
        var r = render(Object.assign({ src: t.yes.slice(x.b.start, x.b.end) }, x.c), one);
        pieces = pieces.concat(r.pieces); missing = missing.concat(r.missing);
        at = x.b.end;
      });
      pieces.push({ t: t.yes.slice(at) });
    });
    return { pieces: pieces.filter(function (p) { return p.t; }), missing: missing };
  }

  /* =========================================================
     Writing the wording back, in the formatting it replaces
     ========================================================= */
  var AFTER_HL = { u: 1, effect: 1, bdr: 1, shd: 1, fitText: 1, vertAlign: 1, rtl: 1, cs: 1, em: 1, lang: 1, eastAsianLayout: 1, specVanish: 1, oMath: 1 };
  var AFTER_VA = { rtl: 1, cs: 1, em: 1, lang: 1, eastAsianLayout: 1, specVanish: 1, oMath: 1 };
  function rPrOf(run) {
    for (var c = run.firstChild; c; c = c.nextSibling) if (c.nodeType === 1 && c.namespaceURI === W && c.localName === "rPr") return c;
    return null;
  }
  function drop(rPr, name) { Array.prototype.slice.call(rPr.getElementsByTagNameNS(W, name)).forEach(function (n) { n.parentNode.removeChild(n); }); }
  function setProp(rPr, name, val, later) {
    drop(rPr, name);
    var el = wEl(rPr.ownerDocument, name); el.setAttributeNS(W, "w:val", val);
    var c = rPr.firstChild;
    while (c && !(c.nodeType === 1 && later[c.localName])) c = c.nextSibling;
    rPr.insertBefore(el, c);
  }
  function runOf(node) { while (node && !(node.namespaceURI === W && node.localName === "r")) node = node.parentNode; return node; }
  function setText(t, s) { t.textContent = s; t.setAttributeNS(XML_NS, "xml:space", "preserve"); }

  function replace(p, start, end, pieces) {
    var segs = segsOf(p).segs.filter(function (s) { return s.end > start && s.start < end; });
    if (!segs.length) return;
    var first = segs[0], run = runOf(first.node), doc = p.ownerDocument;
    var raised = segs.some(function (s) {
      var pr = rPrOf(runOf(s.node)), va = pr && pr.getElementsByTagNameNS(W, "vertAlign")[0];
      return va && va.getAttributeNS(W, "val") === "superscript" && /^\s*(?:st|nd|rd|th)/.test(s.node.textContent);
    });
    // Split the first run: what comes after the replaced words moves to a run of its own
    var full = first.node.textContent, a = start - first.start, z = Math.min(end, first.end) - first.start;
    var tail = run.cloneNode(false), base = rPrOf(run);
    if (base) tail.appendChild(base.cloneNode(true));
    if (full.slice(z)) { var tt = wEl(doc, "t"); setText(tt, full.slice(z)); tail.appendChild(tt); }
    while (first.node.nextSibling) tail.appendChild(first.node.nextSibling);
    setText(first.node, full.slice(0, a));
    segs.slice(1).forEach(function (s) {
      var x = s.node.textContent;
      setText(s.node, x.slice(0, Math.max(0, start - s.start)) + x.slice(Math.min(x.length, end - s.start)));
    });
    var before = run.nextSibling, host = run.parentNode;
    var put = function (text, o) {
      var r = wEl(doc, "r"), pr = base ? base.cloneNode(true) : wEl(doc, "rPr"), t = wEl(doc, "t");
      drop(pr, "vertAlign");
      if (o.sup) setProp(pr, "vertAlign", "superscript", AFTER_VA);
      if (o.hl) setProp(pr, "highlight", "yellow", AFTER_HL);
      if (pr.firstChild) r.appendChild(pr);
      setText(t, text); r.appendChild(t);
      host.insertBefore(r, before);
    };
    pieces.forEach(function (pc) {
      if (!raised || pc.hl) { put(pc.t, pc); return; }
      // 1st, 2nd and so on are raised only where the template raises them
      var re = /(\b\d{1,2})(st|nd|rd|th)\b/g, at = 0, m;
      while ((m = re.exec(pc.t))) { put(pc.t.slice(at, m.index) + m[1], pc); put(m[2], { sup: true }); at = re.lastIndex; }
      if (pc.t.slice(at)) put(pc.t.slice(at), pc);
    });
    if (tail.lastChild && tail.lastChild !== rPrOf(tail)) host.insertBefore(tail, before);
  }

  /* =========================================================
     Opening, planning and building a document
     ========================================================= */
  function parseXml(xml) {
    var d = new DOMParser().parseFromString(xml, "application/xml");
    if (d.getElementsByTagName("parsererror").length) throw new Error("bad-xml");
    return d;
  }
  function open(buf) {
    var entries;
    try { entries = Z.readZip(buf); } catch (e) { return Promise.reject(new Error("not-docx")); }
    if (!entries.some(function (e) { return e.name === "word/document.xml"; })) return Promise.reject(new Error("not-docx"));
    return Promise.all(entries.filter(function (e) { return PART.test(e.name); }).map(function (e) {
      return Z.entryBytes(e).then(function (b) { var xml = new TextDecoder().decode(b); parseXml(xml); return { name: e.name, xml: xml }; });
    })).then(function (parts) {
      parts.sort(function (a, b) { return (b.name === "word/document.xml") - (a.name === "word/document.xml"); });
      var file = { entries: entries, parts: parts };
      var pl = plan(file, {});
      file.uses = pl.uses; file.text = pl.text; file.other = pl.other;
      return file;
    });
  }

  /* walks every paragraph; each(paragraph, found, isCopy) */
  function walk(doc, each) {
    var ps = Array.prototype.slice.call(doc.getElementsByTagNameNS(W, "p"));
    var texts = ps.map(function (p) { return segsOf(p).text; });
    var dear = -1;
    texts.some(function (t, i) { if (/^\s*Dear\b/.test(t)) { dear = i; return true; } return false; });
    ps.forEach(function (p, i) { each(p, texts[i], find(texts[i], { beforeDear: i < dear }), inFallback(p)); });
  }

  /* what would go where: rows for the page to show */
  function plan(file, v) {
    var rows = [], uses = {}, other = [], text = [];
    file.parts.forEach(function (part) {
      walk(parseXml(part.xml), function (p, t, f, copy) {
        if (copy) return; // the same text box, kept a second time by Word for older versions
        text.push(t);
        other = other.concat(f.other);
        f.toks.forEach(function (k) {
          uses[k.key] = 1;
          var r = render(k, v);
          rows.push({ key: k.key, label: LABELS[k.key], from: squash(k.src), to: r.missing.length && r.pieces.length === 1 ? "" : r.pieces.map(function (x) { return x.t; }).join(""), missing: r.missing, typed: !!k.typed });
        });
      });
    });
    return { rows: rows, uses: uses, other: other, text: text.join("\n") };
  }

  function build(file, v) {
    var changed = {};
    file.parts.forEach(function (part) {
      var doc = parseXml(part.xml), hit = false;
      walk(doc, function (p, t, f) {
        f.toks.slice().reverse().forEach(function (k) {
          var r = render(k, v), a = k.start, z = k.end;
          // nothing to put in: take one of the spaces with it
          if (!r.pieces.length) { if (t[z] === " ") z++; else if (t[a - 1] === " ") a--; }
          replace(p, a, z, r.pieces); hit = true;
        });
      });
      if (hit) {
        var decl = (/^\ufeff?(<\?xml[^>]*\?>\s*)/.exec(part.xml) || ["", ""])[1];
        changed[part.name] = decl + new XMLSerializer().serializeToString(doc.documentElement);
      }
    });
    return Promise.all(file.entries.map(function (e) { return changed[e.name] ? Z.makeEntry(e.name, changed[e.name]) : e; }))
      .then(function (es) { return new Blob([Z.writeZip(es)], { type: MIME }); });
  }

  /* =========================================================
     Things worth a second look: the templates against each other
     and against the register
     ========================================================= */
  function checks(files, reg) {
    var out = [], codes = [], accts = [];
    files.forEach(function (f) {
      f.file.text.split("\n").forEach(function (l) {
        var m = /sort\s*code\D*(\d{2})\s*[-–. ]?\s*(\d{2})\s*[-–. ]?\s*(\d{2})\b/i.exec(l);
        if (m) codes.push({ doc: f.name, v: m.slice(1).join("-") });
        m = /account\s*(?:no|num)[a-z]*\D*(\d{8})\b/i.exec(l);
        if (m) accts.push({ doc: f.name, v: m[1] });
      });
    });
    [["sort code", codes], ["account number", accts]].forEach(function (x) {
      var odd = x[1].filter(function (c) { return c.v !== x[1][0].v; })[0];
      if (odd) out.push("The " + x[0] + " is not the same in every template: " + x[1][0].v + " in " + x[1][0].doc + ", but " + odd.v + " in " + odd.doc + ". Find out which is right before anything is sent.");
    });
    if (!reg) return out;
    var r = reg.register;
    if (r.tenure === "freehold") files.forEach(function (f) {
      if (f.file.uses.lease) out.push("The register is for a freehold title, but " + f.name + " asks for a lease date. The tenure wording in it will need changing by hand.");
    });
    if (r.authority.ok) {
      var council = r.authority.value.split(" : ").pop().toLowerCase();
      files.forEach(function (f) {
        var named = [], re = /\b(?:borough|city|district) of ((?!the\b)[a-z'’\-]+)/gi, m;
        while ((m = re.exec(f.file.text))) if (named.indexOf(m[1].toLowerCase()) < 0) named.push(m[1].toLowerCase());
        if (named.length && !named.some(function (n) { return council.indexOf(n) > -1; })) {
          out.push("The register places the property in " + r.authority.value + ", but " + f.name + " names " + named.map(window.SBL_EXTRACT.councilCase).join(" and ") + ". Check the template is the right one.");
        }
      });
    }
    if (reg.sellerElsewhere) out.push("The register gives the sellers a different address from the property. Their registered address is used beside their names; change it below if they have moved.");
    if (reg.moreAddresses) out.push("The register has more than one address or entry for the proprietors. Only the first address is used.");
    if (reg.otherCharges.length) out.push((reg.otherCharges.length === 1 ? "Entry " : "Entries ") + reg.otherCharges.join(", ") + " mention a charge that is not a registered charge, such as a notice. It is not included, so check whether it needs dealing with.");
    return out;
  }

  window.SBL_PACK = { open: open, plan: plan, build: build, fromRegister: fromRegister, checks: checks, money: money, surnameOf: surnameOf, firstLine: firstLine, find: find, LABELS: LABELS, MIME: MIME };
})();
