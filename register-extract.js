/* =========================================================
   S Baker Law | Title Register Extractor: the reading logic
   Takes the text of an official copy of the register and pulls
   out the details a contract needs. Where a detail cannot be
   found it is reported as not found: nothing is guessed, and the
   date an entry was made on the register is never used in place
   of another date. Also builds the anonymised feedback report.
   Pure text work in the browser: nothing is sent or stored.
   ========================================================= */
(function (root) {
  "use strict";

  var VERSION = "2026-12-08";
  var MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  var DATE_WORDS = "\\d{1,2}(?:st|nd|rd|th)?\\s+[A-Za-z]{3,9}\\.?,?\\s+\\d{4}";
  var DATE_ANY = "(?:" + DATE_WORDS + "|\\d{1,2}[.\\/-]\\d{1,2}[.\\/-]\\d{4})";

  function R() { return root.SBL_REGISTER; }

  /* "12/03/2015" (from SBL_REGISTER.toDate) to "12th March 2015" */
  function formal(ddmmyyyy) {
    var m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(ddmmyyyy || "");
    if (!m) return "";
    var d = +m[1], sfx = d % 10 === 1 && d !== 11 ? "st" : d % 10 === 2 && d !== 12 ? "nd" : d % 10 === 3 && d !== 13 ? "rd" : "th";
    return d + sfx + " " + MONTHS[+m[2] - 1] + " " + m[3];
  }
  function formalFrom(raw) { return formal(R().toDate(String(raw || "").replace(/\s+/g, " ").trim())); }

  /* Council names: "CITY OF BRISTOL" to "City of Bristol", "STOCKTON-ON-TEES" to "Stockton-on-Tees" */
  var SMALL = { of: 1, and: 1, upon: 1, on: 1, the: 1, in: 1, with: 1, under: 1, by: 1 };
  function councilCase(s) {
    return String(s || "").toLowerCase().replace(/\s+/g, " ").trim().split(" ").map(function (w, i) {
      return w.split("-").map(function (p, j) {
        if ((i || j) && SMALL[p]) return p;
        return p.replace(/(^|[('’])([a-z])/g, function (a, q, c) { return q + c.toUpperCase(); });
      }).join("-");
    }).join(" ");
  }

  /* Official copies repeat a page header and print page counts. Drop them before reading. */
  function clean(text) {
    var t = String(text || "").replace(/\r\n?/g, "\n").replace(/[ \t]/g, " ");
    var first = /Title\s+number\s*:?\s*[A-Z]{0,3}\s?\d{1,8}/i.exec(t);
    if (first) {
      var head = t.slice(0, first.index + first[0].length);
      t = head + t.slice(head.length).replace(/^[ ]*Title\s+number\s*:?\s*[A-Z]{0,3}\s?\d{1,8}\b[^\n]*$/gim, "");
    }
    return t
      .replace(/^[ ]*(?:Page\s+)?\d+[ ]+of[ ]+\d+[ ]*$/gim, "")
      .replace(/([.)])[ ]+(?:Page\s+)?\d+[ ]+of[ ]+\d+[ ]*$/gim, "$1");
  }

  var lead = function (t) { return String(t || "").replace(/^\s*\([^)]*\)\s*/, ""); }; // drops "(12.03.2019) "
  var tag = function (e) { return (e.sec || "") + (e.n || ""); };
  var found = function (value, src, note) { return { value: value, src: src || "", note: note || "", ok: true }; };
  var missing = function (note) { return { value: "", src: "", note: note || "", ok: false }; };

  /* ---------- the office copy's own date and time, from the header ---------- */
  function officeCopy(flat) {
    var re = new RegExp("entries\\s+(?:subsisting\\s+)?(?:on|in)\\s+the\\s+register(?:\\s+of\\s+title)?\\s+on\\s+(" + DATE_ANY + ")(?:\\s+at\\s+(\\d{1,2}[:.]\\d{2}(?:[:.]\\d{2})?))?", "i");
    var m = re.exec(flat);
    if (!m) return { date: missing("The header line “This official copy shows the entries on the register of title on …” was not found."), time: missing("The header line with the time of the official copy was not found."), raw: null };
    var d = formalFrom(m[1]);
    return {
      date: d ? found(d, "the header") : missing("The header gives the date as “" + m[1] + "”, which could not be read as a date."),
      time: m[2] ? found(m[2].replace(/\./g, ":"), "the header") : missing("The header gives a date but no time."),
      raw: m
    };
  }

  /* ---------- local authority: the capitals line at the top of the A register ---------- */
  function localAuthority(text) {
    var a = /(?:^|\n)[ ]*A[ ]*[:.\-–][ ]*Property[ ]+Register[^\n]*\n([\s\S]*?)(?:\n[ ]*1[ ]|\n[ ]*B[ ]*[:.\-–][ ]*Proprietorship)/i.exec(text);
    if (!a) return { res: missing("No A: Property Register heading was found."), line: "" };
    var lines = a[1].split("\n").map(function (l) { return l.trim(); }).filter(Boolean);
    for (var i = 0; i < lines.length; i++) {
      var l = lines[i];
      if (/[a-z]/.test(l) || l.length < 3) continue;
      if (/^[A-Z][A-Z .,'’&()\-]*(?:\s*:\s*[A-Z][A-Z .,'’&()\-]*)?$/.test(l)) {
        return { res: found(l.split(/\s*:\s*/).map(councilCase).join(" : "), "the top of the A register", /:/.test(l) ? "Listed as county : district. The second part is the district or unitary council." : ""), line: l };
      }
    }
    return { res: missing("No line in capitals naming the council was found above the first A register entry."), line: "" };
  }

  /* ---------- registered proprietor(s), name and address as registered ---------- */
  function proprietors(entries) {
    var hits = entries.filter(function (e) { return (e.sec === "B" || !e.sec) && /^PROPRIETORS?\s*:/i.test(lead(e.text)); });
    if (!hits.length) return { res: missing("No PROPRIETOR entry was found in the B register."), raw: [] };
    var raw = hits.map(function (e) { return lead(e.text).replace(/^PROPRIETORS?\s*:\s*/i, "").replace(/\.\s*$/, "").trim(); });
    var value = raw.map(function (r) { return smallWords(R().nameCase(r.replace(REGN, ""))); }).join("; ");
    return { res: found(value, hits.map(tag).join(", "), hits.length > 1 ? "More than one proprietor entry was found, so they are joined with a semicolon." : ""), raw: raw };
  }

  /* ---------- registered charges, each with its lender and its date ---------- */
  var IS_CHARGE = /^REGISTERED\s+CHARGES?\b/i;
  var PROP = /(?:^|\.\s+)Proprietors?\s*:\s*(.+)$/i;
  /* "THE ROYAL BANK OF SCOTLAND PLC (…) of 36 St Andrew Square…": the name ends at the first lower-case " of " */
  var REGN = /\s*\((?:Scot\.?\s*)?(?:Co\.?\s*Regn\.?|company|registered|FRN|incorporated)[^)]*\)/ig;
  function smallWords(s) { return s.replace(/(\S)\s+(Of|And|For|Upon|The|In)(?=\s)/g, function (a, p, w) { return p + " " + w.toLowerCase(); }); }
  function nameOnly(body) {
    var head = String(body || "").replace(/\.\s*$/, "").split(/\s+of\s+/)[0];
    return head.split(/\s+and\s+(?=[A-Z(\[])/).map(function (n) { return smallWords(R().nameCase(n.replace(REGN, "").trim())); }).filter(Boolean).join(" and ");
  }
  function charges(entries, hasC) {
    var C = entries.filter(function (e) { return e.sec === "C" || (!e.sec && /charge/i.test(e.text)); });
    var list = [], other = [];
    C.forEach(function (e, i) {
      var t = lead(e.text);
      if (!IS_CHARGE.test(t)) {
        if (/\bcharge\b/i.test(t) && !/^Proprietors?\s*:/i.test(t) && !/charge\s+dated|of\s+the\s+charge|registered\s+charge/i.test(t)) other.push(tag(e));
        return;
      }
      var ch = { at: tag(e), entries: [tag(e)], lender: null, date: null };
      // the lender: "Proprietor:" in this entry, or in the entries that follow it, up to the next charge
      var pm = PROP.exec(t), pAt = pm ? tag(e) : "", pBody = pm ? pm[1] : "", dateFrom = null;
      var dm = new RegExp("\\bdated\\s+(" + DATE_ANY + ")", "i").exec(pm ? t.slice(0, pm.index) : t);
      if (dm) dateFrom = { raw: dm[1], at: tag(e) };
      for (var j = i + 1; j < C.length && !IS_CHARGE.test(lead(C[j].text)); j++) {
        var u = lead(C[j].text), p2 = /^Proprietors?\s*:\s*(.+)$/i.exec(u);
        if (p2) { pBody = p2[1]; pAt = tag(C[j]); ch.entries.push(tag(C[j])); }
        if (!dateFrom) {
          var d2 = new RegExp("\\b(?:charge\\s+)?dated\\s+(" + DATE_ANY + ")", "i").exec(u);
          if (d2 && (p2 || /\bcharge\b/i.test(u))) { dateFrom = { raw: d2[1], at: tag(C[j]) }; if (ch.entries.indexOf(tag(C[j])) < 0) ch.entries.push(tag(C[j])); }
        }
      }
      var name = pBody ? nameOnly(pBody) : "";
      ch.lender = name ? found(name, pAt) : missing(pBody ? "Entry " + pAt + " names the proprietor of the charge, but the name could not be separated from the address." : "No “Proprietor:” entry follows the charge at " + tag(e) + ".");
      var fd = dateFrom ? formalFrom(dateFrom.raw) : "";
      ch.date = fd ? found(fd, dateFrom.at) : missing(dateFrom ? "The charge date reads “" + dateFrom.raw + "”, which could not be read as a date." : "The charge at " + tag(e) + " does not say what date it is dated. The date the entry was made is not used.");
      ch.wording = ch.lender.ok && ch.date.ok ? found("Charge in favour of " + ch.lender.value + " dated " + ch.date.value, ch.entries.join(", ")) : missing("Needs both the lender and the date.");
      list.push(ch);
    });
    var summaryRes = list.length ? found(list.length + " registered charge" + (list.length === 1 ? "" : "s"), list.map(function (c) { return c.at; }).join(", "))
      : hasC ? found("No registered charges", "the C register") : missing("No C: Charges Register heading was found, so it can't be said whether there are charges.");
    return { list: list, other: other, res: summaryRes };
  }

  /* ---------- everything ---------- */
  function extract(input) {
    var text = clean(input), flat = text.replace(/\s+/g, " ");
    var parsed = R().parse(text), sum = R().summary(text), ents = parsed.entries;
    var secs = { A: 0, B: 0, C: 0 };
    ents.forEach(function (e) { if (secs[e.sec] !== undefined) secs[e.sec]++; });
    var has = function (L, word) { return new RegExp("(?:^|\\n)[ ]*" + L + "[ ]*[:.\\-–][ ]*" + word + "[ ]+Register", "i").test(text); };
    var hasA = has("A", "Property"), hasB = has("B", "Proprietorship"), hasC = has("C", "Charges");

    var oc = officeCopy(flat), la = localAuthority(text), pr = proprietors(ents), ch = charges(ents, hasC);

    var address = sum.address ? found([sum.address, sum.postcode].filter(Boolean).join(" ").replace(/\s+/g, " "), sum.refs.address) : missing(hasA ? "The A register entry with “being …” after the description of the land was not found." : "No A: Property Register heading was found.");

    var lease;
    if (sum.lease) {
      var ld = formalFrom(sum.lease.date);
      lease = ld ? found(ld, sum.refs.lease) : missing(sum.lease.date ? "Entry " + sum.refs.lease + " gives the lease date as “" + sum.lease.date + "”, which could not be read as a date." : "Entry " + sum.refs.lease + " has the short particulars of the lease but no “Date :” line was found.");
    } else if (sum.tenure === "freehold") {
      lease = found("", sum.refs.tenure, "Freehold title, so there is no lease date.");
      lease.none = true;
    } else {
      lease = missing(sum.tenure === "leasehold" ? "The title is leasehold, but no “Short particulars of the lease” entry was found." : "The tenure was not found, so it isn't known whether there is a lease.");
    }

    var titleNo = parsed.titleNo ? found(parsed.titleNo, "the header") : missing("No “Title number” line was found.");

    return {
      version: VERSION,
      titleNo: titleNo, ocDate: oc.date, ocTime: oc.time, proprietor: pr.res, address: address, lease: lease,
      authority: la.res, charges: ch.list, chargeSummary: ch.res, otherCharges: ch.other,
      tenure: sum.tenure, cls: parsed.cls,
      meta: { secs: secs, hasA: hasA, hasB: hasB, hasC: hasC, entries: ents.length, lines: text.split("\n").length, chars: text.length },
      _private: { text: text, sum: sum, la: la.line, ocRaw: oc.raw, proprietors: pr.raw, entries: ents }
    };
  }

  /* ---------- the plain text for "Copy all" ---------- */
  var NF = "[not found]";
  function copyAll(r) {
    var v = function (x) { return x.ok ? x.value : NF; };
    var lines = [
      "Title number: " + v(r.titleNo),
      "Official copy date: " + v(r.ocDate),
      "Official copy time: " + v(r.ocTime),
      "Registered proprietor: " + v(r.proprietor),
      "Property: " + v(r.address),
      "Lease date: " + (r.lease.none ? "" : v(r.lease)),
      "Local authority: " + v(r.authority)
    ];
    if (r.charges.length) r.charges.forEach(function (c) { lines.push(c.wording.ok ? c.wording.value : "Charge in favour of " + v(c.lender) + " dated " + v(c.date)); });
    else lines.push("Charges: " + (r.chargeSummary.ok ? r.chargeSummary.value : NF));
    return lines.join("\n");
  }

  /* =========================================================
     Anonymised report. Keeps the shape of the register and what
     was or was not matched; replaces anything that identifies a
     person, a property or a title.
     ========================================================= */
  var KEEP_CAPS = ("A B C HM HMLR PROPRIETOR PROPRIETORS REGISTERED CHARGE CHARGES RESTRICTION RESTRICTIONS NOTE NOTES NOTICE UNILATERAL AGREED " +
    "BENEFICIARY CAUTION CAUTIONS INHIBITION SCHEDULE LEASES LEASE TITLE NUMBER END OF REGISTER RENTCHARGE BANKRUPTCY PENDING ACTION CREDITORS " +
    "PETITION THE AND IN FOR TO NOT NO JAN FEB MAR APR MAY JUN JUL AUG SEP SEPT OCT NOV DEC BANK PLC LIMITED LTD LLP BUILDING SOCIETY UK " +
    "MORTGAGE MORTGAGES FINANCE TRUST TRUSTEES COMPANY CO HOMES HOUSING ASSOCIATION COUNCIL DISTRICT COUNTY BOROUGH CITY").split(" ");
  var KEEP = {}; KEEP_CAPS.forEach(function (w) { KEEP[w] = 1; });

  function escRe(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+"); }
  function dateShape(s, wrap) {
    wrap = wrap || function (x) { return x; };
    return s.replace(/\d{1,2}(st|nd|rd|th)?(\s+)([A-Za-z]{3,9})(\.?,?\s+)\d{4}/g, function (a, sfx, sp, mon, sp2) {
      var full = MONTHS.some(function (m) { return m.toLowerCase() === mon.toLowerCase(); }), caps = mon === mon.toUpperCase();
      var monShape = full ? (caps ? "MONTH" : "Month") : (caps ? "MON" : "Mon");
      return wrap("[D" + (sfx ? "th" : "") + sp + monShape + sp2 + "YYYY]");
    }).replace(/\b\d{1,2}([.\/-])\d{1,2}\1\d{4}\b/g, function (a, s) { return wrap("[DD" + s + "MM" + s + "YYYY]"); })
      .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, function (a) { return wrap(a.length > 5 ? "[HH:MM:SS]" : "[HH:MM]"); });
  }

  function anonymise(r, source) {
    var P = r._private, t = P.text, n = 0;
    // Placeholders are parked as private markers while the later passes run, so they are not read as names.
    var held = [], ph = function (label) { held.push(label); return "\u0002" + (held.length - 1) + "\u0003"; };
    var swap = function (literal, label) {
      literal = String(literal || "").replace(/\s+/g, " ").trim();
      if (literal.length < 3) return;
      t = t.replace(new RegExp(escRe(literal), "gi"), function () { return ph(label); });
    };
    // 1. Known values first, longest first, so a full address goes before a part of it.
    var known = [];
    P.proprietors.forEach(function (raw) {
      var parts = raw.split(/\s+of\s+/);
      parts.forEach(function (p, i) {
        p.split(/\s+and\s+(?=[A-Z(\[])/).forEach(function (bit) {
          bit = bit.replace(/^and\s+/, "").trim();
          if (bit) known.push([bit, i === 0 || /^[A-Z][A-Z'’\-. ]+$/.test(bit) ? "[PROPRIETOR " + (++n) + "]" : "[ADDRESS]"]);
        });
      });
    });
    if (P.sum.address) {
      known.push([P.sum.address, "[PROPERTY ADDRESS]"]);
      P.sum.address.split(/\s*,\s*/).forEach(function (bit) { if (bit.length > 3) known.push([bit, "[ADDRESS PART]"]); });
    }
    r.charges.forEach(function (c, i) {
      var e = P.entries.filter(function (x) { return tag(x) === c.lender.src; })[0], m = e && /Proprietors?\s*:\s*(.+)$/i.exec(lead(e.text));
      if (m) m[1].replace(/\.\s*$/, "").split(/\s+of\s+/).forEach(function (bit, k) { known.push([bit, k ? "[ADDRESS]" : "[LENDER " + (i + 1) + "]"]); });
    });
    if (P.sum.lease && P.sum.lease.parties) known.push([P.sum.lease.parties, "(1) [PARTY] (2) [PARTY]"]);
    if (P.la) known.push([P.la, P.la.indexOf(":") > -1 ? "[COUNTY] : [DISTRICT]" : "[COUNCIL]"]);
    known.sort(function (a, b) { return b[0].length - a[0].length; }).forEach(function (k) { swap(k[0], k[1]); });

    // 2. Patterns. Dates and times keep their format, so the report still shows how they were printed.
    t = dateShape(t, ph)
      .replace(/\b[A-Z]{1,2}\d[A-Z\d]?[ ]?\d[A-Z]{2}\b/g, function () { return ph("[POSTCODE]"); })
      .replace(/\b[A-Z]{1,3}[ ]?\d{3,8}\b/g, function () { return ph("[TITLE NO]"); })
      .replace(/£\s?[\d,]+(?:\.\d{2})?/g, function () { return ph("£[AMOUNT]"); })
      .replace(/[\w.+\-]+@[\w\-]+\.[\w.\-]+/g, function () { return ph("[EMAIL]"); })
      .replace(/\((\d)\)[ ]+(?:(?:[A-Z][\w'’.\-]*|of|the|de|van)[ ]*)+/g, function (a, d) { return "(" + d + ") " + ph("[PARTY]") + " "; })
      .replace(/\b(in[ ]+favour[ ]+of|BENEFICIARY[ ]*:)\s+(?:(?:[A-Z][\w'’.\-]*|of|and)[ ]*)+/g, function (a, w) { return w + " " + ph("[NAME]") + " "; })
      .replace(/\b\d+[A-Za-z]?[ ]+(?:[A-Z][a-z'’\-]+[ ]+){1,3}(?:Road|Street|Lane|Avenue|Close|Drive|Way|Court|Place|Gardens|Crescent|Terrace|Grove|Hill|Park|Square|Walk|Row|Mews|View|Rise|Green|Parade|Vale)\b/g, function () { return ph("[ADDRESS]"); })
      .replace(/\d{5,}/g, function (d) { return d.replace(/\d/g, "#"); });
    // 3. Anything left in capitals that is not register wording is treated as a name.
    t = t.replace(/\b[A-Z][A-Z'’\-.]+(?:[ ]+[A-Z][A-Z'’\-.]+)*\b/g, function (run) {
      var out = [], hid = false;
      run.split(/[ ]+/).forEach(function (w) {
        if (KEEP[w.replace(/[^A-Z]/g, "")]) { out.push(w); hid = false; }
        else if (!hid) { out.push(ph("[NAME]")); hid = true; }
      });
      return out.join(" ");
    });
    t = t.replace(/\u0002(\d+)\u0003/g, function (a, i) { return held[+i]; });

    var line = function (label, x, extra) {
      return "- " + label + ": " + (x.ok ? (x.none ? "none" : "found") + (x.src ? " (" + x.src + ")" : "") : "NOT FOUND") + (x.note ? ". " + x.note : "") + (extra ? " " + extra : "");
    };
    var m = r.meta, oc = P.ocRaw;
    var rep = [
      "Title Register Extractor: anonymised report",
      "Parser version " + r.version + ". Source: " + (source || "pasted text") + ". " + m.lines + " lines, " + m.chars + " characters.",
      "Headings found: A " + (m.hasA ? "yes" : "no") + ", B " + (m.hasB ? "yes" : "no") + ", C " + (m.hasC ? "yes" : "no") + ". Entries read: A " + m.secs.A + ", B " + m.secs.B + ", C " + m.secs.C + (m.entries - m.secs.A - m.secs.B - m.secs.C ? ", outside a register " + (m.entries - m.secs.A - m.secs.B - m.secs.C) : "") + ".",
      "Tenure: " + (r.tenure || "not found") + ". Class: " + (r.cls || "not found") + ".",
      "",
      "Results",
      line("Title number", r.titleNo),
      line("Official copy date", r.ocDate, oc ? "Header date shape: " + dateShape(oc[1]) + "." : ""),
      line("Official copy time", r.ocTime),
      line("Registered proprietor", r.proprietor),
      line("Property address", r.address, P.sum.postcode ? "Postcode found." : "No postcode found."),
      line("Lease date", r.lease),
      line("Local authority", r.authority),
      line("Charges", r.chargeSummary)
    ];
    r.charges.forEach(function (c, i) {
      rep.push("  Charge " + (i + 1) + " at " + c.at + ": lender " + (c.lender.ok ? "found (" + c.lender.src + ")" : "NOT FOUND. " + c.lender.note) + "; date " + (c.date.ok ? "found (" + c.date.src + ")" : "NOT FOUND. " + c.date.note));
    });
    if (r.otherCharges.length) rep.push("  Other entries mentioning a charge, not treated as registered charges: " + r.otherCharges.join(", "));
    rep.push("", "Anonymised register text (check it before sending: names printed in ordinary case may not all be caught)", "----------", t.replace(/\n{3,}/g, "\n\n").trim(), "----------");
    return rep.join("\n");
  }

  root.SBL_EXTRACT = { extract: extract, copyAll: copyAll, anonymise: anonymise, formal: formal, councilCase: councilCase, version: VERSION };
})(typeof window !== "undefined" ? window : globalThis);
