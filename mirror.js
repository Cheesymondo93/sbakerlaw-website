/* =========================================================
   Mirror Will page. Uses window.SBL_MIRROR (mirror-engine.js).
   Nothing is stored: the will lives in this page until it closes.
   ========================================================= */
(function () {
  "use strict";
  var M = window.SBL_MIRROR;
  function $(id) { return document.getElementById(id); }

  var drop = $("mw-drop"), fileIn = $("mw-file"), msg = $("mw-msg"), work = $("mw-work");
  var inA = $("mw-a"), inB = $("mw-b"), gA = $("mw-ga"), gB = $("mw-gb"), first = $("mw-first"), trix = $("mw-trix");
  var sum = $("mw-sum"), docEl = $("mw-doc"), note = $("mw-note"), only = $("mw-only"), fname = $("mw-fname");

  var file = null, fileName = "", changes = [], chosen = {}, flip = false, nameTouched = false;

  /* ---------- opening ---------- */
  function openFile(f) {
    if (!f) return;
    if (!/\.docx$/i.test(f.name)) {
      msg.textContent = /\.doc$/i.test(f.name) ? "That is an older .doc file. Open it in Word, save it as a .docx and try again." : "Please choose a Word .docx file.";
      return;
    }
    msg.textContent = "Opening " + f.name + "…";
    f.arrayBuffer().then(M.open).then(function (opened) {
      file = opened; fileName = f.name; chosen = {}; nameTouched = false;
      var d = M.detect(file);
      inA.value = d.testator; inB.value = d.partner;
      gA.value = d.testatorGender || "M"; gB.value = d.partnerGender || (gA.value === "M" ? "F" : "M");
      trix.checked = true;
      msg.textContent = "Opened " + f.name + "." + (d.testator && d.partner ? " Check the names below." : " Type the names the page could not find below.");
      work.hidden = false;
      setName();
      run();
    }).catch(function (e) {
      file = null; work.hidden = true;
      msg.textContent = e && e.message === "not-docx" ? "That file could not be read as a Word document. Is it a .docx saved from Word?" :
        e && /browser/.test(e.message) ? e.message : "Something went wrong opening that file, so nothing was changed.";
    });
  }
  fileIn.addEventListener("change", function () { openFile(fileIn.files[0]); fileIn.value = ""; });
  ["dragenter", "dragover"].forEach(function (t) { drop.addEventListener(t, function (e) { e.preventDefault(); drop.classList.add("is-over"); }); });
  ["dragleave", "drop"].forEach(function (t) { drop.addEventListener(t, function (e) { e.preventDefault(); drop.classList.remove("is-over"); }); });
  drop.addEventListener("drop", function (e) { openFile(e.dataTransfer.files[0]); });

  /* ---------- planning ---------- */
  var timer;
  function later() { clearTimeout(timer); timer = setTimeout(function () { setName(); run(); }, 250); }
  [inA, inB].forEach(function (el) { el.addEventListener("input", later); });
  [gA, gB, first, trix].forEach(function (el) { el.addEventListener("change", function () { setName(); run(); }); });
  only.addEventListener("change", render);
  fname.addEventListener("input", function () { nameTouched = true; });

  function keyOf(c) { return c.part + ":" + c.pi + ":" + c.start + ":" + c.from; }

  function run() {
    if (!file) return;
    var res = M.plan(file, { testator: inA.value, partner: inB.value, testatorGender: gA.value, partnerGender: gB.value, firstNames: first.checked, testatrix: trix.checked });
    flip = res.flip;
    changes = res.changes;
    changes.forEach(function (c) {
      c.choice = 0;
      var k = chosen[keyOf(c)];
      if (k) { c.on = k.on; c.choice = k.choice; c.seen = true; }
      c.value = c.alts ? c.alts[c.choice] : c.to;
    });
    render();
  }

  /* ---------- showing the will ---------- */
  var PART_NAMES = { document: "The will", header: "Header", footer: "Footer", footnotes: "Footnotes", endnotes: "Endnotes" };

  function render() {
    docEl.textContent = "";
    note.textContent = "";
    if (!file) return;
    var A = inA.value.trim(), B = inB.value.trim();
    if (!A || !B) {
      sum.textContent = "Type both names above to see the changes.";
      return;
    }

    var byPara = {};
    changes.forEach(function (c, i) { c.index = i; (byPara[c.part + ":" + c.pi] = byPara[c.part + ":" + c.pi] || []).push(c); });

    file.parts.forEach(function (part, pIdx) {
      var kind = part.name.replace(/^word\/|\d*\.xml$/g, "");
      var anyText = part.paras.some(function (p) { return p.text.trim(); });
      if (!anyText) return;
      if (kind !== "document" && !part.paras.some(function (p, pi) { return byPara[pIdx + ":" + pi]; })) return;
      var box = document.createElement("div");
      box.className = "mw-part" + (kind === "document" ? "" : " is-extra");
      if (kind !== "document") {
        var h = document.createElement("p"); h.className = "mw-part__h"; h.textContent = PART_NAMES[kind] || kind;
        box.appendChild(h);
      }
      part.paras.forEach(function (para, pi) {
        var list = byPara[pIdx + ":" + pi];
        if (!para.text.trim()) return;
        if (only.checked && !list) return;
        var p = document.createElement("p");
        var at = 0;
        (list || []).forEach(function (c) {
          if (c.start > at) p.appendChild(document.createTextNode(para.text.slice(at, c.start)));
          p.appendChild(mark(c));
          at = c.end;
        });
        p.appendChild(document.createTextNode(para.text.slice(at)));
        box.appendChild(p);
      });
      docEl.appendChild(box);
    });
    summary();
  }

  function mark(c) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = "mw-mark";
    b.dataset.i = c.index;
    paint(b, c);
    return b;
  }
  function paint(b, c) {
    b.classList.toggle("is-off", !c.on);
    b.classList.toggle("is-check", !!c.check && !c.seen);
    b.textContent = c.on ? c.value : c.from;
    var what = c.on ? "“" + c.from + "” changed to “" + c.value + "”." : "“" + c.from + "” left as it was.";
    b.title = what + (c.check ? " " + c.check : "");
    b.setAttribute("aria-label", what + (c.check ? " " + c.check : "") + " Click to change.");
  }

  function describe(c) {
    var t = c.on ? "“" + c.from + "” → “" + c.value + "”" : "“" + c.from + "” kept";
    return t + (c.check ? ". " + c.check : ".");
  }

  docEl.addEventListener("click", function (e) {
    var b = e.target.closest(".mw-mark");
    if (!b) return;
    var c = changes[+b.dataset.i];
    if (c.alts) {
      if (!c.on) { c.on = true; c.choice = 0; }
      else if (c.choice < c.alts.length - 1) c.choice++;
      else c.on = false;
      c.value = c.alts[c.choice];
    } else c.on = !c.on;
    c.seen = true;
    chosen[keyOf(c)] = { on: c.on, choice: c.choice };
    paint(b, c);
    note.textContent = describe(c);
    summary();
  });
  docEl.addEventListener("focusin", function (e) {
    var b = e.target.closest(".mw-mark");
    if (b) note.textContent = describe(changes[+b.dataset.i]);
  });

  $("mw-next").addEventListener("click", function () {
    var marks = Array.prototype.slice.call(docEl.querySelectorAll(".mw-mark.is-check"));
    if (!marks.length) { note.textContent = "Nothing left marked to check."; return; }
    var cur = document.activeElement && document.activeElement.classList.contains("mw-mark") ? +document.activeElement.dataset.i : -1;
    var next = marks.filter(function (m) { return +m.dataset.i > cur; })[0] || marks[0];
    next.scrollIntoView({ block: "center", behavior: "smooth" });
    next.focus({ preventScroll: true });
  });

  function summary() {
    var names = 0, roles = 0, prons = 0, kept = 0, check = 0;
    changes.forEach(function (c) {
      if (c.check && !c.seen) check++;
      if (!c.on) { kept++; return; }
      if (c.kind === "name") names++; else if (c.kind === "role") roles++; else prons++;
    });
    var parts = [];
    parts.push(names + (names === 1 ? " name" : " names"));
    if (flip) {
      parts.push(roles + (roles === 1 ? " word such as husband or wife" : " words such as husband, wife or Testator"));
      parts.push(prons + (prons === 1 ? " pronoun" : " pronouns"));
    }
    var s = "Changing " + parts.join(", ").replace(/, ([^,]*)$/, " and $1") + ".";
    if (kept) s += " " + kept + " left as " + (kept === 1 ? "it was" : "they were") + ".";
    if (!flip) s += " Both are " + (gA.value === "M" ? "men" : "women") + ", so the pronouns stay as they are.";
    s += check ? " " + check + " marked to check." : " Nothing marked to check.";
    if (!changes.length) s = "No changes found. Check the names are typed as they appear in the will.";
    sum.textContent = s;
  }

  /* ---------- download ---------- */
  function setName() {
    if (nameTouched) return;
    var who = inB.value.trim();
    fname.value = (who ? "Mirror will - " + who : fileName.replace(/\.docx$/i, "") + " (mirror)") + ".docx";
  }

  $("mw-download").addEventListener("click", function () {
    if (!file) return;
    if (!inA.value.trim() || !inB.value.trim()) { note.textContent = "Type both names before downloading."; return; }
    var name = (fname.value.trim() || "Mirror will.docx").replace(/[\\/:*?"<>|]+/g, " ");
    if (!/\.docx$/i.test(name)) name += ".docx";
    M.build(file, changes).then(function (blob) {
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
      var t = $("toast"); if (t) { t.textContent = "Downloaded " + name; t.classList.add("is-visible"); setTimeout(function () { t.classList.remove("is-visible"); }, 2400); }
    }).catch(function () { note.textContent = "The Word file could not be written. Nothing was downloaded."; });
  });

  $("mw-again").addEventListener("click", function () {
    file = null; changes = []; chosen = {};
    work.hidden = true; msg.textContent = ""; docEl.textContent = "";
    inA.value = inB.value = ""; nameTouched = false;
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
})();
