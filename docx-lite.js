/* =========================================================
   docx-lite: builds a small Word (.docx) file in the browser.
   A .docx is a ZIP of XML parts; this writes the parts for a
   heading and one table and stores them in an uncompressed ZIP.
   No library, no network. Exposes window.DocxLite.
   ========================================================= */
(function () {
  "use strict";

  /* ---------- ZIP (stored, no compression) ---------- */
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
  function dosTime(d) {
    return {
      time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
      date: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()
    };
  }
  function zip(files) {
    var enc = new TextEncoder(), now = dosTime(new Date());
    var parts = [], central = [], offset = 0;
    files.forEach(function (f) {
      var name = enc.encode(f.name), data = typeof f.data === "string" ? enc.encode(f.data) : f.data;
      var crc = crc32(data);
      var lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true);
      lh.setUint16(8, 0, true); lh.setUint16(10, now.time, true); lh.setUint16(12, now.date, true);
      lh.setUint32(14, crc, true); lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true);
      lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
      parts.push(new Uint8Array(lh.buffer), name, data);

      var ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true);
      ch.setUint16(10, 0, true); ch.setUint16(12, now.time, true); ch.setUint16(14, now.date, true);
      ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true);
      ch.setUint16(28, name.length, true); ch.setUint32(42, offset, true);
      central.push(new Uint8Array(ch.buffer), name);
      offset += 30 + name.length + data.length;
    });
    var cdSize = central.reduce(function (s, p) { return s + p.length; }, 0);
    var end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
    end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
    var all = parts.concat(central, [new Uint8Array(end.buffer)]);
    var out = new Uint8Array(offset + cdSize + 22), p = 0;
    all.forEach(function (a) { out.set(a, p); p += a.length; });
    return out;
  }

  /* ---------- WordprocessingML ---------- */
  var NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  var DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/[^\x09\x0A\x0D\x20-퟿-�]/g, "")
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  // a run of text; line breaks in the text become <w:br/>
  function run(text, rpr) {
    var lines = String(text == null ? "" : text).split(/\r?\n/);
    var body = lines.map(function (l, i) {
      return (i ? "<w:br/>" : "") + '<w:t xml:space="preserve">' + esc(l) + "</w:t>";
    }).join("");
    return "<w:r>" + (rpr ? "<w:rPr>" + rpr + "</w:rPr>" : "") + body + "</w:r>";
  }
  function para(runs, ppr) { return "<w:p>" + (ppr ? "<w:pPr>" + ppr + "</w:pPr>" : "") + runs + "</w:p>"; }
  function font(name) { return '<w:rFonts w:ascii="' + name + '" w:hAnsi="' + name + '" w:cs="' + name + '"/>'; }
  function size(pt) { return '<w:sz w:val="' + pt * 2 + '"/><w:szCs w:val="' + pt * 2 + '"/>'; }
  // run properties, written in the order the schema expects
  function rp(o) {
    return font(o.font || "Calibri") + (o.b ? "<w:b/>" : "") + (o.caps ? "<w:caps/>" : "") +
      '<w:color w:val="' + (o.color || INK) + '"/>' + (o.track ? '<w:spacing w:val="' + o.track + '"/>' : "") + size(o.pt || 10);
  }

  var INK = "1C1C1C", GREY = "6B675F", GOLD = "A8823A", RULE = "C9A45C", LINE = "D9D4C8", BAND = "F6F3EC";

  function cell(text, width, opts) {
    opts = opts || {};
    var tcpr = '<w:tcW w:w="' + width + '" w:type="dxa"/>' +
      (opts.fill ? '<w:shd w:val="clear" w:color="auto" w:fill="' + opts.fill + '"/>' : "") +
      '<w:vAlign w:val="' + (opts.head ? "bottom" : "top") + '"/>';
    var rpr = opts.head ? rp({ b: true, caps: true, track: 10, pt: 8.5 })
                        : rp({ font: opts.mono ? "Consolas" : "Calibri", pt: opts.mono ? 9.5 : 10 });
    var ppr = '<w:spacing w:before="0" w:after="0" w:line="252" w:lineRule="auto"/>';
    return "<w:tc><w:tcPr>" + tcpr + "</w:tcPr>" + para(run(text, rpr), ppr) + "</w:tc>";
  }

  /*
    opts = {
      title, team, sub, dateText, countText, footerText,
      columns: [{ head, width (twips), mono }],
      rows: [[cell text, ...]], blankRows
    }
  */
  function documentXml(o) {
    var pageW = 16838, pageH = 11906, margin = 794; // A4 landscape, 14 mm margins
    var usable = pageW - margin * 2;
    var fixed = o.columns.reduce(function (s, c) { return s + (c.width || 0); }, 0);
    var widths = o.columns.map(function (c) { return c.width || (usable - fixed); });

    var head = "";
    if (o.team) head += para(run(o.team.toUpperCase(), rp({ color: GOLD, track: 30, pt: 9 })),
                             '<w:spacing w:before="0" w:after="40"/>');
    head += para(run(o.title || "Telephone log", rp({ font: "Georgia", pt: 26 })),
                 '<w:spacing w:before="0" w:after="40"/>');
    if (o.sub) head += para(run(o.sub, rp({ color: GREY, pt: 10.5 })), '<w:spacing w:before="0" w:after="20"/>');
    head += para(
      run(o.dateText, rp({ b: true, pt: 11 })) +
      (o.countText ? run("    " + o.countText, rp({ color: GREY, pt: 10 })) : ""),
      '<w:pBdr><w:bottom w:val="single" w:sz="8" w:space="6" w:color="' + RULE + '"/></w:pBdr><w:spacing w:before="60" w:after="240"/>');

    var grid = "<w:tblGrid>" + widths.map(function (w) { return '<w:gridCol w:w="' + w + '"/>'; }).join("") + "</w:tblGrid>";
    var tblPr = "<w:tblPr>" +
      '<w:tblW w:w="' + usable + '" w:type="dxa"/>' +
      "<w:tblBorders>" +
        '<w:top w:val="single" w:sz="8" w:space="0" w:color="' + INK + '"/>' +
        '<w:left w:val="nil"/>' +
        '<w:bottom w:val="single" w:sz="8" w:space="0" w:color="' + INK + '"/>' +
        '<w:right w:val="nil"/>' +
        '<w:insideH w:val="single" w:sz="4" w:space="0" w:color="' + LINE + '"/>' +
        '<w:insideV w:val="nil"/>' +
      "</w:tblBorders>" +
      '<w:tblLayout w:type="fixed"/>' +
      '<w:tblCellMar><w:top w:w="70" w:type="dxa"/><w:left w:w="90" w:type="dxa"/><w:bottom w:w="70" w:type="dxa"/><w:right w:w="90" w:type="dxa"/></w:tblCellMar>' +
      "</w:tblPr>";

    var headRow = '<w:tr><w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>' +
      o.columns.map(function (c, i) { return cell(c.head, widths[i], { head: true }); }).join("") + "</w:tr>";

    var rows = o.rows.map(function (r, ri) {
      return "<w:tr><w:trPr><w:cantSplit/></w:trPr>" + r.map(function (v, i) {
        return cell(v, widths[i], { mono: o.columns[i].mono, fill: ri % 2 ? BAND : null });
      }).join("") + "</w:tr>";
    });
    for (var b = 0; b < (o.blankRows || 0); b++) {
      rows.push('<w:tr><w:trPr><w:trHeight w:val="480" w:hRule="atLeast"/><w:cantSplit/></w:trPr>' +
        widths.map(function (w) { return cell("", w); }).join("") + "</w:tr>");
    }

    var sect = '<w:sectPr><w:footerReference w:type="default" r:id="rIdFooter"/>' +
      '<w:pgSz w:w="' + pageW + '" w:h="' + pageH + '" w:orient="landscape"/>' +
      '<w:pgMar w:top="' + margin + '" w:right="' + margin + '" w:bottom="' + margin + '" w:left="' + margin + '" w:header="425" w:footer="425" w:gutter="0"/>' +
      "</w:sectPr>";

    return DECL + "<w:document " + NS + "><w:body>" + head +
      "<w:tbl>" + tblPr + grid + headRow + rows.join("") + "</w:tbl>" +
      para("", '<w:spacing w:before="0" w:after="0"/>') + sect + "</w:body></w:document>";
  }

  function footerXml(text) {
    var r = rp({ color: GREY, pt: 8.5 });
    function field(code) {
      return '<w:r><w:rPr>' + r + '</w:rPr><w:fldChar w:fldCharType="begin"/></w:r>' +
        '<w:r><w:rPr>' + r + '</w:rPr><w:instrText xml:space="preserve"> ' + code + ' </w:instrText></w:r>' +
        '<w:r><w:rPr>' + r + '</w:rPr><w:fldChar w:fldCharType="separate"/></w:r>' +
        run("1", r) +
        '<w:r><w:rPr>' + r + '</w:rPr><w:fldChar w:fldCharType="end"/></w:r>';
    }
    return DECL + "<w:ftr " + NS + ">" +
      para(run(text + "    Page ", r) + field("PAGE") + run(" of ", r) + field("NUMPAGES"), '<w:jc w:val="right"/>') +
      "</w:ftr>";
  }

  var STYLES = DECL +
    '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    "<w:docDefaults><w:rPrDefault><w:rPr>" + font("Calibri") + size(10) + '<w:lang w:val="en-GB"/></w:rPr></w:rPrDefault>' +
    '<w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="252" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>' +
    '<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:uiPriority w:val="99"/><w:semiHidden/>' +
    '<w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>' +
    "</w:styles>";

  function coreXml(title) {
    var iso = new Date().toISOString().replace(/\.\d+Z$/, "Z");
    return DECL + '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
      "<dc:title>" + esc(title) + "</dc:title>" +
      '<dcterms:created xsi:type="dcterms:W3CDTF">' + iso + "</dcterms:created>" +
      '<dcterms:modified xsi:type="dcterms:W3CDTF">' + iso + "</dcterms:modified>" +
      "</cp:coreProperties>";
  }

  function build(o) {
    var files = [
      { name: "[Content_Types].xml", data: DECL +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
        '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
        '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>' +
        '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
        "</Types>" },
      { name: "_rels/.rels", data: DECL +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
        "</Relationships>" },
      { name: "word/_rels/document.xml.rels", data: DECL +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
        '<Relationship Id="rIdFooter" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>' +
        "</Relationships>" },
      { name: "word/document.xml", data: documentXml(o) },
      { name: "word/styles.xml", data: STYLES },
      { name: "word/footer1.xml", data: footerXml(o.footerText || "") },
      { name: "docProps/core.xml", data: coreXml((o.title || "Telephone log") + ", " + (o.dateText || "")) }
    ];
    return zip(files);
  }

  window.DocxLite = { build: build, MIME: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };
})();
