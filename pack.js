/* =========================================================
   S Baker Law | Contract Pack Generator: the page
   Takes a title register and the user's own Word templates, shows
   what was read for checking, and hands back the completed Word
   files. Everything is held in this tab: nothing is sent or stored.
   ========================================================= */
(function () {
  "use strict";

  var P = window.SBL_PACK;
  var $ = function (id) { return document.getElementById(id); };
  var drop = $("pk-drop"), msg = $("pk-msg"), work = $("pk-work"), form = $("pk-form"), docsEl = $("pk-docs");
  var reg = null, regName = "", templates = [], v = {}, touched = {};

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function toast(t) {
    var el = $("toast"); el.textContent = t; el.classList.add("is-visible");
    clearTimeout(toast.t); toast.t = setTimeout(function () { el.classList.remove("is-visible"); }, 2600);
  }
  function todayFormal() {
    var d = new Date(), p = function (n) { return (n < 10 ? "0" : "") + n; };
    return window.SBL_EXTRACT.formal(p(d.getDate()) + "/" + p(d.getMonth() + 1) + "/" + d.getFullYear());
  }

  /* =========================================================
     1. Files
     ========================================================= */
  function loadPdfJs() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    return new Promise(function (res, rej) {
      var sc = document.createElement("script"); sc.src = "assets/js/pdf.min.js";
      sc.onload = function () { if (!window.pdfjsLib) { rej(new Error("pdf")); return; } window.pdfjsLib.GlobalWorkerOptions.workerSrc = "assets/js/pdf.worker.min.js"; res(window.pdfjsLib); };
      sc.onerror = function () { rej(new Error("pdf")); };
      document.head.appendChild(sc);
    });
  }
  function pdfText(buf) {
    return loadPdfJs().then(function (lib) {
      return lib.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, disableFontFace: true }).promise;
    }).then(function (pdf) {
      var pages = [];
      for (var i = 1; i <= pdf.numPages; i++) pages.push(pdf.getPage(i).then(function (pg) { return pg.getTextContent(); }));
      return Promise.all(pages).then(function (cs) {
        pdf.destroy();
        return cs.map(function (c) {
          var s = "", lastY = null;
          c.items.forEach(function (it) {
            if (!("str" in it)) return;
            var y = it.transform ? Math.round(it.transform[5]) : null;
            if (lastY !== null && y !== null && Math.abs(y - lastY) > 2 && !/\n$/.test(s)) s += "\n";
            else if (lastY !== null && s && !/[\s\n]$/.test(s) && it.str && !/^\s/.test(it.str)) s += " ";
            s += it.str; if (it.hasEOL) s += "\n";
            lastY = y;
          });
          return s;
        }).join("\n");
      });
    });
  }

  /* returns a sentence if the text is not a register, or "" once it has been read */
  function useRegister(text, name) {
    if (!String(text || "").trim()) return "No text could be read from " + name + ". If it is a scan, copy the register's text and paste it instead.";
    var r = P.fromRegister(text), m = r.register.meta;
    if (!r.register.titleNo.ok && !m.hasA && !m.hasB && !m.hasC) return name + " does not read like an official copy of the register, so it was not used.";
    // a new register is a new matter: nothing typed for the last one is carried over
    reg = r; regName = name; touched = {};
    v = Object.assign({ price: "", ref: "", sol: "", today: todayFormal() }, r.v);
    fillForm();
    return "";
  }
  function useTemplate(name, buf) {
    return P.open(buf).then(function (file) {
      var t = { name: name, file: file }, at = -1;
      templates.forEach(function (x, i) { if (x.name === name) at = i; });
      if (at > -1) templates[at] = t; else templates.push(t);
      return "";
    }, function (e) {
      return e && /browser/.test(e.message) ? e.message : name + " could not be read as a Word document.";
    });
  }
  function addFiles(list) {
    var files = Array.prototype.slice.call(list || []);
    if (!files.length) return;
    msg.textContent = "Reading " + (files.length === 1 ? files[0].name : files.length + " files") + " in this tab…";
    var said = [], registers = 0, chain = Promise.resolve();
    files.forEach(function (f) {
      chain = chain.then(function () {
        if (/\.docx$/i.test(f.name)) return f.arrayBuffer().then(function (b) { return useTemplate(f.name, b); });
        if (/\.doc$/i.test(f.name)) return f.name + " is an older .doc file. Open it in Word, save it as .docx and add it again.";
        if (/\.(pdf|txt)$/i.test(f.name)) {
          if (registers++) return "One register is used at a time, so " + f.name + " was left out.";
          return f.arrayBuffer().then(function (b) { return /\.txt$/i.test(f.name) ? new TextDecoder().decode(b) : pdfText(b); }).then(function (t) { return useRegister(t, f.name); });
        }
        return f.name + " was not used. Add the register as a PDF and the templates as .docx files.";
      }).catch(function () { return f.name + " could not be read."; }).then(function (s) { if (s) said.push(s); });
    });
    chain.then(function () { msg.textContent = said.join(" "); refresh(true); });
  }

  $("pk-file").addEventListener("change", function () { var f = Array.prototype.slice.call(this.files); this.value = ""; addFiles(f); });
  var types = function (e) { return e.dataTransfer ? [].slice.call(e.dataTransfer.types || []) : []; };
  var hasFiles = function (e) { return types(e).indexOf("Files") > -1; };
  var hasLink = function (e) { var t = types(e); return !hasFiles(e) && (t.indexOf("text/uri-list") > -1 || t.indexOf("DownloadURL") > -1); };
  // Files can be dropped anywhere on the page. The browser would otherwise open them and leave it.
  window.addEventListener("dragover", function (e) { if (!hasFiles(e) && !hasLink(e)) return; e.preventDefault(); drop.classList.add("is-over"); });
  window.addEventListener("dragleave", function (e) { if (!e.relatedTarget) drop.classList.remove("is-over"); });
  window.addEventListener("drop", function (e) {
    drop.classList.remove("is-over");
    if (!hasFiles(e) && !hasLink(e)) return;
    e.preventDefault();
    if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
    else msg.textContent = "Your browser passed a link to the file, not the file itself (this happens when dragging from the downloads list or a PDF open in a tab). Drag it from your Downloads folder, or choose it with the button.";
  });
  $("pk-paste-go").addEventListener("click", function () {
    var t = $("pk-paste").value;
    var err = t.trim() ? useRegister(t, "The pasted text") : "Paste the register first.";
    msg.textContent = err;
    if (!err) { regName = "Pasted register"; $("pk-paste").value = ""; $("pk-paste-box").open = false; }
    refresh(true);
  });
  $("pk-sample").addEventListener("click", function () {
    var S = window.SBL_PACK_SAMPLES;
    S.templates().then(function (list) {
      templates = [];
      return list.reduce(function (c, t) { return c.then(function () { return useTemplate(t.name, t.buf); }); }, Promise.resolve());
    }).then(function () {
      msg.textContent = useRegister(S.register, "Example register");
      refresh(true);
    });
  });

  function paintFiles() {
    var li = function (kind, name, act, i) {
      return '<li><span class="pk-kind">' + kind + '</span><span class="pk-fname">' + esc(name) + '</span><button type="button" class="pk-x" data-act="' + act + '" data-i="' + i + '" aria-label="Remove ' + esc(name) + '">Remove</button></li>';
    };
    var h = reg ? li("Register", (reg.register.titleNo.ok ? reg.register.titleNo.value + ", " : "") + regName, "reg", 0) : "";
    templates.forEach(function (t, i) { h += li("Template", t.name, "tpl", i); });
    $("pk-files").innerHTML = h;
    var need = !reg && !templates.length ? "" : !reg ? "Now add the title register." : !templates.length ? "Now add the Word templates." : "";
    $("pk-need").textContent = need;
  }
  $("pk-files").addEventListener("click", function (e) {
    var b = e.target.closest("[data-act]"); if (!b) return;
    if (b.dataset.act === "reg") { reg = null; v = {}; form.innerHTML = ""; } else templates.splice(+b.dataset.i, 1);
    msg.textContent = ""; refresh();
  });

  /* =========================================================
     2. The details
     ========================================================= */
  // key, label, hint while blank, and which instructions use it
  var ROWS = [
    ["clients", "Sellers' names, one per line", "", ["clients", "all", "surname"]],
    ["surname", "Surname for the heading"],
    ["sellerAddr", "Sellers' address"],
    ["propAddr", "Property address"],
    ["regAddr", "Address as printed on the register"],
    ["firstLine", "First line of the address"],
    ["titleNo", "Title number"],
    ["ocDate", "Date of the official copy"],
    ["ocTime", "Time of the official copy"],
    ["lease", "Lease date"],
    ["charge", "Registered charge", "", ["charge", "lender", "chargeDate"]],
    ["price", "Agreed purchase price", "Not on the register. The price paid last time is never used."],
    ["ref", "File reference", "Not on the register. The part after the prefix in the template is enough."],
    ["sol", "Buyer's solicitor or contact", "Not on the register."],
    ["today", "Date of the documents", ""]
  ];
  function fillForm() {
    form.innerHTML = ROWS.map(function (r) {
      var k = r[0], note = (reg.notes[k] || r[2] || (k === "today" ? "Today's date" : "")), field;
      if (k === "clients") field = '<textarea class="pk-in" id="pk-clients" data-k="clients" rows="' + Math.max(2, v.clients.length) + '" spellcheck="false">' + esc(v.clients.join("\n")) + "</textarea>";
      else if (k === "charge") field = '<select class="pk-in" id="pk-charge" data-k="charge">' + [["yes", "Yes"], ["no", "No"], ["", "Not known"]].map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === v.charge ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") + '</select><div id="pk-charges"></div>';
      else field = '<input class="pk-in" id="pk-' + k + '" data-k="' + k + '" type="text" autocomplete="off" spellcheck="false"' + (k === "price" ? ' inputmode="decimal" placeholder="e.g. 245,000"' : "") + ' value="' + esc(v[k]) + '">';
      return '<div class="pk-row" data-row="' + k + '"><label for="pk-' + k + '">' + esc(r[1]) + '</label><div class="pk-f">' + field + '<p class="pk-src">' + esc(note) + "</p></div></div>";
    }).join("");
    paintCharges();
  }
  function paintCharges() {
    var box = $("pk-charges");
    if (v.charge !== "yes") { box.innerHTML = ""; return; }
    if (!v.charges.length) v.charges.push({ lender: "", date: "", note: "" });
    box.innerHTML = v.charges.map(function (c, i) {
      return '<div class="pk-ch"><label><span>Lender</span><input class="pk-in" data-ch="' + i + '" data-p="lender" type="text" autocomplete="off" value="' + esc(c.lender) + '"></label>' +
        '<label><span>Charge dated</span><input class="pk-in" data-ch="' + i + '" data-p="date" type="text" autocomplete="off" value="' + esc(c.date) + '"></label>' +
        (v.charges.length > 1 ? '<button type="button" class="pk-x" data-del="' + i + '" aria-label="Remove this charge">Remove</button>' : "") + (c.note ? '<p class="pk-src">' + esc(c.note) + "</p>" : "") + "</div>";
    }).join("") + '<button type="button" class="f-btn" data-add>Add another charge</button>';
  }
  form.addEventListener("submit", function (e) { e.preventDefault(); });
  form.addEventListener("input", function (e) {
    var el = e.target, k = el.dataset.k;
    if (el.dataset.ch) v.charges[+el.dataset.ch][el.dataset.p] = el.value.trim();
    else if (k === "clients") {
      v.clients = el.value.split("\n").map(function (s) { return s.trim(); }).filter(Boolean);
      if (!touched.surname) { v.surname = P.surnameOf(v.clients); $("pk-surname").value = v.surname; }
    } else if (k === "charge") { v.charge = el.value; paintCharges(); }
    else if (k) {
      v[k] = el.value.trim(); touched[k] = 1;
      if (k === "propAddr" && !touched.firstLine) { v.firstLine = P.firstLine(v.propAddr); $("pk-firstLine").value = v.firstLine; }
    }
    later();
  });
  form.addEventListener("change", function (e) {
    if (e.target.dataset.k === "price" && P.money(v.price)) { v.price = P.money(v.price); e.target.value = v.price; }
  });
  form.addEventListener("click", function (e) {
    var add = e.target.closest("[data-add]"), del = e.target.closest("[data-del]");
    if (add) v.charges.push({ lender: "", date: "", note: "" }); else if (del) v.charges.splice(+del.dataset.del, 1); else return;
    paintCharges(); refresh();
  });
  function blank(k) {
    if (k === "clients") return !v.clients.length;
    if (k === "price") return !P.money(v.price);
    if (k === "charge") return !v.charge || (v.charge === "yes" && v.charges.some(function (c) { return !c.lender || !c.date; }));
    return !v[k];
  }

  /* =========================================================
     3. The documents
     ========================================================= */
  var timer;
  function later() { clearTimeout(timer); timer = setTimeout(refresh, 200); }

  function outName(t) {
    var base = t.name.replace(/\.docx$/i, "").replace(/\s*[-_(]*\s*template\)?\s*$/i, "") || "Document";
    return (base + (v.surname ? " - " + v.surname : "")).replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim() + ".docx";
  }
  function refresh(jump) {
    paintFiles();
    work.hidden = !(reg && templates.length);
    if (work.hidden) return;

    var uses = {};
    templates.forEach(function (t) { Object.keys(t.file.uses).forEach(function (k) { uses[k] = 1; }); });
    ROWS.forEach(function (r) {
      var row = form.querySelector('[data-row="' + r[0] + '"]');
      row.hidden = !(r[3] || [r[0]]).some(function (k) { return uses[k]; });
      row.classList.toggle("is-blank", blank(r[0]));
    });
    var warn = P.checks(templates, reg);
    $("pk-warn").innerHTML = warn.map(function (w) { return "<li>" + esc(w) + "</li>"; }).join("");
    $("pk-warn").hidden = !warn.length;

    var opened = {}, gaps = 0;
    docsEl.querySelectorAll("details").forEach(function (d) { opened[d.dataset.name] = d.open; });
    docsEl.innerHTML = templates.map(function (t, i) {
      var pl = P.plan(t.file, v), left = pl.rows.filter(function (r) { return r.missing.length; }), names = [];
      left.forEach(function (r) { r.missing.forEach(function (k) { var l = P.LABELS[k]; if (names.indexOf(l) < 0) names.push(l); }); });
      gaps += left.length;
      var say = !pl.rows.length ? "No bracketed instructions were found in this file, so it would come back unchanged."
        : left.length ? "Still blank: " + names.join(", ").toLowerCase() + ". Left in the document and highlighted in yellow."
        : "All " + pl.rows.length + " places filled in.";
      return '<li class="pk-doc' + (left.length || !pl.rows.length ? " is-short" : "") + '"><div class="pk-doc__top"><div><h3>' + esc(outName(t)) + "</h3><p>" + esc(say) + '</p></div><button type="button" class="f-btn" data-dl="' + i + '">Download</button></div>' +
        '<details data-name="' + esc(t.name) + '"' + (opened[t.name] ? " open" : "") + "><summary>What goes where</summary>" +
        '<table><thead><tr><th scope="col">In the template</th><th scope="col">In the document</th></tr></thead><tbody>' +
        pl.rows.map(function (r) {
          return "<tr><td>" + esc(r.from) + (r.typed ? " <em>(typed date)</em>" : "") + "</td><td" + (r.missing.length ? ' class="pk-gap"' : "") + ">" + (r.to ? esc(r.to) : r.missing.length ? "Not filled in" : "<em>Removed</em>") + "</td></tr>";
        }).join("") + "</tbody></table>" +
        (pl.other.length ? '<p class="pk-src">Other wording in square brackets is left as it is: ' + esc(pl.other.join(", ")) + "</p>" : "") + "</details></li>";
    }).join("");
    $("pk-all").textContent = templates.length === 1 ? "Download the document" : "Download all " + (["", "", "two", "three", "four", "five"][templates.length] || templates.length);
    $("pk-sum").textContent = gaps ? gaps + (gaps === 1 ? " place is" : " places are") + " still blank. Fill " + (gaps === 1 ? "it" : "them") + " in above, or download now and finish in Word." : "Everything the templates ask for is filled in. Read each document through before it goes out.";
    if (jump === true) $("pk-h2").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function save(blob, name) {
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 10000);
  }
  function download(list) {
    clearTimeout(timer); refresh();
    var seen = {};
    Promise.all(list.map(function (t) {
      return P.build(t.file, v).then(function (b) {
        var n = outName(t), k = n.toLowerCase();
        seen[k] = (seen[k] || 0) + 1;
        return { blob: b, name: seen[k] > 1 ? n.replace(/\.docx$/, " (" + seen[k] + ").docx") : n };
      });
    })).then(function (out) {
      // a short gap between files, as browsers can drop downloads that start together
      out.forEach(function (o, i) { setTimeout(function () { save(o.blob, o.name); }, i * 400); });
      toast(out.length === 1 ? "Downloaded " + out[0].name : out.length + " Word files downloaded");
    }).catch(function () { toast("The Word files could not be written. Nothing was downloaded."); });
  }
  docsEl.addEventListener("click", function (e) { var b = e.target.closest("[data-dl]"); if (b) download([templates[+b.dataset.dl]]); });
  $("pk-all").addEventListener("click", function () { download(templates); });
  $("pk-next").addEventListener("click", function () {
    reg = null; v = {}; form.innerHTML = ""; msg.textContent = "Templates kept. Add the next register.";
    refresh(); window.scrollTo({ top: 0, behavior: "smooth" });
  });
})();
