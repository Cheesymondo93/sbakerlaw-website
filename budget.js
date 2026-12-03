/* =========================================================
   Transaction budget calculator: engine and rendering
   Runs entirely in the browser. Nothing typed here is sent
   anywhere or stored.
   ========================================================= */
(function () {
  "use strict";

  var B = window.BUDGET_DATA;
  var F = window.FEE_DATA;
  if (!B) return;
  var VAT = B.vatRate;
  var form = document.getElementById("bud-form");
  var out = document.getElementById("bud-results");
  var summary = document.getElementById("bud-summary");
  var buyerHint = document.getElementById("buyer-hint");

  /* ---------- formatting ---------- */
  function money(n) {
    var neg = n < 0; n = Math.abs(n);
    var whole = Math.round(n * 100) % 100 === 0;
    return (neg ? "−£" : "£") + n.toLocaleString("en-GB", { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 });
  }
  function pct(r) { return (Math.round(r * 10000) / 100).toLocaleString("en-GB") + "%"; }
  function num(v) {
    var n = parseFloat(String(v == null ? "" : v).replace(/[£,%\s]/g, ""));
    return isFinite(n) && n > 0 ? n : 0;
  }
  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; });
  }

  /* ---------- read the form ---------- */
  function val(name) {
    var el = form.elements[name];
    if (!el) return null;
    if (el.type === "checkbox") return el.checked;
    return el.value;
  }
  function amt(name) { return Math.round(num(val(name)) * 100) / 100; }

  function answers() {
    return {
      type: val("type"),
      legal: val("legal"),
      legalEnd: val("legalEnd"),
      people: parseInt(val("people"), 10) || 1,
      sell: {
        price: amt("sellPrice"), tenure: val("sellTenure"),
        redemption: amt("redemption"), erc: amt("erc"), otherSecured: amt("otherSecured"),
        agentType: val("agentType"), agentRate: num(val("agentRate")), agentFixed: amt("agentFixed"), agentVat: val("agentVat"),
        mgmtPack: amt("mgmtPack"), other: amt("sellOther"), legalOwn: amt("sellLegal")
      },
      buy: {
        price: amt("buyPrice"), tenure: val("buyTenure"), buyer: val("buyer"),
        nonResident: val("nonResident"), newBuild: val("buyNewBuild"), newLease: val("newLease"), unregistered: val("buyUnreg"),
        mortgage: amt("mortgage"), gift: amt("gift"), savings: amt("savings"),
        searches: amt("searches"), lrMethod: val("lrMethod"),
        noticeTransfer: amt("noticeTransfer"), noticeCharge: amt("noticeCharge"), deedCovenant: amt("deedCovenant"), certCompliance: amt("certCompliance"),
        survey: amt("survey"), lenderFees: amt("lenderFees"), broker: amt("broker"), other: amt("buyOther"), legalOwn: amt("buyLegal")
      }
    };
  }

  /* ---------- Stamp Duty Land Tax ---------- */
  function sdlt(b) {
    var S = B.sdlt, price = b.price, notes = [], bands, sur = 0, basis;
    if (b.buyer === "ftb" && price <= S.firstTimeMax) {
      bands = S.firstTime;
      basis = "First-time buyer relief";
    } else {
      bands = S.standard;
      basis = "Standard residential rates";
      if (b.buyer === "ftb") notes.push("First-time buyer relief is not available because the price is over " + money(S.firstTimeMax) + ", so standard rates apply.");
    }
    if (b.buyer === "additional") {
      if (price >= S.additionalMin) { sur += S.additionalSurcharge; basis += ", plus the " + pct(S.additionalSurcharge) + " higher rates for additional dwellings"; }
      else notes.push("The higher rates do not apply because the price is under " + money(S.additionalMin) + ".");
    }
    if (b.nonResident) { sur += S.nonResidentSurcharge; basis += ", plus the " + pct(S.nonResidentSurcharge) + " non-UK resident surcharge"; }

    var rows = [], prev = 0, total = 0;
    for (var i = 0; i < bands.length; i++) {
      var top = bands[i][0], part = Math.min(price, top) - prev;
      if (part <= 0) break;
      var rate = bands[i][1] + sur, tax = part * rate;
      rows.push({ from: prev, to: Math.min(price, top), isTop: top === Infinity || price <= top, part: part, rate: rate, tax: tax });
      total += tax;
      prev = top;
    }
    /* SDLT is rounded down to the whole pound */
    return { total: Math.floor(total + 1e-9), rows: rows, basis: basis, notes: notes };
  }

  /* ---------- HM Land Registry ---------- */
  function hmlr(b) {
    var full = b.unregistered || (b.tenure === "L" && b.newLease) || b.lrMethod === "post";
    var band = B.hmlr.scale1.filter(function (r) { return b.price <= r[0]; })[0];
    var why = b.unregistered ? "first registration, full Scale 1 fee"
      : b.tenure === "L" && b.newLease ? "registration of a new lease, full Scale 1 fee"
      : b.lrMethod === "post" ? "application by post"
      : "portal fee for a transfer of a whole registered title";
    return { fee: full ? band[2] : band[1], why: why };
  }

  /* ---------- legal fees ---------- */
  function firmLegal(a, kind, firstSide) {
    var firm = F && F.firms.filter(function (f) { return f.id === a.legal; })[0];
    if (!firm) return null;
    var side = { lines: [], notListed: [], onRequest: [], unavailable: null };
    var input = kind === "purchase"
      ? { price: a.buy.price, tenure: a.buy.tenure, mortgage: a.buy.mortgage > 0, newBuild: a.buy.newBuild, shared: false,
          unregistered: a.buy.unregistered, bsa: false, isas: 0, gifts: a.buy.gift > 0 ? 1 : 0, people: a.people }
      : { price: a.sell.price, tenure: a.sell.tenure, unregistered: false, bsa: false, people: a.people };
    firm[kind](input, side, firstSide);
    var total = 0, unk = false;
    side.lines.forEach(function (l) {
      if (l.group === "disb") return;
      var v = a.legalEnd === "lo" ? l.lo : l.hi;
      total += l.vat === "none" ? v : v * (1 + VAT);
      if (l.vat === "unk") unk = true;
    });
    return { firm: firm, total: Math.round(total * 100) / 100, unavailable: side.unavailable, unk: unk, gaps: side.notListed.concat(side.onRequest) };
  }

  /* ---------- the sale ---------- */
  function saleBudget(a) {
    var s = a.sell, rows = [], flags = [];
    var agent = s.agentType === "pct" ? s.price * s.agentRate / 100 : s.agentType === "fixed" ? s.agentFixed : 0;
    var agentLabel = s.agentType === "pct" ? "Estate agent's commission at " + s.agentRate.toLocaleString("en-GB") + "%" : "Estate agent's fee";
    if (agent && s.agentVat) { agent *= 1 + VAT; agentLabel += ", including VAT"; }

    var legal = s.legalOwn, legalLabel = "Legal fees, including VAT", legalNote = "Your own figure.";
    if (a.legal !== "own") {
      var fl = firmLegal(a, "sale", a.type === "sale");
      if (fl) {
        legalLabel = "Legal fees, " + fl.firm.name;
        if (fl.unavailable) { legal = 0; flags.push(fl.unavailable + " Enter your own quote instead."); legalNote = "Not published at this price."; }
        else {
          legal = fl.total;
          legalNote = (a.legalEnd === "lo" ? "Lowest" : "Highest") + " published figure, with supplements, including VAT" + (fl.unk ? " (VAT assumed where the firm does not say)" : "") + ".";
          if (fl.gaps.length) flags.push(fl.firm.name + " does not publish a price for " + fl.gaps.join(", ") + ".");
        }
      }
    }

    rows.push({ label: "Mortgage redemption", v: s.redemption, cat: "loan" });
    if (s.erc) rows.push({ label: "Early repayment charge", v: s.erc, cat: "loan" });
    if (s.otherSecured) rows.push({ label: "Other secured loans", v: s.otherSecured, cat: "loan" });
    if (agent) rows.push({ label: agentLabel, v: Math.round(agent * 100) / 100, cat: "agent" });
    rows.push({ label: legalLabel, v: legal, cat: "fees", note: legalNote });
    if (s.tenure === "L" && s.mgmtPack) rows.push({ label: "Leasehold management pack", v: s.mgmtPack, cat: "fees" });
    if (s.other) rows.push({ label: "Other sale costs", v: s.other, cat: "fees" });

    var ded = rows.reduce(function (t, r) { return t + r.v; }, 0);
    var net = s.price - ded;
    if (net < 0) flags.push("The sale does not cover what must be repaid. The shortfall has to be paid in before completion, and the lender's consent is needed to sell.");
    return { price: s.price, rows: rows, deductions: ded, net: net, flags: flags };
  }

  /* ---------- the purchase ---------- */
  function purchaseBudget(a, sale) {
    var b = a.buy, rows = [], flags = [];
    var tax = sdlt(b), lr = hmlr(b);

    rows.push({ label: "Stamp Duty Land Tax", v: tax.total, note: tax.basis + "." });
    rows.push({ label: "HM Land Registry fee", v: lr.fee, note: "Scale 1, " + lr.why + ". No VAT." });

    var legal = b.legalOwn, legalLabel = "Legal fees, including VAT", legalNote = "Your own figure.";
    if (a.legal !== "own") {
      var fl = firmLegal(a, "purchase", true);
      if (fl) {
        legalLabel = "Legal fees, " + fl.firm.name;
        if (fl.unavailable) { legal = 0; flags.push(fl.unavailable + " Enter your own quote instead."); legalNote = "Not published at this price."; }
        else {
          legal = fl.total;
          legalNote = (a.legalEnd === "lo" ? "Lowest" : "Highest") + " published figure, with supplements, including VAT" + (fl.unk ? " (VAT assumed where the firm does not say)" : "") + ".";
          if (fl.gaps.length) flags.push(fl.firm.name + " does not publish a price for " + fl.gaps.join(", ") + ".");
        }
      }
    }
    rows.push({ label: legalLabel, v: legal, note: legalNote });
    if (b.searches) rows.push({ label: "Searches", v: b.searches });
    if (b.tenure === "L") {
      if (b.noticeTransfer) rows.push({ label: "Notice of transfer", v: b.noticeTransfer });
      if (b.mortgage && b.noticeCharge) rows.push({ label: "Notice of charge", v: b.noticeCharge });
      if (b.deedCovenant) rows.push({ label: "Deed of covenant", v: b.deedCovenant });
      if (b.certCompliance) rows.push({ label: "Certificate of compliance", v: b.certCompliance });
    }
    if (b.survey) rows.push({ label: "Survey", v: b.survey });
    if (b.mortgage && b.lenderFees) rows.push({ label: "Lender fees", v: b.lenderFees });
    if (b.broker) rows.push({ label: "Mortgage broker", v: b.broker });
    if (b.other) rows.push({ label: "Removals and other costs", v: b.other });

    var costs = rows.reduce(function (t, r) { return t + r.v; }, 0);
    var total = b.price + costs;

    var funds = [];
    if (b.mortgage) funds.push({ label: "Mortgage advance", v: b.mortgage, cat: "mortgage" });
    if (sale) funds.push({ label: sale.net >= 0 ? "Net proceeds of your sale" : "Shortfall on your sale", v: sale.net, cat: "sale" });
    if (b.gift) funds.push({ label: "Gifted deposit", v: b.gift, cat: "gift" });
    var funded = funds.reduce(function (t, r) { return t + r.v; }, 0);
    var needed = total - funded;
    var gap = needed - b.savings;

    if (b.mortgage > b.price) flags.push("The mortgage is more than the purchase price. Lenders lend against the lower of price and valuation.");
    if (b.gift) flags.push("Your lender and conveyancer will need to know about the gift. The person giving it is usually asked to sign a gifted deposit letter and prove their identity and source of funds.");
    if (b.buyer === "main" && a.type !== "both") flags.push("If you own another home on completion and are not selling your old main home, the higher rates of SDLT may apply. They can be reclaimed if the old main home is sold within 36 months.");

    return {
      price: b.price, rows: rows, costs: costs, total: total, funds: funds, needed: needed, savings: b.savings, gap: gap,
      tax: tax, hmlr: lr, flags: flags,
      deposit: b.price - b.mortgage, ltv: b.price ? b.mortgage / b.price : 0
    };
  }

  /* ---------- rendering ---------- */
  function stRow(label, v, opts) {
    opts = opts || {};
    return '<tr class="' + (opts.cls || "") + '"><th scope="row">' + esc(label) + (opts.note ? '<span class="q-note">' + esc(opts.note) + "</span>" : "") +
      "</th><td>" + (opts.sign || "") + money(v) + "</td></tr>";
  }

  function bar(parts, label) {
    var sum = parts.reduce(function (t, p) { return t + Math.max(p.v, 0); }, 0);
    if (!sum) return "";
    var h = '<div class="bud-bar" role="img" aria-label="' + esc(label) + '">';
    parts.forEach(function (p) { if (p.v > 0) h += '<span class="bud-bar__seg bud-bar__seg--' + p.cat + '" style="flex-grow:' + (p.v / sum).toFixed(5) + '"></span>'; });
    h += '</div><ul class="bud-key">';
    parts.forEach(function (p) {
      if (p.v > 0) h += '<li><span class="bud-key__sw bud-bar__seg--' + p.cat + '" aria-hidden="true"></span>' + esc(p.label) + " <b>" + money(p.v) + "</b> <i>" + Math.round(p.v / sum * 100) + "%</i></li>";
    });
    return h + "</ul>";
  }

  function flagsHtml(f) {
    return f.map(function (t) { return '<p class="q-flag">' + esc(t) + "</p>"; }).join("");
  }

  function saleHtml(s) {
    var h = '<article class="bud-card" aria-labelledby="sale-h"><h3 id="sale-h">Sale</h3>';
    var loans = 0, agent = 0, fees = 0;
    s.rows.forEach(function (r) { if (r.cat === "loan") loans += r.v; else if (r.cat === "agent") agent += r.v; else fees += r.v; });
    h += bar([
      { label: "Mortgage and loans", v: loans, cat: "loan" },
      { label: "Estate agent", v: agent, cat: "agent" },
      { label: "Legal and other costs", v: fees, cat: "fees" },
      { label: "Net proceeds", v: s.net, cat: "net" }
    ], "How the sale price is divided");
    h += '<table class="q-table bud-st"><tbody>';
    h += stRow("Sale price", s.price, { cls: "bud-st__lead" });
    h += '<tr class="q-group"><th colspan="2" scope="colgroup">Less</th></tr>';
    s.rows.forEach(function (r) { h += stRow(r.label, r.v, { note: r.note }); });
    h += stRow(s.net >= 0 ? "Net sale proceeds" : "Shortfall on sale", s.net, { cls: "bud-st__total" });
    h += "</tbody></table>" + flagsHtml(s.flags) + "</article>";
    return h;
  }

  function purchaseHtml(p, both) {
    var h = '<article class="bud-card" aria-labelledby="buy-h"><h3 id="buy-h">Purchase</h3>';
    var parts = p.funds.map(function (f) { return { label: f.label, v: f.v, cat: f.cat }; });
    var fromSavings = Math.min(Math.max(p.needed, 0), p.savings);
    if (fromSavings) parts.push({ label: "From your savings", v: fromSavings, cat: "savings" });
    if (p.gap > 0) parts.push({ label: "Still to find", v: p.gap, cat: "gap" });
    h += bar(parts, "Where the money for the purchase comes from");

    h += '<table class="q-table bud-st"><tbody>';
    h += stRow("Purchase price", p.price, { cls: "bud-st__lead" });
    h += '<tr class="q-group"><th colspan="2" scope="colgroup">Add</th></tr>';
    p.rows.forEach(function (r) { h += stRow(r.label, r.v, { note: r.note }); });
    h += stRow("Total cost of the purchase", p.total, { cls: "bud-st__sub" });
    if (p.funds.length) {
      h += '<tr class="q-group"><th colspan="2" scope="colgroup">Less</th></tr>';
      p.funds.forEach(function (f) { h += stRow(f.label, f.v); });
    }
    h += stRow(p.needed >= 0 ? "Needed from you" : "Left over after completion", Math.abs(p.needed), { cls: "bud-st__total" });
    if (p.savings && p.needed > 0) {
      h += stRow("Your savings", p.savings);
      h += stRow(p.gap > 0 ? "Still to find" : "Savings left over", Math.abs(p.gap), { cls: "bud-st__total" + (p.gap > 0 ? " is-short" : "") });
    }
    h += "</tbody></table>";

    h += '<dl class="q-meta bud-meta"><dt>Deposit</dt><dd>' + money(p.deposit) + (p.price ? " (" + Math.round((1 - p.ltv) * 1000) / 10 + "% of the price)" : "") + "</dd>";
    h += "<dt>Loan to value</dt><dd>" + (p.ltv ? Math.round(p.ltv * 1000) / 10 + "%" : "No mortgage") + "</dd></dl>";
    h += flagsHtml(p.flags) + "</article>";

    /* SDLT working */
    var t = p.tax;
    h += '<article class="bud-card" aria-labelledby="sdlt-h"><h3 id="sdlt-h">Stamp Duty Land Tax working</h3>';
    h += '<p class="bud-basis">' + esc(t.basis) + ".</p>";
    h += '<table class="q-table bud-sdlt"><thead><tr><th scope="col">Portion of the price</th><th scope="col">Rate</th><th scope="col">Tax</th></tr></thead><tbody>';
    t.rows.forEach(function (r) {
      h += "<tr><th scope=\"row\">" + money(r.from === 0 ? 0 : r.from + 1) + " to " + money(r.to) + '<span class="q-note">' + money(r.part) + " in this band</span></th><td>" + pct(r.rate) + "</td><td>" + money(Math.round(r.tax * 100) / 100) + "</td></tr>";
    });
    h += '<tr class="bud-st__total"><th scope="row">Total, rounded down to the pound</th><td></td><td>' + money(t.total) + "</td></tr></tbody></table>";
    h += flagsHtml(t.notes);
    h += '<p class="q-sub">Rates from <a href="' + B.sdlt.source + '" target="_blank" rel="noopener">gov.uk</a>, read on ' + B.readOnText +
      '. Check with <a href="' + B.sdlt.calculator + '" target="_blank" rel="noopener">HMRC\'s SDLT calculator</a>. The return is due, and the tax payable, within 14 days of completion.</p>';
    h += "</article>";
    return h;
  }

  function tiles(a, s, p) {
    var h = '<div class="bud-tiles">';
    function tile(label, v, sub, cls) {
      h += '<div class="bud-tile ' + (cls || "") + '"><span class="q-label">' + label + "</span><strong>" + money(v) + "</strong>" + (sub ? '<span class="q-sub">' + sub + "</span>" : "") + "</div>";
    }
    if (s) tile(s.net >= 0 ? "Net sale proceeds" : "Shortfall on sale", Math.abs(s.net), "After " + money(s.deductions) + " of redemptions and costs.", s.net < 0 ? "is-short" : "");
    if (p) {
      tile("Purchase costs", p.costs, "On top of the price, including " + money(p.tax.total) + " SDLT.");
      if (p.needed <= 0) tile("Left over", -p.needed, "After the purchase completes.", "is-ok");
      else if (p.savings) tile(p.gap > 0 ? "Still to find" : "Savings left over", Math.abs(p.gap), p.gap > 0 ? "Beyond the savings you entered." : "After paying " + money(p.needed) + " in.", p.gap > 0 ? "is-short" : "is-ok");
      else tile("Needed from you", p.needed, "Deposit and costs not covered by " + (a.type === "both" ? "the mortgage and sale." : "the mortgage."));
    }
    return h + "</div>";
  }

  /* ---------- show / hide ---------- */
  function applyRules(a) {
    function matches(rule) {
      var r = rule.split("=");
      if (r[0] === "type") return r[1] === "both" ? a.type === "both" : a.type === r[1] || a.type === "both";
      return val(r[0]) === r[1];
    }
    form.querySelectorAll("[data-show], [data-hide]").forEach(function (el) {
      var on = el.hasAttribute("data-show") ? matches(el.getAttribute("data-show")) : !matches(el.getAttribute("data-hide"));
      var parent = el.parentElement && el.parentElement.closest("[data-show], [data-hide]");
      if (parent && parent.hidden) on = false;
      el.hidden = !on;
    });
    form.querySelectorAll("[data-mortgage]").forEach(function (el) { el.hidden = !a.buy.mortgage; });
    var hint = a.buy.buyer === "ftb" ? "Everyone buying must be a first-time buyer and the home must be your main residence. Relief applies up to " + money(B.sdlt.firstTimeMax) + "."
      : a.buy.buyer === "additional" ? "The higher rates apply when you will own more than one home at the end of the day of completion and are not replacing your main home."
      : "Choose this if you are replacing your main home, or will own no other home once you complete.";
    buyerHint.textContent = hint;
    buyerHint.hidden = !hint;
  }

  function describe(a) {
    var parts = [];
    function ten(t) { return t === "L" ? "leasehold" : "freehold"; }
    if (a.type !== "purchase") parts.push("selling a " + ten(a.sell.tenure) + " property for " + money(a.sell.price));
    if (a.type !== "sale") parts.push("buying a " + ten(a.buy.tenure) + " property in England for " + money(a.buy.price));
    return "Budget for " + parts.join(" and ") + ".";
  }

  function update() {
    var a = answers();
    applyRules(a);

    var need = [];
    if (a.type !== "purchase" && !a.sell.price) need.push("the sale price");
    if (a.type !== "sale" && !a.buy.price) need.push("the purchase price");
    if (need.length) {
      summary.textContent = "Enter " + need.join(" and ") + " to see the budget.";
      out.innerHTML = "";
      return;
    }
    var s = a.type !== "purchase" ? saleBudget(a) : null;
    var p = a.type !== "sale" ? purchaseBudget(a, a.type === "both" ? s : null) : null;
    summary.textContent = describe(a);
    out.innerHTML = tiles(a, s, p) + '<div class="bud-cards">' + (s ? saleHtml(s) : "") + (p ? purchaseHtml(p) : "") + "</div>";
  }

  /* money inputs: tidy to 250,000 on blur */
  form.querySelectorAll("input[inputmode=numeric]").forEach(function (i) {
    i.addEventListener("blur", function () {
      var n = Math.round(num(i.value));
      i.value = n ? n.toLocaleString("en-GB") : "0";
    });
  });
  form.addEventListener("input", update);
  form.addEventListener("change", update);
  form.addEventListener("submit", function (e) { e.preventDefault(); update(); });
  var printBtn = document.getElementById("bud-print");
  if (printBtn) printBtn.addEventListener("click", function () { window.print(); });
  update();
  if (window.Steps) window.Steps(form, {
    results: document.getElementById("bud-out"),
    finish: "Show my budget",
    summary: function (step) {
      if (step.getAttribute("data-label") !== "Selling costs") return null;
      var a = answers().sell, parts = [];
      parts.push(a.agentType === "pct" ? "Agent " + a.agentRate.toLocaleString("en-GB") + "%" + (a.agentVat ? " plus VAT" : "")
        : a.agentType === "fixed" ? "Agent " + money(a.agentFixed) + (a.agentVat ? " plus VAT" : "") : "No estate agent");
      var other = window.Steps.moneyTotal(step) - (a.agentType === "fixed" ? a.agentFixed : 0);
      if (other > 0) parts.push(money(other) + " other costs");
      return parts.join(" · ");
    }
  });

  /* exposed for testing in the console only; nothing leaves the page */
  window.BUDGET_CALC = { sdlt: sdlt, hmlr: hmlr };
})();
