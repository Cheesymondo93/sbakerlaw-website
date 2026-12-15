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
      { key: "re", head: "RE", kind: "text", more: 2,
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
  function labelSrc(l) { return esc(l).replace(/\\?\s+/g, "\\s*").replace(/s$/, "s?") + "(?:\\s*\\(s\\)|\\s*\\/\\s*s\\b)?"; }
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

  // Field names that end an address carried on to a following line
  var MORE_STOPS = ["home", "work", "telephone no", "tel no", "mobile", "e-mail", "email", "type of case", "source", "new client", "conflict check",
    "date of birth", "occupation", "fee earner", "matter no", "client no"];

  var NEED_COLON = ["matter", "description", "property", "office", "branch", "source", "name", "names", "client", "clients", "department", "type"];

  // Find every place a label appears with a value after it.
  // A label counts at the start of a line, or anywhere when a colon follows it.
  function findAll(ls, labels, stops, keepEmpty) {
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
              // a printed label with no colon, such as "FIRST NAME/S" under an empty "SURNAME"
              var bare = new RegExp("^\\s*(?:" + stops.concat(labels).map(labelSrc).join("|") + ")(?:\\s*[:.]|\\s{2,}|\\s*$)", "i");
              // the next line is another field ("Type of case: ...") or a section heading ("Client 2")
              if (lead.test(nx) || bare.test(nx) || /^\s*[A-Za-z][A-Za-z ()\/.'’-]{1,34}:/.test(nx) || /^\s*(client|party|applicant|buyer|seller|purchaser|vendor)\s*\d\s*$/i.test(nx)) break;
              v = clean(nx.split(stopRe)[0]); from = "next";
              break;
            }
          }
          if (v || keepEmpty) out.push({ value: v, line: i, label: labels[j], from: from, pos: at });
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
  // "SMITH" or "smith" -> "Smith"; "o'neill" -> "O'Neill"; "smith-jones" -> "Smith-Jones".
  // A name already in mixed case, such as "McDonald" or "de Souza", is left as written.
  function nameCase(s) {
    s = String(s || "");
    if (s !== s.toUpperCase() && s !== s.toLowerCase()) return s;
    return s.toLowerCase().replace(/(^|[\s\-'’])([a-z])/g, function (a, p, c) { return p + c.toUpperCase(); })
      .replace(/\bMc([a-z])/g, function (a, c) { return "Mc" + c.toUpperCase(); });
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
      // one label can hold two people: "SURNAME  Smith & Jones", "FIRST NAME/S  John Paul & Jane"
      surs.slice(0, 4).forEach(function (s, i) {
        var sp = splitNames(s.value), fp = fores[i] ? splitNames(fores[i].value) : [], ip = inis[i] ? splitNames(inis[i].value) : [];
        var n = Math.max(sp.length, fp.length, ip.length);
        for (var k = 0; k < n && ppl.length < 4; k++) {
          // a surname written once is shared by everyone named in the first names box
          var sur = sp[k] || (sp.length === 1 ? sp[0] : "");
          var ini = "";
          if (ip[k]) ini = ip[k].replace(/[^A-Za-z]/g, "").toUpperCase().slice(0, 4);
          else if (fp[k]) ini = initialsOf(clean(fp[k]).split(" ").filter(function (x) { return !TITLES.test(x); }));
          ini = fmtIni(ini);
          sur = nameCase(clean(sur));
          if (sur || ini) ppl.push({ sur: sur, ini: ini, how: sur ? "label" : "", iniHow: ini ? "label" : "" });
        }
      });
      return ppl;
    }
    var names = findAll(ls, ["client names", "client name", "name of client", "names of clients", "clients", "client", "full names", "full name", "names", "name"], STOPS);
    names.forEach(function (n) {
      splitNames(n.value).forEach(function (one) {
        var p = parseName(one);
        if (p && ppl.length < 4) ppl.push({ sur: nameCase(p.sur), ini: fmtIni(p.ini), how: "label", iniHow: p.ini ? "label" : "" });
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
        if (!r.v && !found.length) {
          // no label on the page at all: use it only if the page names just one item from the list.
          // When the label is there but its answer could not be read (handwriting), the cell is left empty.
          var page = listHits(whole, list, cs);
          if (page.length === 1) r = { v: page[0], how: "guess" };
        }
      } else if (found.length) {
        // the most specific label wins ("Re" before "Property"), then the first on the page
        var best = found.slice().sort(function (a, b) { return a.rank - b.rank || a.line - b.line; })[0];
        var v = best.value;
        // an address can run on to the next line or two, up to the next label ("HOME:", "Telephone No.")
        if (c.more && best.from === "same") {
          var lead = new RegExp("^\\s*(?:" + allLabels.concat(MORE_STOPS).map(labelSrc).join("|") + ")(?:\\s*[:.]|\\s{2,}|\\s*$)", "i");
          for (var k = best.line + 1, got = 0, gap = 0; k < ls.length && got < c.more; k++) {
            var nx = ls[k];
            if (!clean(nx)) { if (gap++) break; continue; } // the reader often leaves one empty line between
            if (lead.test(nx) || /:/.test(nx) || /^[^a-z]*$/.test(nx) && !/\d/.test(nx)) break;
            v += ", " + clean(nx); got++;
          }
        }
        r = { v: v, how: "label" };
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


  /* =========================================================
     Anonymised report. Built only from what the user chooses to
     copy. Keeps the layout of each page and where the right answer
     sat on it; anything that is not ordinary form wording is hidden.
     ========================================================= */
  var VERSION = "2026-12-15d";
  var FORM_WORDS = ("a an and or of the to for by in on at as is be if any all no yes not none n/a na tick box boxes please " +
    "client clients party parties applicant applicants buyer buyers seller sellers purchaser purchasers vendor vendors " +
    "matter matters opening open new form details detail information info section part page office use only internal " +
    "mr mrs ms miss mx dr rev title titles forename forenames first middle given christian last family surname surnames name names full initial initials " +
    "type types case cases work nature department dept description regarding re from referred referral referrer introduced source branch " +
    "fee earner supervisor partner responsible authorised approved signed signature date dated reference ref our your no number numbers " +
    "address addresses property postcode post code telephone tel phone mobile home work email e-mail contact correspondence " +
    "date birth dob occupation ni national insurance id identity checked verified aml risk conflict search searches " +
    "sale purchase sale/purchase remortgage transfer equity lease extension leasehold freehold conveyancing conv probate estate wills will lpa " +
    "price value amount estimate quote quoted funding lender mortgage deposit cost costs vat disbursements " +
    "1 2 3 4 one two three four second first other joint sole").split(" ");

  function vocab(layout, lists) {
    var v = {};
    var add = function (s) { String(s || "").toLowerCase().split(/[\s\-\/]+/).forEach(function (w) { w = w.replace(/[^a-z0-9]/g, ""); if (w) v[w] = 1; }); };
    FORM_WORDS.forEach(add); STOPS.forEach(add);
    layout.columns.forEach(function (c) { add(c.head); (c.labels || []).forEach(add); });
    return v;
  }
  function lev(a, b) {
    var m = a.length, n = b.length, d = [], i, j;
    for (i = 0; i <= m; i++) { d[i] = [i]; }
    for (j = 1; j <= n; j++) d[0][j] = j;
    for (i = 1; i <= m; i++) for (j = 1; j <= n; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[m][n];
  }
  // "Smith-Jones" -> "Xxxxx-Xxxxx": how a value was written, without the value
  function shape(v) {
    return String(v || "").replace(/[A-Z]/g, "X").replace(/[a-z]/g, "x").replace(/\d/g, "9");
  }
  function valueRe(v, isIni) {
    v = String(v || "").trim();
    if (isIni) {
      var l = v.replace(/[^A-Za-z]/g, "");
      if (l.length < 2) return null;
      return new RegExp("(^|[^A-Za-z])(" + l.split("").join("[.\\s]*") + "\\.?)(?=$|[^A-Za-z])", "gi");
    }
    if (v.replace(/[^A-Za-z0-9]/g, "").length < 2) return null;
    return new RegExp("(^|[^A-Za-z0-9])(" + esc(v).replace(/(\\\s|\s)+/g, "\\s+") + ")(?=$|[^A-Za-z0-9])", "gi");
  }

  // lines: the page text; marks: [{ v, label, ini }] values to show as placeholders
  function anonText(lines, marks, words, keepWords) {
    var held = [], ph = function (t) { held.push(t); return "\u0002" + (held.length - 1) + "\u0003"; };
    // one value in two columns (two clients with the same surname) is shown once with both names
    var byV = {}, merged = [];
    marks.forEach(function (m) {
      var k = String(m.v).toLowerCase().replace(/\s+/g, " ").trim();
      if (byV[k]) { if (byV[k].label.split(" / ").indexOf(m.label) < 0) byV[k].label += " / " + m.label; }
      else { byV[k] = { v: m.v, label: m.label, ini: m.ini }; merged.push(byV[k]); }
    });
    marks = merged;
    var out = lines.map(function (line) {
      var t = line;
      marks.slice().sort(function (a, b) { return String(b.v).length - String(a.v).length; }).forEach(function (m) {
        var re = valueRe(m.v, m.ini);
        if (re) t = t.replace(re, function (a, pre) { return pre + ph("[" + m.label + "]"); });
      });
      // label wording: up to four words just before a colon is kept, unless it was a value
      var keep = {};
      t.replace(/((?:[A-Za-z()'’\/.\-]+[ ]?){1,4})\s*:/g, function (a, lab) { lab.toLowerCase().split(/[\s\-\/]+/).forEach(function (w) { keep[w.replace(/[^a-z0-9]/g, "")] = 1; }); return a; });
      var parts = t.split(/(\s+)/), res = [], hidden = false;
      parts.forEach(function (p) {
        if (/^\s+$/.test(p)) { res.push(p.length > 2 ? "   " : " "); return; }
        if (!p) return;
        if (/\u0002/.test(p)) { res.push(p); hidden = false; return; }
        var core = p.toLowerCase().replace(/[^a-z0-9]/g, "");
        var lead = p.match(/^[^A-Za-z0-9]*/)[0], tail = p.match(/[^A-Za-z0-9]*$/)[0];
        if (!core) { res.push(p); hidden = false; return; }
        if ((words[core] || keep[core] || keepWords[p.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, "")]) && !/\d{3,}/.test(core)) { res.push(p); hidden = false; return; }
        if (hidden && !lead) {
          // join a run of hidden words into one marker, keeping trailing punctuation such as a colon
          var last = res.length - 1; while (last >= 0 && /^\s+$/.test(res[last])) last--;
          res.splice(last + 1); res[last] = res[last].replace(/[^\]]*$/, "") + tail; return;
        }
        res.push(lead + "[text]" + tail); hidden = true;
      });
      return res.join("");
    });
    return out.join("\n").replace(/\u0002(\d+)\u0003/g, function (a, i) { return held[+i]; });
  }

  // forms: [{ label, how, lines, orig: {key: {v, how}}, now: {key: {v, how}}, src: {key: "typed" | "line N"} }]
  function report(opts) {
    var layout = opts.layout, lists = opts.lists || {}, forms = opts.forms || [];
    var cols = layout.columns.filter(function (c) { return c.kind !== "blank"; });
    var words = vocab(layout, lists);
    // list entries (case types, FROM codes) are the user's own wording, not personal data
    var keepWords = {};
    [].concat(lists.types || [], lists.from || []).forEach(function (x) { x.split(/\s+/).forEach(function (w) { keepWords[w] = 1; }); });
    var isList = function (c) { return c.kind === "pick"; };
    var tally = {}; cols.forEach(function (c) { tally[c.key] = { ok: 0, fixed: 0, filled: 0, cleared: 0, empty: 0 }; });

    var rows = [];
    forms.forEach(function (f, i) {
      var notes = [], marks = [];
      cols.forEach(function (c) {
        var o = (f.orig[c.key] || {}).v || "", n = (f.now[c.key] || {}).v || "", name = c.head || c.key;
        var how = (f.orig[c.key] || {}).how, src = f.src[c.key];
        var ini = c.kind === "initials";
        if (o === n) { if (n) tally[c.key].ok++; else tally[c.key].empty++; }
        else if (!o) tally[c.key].filled++;
        else if (!n) tally[c.key].cleared++;
        else tally[c.key].fixed++;
        if (!isList(c)) {
          if (n) marks.push({ v: n, label: name, ini: ini });
          if (o && o !== n) marks.push({ v: o, label: name + ", as read", ini: ini });
        }
        if (o === n) return;
        var line = "  " + name + ": ";
        var said = function (v) { return "\"" + (isList(c) ? v : shape(v)) + "\""; };
        if (!o) line += "not read, filled in by hand as " + said(n);
        else if (!n) line += "read as " + said(o) + " (" + (how === "guess" ? "found away from its label" : "beside its label") + "), cleared by hand";
        else line += "read as " + said(o) + " (" + (how === "guess" ? "found away from its label" : "beside its label") + "), corrected to " + said(n) +
          (isList(c) ? "" : ", " + lev(o.toLowerCase(), n.toLowerCase()) + " character" + (lev(o.toLowerCase(), n.toLowerCase()) === 1 ? "" : "s") + " different");
        if (n) line += src ? (src === "typed" ? "; typed" : "; taken from " + src + " of the read text") : "";
        if (n && !isList(c)) {
          var re = valueRe(n, ini), at = -1;
          if (re) f.lines.some(function (l, k) { re.lastIndex = 0; if (re.test(l)) { at = k + 1; return true; } return false; });
          line += at > 0 ? ". The right value is on line " + at + " below." : ". The right value does not appear in the read text (misread, handwritten or in a tick box).";
        }
        notes.push(line);
      });
      if (!notes.length) return;
      rows.push("Row " + (i + 1) + " (" + f.label + ", " + (f.how || "") + ")", notes.join("\n"),
        "  Read text, anonymised:", "  ----------",
        anonText(f.lines, marks, words, keepWords).split("\n").map(function (l, k) { return ("   " + (k + 1)).slice(-5) + "  " + l; }).join("\n"),
        "  ----------", "");
    });

    var rep = [
      "Scanned Form to Table: anonymised report",
      "Parser version " + VERSION + ". Form: " + layout.name + ". Pages to each form: " + (opts.ppf || 1) + ". Rows: " + forms.length + ".",
      "Columns: " + layout.columns.map(function (c) { return c.head || "(blank)"; }).join(" | "),
      "Type of case list: " + (lists.types || []).join(", "),
      "FROM list: " + (lists.from || []).join(", "),
      "",
      "Per column (read and left alone / corrected / filled in by hand / cleared / left empty)"
    ];
    cols.forEach(function (c) { var t = tally[c.key]; rep.push("- " + (c.head || c.key) + ": " + [t.ok, t.fixed, t.filled, t.cleared, t.empty].join(" / ")); });
    rep.push("");
    if (rows.length) rep.push("Rows with changes (values shown as placeholders; X = capital, x = small letter, 9 = digit)", "", rows.join("\n"));
    else rep.push("No cells were changed, so there are no rows to show.");
    return rep.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  }


  /* ---------- where each field sits on the page ----------
     lines: [{ text, page, x0, y0, x1, y1 }] with positions as fractions of the page.
     Returns { key: { page, x0, y0, x1, y1, label } }: the label's line, widened to the
     right edge and down a little, which is where the written answer should be. */
  var SUR_LABELS = ["surname", "last name", "family name"];
  var FORE_LABELS = ["forenames", "forename", "first names", "first name", "given names", "christian names"];
  var NAME_LABELS = ["client names", "client name", "name of client", "names of clients", "clients", "client", "full names", "full name", "names", "name"];
  function locate(lines, layout) {
    var ls = lines.map(function (l) { return l.text; }), out = {};
    var allLabels = STOPS.slice();
    layout.columns.forEach(function (c) { (c.labels || []).forEach(function (l) { if (allLabels.indexOf(l) < 0) allLabels.push(l); }); });
    var area = function (hit) {
      var l = lines[hit.line], h = Math.max(0.012, l.y1 - l.y0);
      // about three lines above and four below, so the writing is seen with what is around it
      var a = { page: l.page, x0: Math.max(0, l.x0 - 0.02), y0: Math.max(0, l.y0 - h * 4), x1: 0.98, y1: Math.min(1, l.y1 + h * 5), fy0: l.y0, fy1: l.y1, label: hit.label };
      var nx = lines[hit.line + 1];
      if (hit.from === "next" && nx && nx.page === l.page) { a.y1 = Math.min(1, Math.max(a.y1, nx.y1 + h * 2)); a.fy1 = nx.y1; }
      return a;
    };
    var hits = function (labels) { return findAll(ls, labels, allLabels, true); };
    var sur = hits(SUR_LABELS), fore = hits(FORE_LABELS), ini = hits(["initials"]), names = hits(NAME_LABELS);
    layout.columns.forEach(function (c) {
      var h = null;
      if (c.kind === "blank") return;
      if (c.kind === "surname") { var L = sur.length ? sur : names; h = L[c.n] || L[0]; }
      else if (c.kind === "initials") { var I = ini.length ? ini : fore.length ? fore : names; h = I[c.n] || I[0]; }
      else {
        var f = hits(c.labels || []);
        f.forEach(function (o) { o.rank = (c.labels || []).indexOf(o.label); });
        h = f.sort(function (a, b) { return a.rank - b.rank || a.line - b.line; })[0];
      }
      if (h) out[c.key] = area(h);
    });
    return out;
  }

  var api = {
    MATTER: MATTER, DEFAULT_TYPES: DEFAULT_TYPES, DEFAULT_FROM: DEFAULT_FROM,
    customLayout: customLayout, readForm: readForm, fmtIni: fmtIni, parseName: parseName, findAll: findAll,
    toTSV: toTSV, toHTML: toHTML, cell: cell, STOPS: STOPS, locate: locate,
    report: report, anonText: anonText, VERSION: VERSION
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SBL_SCAN = api;
})(this);
