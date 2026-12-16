/* =========================================================
   Mirror Will engine: reads a Word (.docx) will in the browser,
   swaps the testator and their partner, turns the pronouns that
   refer to them round where their genders differ, and writes the
   file back with only the words changed.
   No library, no network. Exposes window.SBL_MIRROR.
   ========================================================= */
(function () {
  "use strict";

  var W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  var XML_NS = "http://www.w3.org/XML/1998/namespace";

  /* ---------- ZIP reading and writing ---------- */
  var CRC_TABLE = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(bytes) {
    var c = 0xFFFFFFFF;
    for (var i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  function streamBytes(bytes, stream) {
    var out = new Blob([bytes]).stream().pipeThrough(stream);
    return new Response(out).arrayBuffer().then(function (b) { return new Uint8Array(b); });
  }
  function inflate(bytes) {
    if (typeof DecompressionStream === "undefined") return Promise.reject(new Error("This browser cannot open Word files. Please use an up-to-date Chrome, Edge, Firefox or Safari."));
    return streamBytes(bytes, new DecompressionStream("deflate-raw"));
  }
  function deflate(bytes) {
    if (typeof CompressionStream === "undefined") return Promise.resolve(null);
    return streamBytes(bytes, new CompressionStream("deflate-raw")).catch(function () { return null; });
  }

  function readZip(buf) {
    var u8 = new Uint8Array(buf), dv = new DataView(buf);
    var eocd = -1;
    for (var i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error("not-zip");
    var count = dv.getUint16(eocd + 10, true), p = dv.getUint32(eocd + 16, true);
    var entries = [];
    for (var n = 0; n < count; n++) {
      if (dv.getUint32(p, true) !== 0x02014b50) throw new Error("not-zip");
      var flags = dv.getUint16(p + 8, true), method = dv.getUint16(p + 10, true);
      var crc = dv.getUint32(p + 16, true), csize = dv.getUint32(p + 20, true), size = dv.getUint32(p + 24, true);
      var nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
      var off = dv.getUint32(p + 42, true);
      var nameBytes = u8.slice(p + 46, p + 46 + nlen);
      var name = new TextDecoder().decode(nameBytes);
      var lnl = dv.getUint16(off + 26, true), lxl = dv.getUint16(off + 28, true);
      var start = off + 30 + lnl + lxl;
      entries.push({ name: name, nameBytes: nameBytes, flags: flags, method: method, crc: crc, csize: csize, size: size,
        time: dv.getUint16(p + 12, true), date: dv.getUint16(p + 14, true), raw: u8.subarray(start, start + csize) });
      p += 46 + nlen + xlen + clen;
    }
    return entries;
  }
  function entryBytes(e) {
    if (e.method === 0) return Promise.resolve(e.raw);
    if (e.method === 8) return inflate(e.raw);
    return Promise.reject(new Error("unsupported"));
  }

  function writeZip(entries) {
    var parts = [], central = [], offset = 0;
    entries.forEach(function (e) {
      var flags = (e.flags & ~0x0008) & 0xFFFF; // sizes are now in the header, so no data descriptor
      var lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, flags, true);
      lh.setUint16(8, e.method, true); lh.setUint16(10, e.time, true); lh.setUint16(12, e.date, true);
      lh.setUint32(14, e.crc, true); lh.setUint32(18, e.raw.length, true); lh.setUint32(22, e.size, true);
      lh.setUint16(26, e.nameBytes.length, true); lh.setUint16(28, 0, true);
      parts.push(new Uint8Array(lh.buffer), e.nameBytes, e.raw);
      var ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, flags, true);
      ch.setUint16(10, e.method, true); ch.setUint16(12, e.time, true); ch.setUint16(14, e.date, true);
      ch.setUint32(16, e.crc, true); ch.setUint32(20, e.raw.length, true); ch.setUint32(24, e.size, true);
      ch.setUint16(28, e.nameBytes.length, true); ch.setUint32(42, offset, true);
      central.push(new Uint8Array(ch.buffer), e.nameBytes);
      offset += 30 + e.nameBytes.length + e.raw.length;
    });
    var cdSize = central.reduce(function (s, a) { return s + a.length; }, 0);
    var end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, entries.length, true); end.setUint16(10, entries.length, true);
    end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
    var all = parts.concat(central, [new Uint8Array(end.buffer)]);
    var out = new Uint8Array(offset + cdSize + 22), q = 0;
    all.forEach(function (a) { out.set(a, q); q += a.length; });
    return out;
  }

  /* ---------- reading the Word parts ---------- */
  var TEXT_PART = /^word\/(document|header\d*|footer\d*|footnotes|endnotes)\.xml$/;

  function partOrder(name) {
    if (name === "word/document.xml") return 0;
    if (/header/.test(name)) return 1;
    if (/footer/.test(name)) return 2;
    return 3;
  }

  // Each paragraph becomes a string, with a list of the text pieces it
  // came from so that a change can be written back to the right runs.
  function paragraphsOf(doc) {
    var out = [];
    var ps = doc.getElementsByTagNameNS(W_NS, "p");
    for (var i = 0; i < ps.length; i++) {
      var p = ps[i], segs = [], text = "";
      (function walk(node) {
        for (var c = node.firstChild; c; c = c.nextSibling) {
          if (c.nodeType !== 1) continue;
          if (c.namespaceURI === W_NS) {
            var ln = c.localName;
            if (ln === "p" || ln === "del" || ln === "instrText" || ln === "delText") continue;
            if (ln === "t") { segs.push({ node: c, start: text.length, text: c.textContent }); text += c.textContent; continue; }
            if (ln === "tab" || ln === "br" || ln === "cr") { segs.push({ node: null, start: text.length, text: ln === "tab" ? "\t" : "\n" }); text += ln === "tab" ? "\t" : "\n"; continue; }
            if (ln === "noBreakHyphen") { segs.push({ node: null, start: text.length, text: "-" }); text += "-"; continue; }
          }
          walk(c);
        }
      })(p);
      out.push({ text: text, segs: segs });
    }
    return out;
  }

  function open(buf) {
    var entries;
    try { entries = readZip(buf); } catch (e) { return Promise.reject(new Error("not-docx")); }
    if (!entries.some(function (e) { return e.name === "word/document.xml"; })) return Promise.reject(new Error("not-docx"));
    var wanted = entries.filter(function (e) { return TEXT_PART.test(e.name); });
    wanted.sort(function (a, b) { return partOrder(a.name) - partOrder(b.name) || (a.name < b.name ? -1 : 1); });
    return Promise.all(wanted.map(function (e) {
      return entryBytes(e).then(function (bytes) {
        var xml = new TextDecoder().decode(bytes);
        var doc = new DOMParser().parseFromString(xml, "application/xml");
        if (doc.getElementsByTagName("parsererror").length) throw new Error("bad-xml");
        var decl = (xml.match(/^\ufeff?<\?xml[^>]*\?>/) || [""])[0].replace(/^\ufeff/, "");
        return { name: e.name, decl: decl, xml: xml, doc: doc, paras: paragraphsOf(doc) };
      });
    })).then(function (parts) {
      return { entries: entries, parts: parts };
    });
  }

  /* ---------- words ---------- */
  var KIN = {
    son: "M", sons: "M", grandson: "M", grandsons: "M", stepson: "M", godson: "M", brother: "M", brothers: "M", stepbrother: "M",
    father: "M", stepfather: "M", grandfather: "M", nephew: "M", nephews: "M", uncle: "M", boyfriend: "M", widower: "M",
    daughter: "F", daughters: "F", granddaughter: "F", granddaughters: "F", stepdaughter: "F", goddaughter: "F", sister: "F", sisters: "F", stepsister: "F",
    mother: "F", stepmother: "F", grandmother: "F", niece: "F", nieces: "F", aunt: "F", girlfriend: "F", widow: "F"
  };
  var PARTNER_WORD = { wife: "F", husband: "M", fiancee: "F", "fianc\u00e9e": "F", fiance: "M", "fianc\u00e9": "M" };
  var TITLE_GENDER = { mr: "M", mrs: "F", miss: "F", ms: "F", master: "M" };
  // Words after "her" that mean it is the object (him), not the owner (his).
  var OBJ_NEXT = ("and or but nor if should shall will may then upon on in at by for from to with of into onto under during before after until unless " +
    "provided whether while whilst being so as than that which who whom where when absolutely alone personally jointly equally outright " +
    "the a an my our your any all each every such this these those per via subject free notwithstanding save except").split(" ");
  var OBJ_SET = {}; OBJ_NEXT.forEach(function (w) { OBJ_SET[w] = 1; });

  function escRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
  function nameRe(name) {
    var words = name.trim().split(/\s+/).map(function (w) { return escRe(w).replace(/'/g, "['\u2019]"); });
    return words.join("[\\s\\u00a0]+");
  }
  function matchCase(sample, word) {
    if (sample === sample.toUpperCase() && /[A-Z]/.test(sample) && sample.length > 1) return word.toUpperCase();
    if (/^[A-Z]/.test(sample)) return word.charAt(0).toUpperCase() + word.slice(1);
    return word;
  }
  function titleCase(s) { return s.toLowerCase().replace(/(^|[\s\-'\u2019])([a-z])/g, function (m, a, b) { return a + b.toUpperCase(); }); }
  function nameOut(sample, name) {
    if (sample === sample.toUpperCase() && /[A-Z]/.test(sample)) return name.toUpperCase();
    return name;
  }

  /* ---------- finding who is who ---------- */
  var NAME_CHUNK = "[A-Z][A-Za-z'\\u2019\\-]+(?:[ \\u00a0]+[A-Z][A-Za-z'\\u2019\\-]+){1,4}";
  var STOP_TAIL = /\s+(Of|OF|And|AND|Who|WHO|Hereby|HEREBY|Born|BORN)\b.*$/;

  // case-insensitive text without making the name part case-insensitive
  function ci(word) {
    return word.split("").map(function (ch) {
      if (ch === " ") return "\\s+";
      if (ch === "e") return "[eE\u00e9\u00c9]";
      return /[a-z]/.test(ch) ? "[" + ch + ch.toUpperCase() + "]" : ch;
    }).join("");
  }
  function cleanName(s) {
    s = s.replace(STOP_TAIL, "").replace(/[\s\u00a0]+/g, " ").trim();
    if (s === s.toUpperCase()) s = titleCase(s);
    return s;
  }

  function detect(file) {
    var body = file.parts.filter(function (p) { return p.name === "word/document.xml"; })[0];
    var all = body ? body.paras.map(function (p) { return p.text; }).join("\n") : "";
    var res = { testator: "", partner: "", testatorGender: "", partnerGender: "" };

    var TITLES = "(?:(?:Mr|Mrs|Miss|Ms|Dr|MR|MRS|MISS|MS|DR)\\.?\\s+)?";
    var t = all.match(new RegExp(ci("will") + "\\s+" + "(?:" + ci("and") + "\\s+" + ci("testament") + "\\s+)?" + ci("of") + "\\s+(?:" + ci("me") + "[,\\s]+)?" + TITLES + "(" + NAME_CHUNK + ")"));
    if (t) res.testator = cleanName(t[1]);
    if (!res.testator) {
      t = all.match(new RegExp("\\bI,?\\s+(" + NAME_CHUNK + ")\\s*,?\\s+of\\b"));
      if (t) res.testator = cleanName(t[1]);
    }
    var pm = all.match(new RegExp("\\b" + ci("my") + "\\s+(" + ["wife", "husband", "civil partner", "spouse", "partner", "fiancee", "fiance"].map(ci).join("|") + ")\\s*,?\\s+" + TITLES + "(" + NAME_CHUNK + ")"));
    if (pm) {
      res.partner = cleanName(pm[2]);
      var role = pm[1].toLowerCase().replace(/\u00e9/g, "e");
      if (role === "wife") { res.partnerGender = "F"; }
      else if (role === "husband") { res.partnerGender = "M"; }
      else if (/^fianc/.test(role)) { res.partnerGender = /ee$/.test(role) ? "F" : "M"; }
    }
    if (!res.partner) {
      var ap = all.match(new RegExp("\\bappoint\\s+(?:my\\s+\\w+\\s+)?(?:(?:Mr|Mrs|Miss|Ms|Dr|MR|MRS|MISS|MS|DR)\\.?\\s+)?(" + NAME_CHUNK + ")"));
      if (ap) res.partner = cleanName(ap[1]);
    }
    if (res.partner && res.testator && res.partner.toLowerCase() === res.testator.toLowerCase()) res.partner = "";

    // Gender of the testator: Testatrix, titles, or the opposite of the partner.
    if (/\bTestatrix\b/i.test(all)) res.testatorGender = "F";
    if (!res.testatorGender && res.testator) {
      var tt = all.match(new RegExp("\\b(Mr|Mrs|Miss|Ms)\\.?[\\s\\u00a0]+" + nameRe(res.testator), "i"));
      if (tt) res.testatorGender = TITLE_GENDER[tt[1].toLowerCase()];
    }
    if (!res.testatorGender && res.partnerGender) res.testatorGender = res.partnerGender === "M" ? "F" : "M";
    if (!res.testatorGender) {
      var he = (all.match(/\b(he|him|his|himself)\b/gi) || []).length, she = (all.match(/\b(she|her|hers|herself)\b/gi) || []).length;
      if (he || she) res.testatorGender = he >= she ? "M" : "F";
    }
    if (!res.partnerGender && res.partner) {
      var pt = all.match(new RegExp("\\b(Mr|Mrs|Miss|Ms)\\.?[\\s\\u00a0]+" + nameRe(res.partner), "i"));
      if (pt) res.partnerGender = TITLE_GENDER[pt[1].toLowerCase()];
    }
    if (!res.partnerGender && res.testatorGender) res.partnerGender = res.testatorGender === "M" ? "F" : "M";
    return res;
  }

  /* ---------- planning the changes ---------- */
  // opts: { testator, partner, testatorGender, partnerGender, firstNames, testatrix }
  function plan(file, opts) {
    var A = (opts.testator || "").trim(), B = (opts.partner || "").trim();
    var gA = opts.testatorGender, gB = opts.partnerGender;
    var flip = gA && gB && gA !== gB;
    var changes = [], id = 0;

    // Titles used with each person, to swap with the names.
    var allText = file.parts.map(function (pt) { return pt.paras.map(function (p) { return p.text; }).join("\n"); }).join("\n");
    function titleFor(name) {
      if (!name) return "";
      var m = allText.match(new RegExp("\\b(Mr|Mrs|Miss|Ms|Mx|Dr)\\.?[\\s\\u00a0]+" + nameRe(name), "i"));
      return m ? titleCase(m[1]) : "";
    }
    var titleA = titleFor(A), titleB = titleFor(B);
    function defaultTitle(g) { return g === "F" ? "Mrs" : g === "M" ? "Mr" : ""; }
    var outTitleForA = titleB || defaultTitle(gB); // what goes in place of A's title
    var outTitleForB = titleA || defaultTitle(gA);

    var people = [];
    if (A && B) {
      people.push({ re: nameRe(A), to: B, who: "A", g: gA, full: true });
      people.push({ re: nameRe(B), to: A, who: "B", g: gB, full: true });
      var fa = A.split(/\s+/)[0], fb = B.split(/\s+/)[0];
      if (opts.firstNames && fa.toLowerCase() !== fb.toLowerCase() && A.split(/\s+/).length > 1 && B.split(/\s+/).length > 1) {
        people.push({ re: nameRe(fa), to: fb, who: "A", g: gA, full: false });
        people.push({ re: nameRe(fb), to: fa, who: "B", g: gB, full: false });
      }
    }

    var thirdNames = {}; // first names of others named after kin words

    file.parts.forEach(function (part, partIndex) {
      var mentions = []; // { pi, at, g, core, label }
      var paraChanges = [];

      part.paras.forEach(function (para, pi) {
        var text = para.text, taken = [];
        function free(s, e) { for (var k = 0; k < taken.length; k++) if (s < taken[k][1] && e > taken[k][0]) return false; return true; }
        function add(c) {
          c.id = "c" + (id++); c.part = partIndex; c.pi = pi;
          c.context = [text.slice(Math.max(0, c.start - 60), c.start), text.slice(c.end, c.end + 60)];
          taken.push([c.start, c.end]); paraChanges.push(c); changes.push(c);
        }

        // names (longest first: full names before first names)
        people.forEach(function (p) {
          var re = new RegExp("(^|[^A-Za-z])(" + p.re + ")(?![A-Za-z])", "gi"), m;
          while ((m = re.exec(text))) {
            var s = m.index + m[1].length, e = s + m[2].length, found = m[2];
            if (!p.full && found !== found.toUpperCase() && !/^[A-Z]/.test(found)) continue; // first names: must be capitalised
            if (!p.full && thirdNames[found.toLowerCase()]) continue;
            if (!free(s, e)) continue;
            var to = nameOut(found, p.to), from = found;
            // take the title in front with it
            var before = text.slice(0, s), tm = before.match(/\b(Mr|Mrs|Miss|Ms|Mx|Dr)(\.?)[ \u00a0]+$/i);
            if (tm && free(s - tm[0].length, s)) {
              var newTitle = p.who === "A" ? outTitleForA : outTitleForB;
              if (newTitle && newTitle.toLowerCase() !== tm[1].toLowerCase()) {
                s -= tm[0].length; from = text.slice(s, e);
                to = matchCase(tm[1], newTitle) + tm[2] + tm[0].slice(tm[1].length + tm[2].length) + to;
              }
            }
            add({ kind: "name", start: s, end: e, from: from, to: to, on: true, check: !p.full ? "First name on its own. Make sure it is the same person." : "" });
            mentions.push({ pi: pi, at: s, g: p.g, core: true, label: p.who === "A" ? "the testator" : "the partner" });
          }
        });

        // others named after kin words, and kin words themselves
        var wre = /[A-Za-z\u00e9]+/g, wm;
        while ((wm = wre.exec(text))) {
          var w = wm[0], lw = w.toLowerCase();
          if (KIN[lw]) {
            mentions.push({ pi: pi, at: wm.index, g: KIN[lw], core: false, label: "\u201c" + w + "\u201d" });
            var after = text.slice(wm.index + w.length).match(/^,?[ \u00a0]+(?:(?:Mr|Mrs|Miss|Ms|Master)\.?[ \u00a0]+)?([A-Z][A-Za-z'\u2019\-]+)/);
            if (after && !/^(Of|OF|And|AND|To|TO|The|THE)$/.test(after[1])) thirdNames[after[1].toLowerCase()] = KIN[lw];
          }
        }
        // titles of other people
        var tre = /\b(Mr|Mrs|Miss|Ms|Master)\.?[ \u00a0]+([A-Z][A-Za-z'\u2019\-]+)/g, tm2;
        while ((tm2 = tre.exec(text))) {
          if (!free(tm2.index, tm2.index + tm2[0].length)) continue;
          mentions.push({ pi: pi, at: tm2.index, g: TITLE_GENDER[tm2[1].toLowerCase()], core: false, label: tm2[0] });
        }
        // first names of others mentioned again
        Object.keys(thirdNames).forEach(function (n) {
          var re = new RegExp("\\b" + escRe(n) + "\\b", "gi"), m;
          while ((m = re.exec(text))) {
            if (!/^[A-Z]/.test(m[0]) || !free(m.index, m.index + m[0].length)) continue;
            mentions.push({ pi: pi, at: m.index, g: thirdNames[n], core: false, label: m[0] });
          }
        });

        if (!flip) return;

        // "each beneficiary", "any executor": anyone at all, so "his" there is not about either person
        var nre = /\b(each|any|every|a|an|such|no|another|either|neither)[ \u00a0]+(?:[a-z]+[ \u00a0]+)?(beneficiary|beneficiaries|executor|executors|trustee|trustees|person|persons|child|grandchild|attorney|guardian|individual|donee|legatee|witness)\b/gi, nm;
        while ((nm = nre.exec(text))) mentions.push({ pi: pi, at: nm.index, g: "N", core: false, label: "\u201c" + nm[1] + " " + nm[2] + "\u201d" });

        // husband, wife and fiance(e): the partner's unless clearly someone else's
        var rre = /\b(wife|husband|fianc[e\u00e9]e?|wives|husbands)\b/gi, rm;
        while ((rm = rre.exec(text))) {
          var word = rm[1], lword = word.toLowerCase(), s = rm.index, e = s + word.length;
          var before = text.slice(Math.max(0, s - 40), s);
          if (/s$/.test(lword) && !/^fianc/.test(lword)) {
            mentions.push({ pi: pi, at: s, g: /^wi/.test(lword) ? "F" : "M", core: false, label: "\u201c" + word + "\u201d" });
            continue;
          }
          var wg = PARTNER_WORD[lword];
          var to2 = { wife: "husband", husband: "wife", "fianc\u00e9e": "fianc\u00e9", fiancee: "fiance", "fianc\u00e9": "fianc\u00e9e", fiance: "fiancee" }[lword];
          var mine = /\b(my|our|said)[ \u00a0]+(?:(?:said|late|dear|beloved|lawful|present|lawfully[ \u00a0]+wedded)[ \u00a0]+)?$/i.test(before);
          var other = !mine && /(['\u2019]s|\b(his|her|their|whose|a|an|any|no|each|every|such|another))[ \u00a0]+(?:[a-z]+[ \u00a0]+)?$/i.test(before);
          mentions.push({ pi: pi, at: s, g: wg, core: !other, label: "\u201c" + word + "\u201d" });
          if (!free(s, e) || wg !== gB) continue;
          if (other) add({ kind: "role", start: s, end: e, from: word, to: matchCase(word, to2), on: false, check: "Seems to be someone else\u2019s " + lword + ", so left as it is." });
          else add({ kind: "role", start: s, end: e, from: word, to: matchCase(word, to2), on: true, check: !mine ? "Make sure this means the testator\u2019s own " + lword + "." : /\blate[ \u00a0]+$/i.test(before) ? "A late " + lword + " may be an earlier one rather than the partner. Check it." : "" });
        }
        var spre = /\bmy[ \u00a0]+(spouse|civil[ \u00a0]+partner|partner)\b/gi, sm;
        while ((sm = spre.exec(text))) mentions.push({ pi: pi, at: sm.index, g: gB, core: true, label: "\u201cmy " + sm[1] + "\u201d" });

        var exre = /\b(executrix|Executrix|EXECUTRIX)\b/g, ex;
        while ((ex = exre.exec(text))) {
          if (free(ex.index, ex.index + ex[1].length)) add({ kind: "role", start: ex.index, end: ex.index + ex[1].length, from: ex[1], to: matchCase(ex[1], "executor"), on: true, check: "" });
        }
        var tsre = /\b(Testator|Testatrix|TESTATOR|TESTATRIX)\b/g, ts;
        while ((ts = tsre.exec(text))) {
          var isF = /rix$/i.test(ts[1]);
          mentions.push({ pi: pi, at: ts.index, g: isF ? "F" : gA, core: true, label: "the " + ts[1].toLowerCase() });
          if (!free(ts.index, ts.index + ts[1].length)) continue;
          if (isF) add({ kind: "role", start: ts.index, end: ts.index + ts[1].length, from: ts[1], to: ts[1] === "TESTATRIX" ? "TESTATOR" : "Testator", on: true, check: "" });
          else if (opts.testatrix && gB === "F") add({ kind: "role", start: ts.index, end: ts.index + ts[1].length, from: ts[1], to: ts[1] === "TESTATOR" ? "TESTATRIX" : "Testatrix", on: true, check: "" });
        }

        // pronouns
        var pre = /\b(he|she|him|his|her|hers|himself|herself)\b/gi, pm;
        while ((pm = pre.exec(text))) {
          var pw = pm[0], lp = pw.toLowerCase(), s2 = pm.index, e2 = s2 + pw.length;
          if (!free(s2, e2)) continue;
          // "he or she", "his/her" and the like cover anyone: leave alone
          var around = text.slice(Math.max(0, s2 - 12), e2 + 12).toLowerCase();
          if (/\b(he|she|him|his|her|hers|himself|herself)\s*(\/|\bor\b|\band\b)\s*(he|she|him|his|her|hers|himself|herself)\b/.test(around)) {
            var pair = around.match(/\b(he|she|him|his|her|hers|himself|herself)\s*(\/|\bor\b|\band\b)\s*(he|she|him|his|her|hers|himself|herself)\b/);
            var g1 = /^(he|him|his|himself)$/.test(pair[1]) ? "M" : "F", g2 = /^(he|him|his|himself)$/.test(pair[3]) ? "M" : "F";
            if (g1 !== g2) continue;
          }
          var pg = /^(he|him|his|himself)$/.test(lp) ? "M" : "F";
          var to3, alts = null;
          var nextWord = (text.slice(e2).match(/^[\s\u00a0]*([A-Za-z\u2019']+)/) || [])[1];
          var nextChar = (text.slice(e2).match(/^[\s\u00a0]*(\S)?/) || [])[1];
          var atEnd = !nextChar || /[.,;:)\]!?]/.test(nextChar);
          if (lp === "he") to3 = "she";
          else if (lp === "she") to3 = "he";
          else if (lp === "him") to3 = "her";
          else if (lp === "himself") to3 = "herself";
          else if (lp === "herself") to3 = "himself";
          else if (lp === "hers") to3 = "his";
          else if (lp === "his") { to3 = atEnd ? "hers" : "her"; alts = atEnd ? ["hers", "her"] : ["her", "hers"]; }
          else if (lp === "her") {
            var obj = atEnd || !nextWord || OBJ_SET[nextWord.toLowerCase()] || /ly$/i.test(nextWord);
            to3 = obj ? "him" : "his"; alts = obj ? ["him", "his"] : ["his", "him"];
          }
          // who does it point back to?
          var ref = null;
          for (var k = 0; k < mentions.length; k++) {
            var mn = mentions[k];
            if (mn.g === "N" && (pg !== "M" || mn.pi !== pi)) continue;
            if ((mn.g !== pg && mn.g !== "N") || mn.pi > pi || (mn.pi === pi && mn.at >= s2) || pi - mn.pi > 3) continue;
            if (!ref || mn.pi > ref.pi || (mn.pi === ref.pi && mn.at > ref.at)) ref = mn;
          }
          var c = { kind: "pronoun", start: s2, end: e2, from: pw, to: matchCase(pw, to3), on: true, check: "" };
          if (alts) c.alts = alts.map(function (a) { return matchCase(pw, a); });
          if (ref && ref.g === "N") { c.on = false; c.check = "Seems to mean anyone (" + ref.label + "), so left as it is."; }
          else if (ref && !ref.core) { c.on = false; c.check = "Seems to refer to " + ref.label + ", so left as it is."; }
          else if (!ref) c.check = "Nobody named just before it. Make sure it means the testator or their partner.";
          add(c);
        }
      });

      // tidy order within each paragraph
      paraChanges.sort(function (a, b) { return a.pi - b.pi || a.start - b.start; });
    });

    changes.sort(function (a, b) { return a.part - b.part || a.pi - b.pi || a.start - b.start; });
    return { changes: changes, flip: flip, titles: { A: titleA, B: titleB } };
  }

  /* ---------- writing the changes back ---------- */
  function applyToPara(para, list) {
    // right to left, so earlier offsets stay true; the new word goes in the
    // run that held most of the old one, so it keeps that run's formatting
    list.slice().sort(function (a, b) { return b.start - a.start; }).forEach(function (c) {
      var hits = para.segs.filter(function (sg) { return sg.node && sg.start < c.end && sg.start + sg.origLen > c.start; });
      var best = null, bestLen = -1;
      hits.forEach(function (sg) {
        var len = Math.min(sg.start + sg.origLen, c.end) - Math.max(sg.start, c.start);
        if (len > bestLen) { best = sg; bestLen = len; }
      });
      hits.forEach(function (sg) {
        // a and b are measured in the original text; edits already made sit after b
        var a = Math.max(0, c.start - sg.start), b = Math.min(sg.origLen, c.end - sg.start);
        sg.text = sg.text.slice(0, a) + (sg === best ? c.value : "") + sg.text.slice(b);
      });
    });
  }

  function build(file, changes) {
    var byPart = {};
    changes.forEach(function (c) {
      if (!c.on) return;
      (byPart[c.part] = byPart[c.part] || []).push(c);
    });
    var changedNames = {};
    var jobs = [];
    file.parts.forEach(function (part, idx) {
      var list = byPart[idx];
      if (!list) return;
      var doc = new DOMParser().parseFromString(part.xml, "application/xml");
      var paras = paragraphsOf(doc);
      var byPara = {};
      list.forEach(function (c) { (byPara[c.pi] = byPara[c.pi] || []).push(c); });
      Object.keys(byPara).forEach(function (pi) {
        var para = paras[pi];
        para.segs.forEach(function (sg) { sg.origLen = sg.text.length; });
        // a change must not run across a tab or line break
        var ok = byPara[pi].filter(function (c) {
          return !para.segs.some(function (sg) { return !sg.node && sg.start < c.end && sg.start + sg.origLen > c.start; });
        });
        applyToPara(para, ok.map(function (c) { return { start: c.start, end: c.end, value: c.value != null ? c.value : c.to }; }));
        para.segs.forEach(function (sg) {
          if (!sg.node || sg.node.textContent === sg.text) return;
          sg.node.textContent = sg.text;
          if (/^\s|\s$/.test(sg.text)) sg.node.setAttributeNS(XML_NS, "xml:space", "preserve");
        });
      });
      var out = new XMLSerializer().serializeToString(doc);
      if (part.decl && !/^<\?xml/.test(out)) out = part.decl + (/\r?\n/.test(part.xml.slice(part.decl.length, part.decl.length + 2)) ? "\r\n" : "") + out;
      changedNames[part.name] = new TextEncoder().encode(out);
    });

    return Promise.all(file.entries.map(function (e) {
      var data = changedNames[e.name];
      if (!data) return Promise.resolve(e);
      return deflate(data).then(function (z) {
        var copy = Object.assign({}, e, { crc: crc32(data), size: data.length });
        if (z) { copy.method = 8; copy.raw = z; } else { copy.method = 0; copy.raw = data; }
        return copy;
      });
    })).then(function (entries) {
      return new Blob([writeZip(entries)], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
    });
  }

  window.SBL_MIRROR = { open: open, detect: detect, plan: plan, build: build };
})();
