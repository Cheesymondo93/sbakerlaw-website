/* =========================================================
   Conveyancing fee comparison: published price data
   ---------------------------------------------------------
   Every figure below was copied from the firm's own price
   information page on the date in READ_ON. Prices change, so
   re-check each source URL before relying on, or updating,
   these numbers. Nothing here is a quote.

   vat:  "add"  = the firm publishes the figure before VAT (20% is added)
         "none" = no VAT applies (e.g. HM Land Registry fees)
         "unk"  = the firm does not say whether VAT is included
   ========================================================= */
(function () {
  "use strict";

  var READ_ON = "2026-12-02";

  /* HM Land Registry Scale 1, portal rate for a transfer of a whole
     registered title (fees in force from 9 December 2024).
     No extra fee for a mortgage lodged with the transfer.
     Source: gov.uk/guidance/hm-land-registry-registration-services-fees */
  var HMLR_SCALE1 = [
    [80000, 20], [100000, 40], [200000, 100], [500000, 150], [1000000, 295], [Infinity, 500]
  ];
  function hmlrFee(price) {
    for (var i = 0; i < HMLR_SCALE1.length; i++) if (price <= HMLR_SCALE1[i][0]) return HMLR_SCALE1[i][1];
    return 500;
  }

  /* line helper: r = number or [low, high] */
  function L(group, label, r, vat, note) {
    var lo = Array.isArray(r) ? r[0] : r, hi = Array.isArray(r) ? r[1] : r;
    return { group: group, label: label, lo: lo, hi: hi, vat: vat, note: note || "" };
  }
  function times(r, n) { return Array.isArray(r) ? [r[0] * n, r[1] * n] : r * n; }
  function band(bands, price) {
    for (var i = 0; i < bands.length; i++) if (price <= bands[i][0]) return bands[i][1];
    return null;
  }
  function hmlrLine(price) {
    return L("disb", "HM Land Registry registration fee (Scale 1, portal)", hmlrFee(price), "none",
      "Statutory fee, the same at every firm.");
  }

  /* ---------------------------------------------------------
     Bridge McFarland LLP
     --------------------------------------------------------- */
  var bridge = {
    id: "bridge",
    name: "Bridge McFarland LLP",
    size: "Large firm, offices across Lincolnshire and East Yorkshire",
    source: "https://bridgemcfarland.co.uk/personal-law/residential-conveyancing/our-costs/",
    sourceLabel: "bridgemcfarland.co.uk, Our costs",
    pageDate: "11 September 2025",
    basis: "Legal fees are published as a range by property value, before VAT.",
    staff: "Any member of the team, from Partners to experienced secretarial staff, supervised by the Partner who heads the conveyancing department.",
    timescale: { purchase: { F: "6 to 10 weeks", L: "8 to 12 weeks" }, sale: { F: "6 to 8 weeks", L: "8 to 12 weeks" } },
    rating: { score: "3.6", count: 24, url: "https://uk.trustpilot.com/review/www.bridgemcfarland.co.uk" },
    otherRating: { text: "4.9 out of 5 on ReviewSolicitors (Lincoln office)", url: "https://reviewsolicitors.co.uk/lincolnshire/lincoln/bridge-mcfarland-llp" },

    uplift: function (price) {
      return price > 800000 ? Math.ceil((price - 800000) / 100000) * 100 : 0;
    },

    purchase: function (a, out) {
      var up = this.uplift(a.price);
      var base = a.tenure === "L" ? [950, 1850] : [700, 1400];
      out.lines.push(L("legal", (a.tenure === "L" ? "Leasehold" : "Freehold") + " purchase legal fee", [base[0] + up, base[1] + up], "add",
        up ? "Includes £" + up + " for value above £800,000." : "Range covers property values up to £800,000."));
      if (a.newBuild) out.lines.push(L("supp", "New build", 300, "add"));
      if (a.shared) out.lines.push(L("supp", "Shared ownership", 250, "add"));
      if (a.isas) out.lines.push(L("supp", "Help to Buy ISA or Lifetime ISA (" + a.isas + ")", times(50, a.isas), "add"));
      if (a.unregistered) out.lines.push(L("supp", "Unregistered title", 100, "add"));
      if (a.tenure === "L" && a.bsa) out.lines.push(L("supp", "Leasehold under the Building Safety Act 2022", 1000, "add"));
      if (a.mortgage) out.notListed.push("a separate fee for acting for your lender");
      if (a.gifts) out.notListed.push("a gifted deposit fee");

      out.lines.push(L("disb", "Searches (approximate)", 125, "add"));
      out.lines.push(L("disb", "HM Land Registry searches", 10, "none"));
      out.lines.push(L("disb", "Chancel repair indemnity, where needed", 11.2, "none", "Includes insurance premium tax."));
      out.lines.push(hmlrLine(a.price));
      if (a.tenure === "L") {
        out.lines.push(L("disb", "Notice of transfer to the landlord (typical)", [75, 150], "add"));
        if (a.mortgage) out.lines.push(L("disb", "Notice of charge to the landlord (typical)", [75, 150], "add"));
        out.lines.push(L("disb", "Deed of covenant (typical)", 150, "add"));
        out.lines.push(L("disb", "Certificate of compliance (typical)", 150, "unk"));
      }
    },

    sale: function (a, out) {
      var up = this.uplift(a.price);
      var base = a.tenure === "L" ? [900, 1850] : [650, 1450];
      out.lines.push(L("legal", (a.tenure === "L" ? "Leasehold" : "Freehold") + " sale legal fee", [base[0] + up, base[1] + up], "add",
        up ? "Includes £" + up + " for value above £800,000." : "Range covers property values up to £800,000."));
      if (a.unregistered) out.lines.push(L("supp", "Unregistered title", 100, "add"));
      if (a.tenure === "L" && a.bsa) out.lines.push(L("supp", "Leasehold under the Building Safety Act 2022", 1000, "add"));
      out.lines.push(L("disb", "HM Land Registry title documents", 10, "none"));
      if (a.tenure === "L") out.lines.push(L("disb", "Management pack from the landlord or agent (approximate)", 300, "add"));
    }
  };

  /* ---------------------------------------------------------
     Goughs Solicitors
     --------------------------------------------------------- */
  var GOUGHS_BANDS = [250000, 450000, 650000, 850000, 1000000, 2000000];
  function goughsBand(price, fees) {
    for (var i = 0; i < GOUGHS_BANDS.length; i++) if (price <= GOUGHS_BANDS[i]) return fees[i];
    return null;
  }
  var goughs = {
    id: "goughs",
    name: "Goughs Solicitors",
    size: "Established regional firm, eight offices in Wiltshire",
    source: "https://www.goughs.co.uk/conveyancing-fees-explained/",
    sourceLabel: "goughs.co.uk, Conveyancing fees explained",
    pageDate: "29 April 2026",
    basis: "Legal fees are published as “from” prices by property value, before VAT, with a separate leasehold scale.",
    staff: "Solicitors, licensed conveyancers and chartered legal executives. A £500 uplift applies if a Partner handles the matter.",
    timescale: { purchase: { F: "8 to 12 weeks from contracts issued", L: "12 to 16 weeks from contracts issued" }, sale: { F: "8 to 12 weeks from contracts issued", L: "12 to 16 weeks from contracts issued" } },
    rating: { score: "3.6", count: 83, url: "https://uk.trustpilot.com/review/www.goughs.co.uk" },
    otherRating: null,

    common: function (out, label) {
      out.lines.push(L("supp", "Matter administration (" + label + ")", 50, "add"));
      out.lines.push(L("supp", "Electronic bank payment (" + label + ")", 30, "add", "Charged per payment; one assumed."));
    },

    purchase: function (a, out) {
      var fee = goughsBand(a.price, a.tenure === "L"
        ? [2395, 2595, 2795, 3295, 3895, 4795]
        : [1645, 1845, 2045, 2545, 3145, 4145]);
      if (fee === null) { out.unavailable = "Goughs quote individually for purchases above £2,000,000."; return; }
      out.lines.push(L("legal", (a.tenure === "L" ? "Leasehold" : "Freehold") + " purchase legal fee", fee, "add", "Published as a “from” price."));
      this.common(out, "purchase");
      if (a.mortgage) out.lines.push(L("supp", "Acting for your mortgage lender", 250, "add"));
      if (a.newBuild) out.lines.push(L("supp", "New build", 1200, "add"));
      if (a.gifts) out.lines.push(L("supp", "Gifted deposit (" + a.gifts + ")", times(250, a.gifts), "add"));
      if (a.isas) out.lines.push(L("supp", "Help to Buy ISA or Lifetime ISA (" + a.isas + ")", times(50, a.isas), "add"));
      if (a.unregistered) out.lines.push(L("supp", "Unregistered title", 450, "add"));
      if (a.shared) out.onRequest.push("shared ownership (“please speak to us”)");
      if (a.tenure === "L" && a.bsa) out.notListed.push("a Building Safety Act fee");

      out.lines.push(L("disb", "Searches (minimum budget)", 400, "add"));
      out.lines.push(hmlrLine(a.price));
    },

    sale: function (a, out) {
      var fee = goughsBand(a.price, a.tenure === "L"
        ? [1895, 2095, 2295, 2595, 3095, 4095]
        : [1395, 1595, 1795, 2095, 2595, 3595]);
      if (fee === null) { out.unavailable = "Goughs quote individually for sales above £2,000,000."; return; }
      out.lines.push(L("legal", (a.tenure === "L" ? "Leasehold" : "Freehold") + " sale legal fee", fee, "add", "Published as a “from” price."));
      this.common(out, "sale");
      if (a.unregistered) out.lines.push(L("supp", "Unregistered title", 450, "add"));
      if (a.tenure === "L" && a.bsa) out.notListed.push("a Building Safety Act fee");
      out.lines.push(L("disb", "HM Land Registry title documents", a.tenure === "L" ? 35 : 14, "add"));
      if (a.tenure === "L") out.onRequest.push("the leasehold information pack (“several hundred pounds”, set by the landlord or agent)");
    }
  };

  /* ---------------------------------------------------------
     Kingsley Bond Solicitors
     --------------------------------------------------------- */
  var kingsley = {
    id: "kingsley",
    name: "Kingsley Bond Solicitors",
    size: "Small firm, registered office in Godstone, Surrey",
    source: "https://kingsleybond.co.uk/legal-fees/conveyancing-fees/",
    sourceLabel: "kingsleybond.co.uk, Conveyancing fees",
    pageDate: "9 November 2025",
    basis: "Legal fees are published as a range by property value. The page does not say whether VAT is included.",
    staff: "A qualified solicitor, licensed conveyancer or experienced fee earner, supervised by a senior solicitor or manager.",
    timescale: { purchase: { F: "16 to 20 weeks from instruction", L: "16 to 20 weeks from instruction" }, sale: { F: "16 to 20 weeks from instruction", L: "16 to 20 weeks from instruction" } },
    rating: { score: "2.7", count: 20, url: "https://uk.trustpilot.com/review/www.kingsleybond.co.uk" },
    otherRating: { text: "4.3 out of 5 from 408 reviews, mostly Google, collected by Trustindex", url: "https://www.trustindex.io/reviews/www.kingsleybond.co.uk" },

    common: function (a, out, label, firstSide) {
      if (firstSide) {
        out.lines.push(L("supp", "Identity verification (" + a.people + (a.people === 1 ? " person)" : " people)"), times([59.5, 95], a.people), "unk"));
        out.lines.push(L("supp", "Anti-fraud checks", [49, 65], "unk"));
      }
      out.lines.push(L("supp", "Financial transaction fee (" + label + ")", 55.5, "unk", "Charged per transaction; one assumed."));
      out.lines.push(L("supp", "File storage and archiving (" + label + ")", 72, "unk"));
    },

    purchase: function (a, out, firstSide) {
      var fee = band([[250000, [795, 950]], [500000, [895, 1050]], [750000, [995, 1150]], [900000, [1150, 1300]], [1000000, [1350, 1500]]], a.price);
      if (fee === null) { out.unavailable = "Kingsley Bond quote individually for purchases above £1,000,000."; return; }
      out.lines.push(L("legal", "Purchase legal fee", fee, "unk"));
      if (a.tenure === "L") out.lines.push(L("supp", "Leasehold supplement", [250, 295], "unk"));
      this.common(a, out, "purchase", firstSide);
      if (a.mortgage) out.lines.push(L("supp", "Acting for your mortgage lender", [240, 295], "unk"));
      if (a.gifts) out.lines.push(L("supp", "Gifted deposit (" + a.gifts + ")", times([250, 350], a.gifts), "unk"));
      out.lines.push(L("supp", "Stamp Duty Land Tax return", [99, 145], "unk"));
      if (a.tenure === "L" && a.bsa) out.lines.push(L("supp", "Building Safety Act matters", [550, 950], "unk"));
      if (a.newBuild) out.notListed.push("a new build fee");
      if (a.shared) out.notListed.push("a shared ownership fee");
      if (a.isas) out.notListed.push("a Help to Buy ISA or Lifetime ISA fee");
      if (a.unregistered) out.notListed.push("an unregistered title fee");

      out.lines.push(L("disb", "Search pack", [399, 549], "unk"));
      out.lines.push(hmlrLine(a.price));
    },

    sale: function (a, out, firstSide) {
      var fee = band([[250000, [750, 895]], [500000, [795, 950]], [750000, [895, 1050]], [900000, [995, 1150]], [1000000, [1250, 1450]]], a.price);
      if (fee === null) { out.unavailable = "Kingsley Bond quote individually for sales above £1,000,000."; return; }
      out.lines.push(L("legal", "Sale legal fee", fee, "unk", a.tenure === "L" ? "The published sale scale is for freehold." : ""));
      if (a.tenure === "L") out.lines.push(L("supp", "Leasehold supplement (assumed to apply to sales)", [250, 295], "unk"));
      this.common(a, out, "sale", firstSide);
      if (a.tenure === "L" && a.bsa) out.lines.push(L("supp", "Building Safety Act matters", [550, 950], "unk"));
      if (a.unregistered) out.notListed.push("an unregistered title fee");
    }
  };

  window.FEE_DATA = {
    readOn: READ_ON,
    readOnText: "2 December 2026",
    vatRate: 0.2,
    hmlrSource: "https://www.gov.uk/guidance/hm-land-registry-registration-services-fees",
    firms: [bridge, goughs, kingsley]
  };
})();
