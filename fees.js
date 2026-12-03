/* =========================================================
   Conveyancing fee comparison: engine and rendering
   Runs entirely in the browser. Nothing typed here is sent
   anywhere or stored.
   ========================================================= */
(function () {
  "use strict";

  var D = window.FEE_DATA;
  if (!D) return;
  var VAT = D.vatRate;
  var form = document.getElementById("fee-form");
  var out = document.getElementById("fee-results");
  var summary = document.getElementById("fee-summary");

  /* ---------- formatting ---------- */
  function money(n) {
    var whole = Math.round(n * 100) % 100 === 0;
    return "£" + n.toLocaleString("en-GB", { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 });
  }
  function range(lo, hi) {
    return Math.abs(hi - lo) < 0.005 ? money(lo) : money(lo) + " to " + money(hi);
  }
  function parsePrice(v) {
    var n = parseFloat(String(v).replace(/[£,\s]/g, ""));
    return isFinite(n) && n > 0 ? Math.round(n) : 0;
  }
  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; });
  }
  function listText(arr) {
    if (arr.length < 2) return arr.join("");
    return arr.slice(0, -1).join(", ") + " and " + arr[arr.length - 1];
  }

  /* ---------- read the form ---------- */
  function val(name) {
    var el = form.elements[name];
    if (!el) return null;
    if (el.type === "checkbox") return el.checked;
    return el.value;
  }
  function answers() {
    var type = val("type");
    var people = parseInt(val("people"), 10) || 1;
    var buy = {
      price: parsePrice(val("buyPrice")),
      tenure: val("buyTenure"),
      mortgage: val("buyMortgage"),
      newBuild: val("buyNewBuild"),
      shared: val("buyShared"),
      unregistered: val("buyUnreg"),
      bsa: val("buyBsa"),
      isas: parseInt(val("buyIsas"), 10) || 0,
      gifts: parseInt(val("buyGifts"), 10) || 0,
      people: people
    };
    var sell = {
      price: parsePrice(val("sellPrice")),
      tenure: val("sellTenure"),
      unregistered: val("sellUnreg"),
      bsa: val("sellBsa"),
      people: people
    };
    return { type: type, buy: buy, sell: sell };
  }

  /* ---------- quote one firm ---------- */
  function side() { return { lines: [], notListed: [], onRequest: [], unavailable: null }; }
  function quote(firm, a) {
    var sides = [];
    if (a.type !== "sale") { var p = side(); firm.purchase(a.buy, p, true); p.kind = "purchase"; p.tenure = a.buy.tenure; sides.push(p); }
    if (a.type !== "purchase") { var s = side(); firm.sale(a.sell, s, a.type === "sale"); s.kind = "sale"; s.tenure = a.sell.tenure; sides.push(s); }

    var q = { firm: firm, sides: sides, unavailable: null, lo: 0, hi: 0, loV: 0, hiV: 0, hasUnk: false };
    sides.forEach(function (sd) {
      if (sd.unavailable) q.unavailable = sd.unavailable;
      sd.lines.forEach(function (l) {
        var m = l.vat === "add" ? 1 + VAT : 1;
        var mAlt = l.vat === "none" ? 1 : 1 + VAT;
        l.vatLo = l.vat === "add" ? l.lo * VAT : 0;
        l.vatHi = l.vat === "add" ? l.hi * VAT : 0;
        q.lo += l.lo * m; q.hi += l.hi * m;
        q.loV += l.lo * mAlt; q.hiV += l.hi * mAlt;
        if (l.vat === "unk") { q.hasUnk = true; if (l.group === "legal") q.unkLegal = true; }
      });
    });
    return q;
  }

  /* ---------- render ---------- */
  var GROUPS = [["legal", "Legal fee"], ["supp", "Supplements and charges"], ["disb", "Disbursements"]];

  function rowsFor(sd) {
    var html = "";
    GROUPS.forEach(function (g) {
      var ls = sd.lines.filter(function (l) { return l.group === g[0]; });
      if (!ls.length) return;
      html += '<tr class="q-group"><th colspan="2" scope="colgroup">' + g[1] + "</th></tr>";
      ls.forEach(function (l) {
        var vatText = l.vat === "add" ? "+ " + range(l.vatLo, l.vatHi) + " VAT"
          : l.vat === "none" ? "No VAT"
          : '<span class="q-unk">VAT not stated</span>';
        html += "<tr><th scope=\"row\">" + esc(l.label) + (l.note ? '<span class="q-note">' + esc(l.note) + "</span>" : "") +
          "</th><td>" + range(l.lo, l.hi) + '<span class="q-vat">' + vatText + "</span></td></tr>";
      });
    });
    return html;
  }

  function card(q, a) {
    var f = q.firm;
    var h = '<article class="q-card" aria-labelledby="q-' + f.id + '">';
    h += '<header class="q-head"><h3 id="q-' + f.id + '">' + esc(f.name) + "</h3><p>" + esc(f.size) + "</p></header>";

    if (q.unavailable) {
      h += '<div class="q-total q-total--none"><p>' + esc(q.unavailable) + "</p></div>";
    } else {
      h += '<div class="q-total"><span class="q-label">Estimated total</span><strong>' + range(q.lo, q.hi) + "</strong>";
      h += q.unkLegal
        ? '<span class="q-sub">As published. The firm does not say whether its prices include VAT. If VAT is added: ' + range(q.loV, q.hiV) + ".</span>"
        : q.hasUnk
        ? '<span class="q-sub">Including VAT at 20% where the firm says it applies. One item does not say; with VAT on it: ' + range(q.loV, q.hiV) + ".</span>"
        : '<span class="q-sub">Including VAT at 20%.</span>';
      h += '<span class="q-sub">Excludes Stamp Duty Land Tax or Land Transaction Tax.</span>';
      h += "</div>";
    }

    h += '<p class="q-rating"><span class="q-label">Trustpilot</span> <a href="' + f.rating.url + '" target="_blank" rel="noopener">' +
      f.rating.score + " out of 5 from " + f.rating.count + " reviews</a>";
    if (f.otherRating) h += '<span class="q-sub">Also <a href="' + f.otherRating.url + '" target="_blank" rel="noopener">' + esc(f.otherRating.text) + "</a>.</span>";
    h += '<span class="q-sub">Read on ' + D.readOnText + ".</span></p>";

    if (!q.unavailable) {
      q.sides.forEach(function (sd) {
        if (q.sides.length > 1) h += '<h4 class="q-side">' + (sd.kind === "purchase" ? "Purchase" : "Sale") + "</h4>";
        h += '<table class="q-table"><thead><tr><th scope="col">Item</th><th scope="col">Fee</th></tr></thead><tbody>' +
          rowsFor(sd) + "</tbody></table>";
        if (sd.notListed.length) h += '<p class="q-flag">Not listed on this firm’s price page: ' + esc(listText(sd.notListed)) + ". Ask the firm before instructing.</p>";
        if (sd.onRequest.length) h += '<p class="q-flag">Priced on request: ' + esc(listText(sd.onRequest)) + ".</p>";
      });
    }

    h += '<dl class="q-meta">';
    q.sides.forEach(function (sd) {
      h += "<dt>Typical timescale" + (q.sides.length > 1 ? " (" + sd.kind + ")" : "") + "</dt><dd>" + esc(f.timescale[sd.kind][sd.tenure]) + "</dd>";
    });
    h += "<dt>Who does the work</dt><dd>" + esc(f.staff) + "</dd>";
    h += "<dt>Pricing basis</dt><dd>" + esc(f.basis) + "</dd>";
    h += '<dt>Source</dt><dd><a href="' + f.source + '" target="_blank" rel="noopener">' + esc(f.sourceLabel) + "</a>, page last updated " +
      f.pageDate + ". As published on " + D.readOnText + ".</dd>";
    h += "</dl></article>";
    return h;
  }

  function describe(a) {
    var parts = [];
    function tenure(t) { return t === "L" ? "leasehold" : "freehold"; }
    if (a.type !== "sale") parts.push("buying a " + tenure(a.buy.tenure) + " property for " + money(a.buy.price) + (a.buy.mortgage ? " with a mortgage" : " without a mortgage"));
    if (a.type !== "purchase") parts.push("selling a " + tenure(a.sell.tenure) + " property for " + money(a.sell.price));
    return "Estimates for " + parts.join(" and ") + ". Sorted by lowest estimated total.";
  }

  function update() {
    var a = answers();
    form.querySelectorAll("[data-show]").forEach(function (el) {
      var rule = el.getAttribute("data-show").split("=");
      var on = rule[0] === "type" ? a.type === rule[1] || a.type === "both" : val(rule[0]) === rule[1];
      el.hidden = !on;
      el.querySelectorAll("input, select").forEach(function (i) { i.disabled = !on; });
    });

    var need = [];
    if (a.type !== "sale" && !a.buy.price) need.push("the purchase price");
    if (a.type !== "purchase" && !a.sell.price) need.push("the sale price");
    if (need.length) {
      summary.textContent = "Enter " + need.join(" and ") + " to see the comparison.";
      out.innerHTML = "";
      return;
    }

    var qs = D.firms.map(function (f) { return quote(f, a); });
    qs.sort(function (x, y) {
      if (!!x.unavailable !== !!y.unavailable) return x.unavailable ? 1 : -1;
      return x.lo - y.lo;
    });
    summary.textContent = describe(a);
    out.innerHTML = qs.map(function (q) { return card(q, a); }).join("");
  }

  /* price inputs: tidy to 250,000 on blur */
  form.querySelectorAll("input[inputmode=numeric]").forEach(function (i) {
    i.addEventListener("blur", function () {
      var n = parsePrice(i.value);
      i.value = n ? n.toLocaleString("en-GB") : "";
    });
  });
  form.addEventListener("input", update);
  form.addEventListener("change", update);
  form.addEventListener("submit", function (e) { e.preventDefault(); update(); });
  var printBtn = document.getElementById("fee-print");
  if (printBtn) printBtn.addEventListener("click", function () { window.print(); });
  update();
  if (window.Steps) window.Steps(form, { results: document.getElementById("fee-out"), finish: "Compare the fees" });
})();
