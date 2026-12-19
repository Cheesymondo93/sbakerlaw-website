/* =========================================================
   Kinds of data for the Camera Text Capture and the Standard
   Letter Writer: how each is found in a line of text, tidied up
   and written in a letter. Plain functions, no network.
   Exposes window.SBL_TYPES.
   ========================================================= */
(function () {
  "use strict";

  var MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  var MON_RE = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
  // the shapes Royal Mail uses, with the letters each place allows
  var PC_RE = /\b([A-PR-UWYZ](?:[0-9]{1,2}|[A-HK-Y][0-9]{1,2}|[0-9][A-HJKPSTUW]|[A-HK-Y][0-9][ABEHMNPRVWXY]))\s*([0-9][ABD-HJLNP-UW-Z]{2})\b/i;
  var TITLES = { mr: "Mr", mrs: "Mrs", ms: "Ms", miss: "Miss", mx: "Mx", dr: "Dr", prof: "Prof", professor: "Professor", rev: "Rev", revd: "Revd", sir: "Sir", dame: "Dame", lord: "Lord", lady: "Lady", master: "Master" };

  function clean(s) { return String(s == null ? "" : s).replace(/[\u2018\u2019]/g, "'").replace(/[ \t]+/g, " ").trim(); }
  function pad(n) { return (n < 10 ? "0" : "") + n; }

  /* ---------- dates ---------- */
  function validDate(d, m, y) {
    if (!(m >= 1 && m <= 12 && d >= 1 && y >= 1800 && y <= 2200)) return null;
    var t = new Date(y, m - 1, d);
    return t.getDate() === d ? { d: d, m: m, y: y } : null;
  }
  function fullYear(y) {
    y = +y;
    if (y >= 100) return y;
    var now = new Date().getFullYear() % 100;
    return y <= now + 10 ? 2000 + y : 1900 + y;
  }
  // finds the first date in a piece of text; day first, as in the UK
  function findDate(text) {
    var s = clean(text).replace(/(\d)(st|nd|rd|th)\b/gi, "$1"), m;
    if ((m = s.match(/\b(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})\b/))) return withAt(validDate(+m[3], +m[2], +m[1]), m);
    if ((m = s.match(/\b(\d{1,2})\s*[\/.\-]\s*(\d{1,2})\s*[\/.\-]\s*(\d{4}|\d{2})\b/))) return withAt(validDate(+m[1], +m[2], fullYear(m[3])), m);
    if ((m = s.match(new RegExp("\\b(\\d{1,2})(?:\\s+of)?[\\s.\\-/]*" + MON_RE + "\\.?[\\s,.\\-/]*(\\d{4}|\\d{2})\\b", "i")))) return withAt(validDate(+m[1], monthNo(m[2]), fullYear(m[3])), m);
    if ((m = s.match(new RegExp("\\b" + MON_RE + "\\.?\\s+(\\d{1,2}),?\\s+(\\d{4})\\b", "i")))) return withAt(validDate(+m[2], monthNo(m[1]), +m[3]), m);
    return null;
  }
  function withAt(d, m) { if (d) { d.match = m[0]; } return d; }
  function monthNo(s) { return ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(s.slice(0, 3).toLowerCase()) + 1; }
  function shortDate(d) { return pad(d.d) + "/" + pad(d.m) + "/" + d.y; }
  function longDate(d) { return d.d + " " + MONTHS[d.m - 1] + " " + d.y; }
  function today() { var t = new Date(); return { d: t.getDate(), m: t.getMonth() + 1, y: t.getFullYear() }; }

  /* ---------- postcodes ---------- */
  function formatPostcode(s) {
    var m = clean(s).toUpperCase().match(PC_RE);
    return m ? m[1] + " " + m[2] : "";
  }
  function findPostcode(text) {
    var s = String(text || "").toUpperCase(), m = s.match(PC_RE);
    if (m) return { value: m[1] + " " + m[2], match: m[0] };
    // a postcode read with the usual mix-ups (O for 0, I for 1, S for 5) in the
    // places where only a number can go
    m = s.match(/\b([A-Z]{1,2}[0-9OISZB][A-Z0-9]?)\s*([0-9OISZB][A-Z0-9]{2})\b/);
    if (m && /[0-9]/.test(m[0])) {
      var fixed = fixPcChars(m[1], m[2]);
      if (fixed) return { value: fixed, match: m[0], guessed: true };
    }
    return null;
  }
  var TO_DIGIT = { O: "0", I: "1", L: "1", S: "5", Z: "2", B: "8" };
  var TO_LETTER = { 0: "O", 1: "I", 5: "S", 2: "Z", 8: "B" };
  function fixPcChars(out, inw) {
    // outward: letters, then a digit, then an optional letter or digit
    var lead = out.match(/^([A-Z0-9]{1,2}?)([0-9OISZBL])([A-Z0-9]?)$/);
    if (!lead) return "";
    var area = lead[1].replace(/[0-9]/g, function (c) { return TO_LETTER[c] || c; });
    if (!/^[A-Z]{1,2}$/.test(area)) return "";
    var d = TO_DIGIT[lead[2]] || lead[2];
    var i0 = TO_DIGIT[inw[0]] || inw[0];
    var rest = inw.slice(1).replace(/[0-9]/g, function (c) { return TO_LETTER[c] || c; });
    if (!/^[0-9]$/.test(i0) || !/^[A-Z]{2}$/.test(rest)) return "";
    var tails = [lead[3], TO_DIGIT[lead[3]] || lead[3]];
    for (var t = 0; t < tails.length; t++) {
      var cand = area + d + tails[t] + " " + i0 + rest;
      if (new RegExp("^" + PC_RE.source + "$", "i").test(cand)) return cand;
    }
    return "";
  }

  /* ---------- names ---------- */
  function capWord(w, first) {
    if (!w) return w;
    var lw = w.toLowerCase();
    if (!first && /^(and|of|the|van|von|de|der|den|da|di|du|la|le|del|della|bin|binti|ibn)$/.test(lw)) return lw;
    return lw.replace(/(^|[-'])([a-z\u00e0-\u00ff])/g, function (m, a, b) { return a + b.toUpperCase(); })
      .replace(/(^|-)Mc([a-z])/g, function (m, a, b) { return a + "Mc" + b.toUpperCase(); });
  }
  // words in capitals or in small letters are given a capital first letter;
  // words with mixed case, numbers or full stops (J.P., SW20, McKay) are kept
  function tidyCase(s) {
    return clean(s).split(" ").map(function (w, i) {
      if (/[0-9.]/.test(w) || !/[A-Za-z]/.test(w)) return w;
      var up = w === w.toUpperCase(), low = w === w.toLowerCase();
      if (up && w.replace(/[^A-Z]/g, "").length < 3 && !/^[A-Z]{2}$/.test(w)) return w; // initials such as "J"
      return up || low ? capWord(w, i === 0) : w;
    }).join(" ");
  }
  function tidyName(s) {
    s = clean(s).replace(/^(name|full name|client|client name|clients?|to)\s*[:\-]\s*/i, "");
    s = s.replace(/\s*\+\s*|\s*&\s*/g, " & ");
    s = tidyCase(s);
    // titles without a full stop, as is usual in British letters
    return s.replace(/\b(Mr|Mrs|Ms|Mx|Dr|Prof|Rev|Revd|MR|MRS|MS|DR)\.(?=\s|$)/g, "$1")
      .replace(/\b(MR|MRS|MS|MISS|DR|MX)\b/g, function (t) { return TITLES[t.toLowerCase()]; });
  }
  // "Mr John Smith & Mrs Jane Smith", "John and Jane Smith", "Mr & Mrs Smith"
  function parseName(s) {
    s = tidyName(s);
    var parts = s.split(/\s+(?:&|and)\s+/i).filter(Boolean).slice(0, 4);
    var people = parts.map(function (p) {
      var w = p.split(" ").filter(Boolean), title = "";
      if (w.length && TITLES[w[0].toLowerCase().replace(/\.$/, "")]) title = TITLES[w.shift().toLowerCase().replace(/\.$/, "")];
      var surname = w.length > 1 ? w.pop() : (title && w.length === 1 ? w.pop() : "");
      while (w.length && /^(van|von|de|der|den|da|di|du|la|le|del|della|bin|binti|ibn)$/i.test(w[w.length - 1])) surname = w.pop() + " " + surname;
      return { title: title, first: w.join(" "), surname: surname };
    });
    // a shared surname given once at the end
    var last = people.length ? people[people.length - 1].surname : "";
    people.forEach(function (p) {
      if (!p.surname && last) { p.surname = last; }
    });
    return { full: s, people: people };
  }
  function salutation(s) {
    var n = parseName(s), p = n.people;
    if (!p.length) return "Dear Sir or Madam";
    var same = p.every(function (x) { return x.surname === p[0].surname; });
    function one(x, withSurname) {
      if (x.title) return x.title + (withSurname ? " " + x.surname : "");
      return x.first + (withSurname ? " " + x.surname : "");
    }
    if (p.length === 1) return "Dear " + (p[0].title ? p[0].title + " " + p[0].surname : (p[0].first + " " + p[0].surname).trim());
    if (same && p.every(function (x) { return x.title; })) {
      return "Dear " + p.map(function (x) { return x.title; }).join(" and ").replace(/ and ([^ ]+)$/, " and $1") + " " + p[0].surname;
    }
    if (same && p.every(function (x) { return !x.title && x.first; })) {
      return "Dear " + p.map(function (x) { return x.first; }).join(" and ") + " " + p[0].surname;
    }
    return "Dear " + p.map(function (x) { return one(x, true); }).join(" and ");
  }

  /* ---------- addresses ---------- */
  function tidyAddress(s) {
    var lines = String(s || "").split(/\n|,/).map(clean).filter(Boolean);
    var pc = "";
    lines = lines.map(function (l) {
      var f = findPostcode(l);
      if (f && !pc) {
        pc = f.value;
        l = clean(l.replace(f.match, ""));
      }
      return tidyCase(l.replace(/^(address|home address|property|re)\s*[:\-]\s*/i, ""));
    }).filter(Boolean);
    // drop a line repeated by the reader
    lines = lines.filter(function (l, i) { return lines.indexOf(l) === i; });
    if (pc) lines.push(pc);
    return lines.join("\n");
  }
  function addressPostcode(s) {
    var f = findPostcode(s);
    return f ? f.value : "";
  }

  /* ---------- telephone numbers ---------- */
  function tidyPhone(s) {
    var raw = clean(s).replace(/^(tel|telephone|phone|mobile|mob|home|work)\.?\s*(no\.?|number)?\s*[:\-]?\s*/i, "");
    var ext = "";
    raw = raw.replace(/\s*(?:ext\.?|extension|x)\s*(\d{1,6})\s*$/i, function (m, e) { ext = e; return ""; });
    var d = raw.replace(/[oO]/g, "0").replace(/[^\d+]/g, "");
    if (/^\+44/.test(d)) d = "0" + d.slice(3);
    else if (/^0044/.test(d)) d = "0" + d.slice(4);
    d = d.replace(/^0\(?0/, "0");
    var out;
    if (!/^0\d{9,10}$/.test(d)) out = clean(s);
    else if (/^07/.test(d)) out = d.slice(0, 5) + " " + d.slice(5);
    else if (/^02/.test(d)) out = d.slice(0, 3) + " " + d.slice(3, 7) + " " + d.slice(7);
    else if (/^01\d1/.test(d) || /^011/.test(d) || /^0[389]/.test(d)) out = d.slice(0, 4) + " " + d.slice(4, 7) + " " + d.slice(7);
    else out = d.slice(0, 5) + " " + d.slice(5);
    return out + (ext ? " ext. " + ext : "");
  }
  var PHONE_RE = /(?:\+44\s?\(?0?\)?|\b0)(?:[\s\-]?\d){9,10}\b/;

  /* ---------- the rest ---------- */
  function tidyEmail(s) {
    var e = clean(s).replace(/^(e-?mail|email address)\s*[:\-]?\s*/i, "")
      .replace(/\s*\(at\)\s*|\s+at\s+/i, "@").replace(/\s+/g, "").replace(/[,;]$/, "");
    return e.toLowerCase();
  }
  var EMAIL_RE = /[A-Za-z0-9._%+\-]+\s?@\s?[A-Za-z0-9.\-]+\.[A-Za-z]{2,}/;
  function tidyMoney(s) {
    var m = clean(s).replace(/,/g, "").match(/-?\d+(?:\.\d{1,2})?/);
    if (!m) return clean(s);
    var n = +m[0];
    var whole = Math.round(n * 100) % 100 === 0;
    return "\u00a3" + n.toLocaleString("en-GB", { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 });
  }
  var MONEY_RE = /\u00a3\s?\d[\d,]*(?:\.\d{2})?/;

  /* ---------- the kinds, as the pages use them ---------- */
  var KINDS = {
    text:      { label: "Text",             tidy: function (s) { return clean(s); } },
    name:      { label: "Name",             tidy: tidyName },
    date:      { label: "Date",             tidy: function (s) { var d = findDate(s); return d ? shortDate(d) : clean(s); } },
    address:   { label: "Address",          tidy: tidyAddress, multi: true },
    postcode:  { label: "Postcode",         tidy: function (s) { return formatPostcode(s) || clean(s).toUpperCase(); } },
    phone:     { label: "Telephone",        tidy: tidyPhone },
    email:     { label: "Email",            tidy: tidyEmail },
    reference: { label: "Reference",        tidy: function (s) { return clean(s).replace(/^(our|your)?\s*ref(erence)?\.?\s*(no\.?)?\s*[:\-]?\s*/i, ""); } },
    money:     { label: "Amount (\u00a3)",  tidy: tidyMoney }
  };
  var ORDER = ["text", "name", "date", "address", "postcode", "phone", "email", "reference", "money"];

  // a short note of how a value has been understood, shown under the field
  function explain(kind, v) {
    if (!v) return "";
    if (kind === "date") { var d = findDate(v); return d ? longDate(d) : "Not a date I can read. Use DD/MM/YYYY."; }
    if (kind === "name") {
      var n = parseName(v);
      return n.people.length ? salutation(v) : "";
    }
    if (kind === "email") return EMAIL_RE.test(v) ? "" : "This does not look like a whole email address.";
    if (kind === "phone") return /^0\d{2,4} \d/.test(v) ? "" : "Not a UK number I can read.";
    if (kind === "postcode") return formatPostcode(v) ? "" : "Not a whole postcode.";
    return "";
  }

  // a value as it should read in a letter
  function forLetter(kind, v, opts) {
    opts = opts || {};
    if (!v) return "";
    if (kind === "date") { var d = findDate(v); return d ? (opts.shortDates ? shortDate(d) : longDate(d)) : v; }
    return v;
  }

  // the kind a column heading suggests, for pasted tables and templates
  function guessKind(heading) {
    var h = String(heading || "").toLowerCase();
    if (/post\s?code/.test(h)) return "postcode";
    if (/address|property|premises/.test(h)) return "address";
    if (/date|d\.?o\.?b|born|when/.test(h)) return "date";
    if (/e-?mail/.test(h)) return "email";
    if (/phone|tel|mobile/.test(h)) return "phone";
    if (/\bref|reference|matter no|file no/.test(h)) return "reference";
    if (/price|amount|fee|cost|deposit|£|sum/.test(h)) return "money";
    if (/name|client|buyer|seller|purchaser|vendor|testator|addressee|recipient/.test(h)) return "name";
    return "text";
  }

  window.SBL_TYPES = {
    KINDS: KINDS, ORDER: ORDER, MONTHS: MONTHS,
    clean: clean, tidyCase: tidyCase,
    findDate: findDate, shortDate: shortDate, longDate: longDate, today: today,
    findPostcode: findPostcode, formatPostcode: formatPostcode, PC_RE: PC_RE,
    tidyName: tidyName, parseName: parseName, salutation: salutation,
    tidyAddress: tidyAddress, addressPostcode: addressPostcode,
    tidyPhone: tidyPhone, PHONE_RE: PHONE_RE, tidyEmail: tidyEmail, EMAIL_RE: EMAIL_RE,
    tidyMoney: tidyMoney, MONEY_RE: MONEY_RE,
    explain: explain, forLetter: forLetter, guessKind: guessKind
  };
})();
