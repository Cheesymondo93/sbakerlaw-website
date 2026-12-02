/* =========================================================
   Transaction budget calculator: statutory rates
   ---------------------------------------------------------
   Every rate below was copied from the official source named
   beside it on the date in READ_ON. Re-check each source when
   a Budget or fee order changes them, then update READ_ON.
   ========================================================= */
(function () {
  "use strict";

  var READ_ON = "2026-12-02";

  /* Stamp Duty Land Tax, residential property in England and
     Northern Ireland, rates from 1 April 2025 (still in force per
     Budget 2026, Annex A, updated 5 November 2026).
     Each band: [upper limit of the band, rate].
     Sources: gov.uk/stamp-duty-land-tax/residential-property-rates
              gov.uk/government/publications/budget-2026-overview-of-tax-legislation-and-rates-ootlar/annex-a-rates-and-allowances */
  var SDLT = {
    standard: [[125000, 0], [250000, 0.02], [925000, 0.05], [1500000, 0.10], [Infinity, 0.12]],
    /* First-time buyer relief: only where the price is £500,000 or less */
    firstTime: [[300000, 0], [500000, 0.05]],
    firstTimeMax: 500000,
    /* Higher rates for additional dwellings: 5 percentage points on every band,
       not charged where the price is under £40,000.
       Source: gov.uk/guidance/stamp-duty-land-tax-buying-an-additional-residential-property */
    additionalSurcharge: 0.05,
    additionalMin: 40000,
    /* Non-UK resident surcharge: 2 percentage points on every band, on top of
       all other residential rates, from 1 April 2021. */
    nonResidentSurcharge: 0.02,
    source: "https://www.gov.uk/stamp-duty-land-tax/residential-property-rates",
    budgetSource: "https://www.gov.uk/government/publications/budget-2026-overview-of-tax-legislation-and-rates-ootlar/annex-a-rates-and-allowances",
    higherSource: "https://www.gov.uk/guidance/stamp-duty-land-tax-buying-an-additional-residential-property",
    calculator: "https://www.tax.service.gov.uk/calculate-stamp-duty-land-tax/"
  };

  /* HM Land Registry Scale 1 (Land Registration Fee Order 2024, in force
     from 9 December 2024 and "still apply" on the page read).
     Each band: [upper limit, portal fee for a transfer of a whole registered
     title, fee by post / for leases and parts / compulsory first registration].
     Assessed on the VAT-inclusive price. No fee for a mortgage lodged with
     the transfer. HM Land Registry fees carry no VAT.
     Source: gov.uk/guidance/hm-land-registry-registration-services-fees */
  var HMLR = {
    scale1: [
      [80000, 20, 45],
      [100000, 40, 95],
      [200000, 100, 230],
      [500000, 150, 330],
      [1000000, 295, 655],
      [Infinity, 500, 1105]
    ],
    source: "https://www.gov.uk/guidance/hm-land-registry-registration-services-fees"
  };

  window.BUDGET_DATA = {
    readOn: READ_ON,
    readOnText: "2 December 2026",
    vatRate: 0.2,
    sdlt: SDLT,
    hmlr: HMLR
  };
})();
