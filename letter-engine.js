/* =========================================================
   Letter engine: fills a Word (.docx) template from rows of data
   in the browser. Placeholders are {Name}, {{Name}}, «Name»,
   [Name] or Word merge fields. Also writes the built-in letters
   as Word templates. Needs zip-lite.js. No network.
   Exposes window.SBL_LETTER.
   ========================================================= */
(function () {
  "use strict";
  var Z = window.SBL_ZIP;
  var W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  var XML_NS = "http://www.w3.org/XML/1998/namespace";
  var MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  var PART = /^word\/(document|header\d*|footer\d*)\.xml$/;
  // {{Name}} or {Name} or «Name» or [Name]
  var PH = /\{\{\s*([^{}\n]{1,48}?)\s*\}\}|\{\s*([^{}\n]{1,48}?)\s*\}|\u00ab\s*([^\u00ab\u00bb\n]{1,48}?)\s*\u00bb|\[\s*([A-Za-z][^\[\]\n]{0,47}?)\s*\]/g;

  function kids(node, name) {
    var out = [];
    for (var c = node.firstChild; c; c = c.nextSibling) if (c.nodeType === 1 && c.namespaceURI === W && (!name || c.localName === name)) out.push(c);
    return out;
  }
  function wEl(doc, name) { return doc.createElementNS(W, "w:" + name); }
  function phName(m) { return (m[1] || m[2] || m[3] || m[4] || "").replace(/\s+/g, " ").trim(); }
  function phStyle(m) { return m[1] ? "{{}}" : m[2] ? "{}" : m[3] ? "\u00ab\u00bb" : "[]"; }
  function mergeName(instr) {
    var m = /^\s*MERGEFIELD\s+("([^"]+)"|(\S+))/i.exec(instr || "");
    return m ? (m[2] || m[3]).trim() : null;
  }

  /* ---------- paragraphs as text, with the pieces they came from ---------- */
  function segsOf(p) {
    var segs = [], text = "";
    (function walk(node) {
      for (var c = node.firstChild; c; c = c.nextSibling) {
        if (c.nodeType !== 1) continue;
        if (c.namespaceURI === W) {
          var ln = c.localName;
          if (ln === "p" || ln === "del" || ln === "instrText" || ln === "delText" || ln === "fldSimple") continue;
          if (ln === "t") { segs.push({ node: c, start: text.length, text: c.textContent }); text += c.textContent; continue; }
          if (ln === "tab" || ln === "br" || ln === "cr") { var ch = ln === "tab" ? "\t" : "\n"; segs.push({ node: null, start: text.length, text: ch }); text += ch; continue; }
        }
        walk(c);
      }
    })(p);
    return { text: text, segs: segs };
  }
  function parasIn(node) {
    if (node.namespaceURI === W && node.localName === "p") return [node];
    return Array.prototype.slice.call(node.getElementsByTagNameNS(W, "p"));
  }

  /* ---------- opening a template ---------- */
  function open(buf) {
    var entries;
    if (buf instanceof Uint8Array) buf = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    try { entries = Z.readZip(buf); } catch (e) { return Promise.reject(new Error("not-docx")); }
    if (!entries.some(function (e) { return e.name === "word/document.xml"; })) return Promise.reject(new Error("not-docx"));
    var wanted = entries.filter(function (e) { return PART.test(e.name); });
    return Promise.all(wanted.map(function (e) {
      return Z.entryBytes(e).then(function (bytes) {
        var xml = new TextDecoder().decode(bytes);
        var doc = new DOMParser().parseFromString(xml, "application/xml");
        if (doc.getElementsByTagName("parsererror").length) throw new Error("bad-xml");
        return { name: e.name, xml: xml, decl: (xml.match(/^\ufeff?<\?xml[^>]*\?>/) || [""])[0].replace(/^\ufeff/, "") };
      });
    })).then(function (parts) {
      var found = [], seen = {};
      function add(name, style) {
        var k = name.toLowerCase();
        if (!name || seen[k]) return;
        seen[k] = 1; found.push({ name: name, style: style });
      }
      parts.forEach(function (part) {
        var doc = new DOMParser().parseFromString(part.xml, "application/xml");
        parasIn(doc.documentElement).forEach(function (p) {
          var t = segsOf(p).text, m;
          PH.lastIndex = 0;
          while ((m = PH.exec(t))) add(phName(m), phStyle(m));
        });
        Array.prototype.forEach.call(doc.getElementsByTagNameNS(W, "fldSimple"), function (f) { add(mergeName(f.getAttributeNS(W, "instr")), "field"); });
        var instr = Array.prototype.map.call(doc.getElementsByTagNameNS(W, "instrText"), function (t) { return t.textContent; }).join("");
        instr.replace(/MERGEFIELD\s+("([^"]+)"|(\S+))/gi, function (all, q, a, b) { add((a || b).trim(), "field"); return all; });
      });
      return { entries: entries, parts: parts, placeholders: found };
    });
  }

  /* ---------- filling ---------- */
  // value(name) gives the text for a placeholder, or null to leave it as it is
  function fillMergeFields(root, value) {
    var doc = root.ownerDocument;
    Array.prototype.slice.call(root.getElementsByTagNameNS(W, "fldSimple")).forEach(function (f) {
      var name = mergeName(f.getAttributeNS(W, "instr"));
      if (!name) return;
      var v = value(name);
      if (v == null) return;
      var rPr = f.getElementsByTagNameNS(W, "rPr")[0];
      f.parentNode.replaceChild(textRun(doc, v, rPr), f);
    });
    // fields written as begin / instruction / separate / result / end runs
    parasIn(root).forEach(function (p) {
      var runs = kids(p, "r"), i = 0;
      while (i < runs.length) {
        var fc = runs[i].getElementsByTagNameNS(W, "fldChar")[0];
        if (!fc || fc.getAttributeNS(W, "fldCharType") !== "begin") { i++; continue; }
        var group = [runs[i]], instr = "", depth = 1, j = i + 1, resultRPr = null, sep = false;
        for (; j < runs.length && depth > 0; j++) {
          var r = runs[j], f2 = r.getElementsByTagNameNS(W, "fldChar")[0];
          group.push(r);
          if (f2) {
            var ty = f2.getAttributeNS(W, "fldCharType");
            if (ty === "begin") depth++;
            else if (ty === "end") depth--;
            else if (ty === "separate" && depth === 1) sep = true;
          } else if (depth === 1 && !sep) {
            Array.prototype.forEach.call(r.getElementsByTagNameNS(W, "instrText"), function (t) { instr += t.textContent; });
          } else if (depth === 1 && sep && !resultRPr) resultRPr = r.getElementsByTagNameNS(W, "rPr")[0] || null;
        }
        var name = mergeName(instr), v = name ? value(name) : null;
        if (name && v != null && depth === 0) {
          var nr = textRun(p.ownerDocument, v, resultRPr || runs[i].getElementsByTagNameNS(W, "rPr")[0]);
          p.insertBefore(nr, group[0]);
          group.forEach(function (g) { g.parentNode.removeChild(g); });
          runs = kids(p, "r"); i = runs.indexOf(nr) + 1;
        } else i = j;
      }
    });
  }
  function textRun(doc, text, rPr) {
    var r = wEl(doc, "r");
    if (rPr) r.appendChild(rPr.cloneNode(true));
    String(text).split("\n").forEach(function (line, k) {
      if (k) r.appendChild(wEl(doc, "br"));
      var t = wEl(doc, "t"); t.setAttributeNS(XML_NS, "xml:space", "preserve"); t.textContent = line;
      r.appendChild(t);
    });
    return r;
  }

  function fillParagraph(p, value) {
    var s = segsOf(p), m, hits = [];
    PH.lastIndex = 0;
    while ((m = PH.exec(s.text))) {
      var v = value(phName(m));
      hits.push({ start: m.index, end: m.index + m[0].length, value: v });
    }
    if (!hits.length) return;
    var used = hits.filter(function (h) { return h.value != null; });
    // a line such as "Your ref: {Your ref}" with nothing to put in it is dropped
    if (used.length === hits.length && used.every(function (h) { return h.value === ""; })) {
      var rest = s.text;
      hits.slice().reverse().forEach(function (h) { rest = rest.slice(0, h.start) + rest.slice(h.end); });
      rest = rest.trim();
      if ((!rest || rest.length <= 14 && /[:.]$/.test(rest)) && canDrop(p)) { p.parentNode.removeChild(p); return; }
    }
    s.segs.forEach(function (sg) { sg.orig = sg.text.length; });
    used.slice().reverse().forEach(function (h) {
      var inside = s.segs.filter(function (sg) { return sg.node && sg.start < h.end && sg.start + sg.orig > h.start; });
      if (!inside.length) return;
      inside.forEach(function (sg, k) {
        var a = Math.max(0, h.start - sg.start), b = Math.min(sg.orig, h.end - sg.start);
        sg.text = sg.text.slice(0, a) + (k === 0 ? h.value : "") + sg.text.slice(b);
      });
    });
    s.segs.forEach(function (sg) {
      if (!sg.node || sg.node.textContent === sg.text) return;
      if (sg.text.indexOf("\n") < 0) {
        sg.node.textContent = sg.text;
        sg.node.setAttributeNS(XML_NS, "xml:space", "preserve");
        return;
      }
      // a value of more than one line, such as an address: line breaks in the same run
      var doc = sg.node.ownerDocument, parent = sg.node.parentNode;
      sg.text.split("\n").forEach(function (line, k) {
        if (k) parent.insertBefore(wEl(doc, "br"), sg.node);
        var t = wEl(doc, "t"); t.setAttributeNS(XML_NS, "xml:space", "preserve"); t.textContent = line;
        parent.insertBefore(t, sg.node);
      });
      parent.removeChild(sg.node);
    });
  }
  function canDrop(p) {
    var parent = p.parentNode;
    if (!parent) return false;
    if (p.getElementsByTagNameNS(W, "sectPr").length) return false;
    if (parent.localName === "tc" || parent.localName === "txbxContent") return kids(parent, "p").length > 1;
    return true;
  }
  function fill(root, value) {
    fillMergeFields(root, value);
    parasIn(root).forEach(function (p) { if (p.parentNode) fillParagraph(p, value); });
  }

  // ids that must be unique in a document, for copies of the body
  function tidyCopy(node, n, ids) {
    Array.prototype.slice.call(node.getElementsByTagNameNS(W, "bookmarkStart")).concat(Array.prototype.slice.call(node.getElementsByTagNameNS(W, "bookmarkEnd")))
      .forEach(function (b) { b.parentNode.removeChild(b); });
    var all = node.getElementsByTagName("*");
    for (var i = 0; i < all.length; i++) {
      var e = all[i];
      if (e.localName === "docPr" && e.hasAttribute("id")) e.setAttribute("id", String(ids.next++));
      if (e.hasAttribute("w14:paraId")) e.removeAttribute("w14:paraId");
      if (e.hasAttribute("w14:textId")) e.removeAttribute("w14:textId");
    }
  }

  function serialise(doc, part) {
    var out = new XMLSerializer().serializeToString(doc);
    if (part.decl && !/^<\?xml/.test(out)) out = part.decl + "\r\n" + out;
    return out;
  }

  // values: one function per letter. Returns { doc parts } as strings.
  function fillParts(tpl, values) {
    var out = {};
    tpl.parts.forEach(function (part) {
      var doc = new DOMParser().parseFromString(part.xml, "application/xml");
      if (part.name === "word/document.xml") {
        var body = doc.getElementsByTagNameNS(W, "body")[0];
        var nodes = kids(body).filter(function (n) { return n.localName !== "sectPr"; });
        var sect = kids(body, "sectPr")[0] || null;
        var ids = { next: 9000 };
        nodes.forEach(function (n) { body.removeChild(n); });
        // every letter starts from an unfilled copy of the template's body
        values.forEach(function (value, li) {
          if (li) {
            var br = wEl(doc, "p"), r = wEl(doc, "r"), b = wEl(doc, "br");
            b.setAttributeNS(W, "w:type", "page");
            r.appendChild(b); br.appendChild(r);
            body.insertBefore(br, sect);
          }
          nodes.forEach(function (n) {
            var c = n.cloneNode(true);
            if (li) tidyCopy(c, li, ids);
            body.insertBefore(c, sect);
            fill(c, value);
          });
        });
      } else {
        fill(doc.documentElement, values[0]);
      }
      out[part.name] = serialise(doc, part);
    });
    return out;
  }

  function merge(tpl, values) {
    var filled = fillParts(tpl, values);
    return Promise.all(tpl.entries.map(function (e) {
      if (!(e.name in filled)) return e;
      return Z.makeEntry(e.name, filled[e.name]).then(function (n) {
        n.time = e.time; n.date = e.date; n.nameBytes = e.nameBytes;
        return n;
      });
    })).then(function (entries) { return new Blob([Z.writeZip(entries)], { type: MIME }); });
  }

  /* ---------- a quick look at the filled letter, as HTML ---------- */
  function preview(tpl, value) {
    var filled = fillParts(tpl, [value]);
    var doc = new DOMParser().parseFromString(filled["word/document.xml"], "application/xml");
    var body = doc.getElementsByTagNameNS(W, "body")[0];
    var frag = document.createDocumentFragment();
    function para(p) {
      var el = document.createElement("p");
      var jc = p.getElementsByTagNameNS(W, "jc")[0], v = jc && jc.getAttributeNS(W, "val");
      if (v === "right" || v === "end") el.style.textAlign = "right";
      else if (v === "center") el.style.textAlign = "center";
      var ps = p.getElementsByTagNameNS(W, "pStyle")[0];
      if (ps && /heading|title/i.test(ps.getAttributeNS(W, "val"))) el.className = "lw-pv-h";
      if (p.getElementsByTagNameNS(W, "numPr").length) el.className = "lw-pv-li";
      var pPr = kids(p, "pPr")[0];
      if (pPr) {
        var sp = kids(pPr, "spacing")[0], after = sp && sp.getAttributeNS(W, "after");
        if (after) el.style.marginBottom = Math.min(48, Math.round(+after / 15)) + "px";
        var bd = kids(pPr, "pBdr")[0];
        if (bd && kids(bd, "bottom").length) { el.style.borderBottom = "1px solid #a8823a"; el.style.paddingBottom = "4px"; }
        var ind = kids(pPr, "ind")[0];
        if (ind && +ind.getAttributeNS(W, "left") > 0) el.style.paddingLeft = Math.round(+ind.getAttributeNS(W, "left") / 15) + "px";
      }
      kids(p).forEach(function walk(n) {
        if (n.localName === "r") {
          var rPr = kids(n, "rPr")[0];
          var bold = rPr && kids(rPr, "b").length && kids(rPr, "b")[0].getAttributeNS(W, "val") !== "0";
          var ital = rPr && kids(rPr, "i").length;
          var szEl = rPr && kids(rPr, "sz")[0];
          if (szEl && +szEl.getAttributeNS(W, "val") >= 28) { el.style.fontSize = Math.round(+szEl.getAttributeNS(W, "val") / 2 * 1.333) + "px"; el.style.fontFamily = "Georgia, serif"; }
          else if (szEl && +szEl.getAttributeNS(W, "val") <= 18) { el.style.fontSize = "12px"; el.style.color = "#5f5b53"; }
          kids(n).forEach(function (c) {
            if (c.localName === "t") {
              var s = document.createElement(bold ? "strong" : ital ? "em" : "span"); s.textContent = c.textContent; el.appendChild(s);
            } else if (c.localName === "br") {
              if (c.getAttributeNS(W, "type") === "page") { el.classList.add("lw-pv-break"); }
              else el.appendChild(document.createElement("br"));
            } else if (c.localName === "tab") el.appendChild(document.createTextNode("\u2003"));
          });
        } else if (n.localName === "hyperlink" || n.localName === "ins" || n.localName === "smartTag" || n.localName === "sdt" || n.localName === "sdtContent" || n.localName === "fldSimple") kids(n).forEach(walk);
      });
      if (!el.textContent.trim() && !el.querySelector("br")) el.innerHTML = "&nbsp;";
      return el;
    }
    kids(body).forEach(function (n) {
      if (n.localName === "p") frag.appendChild(para(n));
      else if (n.localName === "tbl") {
        var t = document.createElement("table");
        kids(n, "tr").forEach(function (tr) {
          var r = document.createElement("tr");
          kids(tr, "tc").forEach(function (tc) {
            var d = document.createElement("td");
            kids(tc, "p").forEach(function (p) { d.appendChild(para(p)); });
            r.appendChild(d);
          });
          t.appendChild(r);
        });
        frag.appendChild(t);
      } else if (n.localName === "sdt") {
        var content = kids(n, "sdtContent")[0];
        if (content) kids(content, "p").forEach(function (p) { frag.appendChild(para(p)); });
      }
    });
    return frag;
  }

  /* ---------- the built-in letters, as Word templates ---------- */
  var DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  var NS = 'xmlns:w="' + W + '" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  function esc(s) {
    return String(s == null ? "" : s).replace(/[^\x09\x0A\x0D\x20-\uD7FF\uE000-\uFFFD]/g, "")
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function run(text, rpr) {
    return String(text).split("\n").map(function (line, i) {
      return "<w:r>" + (rpr ? "<w:rPr>" + rpr + "</w:rPr>" : "") + (i ? "<w:br/>" : "") + '<w:t xml:space="preserve">' + esc(line) + "</w:t></w:r>";
    }).join("");
  }
  function p(runs, ppr) { return "<w:p>" + (ppr ? "<w:pPr>" + ppr + "</w:pPr>" : "") + runs + "</w:p>"; }
  var GREY = '<w:color w:val="5F5B53"/>';
  function sz(pt) { return '<w:sz w:val="' + Math.round(pt * 2) + '"/><w:szCs w:val="' + Math.round(pt * 2) + '"/>'; }

  /*
    letter = { heading, body, to: "client" | "firm" }
    firm = { name, address, phone, email, web, signatory, role, footer, font }
  */
  function builtInXml(letter, firm) {
    var f = firm || {};
    var x = "";
    var after = function (tw) { return '<w:spacing w:before="0" w:after="' + tw + '"/>'; };
    // letterhead
    if (f.name) x += p(run(f.name, '<w:rFonts w:ascii="Georgia" w:hAnsi="Georgia"/>' + sz(20)), after(40));
    var contact = [String(f.address || "").split("\n").map(function (l) { return l.trim(); }).filter(Boolean).join(", "),
      [f.phone ? "Telephone " + f.phone : "", f.email || "", f.web || ""].filter(Boolean).join("  \u00b7  ")].filter(Boolean);
    if (contact.length) x += p(run(contact.join("\n"), GREY + sz(9)), after(0));
    if (f.name || contact.length) x += p("", '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="4" w:color="A8823A"/></w:pBdr>' + after(480));
    // references and date
    if (letter.to === "firm") x += p(run("Your ref: {Their ref}"), after(0));
    x += p(run("Our ref: {Our ref}"), after(0));
    x += p(run("{Today}"), after(480));
    // the addressee
    x += p(run(letter.to === "firm" ? "{Firm}" : "{Name}"), after(0));
    x += p(run("{Address}"), after(480));
    x += p(run(letter.to === "firm" ? "Dear Sir or Madam" : "{Salutation}"), after(240));
    if (letter.heading) x += p(run(letter.heading, "<w:b/>"), after(240));
    String(letter.body || "").split(/\n\s*\n/).forEach(function (block) {
      var lines = block.split("\n").filter(function (l) { return l.trim(); });
      if (!lines.length) return;
      if (lines.every(function (l) { return /^\s*[-\u2022]\s+/.test(l); })) {
        lines.forEach(function (l, i) {
          x += p(run("\u2013\t" + l.replace(/^\s*[-\u2022]\s+/, "")), '<w:tabs><w:tab w:val="left" w:pos="425"/></w:tabs>' + after(i === lines.length - 1 ? 240 : 80) + '<w:ind w:left="425" w:hanging="425"/>');
        });
      } else x += p(run(lines.join("\n")), after(240));
    });
    x += p(run(letter.to === "firm" ? "Yours faithfully" : "{Sign off}"), after(960));
    if (f.signatory) x += p(run(f.signatory, "<w:b/>"), after(0));
    if (f.role) x += p(run(f.role), after(0));
    if (f.name && letter.to !== "firm") x += p(run("For and on behalf of " + f.name), after(0));
    else if (f.name) x += p(run(f.name), after(0));
    var sect = '<w:sectPr>' + (f.footer ? '<w:footerReference w:type="default" r:id="rIdFooter"/>' : "") +
      '<w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1304" w:bottom="1247" w:left="1304" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr>';
    return DECL + "<w:document " + NS + "><w:body>" + x + sect + "</w:body></w:document>";
  }
  function builtInFiles(letter, firm) {
    var f = firm || {}, font = f.font || "Arial";
    var files = [
      { name: "[Content_Types].xml", data: DECL +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
        '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
        (f.footer ? '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>' : "") +
        "</Types>" },
      { name: "_rels/.rels", data: DECL +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
        "</Relationships>" },
      { name: "word/_rels/document.xml.rels", data: DECL +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
        (f.footer ? '<Relationship Id="rIdFooter" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>' : "") +
        "</Relationships>" },
      { name: "word/styles.xml", data: DECL +
        '<w:styles xmlns:w="' + W + '"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="' + esc(font) + '" w:hAnsi="' + esc(font) + '" w:cs="' + esc(font) + '"/>' + sz(11) + '<w:lang w:val="en-GB"/></w:rPr></w:rPrDefault>' +
        '<w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
        '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style></w:styles>' },
      { name: "word/document.xml", data: builtInXml(letter, f) }
    ];
    if (f.footer) files.push({ name: "word/footer1.xml", data: DECL + "<w:ftr " + NS + ">" + p(run(f.footer, GREY + sz(8)), '<w:jc w:val="center"/>') + "</w:ftr>" });
    return files;
  }
  // the built-in letter as a template, ready for open() or to download
  function builtIn(letter, firm) {
    return Promise.all(builtInFiles(letter, firm).map(function (f) { return Z.makeEntry(f.name, f.data); }))
      .then(function (entries) { return Z.writeZip(entries); });
  }

  window.SBL_LETTER = { open: open, merge: merge, preview: preview, builtIn: builtIn, MIME: MIME };
})();
