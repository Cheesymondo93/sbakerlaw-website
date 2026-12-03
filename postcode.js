/* =========================================================
   S Baker Law | postcode to council, LLC1 and CON29 routes
   All matching happens here, against postcode-sectors.js.
   Nothing is sent or stored.
   ========================================================= */
(function () {
  "use strict";

  var S = window.PC_SECTORS, C = window.PC_COUNCILS;
  var form = document.getElementById("pc-form");
  var input = document.getElementById("pc-q");
  var out = document.getElementById("pc-out");
  if (!form || !S || !C) return;

  var B36 = "0123456789abcdefghijklmnopqrstuvwxyz";
  function code(k) { return S.codes[k.length === 1 ? B36.indexOf(k) : B36.indexOf(k[0]) * 36 + B36.indexOf(k[1])]; }

  var SCOTLAND = /^(AB|DD|DG|EH|FK|G|HS|IV|KA|KW|KY|ML|PA|PH|TD|ZE)\d/;
  var CROWN = /^(GY|JE|IM)\d/;
  var PC_RE = /^([A-Z]{1,2}\d[A-Z\d]?)(\d)([A-Z]{2})$/;

  function clean(v) { return String(v || "").toUpperCase().replace(/[^A-Z0-9]/g, ""); }
  function pretty(p) { return p.slice(0, -3) + " " + p.slice(-3); }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; });
  }

  function ukDate(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    return new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  }
  function today() {
    var d = new Date();
    return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2);
  }

  /* ---------- matching ---------- */
  function parseSector(v) {
    var parts = [];
    v.split("|").forEach(function (p) {
      var i = p.indexOf(":");
      parts.push(i < 0 ? { c: code(p), u: null } : { c: code(p.slice(0, i)), u: p.slice(i + 1) });
    });
    return parts;
  }

  function districtCouncils(outward) {
    var seen = {}, list = [];
    Object.keys(S.s).forEach(function (k) {
      if (k.slice(0, -1) !== outward) return;
      parseSector(S.s[k]).forEach(function (p) { if (!seen[p.c]) { seen[p.c] = 1; list.push(p.c); } });
    });
    return list;
  }

  function lookup(raw) {
    var pc = clean(raw), m = PC_RE.exec(pc);
    if (!m) return { error: "That doesn't look like a full UK postcode. Check it and try again." };
    var outward = m[1], sector = m[1] + m[2], unit = m[3];
    var v = S.s[sector];
    if (v) {
      var parts = parseSector(v);
      if (parts.length === 1) return { pc: pc, codes: [parts[0].c], how: "sector" };
      for (var i = 0; i < parts.length; i++) {
        if (parts[i].u && parts[i].u.match(/../g).indexOf(unit) > -1) return { pc: pc, codes: [parts[i].c], how: "exact" };
      }
      return { pc: pc, codes: parts.map(function (p) { return p.c; }), how: "boundary" };
    }
    if (/^BT\d/.test(pc)) return { pc: pc, outside: "Northern Ireland" };
    if (SCOTLAND.test(pc)) return { pc: pc, outside: "Scotland" };
    if (CROWN.test(pc)) return { pc: pc, outside: "the Crown Dependencies" };
    var near = districtCouncils(outward);
    if (near.length) return { pc: pc, codes: near, how: "district" };
    return { error: "No match for " + pretty(pc) + " in England or Wales. Check the postcode with Royal Mail's postcode finder." };
  }

  /* ---------- output ---------- */
  function llcState(c) {
    if (!c.llc) return "council";
    if (c.llc > today()) return "soon";
    return c.llcPart ? "part" : "hmlr";
  }

  function link(href, text) {
    return '<a class="text-link" href="' + esc(href) + '" target="_blank" rel="noopener">' + esc(text) + "</a>";
  }

  var HMLR_SEARCH = "https://www.gov.uk/search-local-land-charges";
  var HMLR_FEES = "https://www.gov.uk/guidance/hm-land-registry-local-land-charges-fees";

  function councilLinks(c) {
    var bits = [];
    if (c.web) bits.push(link(c.web, c.web.replace(/^https?:\/\//, "").replace(/\/$/, "")));
    bits.push(link(c.slug ? "https://www.gov.uk/find-local-council/" + c.slug : "https://www.gov.uk/find-local-council", "Council details on GOV.UK"));
    return bits.join('<span class="pc-sep" aria-hidden="true"> · </span>');
  }

  function statusLine(c, st) {
    if (st === "hmlr") return "Held by HM Land Registry since " + ukDate(c.llc) + ".";
    if (st === "soon") return "Held by the council. Moving to HM Land Registry on " + ukDate(c.llc) + ".";
    if (st === "part") return "Partly moved. The former " + c.llcPart.join(", ").replace(/ (City |District |Borough )?Council/g, "") + " area has been with HM Land Registry since " + ukDate(c.llc) + ". The rest of the area is still held by the council.";
    return "Held by the council. It has not moved to HM Land Registry yet.";
  }

  function llc1Block(c, st) {
    var viaHmlr = '<ol class="pc-steps">' +
      "<li>Order the official search from HM Land Registry, not the council. Through the HM Land Registry portal or Business Gateway the fee is &pound;15.</li>" +
      "<li>Without a business account, use " + link(HMLR_SEARCH, "Search for local land charges") + " on GOV.UK. Searching is free once you have an account. The official search certificate costs &pound;15.</li>" +
      "<li>The result replaces the council's LLC1 certificate. Put it on file with the CON29 replies.</li></ol>";
    var viaCouncil = '<ol class="pc-steps">' +
      "<li>Send form LLC1 (official search of the local land charges register) to " + esc(c.n) + "'s land charges team, usually with the CON29 as one local authority search.</li>" +
      "<li>Most councils take orders through their own search page, NLIS channels or the search providers. The fee is set by the council.</li>" +
      "<li>A personal search company can inspect the register instead, if the lender and buyer will accept it.</li></ol>";
    if (st === "hmlr") return viaHmlr;
    if (st === "part") return "<p>If the property is in the former " + esc(c.llcPart.join(", ").replace(/ (City |District |Borough )?Council/g, "")) + " area:</p>" + viaHmlr + "<p>Anywhere else in the council's area:</p>" + viaCouncil;
    if (st === "soon") return viaCouncil + '<p class="pc-flag">From ' + esc(ukDate(c.llc)) + " the official search comes from HM Land Registry instead (&pound;15 through the portal or GOV.UK).</p>";
    return viaCouncil;
  }

  function con29Block(c) {
    var html = '<ol class="pc-steps">' +
      "<li>Order the CON29 enquiries from " + esc(c.n) + ". The council still answers them even where HM Land Registry holds the register.</li>" +
      "<li>Add CON29O optional enquiries only where they are relevant, such as common land, public paths or nearby road schemes.</li>";
    if (c.cty) html += "<li>" + esc(c.cty) + " answers the roads and some other questions. The district usually gathers these into one reply, but check its search page.</li>";
    html += "<li>Order through the council, an NLIS channel or a search provider. Fees are set by the council.</li></ol>";
    return html;
  }

  function plainText(r, c, st) {
    var lines = [
      "Postcode: " + pretty(r.pc),
      "Council: " + c.n + (c.cty ? " (county: " + c.cty + ")" : ""),
      "ONS code: " + r.code,
      "Local land charges register: " + statusLine(c, st),
      "LLC1: " + (st === "hmlr" ? "HM Land Registry official search, £15" : st === "part" ? "HM Land Registry or council, depending on the former district" : "from the council"),
      "CON29: from the council",
      "Checked on sbakerlaw.co.uk, " + new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })
    ];
    if (c.web) lines.splice(3, 0, "Website: " + c.web);
    return lines.join("\n");
  }

  var last = null;

  function showCouncil(r, gss) {
    var c = C[gss], st = llcState(c);
    r.code = gss;
    last = { r: r, c: c, st: st };
    var how = {
      exact: "Matched to the exact postcode.",
      sector: "Every postcode in " + pretty(r.pc).slice(0, -2) + " is in this council.",
      chosen: "Council chosen by you from the councils this postcode could fall in."
    }[r.how] || "";

    var html = '<div class="pc-head"><div>' +
      '<p class="pc-pc">' + esc(pretty(r.pc)) + "</p>" +
      '<h2 id="pc-h">' + esc(c.n) + "</h2>" +
      '<p class="pc-how">' + esc(how) + "</p></div>" +
      '<div class="pc-tools"><button type="button" class="f-btn" id="pc-copy">Copy for the file</button><button type="button" class="f-btn" id="pc-print">Print</button></div></div>';

    html += '<dl class="pc-facts">' +
      "<div><dt>ONS code</dt><dd><span class=\"pc-code\">" + esc(gss) + '</span> <button type="button" class="copy-btn" id="pc-copy-code">Copy</button></dd></div>' +
      "<div><dt>Type</dt><dd>" + esc(c.t) + "</dd></div>" +
      (c.cty ? "<div><dt>County council</dt><dd>" + esc(c.cty) + "</dd></div>" : "") +
      "<div><dt>Contact</dt><dd>" + councilLinks(c) + "</dd></div>" +
      '<div><dt>LLC register</dt><dd class="pc-status pc-status--' + st + '">' + esc(statusLine(c, st)) + "</dd></div>" +
      "</dl>";

    html += '<div class="pc-routes">' +
      '<section><h3>LLC1 <span>search of the local land charges register</span></h3>' + llc1Block(c, st) + "</section>" +
      '<section><h3>CON29 <span>enquiries of the local authority</span></h3>' + con29Block(c) + "</section>" +
      "</div>";

    html += '<p class="pc-note">Ask the council\'s land charges team or search page for current turnaround times and fees. ' +
      "HM Land Registry fees: " + link(HMLR_FEES, "local land charges fees") + ".</p>";

    out.innerHTML = html;
    document.getElementById("pc-print").addEventListener("click", function () { window.print(); });
    document.getElementById("pc-copy").addEventListener("click", function (e) { copy(plainText(last.r, last.c, last.st), e.currentTarget, "Summary copied"); });
    document.getElementById("pc-copy-code").addEventListener("click", function (e) { copy(gss, e.currentTarget, "Copied " + gss); });
  }

  function showChoice(r) {
    var intro = r.how === "boundary"
      ? esc(pretty(r.pc)) + " is in a postcode sector that crosses a council boundary, and this exact postcode isn't in the November 2025 directory. It will be in one of these councils:"
      : esc(pretty(r.pc)) + " isn't in the November 2025 directory, so it may be a new postcode. Postcodes starting " + esc(pretty(r.pc).split(" ")[0]) + " fall in these councils:";
    var html = '<h2 id="pc-h">Which council is it in?</h2><p class="pc-how">' + intro + '</p><div class="choices pc-choices">';
    r.codes.forEach(function (g) {
      var c = C[g];
      html += '<label><input type="radio" name="pc-pick" value="' + esc(g) + '"><span>' + esc(c.n) + "<small>" + esc(c.t) + "</small></span></label>";
    });
    html += '</div><p class="pc-note">The title plan, the seller\'s council tax bill or the council\'s own address search will confirm it.</p>';
    out.innerHTML = html;
    out.querySelectorAll("input[name=pc-pick]").forEach(function (i) {
      i.addEventListener("change", function () {
        showCouncil({ pc: r.pc, how: "chosen" }, i.value);
        out.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });
  }

  function showOutside(r) {
    var text = {
      "Scotland": "Scotland has no LLC1 or CON29. The equivalent information comes from a property enquiry certificate, and charges are recorded in the Register of Sasines or the Land Register of Scotland.",
      "Northern Ireland": "Northern Ireland has no LLC1 or CON29. Searches are made in the Statutory Charges Register and with the council and other bodies.",
      "the Crown Dependencies": "Jersey, Guernsey and the Isle of Man have their own property law and registries."
    }[r.outside];
    out.innerHTML = '<h2 id="pc-h">' + esc(pretty(r.pc)) + " is in " + esc(r.outside) + '</h2><p class="pc-how">' + esc(text) + " This tool covers England and Wales only.</p>";
  }

  /* ---------- clipboard ---------- */
  function copy(text, btn, msg) {
    var done = function () {
      var t = btn.textContent; btn.textContent = "Copied"; btn.classList.add("is-copied");
      var toast = document.getElementById("toast");
      if (toast) { toast.textContent = msg; toast.classList.add("is-visible"); setTimeout(function () { toast.classList.remove("is-visible"); }, 2200); }
      setTimeout(function () { btn.textContent = t; btn.classList.remove("is-copied"); }, 2000);
    };
    if (navigator.clipboard && window.isSecureContext) { navigator.clipboard.writeText(text).then(done); return; }
    var ta = document.createElement("textarea");
    ta.value = text; ta.style.cssText = "position:fixed;opacity:0";
    document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); done(); } catch (e) { /* ignore */ }
    document.body.removeChild(ta);
  }

  /* ---------- flow ---------- */
  var result = null;
  window.Steps(form, {
    results: out,
    validate: function () {
      result = lookup(input.value);
      if (result.error) out.hidden = true;
      return result.error || "";
    },
    summary: function () { return result && result.pc ? pretty(result.pc) : input.value; },
    onComplete: function () {
      if (result.outside) showOutside(result);
      else if (result.codes.length === 1) showCouncil(result, result.codes[0]);
      else showChoice(result);
    }
  });

  /* re-run when the postcode is changed and submitted again */
  input.addEventListener("input", function () { input.value = input.value.toUpperCase(); });
})();
