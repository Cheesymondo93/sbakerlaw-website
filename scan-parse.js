/* =========================================================
   Scanned Form to Table: reading a page's text into columns.
   Pure functions, no page access, so it can be tested on its own.
   window.SBL_SCAN (browser) / module.exports (Node)
   ========================================================= */
(function (root) {
  "use strict";

  var DEFAULT_TYPES = ["Conveyancing", "Conv-Sale", "Conv-Purchase", "Probate", "Wills", "Conv-Transfer", "Conv-Lease Extension"];
  var DEFAULT_FROM = ["PB", "PHB", "CB"];

  /* ---------- layouts ---------- */
  var MATTER = {
    id: "matter",
    name: "Matter opening form",
    columns: [
      { key: "sur1", head: "Surname 1", kind: "surname", n: 0 },
      { key: "ini1", head: "Initials 1", kind: "initials", n: 0 },
      { key: "sur2", head: "Surname 2", kind: "surname", n: 1 },
      { key: "ini2", head: "Initials 2", kind: "initials", n: 1 },
      { key: "type", head: "Type of Case", kind: "pick", list: "types",
        labels: ["type of case", "case type", "type of matter", "matter type", "type of work", "work type", "department", "nature of matter"] },
      { key: "re", head: "RE", kind: "text",
        labels: ["re", "regarding", "property address", "address of property", "property", "matter description", "description of matter", "description", "matter"] },
      { key: "b1", head: "", kind: "blank" },
      { key: "b2", head: "", kind: "blank" },
      { key: "from", head: "FROM", kind: "pick", list: "from",
        labels: ["from", "referred by", "referral from", "referrer", "introduced by", "source", "branch", "office"] }
    ]
  };

  // A layout of the user's own: each column is looked for by its own heading.
  function customLayout(heads) {
    var cols = [], seen = {};
    heads.forEach(function (h, i) {
      h = String(h || "").replace(/[\t\r\n]+/g, " ").trim();
      var blank = !h || /^\(?blank\)?$/i.test(h);
      var key = "c" + i;
      if (seen[key]) return; seen[key] = 1;
      cols.push(blank ? { key: key, head: "", kind: "blank" } : { key: key, head: h, kind: "text", labels: [h.toLowerCase()] });
    });
    return { id: "custom", name: "Your own columns", columns: cols };
  }

  /* ---------- text helpers ---------- */
  function esc(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
  function labelSrc(l) { return esc(l).replace(/\\?\s+/g, "\\s*").replace(/s$/, "s?") + "(?:\\s*\\(s\\))?"; }
  function clean(v) {
    return String(v || "")
      .replace(/[_|\[\]{}]+/g, " ")         // ruled lines, box edges
      .replace(/[“”"]/g, "")
      .replace(/\s+/g, " ")
      .replace(/^[\s:;.,\-–—]+|[\s:;,\-–—]+$/g, "")
      .trim();
  }
  function lines(text) {
    return String(text || "").replace(/\r/g, "").split("\n").map(function (l) { return l.replace(/\s+$/, ""); });
  }

  // Words that start another field on the same line: a value stops when one appears with a colon.
  var STOPS = ["title", "forenames", "forename", "first names", "first name", "given names", "middle names", "surname", "last name", "family name",
    "initials", "address", "postcode", "post code", "date of birth", "dob", "d.o.b", "tel", "telephone", "phone", "mobile", "email", "e-mail",
    "fee earner", "matter no", "matter number", "client no", "client number", "client", "reference", "ref", "our ref", "your ref", "date", "signed",
    "price", "value", "amount", "type", "from", "re", "property", "name", "names", "occupation", "ni number", "source", "branch", "office",
    "supervisor", "partner", "department", "referred by"];

  var NEED_COLON = ["matter", "description", "property", "office", "branch", "source", "name", "names", "client", "clients", "department", "type"];

  // Find every place a label appears with a value after it.
  // A label counts at the start of a line, or anywhere when a colon follows it.
  function findAll(ls, labels, stops) {
    var out = [];
    var stopRe = new RegExp("(?:^|\\s)(?:" + stops.map(labelSrc).join("|") + ")\\s*[:]", "i");
    for (var i = 0; i < ls.length; i++) {
      var line = ls[i];
      for (var j = 0; j < labels.length; j++) {
        var re = new RegExp("(^|[\\s|])(" + labelSrc(labels[j]) + ")(\\s*:|\\s+[\\-–]\\s|\\s+|$)", "ig"), m;
        while ((m = re.exec(line))) {
          var at = m.index + m[1].length;
          var startOfLine = !line.slice(0, at).replace(/[\s|\[\]0-9.)]/g, "");
          var colon = /:/.test(m[3]);
          // mid-line a label needs a colon; at the start of a line it may stand alone,
          // except everyday words such as "Matter" or "Property", which need one anywhere
          if (!colon && (!startOfLine || NEED_COLON.indexOf(labels[j]) > -1)) continue;
          var rest = line.slice(m.index + m[0].length);
          var stop = rest.search(stopRe);
          if (stop > -1) rest = rest.slice(0, stop);
          var v = clean(rest), from = "same";
          if (!v) {
            // nothing on the same line: take the next line, unless it is another label
            for (var k = i + 1; k < Math.min(ls.length, i + 3); k++) {
              var nx = ls[k];
              if (!clean(nx)) continue;
              var lead = new RegExp("^\\s*(?:" + stops.map(labelSrc).join("|") + ")\\s*[:]", "i");
              // the next line is another field ("Type of case: ...") or a section heading ("Client 2")
              if (lead.test(nx) || /^\s*[A-Za-z][A-Za-z ()\/.'’-]{1,34}:/.test(nx) || /^\s*(client|party|applicant|buyer|seller|purchaser|vendor)\s*\d\s*$/i.test(nx)) break;
              v = clean(nx.split(stopRe)[0]); from = "next";
              break;
            }
          }
          if (v) out.push({ value: v, line: i, label: labels[j], from: from, pos: at });
          break;
        }
      }
    }
    // keep reading order: by line, then position on the line
    out.sort(function (a, b) { return a.line - b.line || a.pos - b.pos; });
    out.forEach(function (o) { o.rank = labels.indexOf(o.label); });
    // the same text found by two labels on one line counts once
    return out.filter(function (o, i) { return !out.slice(0, i).some(function (p) { return p.line === o.line && p.pos === o.pos; }); });
  }

  /* ---------- names ---------- */
  var TITLES = /^(mr|mrs|ms|miss|mx|dr|rev|revd|reverend|sir|dame|lady|lord|prof|professor|master)\.?$/i;
  // "JP" -> "J. P.": capitals, a full stop after each and a space between
  function fmtIni(s) {
    var l = String(s || "").replace(/[^A-Za-z]/g, "").toUpperCase().slice(0, 4).split("");
    return l.map(function (c) { return c + "."; }).join(" ");
  }
  function initialsOf(words) {
    return words.map(function (w) { var c = w.replace(/[^A-Za-z]/g, ""); return c ? c[0].toUpperCase() : ""; }).join("");
  }
  // "Mr John Paul Smith" -> { sur: "Smith", ini: "JP" }; "SMITH, John" -> { sur: "SMITH", ini: "J" }
  function parseName(s) {
    s = clean(s).replace(/\s*\(.*?\)\s*/g, " ").trim();
    if (!s || /\d/.test(s.replace(/\b[0-9]{1,2}\b/, ""))) return null;
    var sur, rest;
    if (/,/.test(s)) {
      var parts = s.split(",");
      sur = clean(parts[0]); rest = clean(parts.slice(1).join(" ")).split(" ");
    } else {
      var w = s.split(" ").filter(Boolean);
      sur = w.pop(); rest = w;
      // "Smith J" / "Smith JP": surname first then initials
      if (rest.length === 1 && /^[A-Z]{1,3}$/.test(sur) && !/^[A-Z]{1,3}$/.test(rest[0])) { var t = sur; sur = rest[0]; rest = [t]; }
    }
    rest = rest.filter(function (x) { return x && !TITLES.test(x); });
    var sw = sur.split(" ").filter(function (x) { return !TITLES.test(x); });
    sur = sw.join(" ");
    if (!sur || sur.length < 2) return null;
    var ini = rest.length === 1 && /^[A-Z]{1,4}$/.test(rest[0].replace(/\./g, "")) ? rest[0].replace(/\./g, "") : initialsOf(rest);
    return { sur: sur, ini: ini };
  }
  function splitNames(v) {
    return v.split(/\s+(?:and|&)\s+|\s*&\s*|\s*;\s*|\s*\/\s*/i).map(clean).filter(Boolean);
  }

  function readPeople(ls) {
    var ppl = [];
    var surs = findAll(ls, ["surname", "last name", "family name"], STOPS);
    var fores = findAll(ls, ["forenames", "forename", "first names", "first name", "given names", "christian names"], STOPS);
    var inis = findAll(ls, ["initials"], STOPS);
    if (surs.length) {
      surs.slice(0, 4).forEach(function (s, i) {
        var sur = clean(s.value.split(/\s{2,}/)[0]);
        var ini = "";
        if (inis[i]) ini = inis[i].value.replace(/[^A-Za-z]/g, "").toUpperCase().slice(0, 4);
        else if (fores[i]) ini = initialsOf(clean(fores[i].value).split(" ").filter(function (x) { return !TITLES.test(x); }));
        ini = fmtIni(ini);
        ppl.push({ sur: sur, ini: ini, how: "label", iniHow: ini ? "label" : "" });
      });
      return ppl;
    }
    var names = findAll(ls, ["client names", "client name", "name of client", "names of clients", "clients", "client", "full names", "full name", "names", "name"], STOPS);
    names.forEach(function (n) {
      splitNames(n.value).forEach(function (one) {
        var p = parseName(one);
        if (p && ppl.length < 4) ppl.push({ sur: p.sur, ini: fmtIni(p.ini), how: "label", iniHow: p.ini ? "label" : "" });
      });
    });
    // "Smith and Jones" style: a shared surname written once ("John and Jane Smith")
    if (ppl.length >= 2 && ppl[0].sur && ppl[0].ini === "" ) { /* leave as read */ }
    return ppl;
  }

  /* ---------- picking from a list ---------- */
  function norm(s) { return String(s).toLowerCase().replace(/[^a-z0-9]/g, ""); }
  function listHits(text, list, caseSensitive) {
    var hits = [];
    // longest first, so "Conv-Sale" is not also counted as something shorter
    var sorted = list.slice().sort(function (a, b) { return b.length - a.length; });
    var t = " " + text + " ";
    sorted.forEach(function (item) {
      if (!item) return;
      var re = new RegExp("(^|[^A-Za-z0-9])" + esc(item).replace(/\\-|\s+/g, "[\\s\\-–]*") + "(?=$|[^A-Za-z0-9])", caseSensitive ? "g" : "gi");
      var m;
      while ((m = re.exec(t))) {
        var s = m.index + m[1].length, e = s + m[0].length - m[1].length;
        if (!hits.some(function (h) { return s < h.e && e > h.s; })) hits.push({ item: item, s: s, e: e });
      }
    });
    var distinct = [];
    hits.forEach(function (h) { if (distinct.indexOf(h.item) < 0) distinct.push(h.item); });
    return distinct;
  }
  // Plain words that point to one case type, for forms that do not use the list's wording
  function typeFromWords(v, list) {
    var has = function (name) { for (var i = 0; i < list.length; i++) if (norm(list[i]) === norm(name)) return list[i]; return ""; };
    var s = v.toLowerCase(), sale = /\b(sale|selling|vendor|seller)\b/.test(s), pur = /\b(purchase|buying|buyer|purchaser)\b/.test(s);
    if (/lease\s*(hold)?\s*ext/.test(s)) return has("Conv-Lease Extension");
    if (/transfer|\btoe\b/.test(s)) return has("Conv-Transfer");
    if (sale && pur) return has("Conveyancing");
    if (sale) return has("Conv-Sale");
    if (pur) return has("Conv-Purchase");
    if (/probate|estate|administration|\bgrant\b|executor/.test(s)) return has("Probate");
    if (/\bwills?\b/.test(s)) return has("Wills");
    if (/convey|remortgage|re-mortgage/.test(s)) return has("Conveyancing");
    return "";
  }

  /* ---------- one form ---------- */
  function readForm(text, layout, lists) {
    lists = lists || {};
    var ls = lines(text), whole = ls.join("\n");
    var res = {}, people = null;
    var allLabels = STOPS.slice();
    layout.columns.forEach(function (c) { (c.labels || []).forEach(function (l) { if (allLabels.indexOf(l) < 0) allLabels.push(l); }); });

    layout.columns.forEach(function (c) {
      var r = { v: "", how: "" };
      if (c.kind === "blank") { res[c.key] = r; return; }
      if (c.kind === "surname" || c.kind === "initials") {
        if (!people) people = readPeople(ls);
        var p = people[c.n];
        if (p) {
          if (c.kind === "surname") r = { v: p.sur, how: p.how };
          else r = { v: p.ini, how: p.iniHow };
        } else if (c.n > 0 && people.length) {
          r = { v: "", how: "none" }; // the form names fewer people: an empty cell is expected
        }
        res[c.key] = r; return;
      }
      var found = findAll(ls, c.labels || [], allLabels);
      if (c.kind === "pick") {
        var list = lists[c.list] || (c.list === "from" ? DEFAULT_FROM : DEFAULT_TYPES);
        var cs = c.list === "from"; // codes such as PB are matched in capitals only
        for (var i = 0; i < found.length && !r.v; i++) {
          var hits = listHits(found[i].value, list, cs);
          if (hits.length === 1) r = { v: hits[0], how: "label" };
          else if (!hits.length && c.list === "types") {
            var w = typeFromWords(found[i].value, list);
            if (w) r = { v: w, how: "guess" };
          }
        }
        if (!r.v) {
          // not after its label: use it only if the page names just one item from the list
          var page = listHits(whole, list, cs);
          if (page.length === 1) r = { v: page[0], how: "guess" };
        }
      } else if (found.length) {
        // the most specific label wins ("Re" before "Property"), then the first on the page
        var best = found.slice().sort(function (a, b) { return a.rank - b.rank || a.line - b.line; })[0];
        r = { v: best.value, how: "label" };
      }
      res[c.key] = r;
    });
    return res;
  }

  /* ---------- the table, for Excel ---------- */
  function cell(v) {
    v = String(v == null ? "" : v).replace(/[\t\r\n]+/g, " ").trim();
    // stop Excel treating read text as a formula
    if (/^[=+\-@]/.test(v) && !/^-?\d[\d,.]*$/.test(v)) v = "'" + v;
    return v;
  }
  function toTSV(heads, rows, withHeads) {
    var out = [];
    if (withHeads) out.push(heads.map(cell).join("\t"));
    rows.forEach(function (r) { out.push(r.map(cell).join("\t")); });
    return out.join("\r\n");
  }
  function toHTML(heads, rows, withHeads) {
    var e = function (s) { return cell(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); };
    var h = "<table>";
    if (withHeads) h += "<tr>" + heads.map(function (x) { return "<th>" + e(x) + "</th>"; }).join("") + "</tr>";
    rows.forEach(function (r) { h += "<tr>" + r.map(function (x) { return "<td style=\"mso-number-format:'\\@'\">" + e(x) + "</td>"; }).join("") + "</tr>"; });
    return h + "</table>";
  }

  var api = {
    MATTER: MATTER, DEFAULT_TYPES: DEFAULT_TYPES, DEFAULT_FROM: DEFAULT_FROM,
    customLayout: customLayout, readForm: readForm, fmtIni: fmtIni, parseName: parseName, findAll: findAll,
    toTSV: toTSV, toHTML: toHTML, cell: cell, STOPS: STOPS
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SBL_SCAN = api;
})(this);
