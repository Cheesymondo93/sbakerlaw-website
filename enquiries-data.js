/* =========================================================
   Example enquiries builder: wording library
   Example wording only, written for this site. Each enquiry is
   raised only when the user ticks the matching answer or the
   title register contains a matching entry.
   ========================================================= */
window.ENQ_DATA = {
  groups: [
    ["title", "Title"],
    ["seller", "The seller"],
    ["docs", "Documents"],
    ["works", "Works and alterations"],
    ["bounds", "Boundaries, rights and neighbours"],
    ["services", "Services and environment"],
    ["occ", "Occupation and contents"],
    ["lease", "The lease and the building"],
    ["search", "Search results"],
    ["own", "Further enquiries"]
  ],

  /* answers ticked in the steps */
  items: {
    sell_sole: ["seller", "Please supply a certified copy of the death certificate of the deceased joint owner, and confirm how the seller will give a valid receipt for the purchase money, for example by appointing a second trustee."],
    sell_pr: ["seller", "Please supply a copy of the grant of representation and confirm that every personal representative named in it will sign the contract and transfer."],
    sell_poa: ["seller", "Please supply a certified copy of the power of attorney, confirm that it has been registered if it is a lasting power, and confirm that it has not been revoked. Please also confirm whether the attorney is also a co-owner of the property."],
    sell_sep: ["seller", "Please confirm that both registered owners agree to the sale and will sign the contract and transfer. If the sale is under a court order, please supply a copy of the order."],
    sell_co: ["seller", "Please confirm the seller company's registered number, that it is not subject to any insolvency process or striking-off action, and how the transfer will be executed."],

    d_ta6: ["docs", "The Property Information Form (TA6) has not been received. Please supply it, completed and signed by the seller."],
    d_ta10: ["docs", "The Fittings and Contents Form (TA10) has not been received. Please supply it, completed and signed by the seller."],
    d_ta7: ["docs", "The Leasehold Information Form (TA7) has not been received. Please supply it, completed and signed by the seller."],
    d_lease: ["docs", "Please supply a copy of the lease and of any deed of variation, licence or supplemental deed affecting it."],
    d_lpe1: ["docs", "Please supply the landlord's or managing agent's replies to leasehold enquiries (LPE1 or equivalent), with the last three years' service charge accounts and the current budget."],
    d_oc: ["docs", "Please supply official copies of the register and the title plan dated within the last month."],
    d_deeds: ["docs", "Please supply copies of the deeds and documents referred to on the register, or confirm that they are not held."],
    d_cons: ["docs", "The replies refer to planning permission or building regulations approval. Please supply copies of the permissions, approvals and completion certificates mentioned."],
    d_guar: ["docs", "Please supply copies of the guarantees and warranties mentioned in the replies, confirm whether each one passes to the buyer, and supply any notice of assignment required."],

    a_new: ["works", "Please supply the new home warranty cover note or certificate, showing the provider, policy number and start date, together with the building regulations final certificate. Please also confirm whether the road and sewers serving the property have been adopted or are subject to an agreement and bond."],
    a_ext: ["works", "Please supply the planning permission for the extension, or confirm that it was built as permitted development, together with the building regulations approval and completion certificate."],
    a_loft: ["works", "Please supply the building regulations completion certificate for the loft conversion, and any party wall award if the work affected a shared wall."],
    a_wall: ["works", "Please supply the building regulations completion certificate for the removal of the wall or chimney breast, and a copy of any structural engineer's calculations. If the chimney breast was shared, please supply any party wall notice or award."],
    a_cons: ["works", "Please confirm the date the conservatory or garden room was built and whether it falls within the building regulations exemptions. If not, please supply the approval and completion certificate."],
    a_win: ["works", "Please supply the FENSA or CERTASS certificate, or the building regulations completion certificate, for the replacement windows and doors."],
    a_elec: ["works", "Please supply the electrical installation certificate and building regulations compliance certificate for the electrical work."],
    a_boiler: ["works", "Please supply the Gas Safe building regulations compliance certificate for the boiler, its installation date and the most recent service record."],
    a_solar: ["works", "Please confirm whether the solar panels are owned outright or installed under a lease of the roof space. If leased, please supply a copy of the lease and confirm the provider's consent to the sale. Please also supply the installation certificate and details of any feed-in tariff or export payments."],
    a_use: ["works", "Please confirm the nature and extent of any use of the property other than as a single private home, and whether planning permission or consent under the title was needed for that use."],

    b_unclear: ["bounds", "Please confirm who owns and maintains each boundary and explain any difference between the boundary features on site and the title plan."],
    b_dispute: ["bounds", "Please give full details of the dispute or complaint disclosed in the replies, confirm whether it has been resolved and supply copies of any correspondence."],
    b_party: ["bounds", "Please supply copies of all party wall notices and awards, confirm whether the work has been completed and whether any costs or making-good remain outstanding."],
    b_shared: ["bounds", "Please confirm who shares the driveway or access, who maintains it and how costs are divided, and supply any written agreement."],
    b_access: ["bounds", "Please confirm the route used to reach the property and whether a legal right of way exists over each part of it outside the title. If it does not, please confirm the seller will provide indemnity insurance, and that no approach has been made to the owner of the land."],
    b_dev: ["bounds", "Please give details of the building work or planning application next door that is known to the seller, including any notices received."],

    s_septic: ["services", "Please confirm the type and location of the private drainage system, whether it is shared, when it was installed and last emptied, and that it meets the Environment Agency's general binding rules or holds a permit."],
    s_water: ["services", "Please give details of the private water supply, whether it is shared and any recent water quality test results."],
    s_drain: ["services", "Please confirm the route of the shared drains or services, who maintains them and how costs are shared, and supply any written agreement."],
    s_oil: ["services", "Please confirm the location, age and capacity of the oil tank, whether it is bunded and when it was last inspected."],
    s_knot: ["services", "Please supply the Japanese knotweed management plan and any insurance-backed guarantee, and confirm whether the guarantee passes to the buyer."],
    s_flood: ["services", "Please give details of each flood affecting the property, including dates, the parts affected, any insurance claim made, and any flood resistance or resilience measures installed."],
    s_radon: ["services", "Please supply any radon test results and confirm whether radon protection measures were installed."],
    s_damp: ["services", "Please supply the damp proofing or timber treatment guarantee, confirm whether the company that issued it is still trading, and confirm the guarantee passes to the buyer."],

    o_adult: ["occ", "Please supply the full names of each person aged 17 or over, other than the seller, who lives at the property, and confirm that each will sign the contract to agree to vacate and release any rights in it."],
    o_tenant: ["occ", "Please confirm that vacant possession will be given on completion, supply a copy of any notice served on the tenant and confirm that the tenant's deposit has been dealt with."],
    o_chattels: ["occ", "Please supply a list of the contents included for a separate price, and the price agreed for them."],
    o_unclear: ["occ", "The Fittings and Contents Form is unclear about an item the buyer expects to remain. Please confirm whether it is included in the sale."],

    l_arrears: ["lease", "Please supply receipts for the ground rent and service charge for the last three years and confirm there are no arrears."],
    l_works: ["lease", "Please give details of any planned major works, supply any consultation notices, and confirm the estimated cost of the seller's share and whether it has been paid or demanded."],
    l_gr: ["lease", "Please confirm the current ground rent, how and when it is reviewed, and whether any variation of the ground rent provisions has been agreed."],
    l_short: ["lease", "Please confirm whether the seller has served, or will serve before completion, a notice claiming a lease extension, and whether the benefit of that notice will be assigned to the buyer."],
    l_alt: ["lease", "Please confirm whether the landlord's consent was needed for the alterations made and, if so, supply the licence for alterations."],
    l_bsa: ["lease", "Please supply the leaseholder deed of certificate and the landlord's certificate given under the Building Safety Act 2022, with any fire risk assessment or external wall assessment held."],
    l_sof: ["lease", "Please supply the freehold company's details, its articles, the seller's share certificate and a signed stock transfer form, and confirm who the directors are."],
    l_rmc: ["lease", "Please supply details of the management company, the seller's share or membership certificate, and confirm what is needed for the buyer to become a member."],

    x_road: ["search", "The search shows the road is not adopted. Please confirm who maintains it, how costs are shared and whether any road agreement and bond is in place."],
    x_sewer: ["search", "The search shows a public sewer within the boundary. Please confirm whether any building has been built over or near it and, if so, supply the water company's build-over consent."],
    x_plan: ["search", "Please confirm that the conditions attached to the planning permissions disclosed in the search have been complied with, and give details of any enforcement notice."],
    x_tpo: ["search", "Please confirm whether any work has been carried out to the protected trees or within the conservation area or listed building, and supply any consents obtained."],
    x_cil: ["search", "Please confirm whether any Community Infrastructure Levy is payable, and if so supply the liability and demand notices and evidence of payment."],
    x_mine: ["search", "Please confirm whether the seller is aware of any subsidence or mining damage claim affecting the property."],
    x_chancel: ["search", "Please confirm whether the seller is aware of any demand for chancel repair, and whether the seller will provide chancel repair indemnity insurance."]
  },

  /* an example register for the "Try an example" button: invented, no real title */
  sample: [
    "Title number EX123456",
    "",
    "A: Property Register",
    "This register describes the land and estate comprised in the title.",
    "1 (14 March 1996) The Freehold land shown edged with red on the plan of the above Title filed at the Registry and being 12 Example Road, Anytown (AN1 2BC).",
    "2 The land has the benefit of a right of way on foot only over the passageway at the rear coloured brown on the title plan.",
    "3 The mines and minerals are excepted.",
    "",
    "B: Proprietorship Register",
    "This register specifies the class of title and identifies the owner.",
    "Title absolute",
    "1 (2 June 2011) PROPRIETOR: JANE EXAMPLE of 12 Example Road, Anytown AN1 2BC.",
    "2 (2 June 2011) The price stated to have been paid on 13 May 2011 was £185,000.",
    "3 (2 June 2011) RESTRICTION: No disposition by a sole proprietor of the registered estate (except a trust corporation) under which capital money arises is to be registered unless authorised by an order of the court.",
    "4 (2 June 2011) RESTRICTION: No disposition of the registered estate by the proprietor of the registered estate is to be registered without a written consent signed by the proprietor for the time being of the Charge dated 13 May 2011 in favour of Example Bank PLC referred to in the Charges Register.",
    "",
    "C: Charges Register",
    "This register contains any charges and other matters that affect the land.",
    "1 A Conveyance of the land in this title dated 3 April 1932 made between (1) Arthur Builder and (2) Mary Smith contains covenants but neither the original deed nor a certified copy or examined abstract thereof was produced on first registration.",
    "2 (2 June 2011) REGISTERED CHARGE dated 13 May 2011.",
    "3 (2 June 2011) Proprietor: EXAMPLE BANK PLC.",
    "4 (9 October 2019) UNILATERAL NOTICE in respect of an equitable charge in favour of Example Lending Limited.",
    "5 (9 October 2019) BENEFICIARY: Example Lending Limited."
  ].join("\n")
};
