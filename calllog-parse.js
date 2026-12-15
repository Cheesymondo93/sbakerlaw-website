/* =========================================================
   Daily Call Log: reads one typed line into the parts of a call.
   Pure functions, no storage or page access, so it can be tested
   on its own. Exposes window.CallLogParse.
   ========================================================= */
(function (root) {
  "use strict";

  /* ---------- telephone numbers (UK) ---------- */
  function digitsOf(tok) {
    var t = tok.replace(/^\+44\(0\)/, "0").replace(/^\(?\+44\)?/, "0").replace(/^0044/, "0");
    return t.replace(/\D/g, "");
  }
  function isPhoneToken(tok, first) {
    if (first) return /^(\+44|0044|\(?0)[\d()\-.]*$/.test(tok) || /^\+44\(0\)[\d\-.]*$/.test(tok);
    return /^[\d()\-.]+$/.test(tok) && /\d/.test(tok);
  }
  function validUk(d) {
    if (d.charAt(0) !== "0") return false;
    if (d.length === 11) return /^0[1-9]/.test(d);
    if (d.length === 10) return /^0(1|800|500)/.test(d);
    return false;
  }
  // spaced the way the number is usually written
  function formatUk(d) {
    if (/^02/.test(d) && d.length === 11) return d.slice(0, 3) + " " + d.slice(3, 7) + " " + d.slice(7);
    if (/^0(3|8|9)/.test(d) && d.length === 11) return d.slice(0, 4) + " " + d.slice(4, 7) + " " + d.slice(7);
    if (/^01\d1/.test(d) || /^011/.test(d)) return d.slice(0, 4) + " " + d.slice(4, 7) + " " + d.slice(7);
    if (/^0800|^0500/.test(d)) return d.slice(0, 4) + " " + d.slice(4);
    return d.slice(0, 5) + " " + d.slice(5);
  }

  function tokenise(s) {
    var out = [], re = /\S+/g, m;
    while ((m = re.exec(s))) out.push({ t: m[0], s: m.index, e: m.index + m[0].length });
    return out;
  }

  // finds the first UK number (and an extension written after it); returns it and the text without it
  function takePhone(text) {
    var toks = tokenise(text);
    for (var i = 0; i < toks.length; i++) {
      var first = toks[i].t.replace(/[,;]$/, "");
      if (!isPhoneToken(first, true)) continue;
      var d = digitsOf(first), j = i, best = validUk(d) ? i : -1, bestD = best > -1 ? d : "";
      while (j + 1 < toks.length && d.length < 11) {
        var nx = toks[j + 1].t.replace(/[,;]$/, "");
        if (!isPhoneToken(nx, false)) break;
        var nd = nx.replace(/\D/g, "");
        if (d.length + nd.length > 11) break;
        d += nd; j++;
        if (validUk(d)) { best = j; bestD = d; }
      }
      if (best < 0) continue;
      var end = toks[best].e, ext = "";
      var after = text.slice(end).match(/^[\s,]*(?:ext\.?n?|extn\.?|extension|x)\s*:?\s*(\d{1,6})\b/i);
      if (after) { ext = after[1]; end += after[0].length; }
      return { tel: formatUk(bestD) + (ext ? " ext " + ext : ""), rest: (text.slice(0, toks[i].s) + " " + text.slice(end)).replace(/\s+/g, " ").trim() };
    }
    return { tel: "", rest: text };
  }

  /* ---------- words ---------- */
  var FILLER = /^(call(ed|ing)?|rang|ring|rung|phone[ds]?|phoning|tel:?|t:|spoke|speaking|to|with|from|on|returned|returning|return(ed)?|rtn|missed|incoming|outgoing|left|vm|voicemail|msg|message)$/i;
  var TITLES = /^(mr|mrs|ms|miss|mx|dr|sir|lady|lord|rev)\.?$/i;
  // words that start what the call is about, kept in the wording
  var TOPIC_START = /^(chas(e|ed|ing)|quer(y|ies|ying)|update|confirm(ing|ed)?|asking|ask(ed)?|wants?|wanting|needs?|request(ing|ed)?|complain(ing|t)?|booking|book)$/i;

  function looksLikeRef(t) {
    if (/^[A-Za-z]{1,6}[\/\-.]?\d{2,}([\/\-.][A-Za-z0-9]+)*$/.test(t)) return true; // SB/1043, ABC123, SB-1043/2
    if (/^\d{3,9}([\/\-][A-Za-z0-9]+)*$/.test(t)) return true;                      // 4521, 4521/3
    if (/^[A-Za-z0-9]+(\/[A-Za-z0-9]+)+$/.test(t) && /\d/.test(t)) return true;      // SB/JS/1043
    return false;
  }
  function tidyName(s) {
    s = s.replace(/^[,;:\-–\s]+|[,;:\-–\s]+$/g, "");
    if (s && s === s.toLowerCase()) s = s.replace(/(^|[\s\-'])([a-z])/g, function (m, a, b) { return a + b.toUpperCase(); });
    return s;
  }
  function words(s) {
    return String(s || "").toLowerCase().split(/\s+/).filter(function (w) { return w && !TITLES.test(w); });
  }
  // every word typed (titles aside) is one of the contact's name words
  function nameFits(typed, full) {
    var t = words(typed), f = words(full);
    return t.length > 0 && t.every(function (w) { return f.indexOf(w) > -1; });
  }
  function cap(s) { s = s.trim(); return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }

  /* ---------- extensions ---------- */
  // longest entry that is the whole reference or its start (SB covers SB/1043, not SBX1)
  function extFor(ref, exts) {
    if (!ref) return null;
    var r = ref.toLowerCase(), best = null;
    (exts || []).forEach(function (x) {
      var k = (x.ref || "").trim().toLowerCase();
      if (!k) return;
      var hit = r === k || (r.indexOf(k) === 0 && (/[^a-z0-9]/.test(r.charAt(k.length)) || (/[a-z]$/.test(k) && /\d/.test(r.charAt(k.length)))));
      if (hit && (!best || k.length > best.ref.length)) best = x;
    });
    return best;
  }

  /* ---------- contacts ---------- */
  function findContact(contacts, ref, name) {
    contacts = contacts || [];
    if (ref) {
      var r = ref.toLowerCase();
      for (var i = 0; i < contacts.length; i++) if ((contacts[i].ref || "").toLowerCase() === r) return contacts[i];
    }
    if (name) {
      var exact = [], part = [];
      contacts.forEach(function (c) {
        var cn = (c.name || "").toLowerCase();
        if (!cn) return;
        if (cn === name.toLowerCase()) exact.push(c);
        else if (nameFits(name, c.name)) part.push(c);
      });
      if (exact.length === 1) return exact[0];
      if (!exact.length && part.length === 1) return part[0];
    }
    return null;
  }

  /*
    parse(line, { exts: [{ref, ext, who}], contacts: [{ref, name, tel}] })
    -> { ref, name, tel, re, notes, ext, who, fromMemory: { ref, name, tel } }
  */
  function parse(line, ctx) {
    ctx = ctx || {};
    var out = { ref: "", name: "", tel: "", re: "", notes: "", ext: "", who: "", fromMemory: {} };
    var text = String(line || "").replace(/\s+/g, " ").trim();
    if (!text) return out;

    // notes: after // or "note:" / "notes:" / "nb:"
    var nm = text.match(/\s*(?:\/\/|\b(?:notes?|nb)\s*:)\s*/i);
    if (nm) { out.notes = cap(text.slice(nm.index + nm[0].length)); text = text.slice(0, nm.index); }

    var ph = takePhone(text);
    out.tel = ph.tel; text = ph.rest;

    // what it is about: after re / regarding / about / a dash, or from a word like "chasing"
    var rm = text.match(/(?:^|\s)(?:re\b:?|re:|regarding\b:?|concerning\b|about\b|wrt\b)\s*/i) || text.match(/\s+[-–—:]\s+/);
    var head = text;
    if (rm) { out.re = cap(text.slice(rm.index + rm[0].length)); head = text.slice(0, rm.index); }

    var toks = head.split(" ").filter(Boolean), nameParts = [];
    var known = (ctx.exts || []).map(function (x) { return (x.ref || "").toLowerCase(); })
      .concat((ctx.contacts || []).map(function (c) { return (c.ref || "").toLowerCase(); })).filter(Boolean);

    for (var i = 0; i < toks.length; i++) {
      var t = toks[i].replace(/[,;]$/, ""), low = t.toLowerCase();
      if (!out.re && TOPIC_START.test(t) && nameParts.length + (out.ref ? 1 : 0) > 0) {
        out.re = cap(toks.slice(i).join(" ")); break;
      }
      if (/^(our|their|your)$/i.test(t) && /^ref/i.test(toks[i + 1] || "")) continue;
      if (/^ref(erence)?[:.]?$/i.test(t) && toks[i + 1]) { if (!out.ref) out.ref = toks[++i].replace(/[,;]$/, ""); continue; }
      if (/^ref[:.]\S+/i.test(t)) { if (!out.ref) out.ref = t.replace(/^ref[:.]/i, ""); continue; }
      if (!out.ref && (known.indexOf(low) > -1 || looksLikeRef(t))) { out.ref = t; continue; }
      if (FILLER.test(t) && !nameParts.length) continue;
      if (FILLER.test(t) && /^(to|with|from|on)$/i.test(t) === false) continue;
      nameParts.push(toks[i]);
    }
    while (nameParts.length && /^(to|with|from|on|at|for|and|&)$/i.test(nameParts[nameParts.length - 1])) nameParts.pop();
    out.name = tidyName(nameParts.join(" "));

    // fill gaps from someone logged before
    var c = findContact(ctx.contacts, out.ref, out.name);
    if (c) {
      if (!out.ref && c.ref) { out.ref = c.ref; out.fromMemory.ref = true; }
      else if (c.ref && out.ref.toLowerCase() === c.ref.toLowerCase()) out.ref = c.ref;
      if (c.name && out.name !== c.name && (!out.name || nameFits(out.name, c.name))) { out.name = c.name; out.fromMemory.name = true; }
      if (!out.tel && c.tel) { out.tel = c.tel; out.fromMemory.tel = true; }
    }

    var x = extFor(out.ref, ctx.exts);
    if (x) { out.ext = x.ext || ""; out.who = x.who || ""; }
    return out;
  }

  /* ---------- suggestions while typing ---------- */
  // the word being typed and what it could be
  function suggest(word, ctx, limit) {
    var w = (word || "").toLowerCase();
    if (!w || w.length < 1) return [];
    var seen = {}, list = [];
    function add(item) { var k = (item.ref + "|" + item.name).toLowerCase(); if (!seen[k]) { seen[k] = 1; list.push(item); } }
    (ctx.contacts || []).forEach(function (c) {
      var hitRef = c.ref && c.ref.toLowerCase().indexOf(w) === 0;
      var hitName = c.name && c.name.toLowerCase().split(/\s+/).some(function (p) { return p.replace(TITLES, "").indexOf(w) === 0 && w.length > 1; });
      if (hitRef || hitName) add({ kind: "contact", ref: c.ref || "", name: c.name || "", tel: c.tel || "", last: c.last || 0, insert: c.ref || c.name });
    });
    (ctx.exts || []).forEach(function (x) {
      if (x.ref && x.ref.toLowerCase().indexOf(w) === 0) add({ kind: "ext", ref: x.ref, name: x.who || "", ext: x.ext || "", insert: x.ref });
    });
    list.sort(function (a, b) {
      if (a.kind !== b.kind) return a.kind === "contact" ? -1 : 1;
      return (b.last || 0) - (a.last || 0);
    });
    return list.slice(0, limit || 6);
  }

  var api = { parse: parse, suggest: suggest, extFor: extFor, findContact: findContact, formatUk: formatUk, takePhone: takePhone };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.CallLogParse = api;
})(this);
