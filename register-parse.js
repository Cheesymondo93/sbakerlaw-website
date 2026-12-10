/* =========================================================
   S Baker Law | Title register reader
   Shared by Suggested Enquiries, the Client Form Pre-filler and the
   Title Register Extractor.
   Pure text parsing in the browser: nothing is sent or stored.
   ========================================================= */
(function (root) {
  "use strict";

  /* =========================================================
     Title register: split into registers and numbered entries
     ========================================================= */
  var SECTION = /(?:^|\n)[ \t]*([ABC])[ \t]*[:.\-–][ \t]*(Property|Proprietorship|Charges)[ \t]+Register/gi;

  function splitEntries(letter, body) {
    var lines = body.split("\n"), entries = [], pre = [], cur = null, last = 0;
    lines.forEach(function (line) {
      var m = /^\s*(\d{1,3})(?:\s+|\s*$)(.*)$/.exec(line);
      var n = m ? parseInt(m[1], 10) : 0;
      // A wrapped address can put the next number at the start of a line ("…and being Flat 1,\n2 High Street").
      // When the entry so far stops mid-phrase (on a comma or a word such as "being" or "of"), keep reading it.
      var follows = cur && n === last + 1 && (/^\s*\(/.test(m[2]) || !/(?:,|\b(?:being|of|at|and|as|to|the|on|from|by|with|in))$/i.test(cur.text.trim()));
      if (m && (cur ? follows : n < 200)) {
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


  /* =========================================================
     Key details for pre-filling forms (used by the Client Form Pre-filler)
     ========================================================= */
  var MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
  var POSTCODE = /\(?\s*([A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2})\s*\)?\s*$/i;
  var pad = function (n) { return (n < 10 ? "0" : "") + n; };

  /* "12.03.2015", "12/03/2015", "12 March 2015" or "12 MAR 2015" to DD/MM/YYYY */
  function toDate(s) {
    s = String(s || "").trim();
    var m = /^(\d{1,2})[.\/\-](\d{1,2})[.\/\-](\d{4})$/.exec(s), d, mo, y;
    if (m) { d = +m[1]; mo = +m[2]; y = +m[3]; }
    else if ((m = /^(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})$/.exec(s))) { d = +m[1]; mo = MONTHS[m[2].toLowerCase().slice(0, m[2].toLowerCase().indexOf("sept") === 0 ? 4 : 3)]; y = +m[3]; }
    if (!mo || !d || d > 31 || mo > 12) return "";
    return pad(d) + "/" + pad(mo) + "/" + y;
  }

  /* Registers print names in capitals: "JOHN O'NEILL" becomes "John O'Neill". Mixed case is left alone. */
  var KEEP = { LLP: 1, PLC: 1, UK: 1, LTD: 0, II: 1, III: 1, HSBC: 1, TSB: 1, RBS: 1, NRAM: 1, BM: 1, UCB: 1, NHBC: 1, FRN: 1 };
  function nameCase(s) {
    s = String(s || "").replace(/\s+/g, " ").trim();
    return s.split(" ").map(function (w) {
      // Only words printed in capitals are changed ("McDONALD" counts: the Mc is kept as it is).
      if (/[a-z]/.test(w.replace(/^Ma?c(?=[A-Z])/, "")) || !/[A-Z]{2}/.test(w) || /[\[\]\d]/.test(w)) return w;
      if (KEEP[w.replace(/[^A-Z]/g, "")]) return w;
      return w.toLowerCase().replace(/(^|[-'’(])([a-z])/g, function (a, p, c) { return p + c.toUpperCase(); }).replace(/^(Ma?c)([a-z])/, function (a, p, c) { return /^Mc/.test(w) || /^MC/.test(w) || /^Mac[A-Z]/.test(w) ? p + c.toUpperCase() : a; });
    }).join(" ");
  }

  /* "PROPRIETOR: JOHN SMITH and JANE SMITH of 1 Road, Town AB1 2CD and ANNE JONES of 2 Lane, Town." */
  function proprietorNames(body) {
    var names = [], rest = body.replace(/\.\s*$/, "");
    var NEXT = /\s+and\s+(?=(?:\[|[A-Z][A-Z'’\-.]*\s+[A-Z(\[]))/;
    while (rest) {
      var of = rest.search(/\s+of\s+/i), head = of < 0 ? rest : rest.slice(0, of);
      head.split(/\s+and\s+|\s*,\s*(?=[A-Z\[])/).forEach(function (n) {
        n = n.replace(/\((?:Scot\.?\s*)?(?:Co\.?\s*Regn\.?|company|registered|FRN|incorporated)[^)]*\)/ig, "").replace(/\s+/g, " ").trim();
        if (n) names.push(nameCase(n));
      });
      if (of < 0) break;
      var after = rest.slice(of).replace(/^\s+of\s+/i, ""), nx = NEXT.exec(after);
      rest = nx ? after.slice(nx.index + nx[0].length) : "";
    }
    return names;
  }

  function field(text, label, labels) {
    var re = new RegExp(label + "\\s*:\\s*(.+?)(?=\\s+(?:" + labels.join("|") + ")\\s*:|$)", "i"), m = re.exec(text);
    return m ? m[1].trim() : "";
  }

  function summary(text) {
    // Official copies repeat a page header ("Title number X ...") and print "1 of 2" page counts. Drop them first.
    text = String(text || "").replace(/\r\n?/g, "\n")
      .replace(/^[ \t]*\d+[ \t]+of[ \t]+\d+[ \t]*$/gm, "")
      .replace(/([.)])[ \t]+\d+[ \t]+of[ \t]+\d+[ \t]*$/gm, "$1");
    var r = parse(text), out = { titleNo: r.titleNo, cls: r.cls, tenure: "", address: "", postcode: "", proprietors: [], ownedFrom: "", ownedFromSource: "", lease: null, refs: {} };
    var ents = r.entries;
    var dateOf = function (e) { var m = /^\(([^)]+)\)/.exec(e.text); return m ? toDate(m[1]) : ""; };
    var tag = function (e) { return (e.sec || "") + (e.n ? e.n : ""); };

    ents.forEach(function (e) {
      var t = e.text;
      if (e.sec !== "B" && e.sec !== "C") {
        var tm = /\b(freehold|leasehold)\s+land\b/i.exec(t);
        if (tm && !out.tenure) { out.tenure = tm[1].toLowerCase(); out.refs.tenure = tag(e); }
        var am = /\b(?:and\s+)?(?:being|known\s+as)\s+(.+?)(?:\.\s+(?:NOTE|The|This|As)\b.*)?\.?\s*$/i.exec(t);
        if (am && !out.address && tm) {
          var a = am[1].trim(), pc = POSTCODE.exec(a);
          if (pc) { out.postcode = pc[1].toUpperCase().replace(/\s*(\d[A-Z]{2})$/, " $1"); a = a.slice(0, pc.index).replace(/[\s,]+$/, ""); }
          out.address = a; out.refs.address = tag(e);
        }
        if (/short\s+particulars\s+of\s+the\s+lease/i.test(t) && !out.lease) {
          var L = ["Date", "Term", "Rent", "Parties", "Note"];
          out.lease = { date: field(t, "Date", L), term: field(t, "Term", L), rent: field(t, "Rent", L), parties: field(t, "Parties", L) };
          out.refs.lease = tag(e);
        }
      }
      if (e.sec === "B" || (!e.sec && !/charge/i.test(t))) {
        var pm = /PROPRIETORS?\s*:\s*(.+)$/i.exec(t);
        if (pm) {
          out.proprietors = out.proprietors.concat(proprietorNames(pm[1]));
          out.refs.proprietors = tag(e);
          if (!out.ownedFrom && dateOf(e)) { out.ownedFrom = dateOf(e); out.ownedFromSource = "registered"; out.refs.ownedFrom = tag(e); }
        }
        var pp = /price\s+stated\s+to\s+have\s+been\s+paid\s+on\s+(\d{1,2}(?:st|nd|rd|th)?\s+[A-Za-z]{3,9}\s+\d{4})/i.exec(t);
        if (pp && toDate(pp[1])) { out.ownedFrom = toDate(pp[1]); out.ownedFromSource = "price paid"; out.refs.ownedFrom = tag(e); }
      }
    });
    if (out.tenure === "freehold" && /leasehold/.test(out.cls)) out.tenure = "leasehold";
    return out;
  }

  root.SBL_REGISTER = { parse: parse, splitEntries: splitEntries, summary: summary, toDate: toDate, nameCase: nameCase, proprietorNames: proprietorNames };
})(window);
